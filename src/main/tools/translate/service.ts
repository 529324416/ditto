import { createHash } from 'node:crypto'
import {
  BAIDU_TRANSLATE_ENDPOINT,
  TRANSLATE_CHUNK_DELAY_MS,
  TRANSLATE_MAX_CHARS,
  detectTranslatePair,
  splitTranslateChunks,
  translateIsConfigured,
  translateLanguages,
  type TranslateConfig,
  type TranslateOutcome
} from '../../../shared/translate'

const REQUEST_TIMEOUT_MS = 20_000
const MAX_CACHE_ENTRIES = 200

const BAIDU_ERRORS: Record<string, string> = {
  '52001': '请求超时，请重试',
  '52002': '百度翻译系统错误',
  '52003': 'APPID 或密钥未授权',
  '54000': '缺少必要参数',
  '54001': '签名错误，请检查密钥',
  '54003': '访问频率受限（标准版 1 QPS）',
  '54004': '账户余额不足',
  '54005': '长 query 请求频繁',
  '58000': '客户端 IP 非法',
  '58001': '语言方向不支持',
  '58002': '服务已关闭',
  '90107': '认证未通过或未生效'
}

interface BaiduPayload {
  error_code?: unknown
  error_msg?: unknown
  trans_result?: Array<{ dst?: unknown }>
}

export interface TranslateServiceOptions {
  getConfig: () => TranslateConfig
}

/**
 * Baidu standard translation API as a tool-layer service.
 *
 * The free tier is rate limited to 1 QPS, so multi-chunk requests are spaced
 * out; a small in-memory cache keeps repeated selections (and the settings
 * test) from spending quota. Credentials come from the user's own config.
 */
export class TranslateService {
  private readonly cache = new Map<string, string>()

  constructor(private readonly options: TranslateServiceOptions) {}

  isConfigured(): boolean {
    return translateIsConfigured(this.options.getConfig())
  }

  async translate(input: string): Promise<TranslateOutcome> {
    const source = typeof input === 'string' ? input.trim() : ''
    const empty: TranslateOutcome = {
      ok: false,
      source,
      translation: '',
      direction: null,
      chunks: 0,
      cached: false,
      error: ''
    }
    if (!source) return { ...empty, error: '没有可翻译的文本。' }
    if (source.length > TRANSLATE_MAX_CHARS) {
      return {
        ...empty,
        error: `文本过长（${source.length} 字符），请分段翻译；当前上限 ${TRANSLATE_MAX_CHARS} 字符。`
      }
    }
    const config = this.options.getConfig()
    if (!translateIsConfigured(config)) {
      return {
        ...empty,
        error: '尚未配置百度翻译 APPID / 密钥。请到 设置 → 翻译 填写。'
      }
    }
    const pair = detectTranslatePair(source)
    if (!pair) return { ...empty, error: '没有可翻译的中文或英文内容。' }
    const { from, to } = translateLanguages(pair)
    const cacheKey = `${from}|${to}|${source}`
    const cached = this.cache.get(cacheKey)
    if (cached !== undefined) {
      return {
        ok: true,
        source,
        translation: cached,
        direction: pair,
        chunks: 0,
        cached: true,
        error: ''
      }
    }

    const chunks = splitTranslateChunks(source)
    try {
      const parts: string[] = []
      for (let index = 0; index < chunks.length; index += 1) {
        if (index > 0) await delay(TRANSLATE_CHUNK_DELAY_MS)
        parts.push(
          await this.request(chunks[index] ?? '', from, to, config.appId, config.secretKey)
        )
      }
      const translation = parts.join('\n').trim()
      this.remember(cacheKey, translation)
      return {
        ok: true,
        source,
        translation,
        direction: pair,
        chunks: chunks.length,
        cached: false,
        error: ''
      }
    } catch (error) {
      return {
        ...empty,
        error: error instanceof Error ? error.message : '翻译失败。'
      }
    }
  }

  private async request(
    q: string,
    from: string,
    to: string,
    appId: string,
    key: string,
    attempt = 0
  ): Promise<string> {
    const salt = String(Math.floor(32768 + Math.random() * 32768))
    const sign = createHash('md5').update(`${appId}${q}${salt}${key}`, 'utf8').digest('hex')
    const body = new URLSearchParams({ q, from, to, appid: appId, salt, sign })

    let response: Response
    try {
      response = await fetch(BAIDU_TRANSLATE_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new Error('百度翻译请求超时，请重试。')
      }
      throw new Error(
        `无法连接百度翻译：${error instanceof Error ? error.message : String(error)}`
      )
    }
    if (!response.ok) throw new Error(`百度翻译返回 HTTP ${response.status}。`)

    let payload: BaiduPayload
    try {
      payload = JSON.parse(await response.text()) as BaiduPayload
    } catch {
      throw new Error('百度翻译返回了无法解析的数据。')
    }
    if (payload.error_code !== undefined) {
      const code = String(payload.error_code)
      if ((code === '54003' || code === '54005') && attempt < 1) {
        await delay(1200)
        return this.request(q, from, to, appId, key, attempt + 1)
      }
      const detail =
        BAIDU_ERRORS[code] ??
        (typeof payload.error_msg === 'string' ? payload.error_msg : '未知错误')
      throw new Error(`百度翻译错误 ${code}：${detail}`)
    }
    const results = Array.isArray(payload.trans_result) ? payload.trans_result : []
    if (!results.length) throw new Error('百度翻译没有返回结果。')
    return results.map((item) => String(item?.dst ?? '')).join('\n')
  }

  private remember(key: string, value: string): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value
      if (oldest !== undefined) this.cache.delete(oldest)
    }
    this.cache.set(key, value)
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
