/**
 * Translate tool contracts.
 *
 * The translate tool is a tool-layer object (like Web Search): it owns its own
 * machine-level credentials and is independent from AI providers. Baidu's
 * standard translation API is the first provider; its free tier is the reason
 * it is the default.
 */

export const TRANSLATE_PROVIDERS = ['baidu'] as const
export type TranslateProviderId = (typeof TRANSLATE_PROVIDERS)[number]

export const TRANSLATE_CONFIG_SCHEMA_VERSION = 1
export const TRANSLATE_APP_ID_MAX_LENGTH = 128
export const TRANSLATE_SECRET_MAX_LENGTH = 512
/** Baidu's standard API accepts long queries, but the popup should stay snappy. */
export const TRANSLATE_MAX_CHARS = 12_000
export const TRANSLATE_CHUNK_CHARS = 1_800
/** Baidu standard API is rate limited to 1 QPS. */
export const TRANSLATE_CHUNK_DELAY_MS = 1_100

export const BAIDU_TRANSLATE_ENDPOINT =
  'https://fanyi-api.baidu.com/api/trans/vip/translate'

export interface TranslateConfig {
  schemaVersion: number
  provider: TranslateProviderId
  appId: string
  secretKey: string
}

export type TranslatePair = 'zh-en' | 'en-zh'

export interface TranslateOutcome {
  ok: boolean
  source: string
  translation: string
  direction: TranslatePair | null
  chunks: number
  cached: boolean
  error: string
}

export function createDefaultTranslateConfig(): TranslateConfig {
  return {
    schemaVersion: TRANSLATE_CONFIG_SCHEMA_VERSION,
    provider: 'baidu',
    appId: '',
    secretKey: ''
  }
}

export function translateIsConfigured(config: TranslateConfig): boolean {
  return Boolean(config.appId.trim() && config.secretKey.trim())
}

export function sanitizeTranslateConfig(value: unknown): TranslateConfig {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  return {
    schemaVersion: TRANSLATE_CONFIG_SCHEMA_VERSION,
    provider: 'baidu',
    appId:
      typeof raw.appId === 'string'
        ? raw.appId.trim().slice(0, TRANSLATE_APP_ID_MAX_LENGTH)
        : '',
    secretKey:
      typeof raw.secretKey === 'string'
        ? raw.secretKey.trim().slice(0, TRANSLATE_SECRET_MAX_LENGTH)
        : ''
  }
}

const CJK_PATTERN = /[\u3400-\u9fff\uf900-\ufaff]/
const LATIN_PATTERN = /[A-Za-z]/

/**
 * Chinese text translates to English and Latin text to Chinese; a mixed
 * Chinese paragraph keeps English terms, so CJK wins.
 */
export function detectTranslatePair(text: string): TranslatePair | null {
  if (CJK_PATTERN.test(text)) return 'zh-en'
  if (LATIN_PATTERN.test(text)) return 'en-zh'
  return null
}

export function translateLanguages(pair: TranslatePair): { from: string; to: string } {
  return pair === 'zh-en' ? { from: 'zh', to: 'en' } : { from: 'en', to: 'zh' }
}

/** Splits on line boundaries, then hard-chunks any single over-long line. */
export function splitTranslateChunks(
  text: string,
  maxChars = TRANSLATE_CHUNK_CHARS
): string[] {
  const limit = Math.max(1, maxChars)
  const lines = text.split(/(?<=\n)/)
  const chunks: string[] = []
  let buffer = ''
  for (let line of lines) {
    while (line.length > limit) {
      if (buffer) {
        chunks.push(buffer)
        buffer = ''
      }
      chunks.push(line.slice(0, limit))
      line = line.slice(limit)
    }
    if (buffer.length + line.length > limit) {
      chunks.push(buffer)
      buffer = line
    } else {
      buffer += line
    }
  }
  if (buffer) chunks.push(buffer)
  return chunks.length ? chunks : [text]
}

export function translatePairLabel(pair: TranslatePair | null): string {
  if (pair === 'zh-en') return '中文 → English'
  if (pair === 'en-zh') return 'English → 中文'
  return ''
}
