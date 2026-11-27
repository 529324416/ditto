import { BrowserWindow } from 'electron'
import {
  detectWebSearchLocale,
  isPrivateHostname,
  type WebSearchEngine,
  type WebSearchLocale,
  type WebSearchResultItem,
  type WebSearchSettings
} from '../../../shared/web-search'
import { WebSearchError, delay, withTimeout } from './errors'
import { SEARCH_PARTITION } from './proxy'

const POLL_INTERVAL_MS = 250
const EXTRACTION_MIN_MS = 1_500
const SETTLE_MS = 200
const BLOCKED_WINDOW_TTL_MS = 5 * 60_000
const CHROME_VERSION = process.versions.chrome ?? '141.0.0.0'
const USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`

interface EngineVariant {
  searchUrl(query: string, count: number, locale: WebSearchLocale): string
  resultSelector: string
  titleLinkSelector: string
  snippetSelector: string
}

interface EngineConfig {
  id: WebSearchEngine
  label: string
  /** Tried in order; a later variant covers an engine's alternate HTML layout. */
  variants: EngineVariant[]
}

const ENGINES: Record<WebSearchEngine, EngineConfig> = {
  bing: {
    id: 'bing',
    label: 'Bing',
    variants: [
      {
        searchUrl: (query, count, locale) => {
          const params = new URLSearchParams({
            q: query,
            count: String(count),
            mkt: locale === 'zh' ? 'zh-CN' : 'en-US',
            setmkt: locale === 'zh' ? 'zh-CN' : 'en-US',
            setlang: locale === 'zh' ? 'zh-Hans' : 'en',
            cc: locale === 'zh' ? 'CN' : 'US'
          })
          if (locale === 'en') params.set('ensearch', '1')
          const host = locale === 'zh' ? 'https://cn.bing.com' : 'https://www.bing.com'
          return `${host}/search?${params.toString()}`
        },
        resultSelector: '#b_results > li.b_algo',
        titleLinkSelector: 'h2 a',
        snippetSelector: '.b_caption p, .b_algoSlug, .b_lineclamp2, .b_lineclamp3'
      }
    ]
  },
  google: {
    id: 'google',
    label: 'Google',
    variants: [
      {
        searchUrl: (query, count, locale) => {
          const params = new URLSearchParams({
            q: query,
            num: String(Math.min(10, count)),
            hl: locale === 'zh' ? 'zh-CN' : 'en',
            gl: locale === 'zh' ? 'cn' : 'us',
            pws: '0'
          })
          return `https://www.google.com/search?${params.toString()}`
        },
        resultSelector:
          '#search div.g, #search div.MjjYud, #rso div.g, #rso div.MjjYud',
        titleLinkSelector: 'a h3',
        snippetSelector:
          'div.VwiC3b, div.IsZvec, span.aCOpRe, div[data-sncf]'
      }
    ]
  },
  duckduckgo: {
    id: 'duckduckgo',
    label: 'DuckDuckGo',
    variants: [
      {
        // Lite is server-rendered and less likely to return an anti-bot shell.
        searchUrl: (query, _count, locale) => {
          const params = new URLSearchParams({
            q: query,
            kl: locale === 'zh' ? 'cn-zh' : 'us-en'
          })
          return `https://lite.duckduckgo.com/lite/?${params.toString()}`
        },
        resultSelector: 'a.result-link',
        titleLinkSelector: 'a.result-link',
        snippetSelector: 'td.result-snippet'
      },
      {
        searchUrl: (query, _count, locale) => {
          const params = new URLSearchParams({
            q: query,
            kl: locale === 'zh' ? 'cn-zh' : 'us-en'
          })
          return `https://html.duckduckgo.com/html/?${params.toString()}`
        },
        resultSelector: '#links .result, .results .result',
        titleLinkSelector: '.result__a',
        snippetSelector: '.result__snippet'
      }
    ]
  },
  baidu: {
    id: 'baidu',
    label: 'Baidu',
    variants: [
      {
        searchUrl: (query, count) => {
          const params = new URLSearchParams({
            wd: query,
            rn: String(count),
            ie: 'utf-8'
          })
          return `https://www.baidu.com/s?${params.toString()}`
        },
        resultSelector: '#content_left .result, #content_left .c-container',
        titleLinkSelector: 'h3 a',
        snippetSelector: '.c-abstract, [class*="content-right"], .c-span-last'
      }
    ]
  }
}

interface ExtractResult {
  results: unknown[]
  blocked: boolean
  title: string
  pageUrl: string
}

interface ReadableResult {
  title: string
  text: string
  finalUrl: string
  blocked: boolean
}

function engineFor(id: WebSearchEngine): EngineConfig {
  return ENGINES[id] ?? ENGINES.bing
}

function probeScript(selector: string): string {
  return String.raw`(() => {
    if (document.querySelector(${JSON.stringify(selector)})) return 'results';
    const body = document.body ? String(document.body.innerText || '').slice(0, 2000) : '';
    if (/captcha|unusual traffic|verify (that )?you are (a )?human|robot check|访问过于频繁|请输入验证码|安全验证|验证码|人机验证|bots use duckduckgo|complete the following challenge|anomaly-modal|error-lite@duckduckgo\.com|before you continue|consent\.google/i.test(body)) return 'blocked';
    if (document.querySelector('iframe[src*="captcha"], .g-recaptcha, #captcha, .verify-wrap')) return 'blocked';
    return '';
  })()`
}

function extractScript(variant: EngineVariant, limit: number): string {
  const cfg = {
    result: variant.resultSelector,
    titleLink: variant.titleLinkSelector,
    snippet: variant.snippetSelector,
    limit
  }
  return String.raw`(() => {
    const cfg = ${JSON.stringify(cfg)};
    const text = (node) => node ? String(node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim() : '';
    const unwrap = (raw) => {
      if (!raw) return '';
      try {
        const url = new URL(raw, location.href);
        if (url.hostname.endsWith('duckduckgo.com') && url.pathname.startsWith('/l/')) {
          const target = url.searchParams.get('uddg');
          if (target) return target;
        }
        if (url.hostname.endsWith('bing.com') && url.pathname === '/ck/a') {
          const value = url.searchParams.get('u') || '';
          if (value.startsWith('a1')) {
            let encoded = value.slice(2).replace(/-/g, '+').replace(/_/g, '/');
            while (encoded.length % 4) encoded += '=';
            try { return atob(encoded); } catch { /* keep the wrapper */ }
          }
        }
        if (url.hostname.endsWith('google.com') && (url.pathname === '/url' || url.pathname === '/url/')) {
          const target = url.searchParams.get('q') || url.searchParams.get('url');
          if (target && /^https?:\/\//i.test(target)) return target;
        }
        return url.href;
      } catch {
        return raw;
      }
    };
    const nodes = Array.from(document.querySelectorAll(cfg.result)).slice(0, cfg.limit * 4);
    const results = [];
    const seen = new Set();
    for (const node of nodes) {
      if (node.hasAttribute('data-tuiguang')) continue;
      const titleNode = node.matches(cfg.titleLink)
        ? node
        : node.querySelector(cfg.titleLink);
      if (!titleNode) continue;
      const link = titleNode.closest('a') || titleNode;
      const url = unwrap(link.getAttribute('mu') || link.getAttribute('href') || titleNode.getAttribute('href') || '');
      if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
      const title = text(titleNode);
      if (!title) continue;
      // Lite / some engines put the snippet in the next row rather than inside
      // the result link node.
      const snippetRoot = node.matches(cfg.titleLink)
        ? (node.closest('tr')?.nextElementSibling || node.closest('table') || node.parentElement || node)
        : node;
      const snippets = Array.from(snippetRoot.querySelectorAll(cfg.snippet)).map(text).filter(Boolean);
      const snippet = Array.from(new Set(snippets)).join(' ').slice(0, 600);
      seen.add(url);
      results.push({ title: title.slice(0, 300), url, snippet });
      if (results.length >= cfg.limit) break;
    }
    const body = document.body ? String(document.body.innerText || '').slice(0, 5000) : '';
    const blocked = /captcha|unusual traffic|verify (that )?you are (a )?human|robot check|访问过于频繁|请输入验证码|安全验证|验证码|人机验证|bots use duckduckgo|complete the following challenge|anomaly-modal|error-lite@duckduckgo\.com|before you continue|consent\.google/i.test(body)
      || !!document.querySelector('iframe[src*="captcha"], .g-recaptcha, #captcha, .verify-wrap');
    return { results, blocked, title: document.title || '', pageUrl: location.href };
  })()`
}

function readableScript(): string {
  return String.raw`(() => {
    const body = document.body ? String(document.body.innerText || '') : '';
    const main = document.querySelector('article, main, [role="main"]') || document.body;
    const text = main ? String(main.innerText || main.textContent || '') : '';
    const blocked = /captcha|unusual traffic|verify (that )?you are (a )?human|robot check|访问过于频繁|请输入验证码|安全验证|验证码|人机验证|bots use duckduckgo|complete the following challenge|anomaly-modal|error-lite@duckduckgo\.com|before you continue|consent\.google/i.test(body)
      || !!document.querySelector('iframe[src*="captcha"], .g-recaptcha, #captcha, .verify-wrap');
    return {
      title: document.title || '',
      text: text.replace(/\n{3,}/g, '\n\n').trim().slice(0, 200000),
      finalUrl: location.href,
      blocked
    };
  })()`
}

function normalizeExtract(value: unknown): ExtractResult {
  if (!value || typeof value !== 'object') {
    return { results: [], blocked: false, title: '', pageUrl: '' }
  }
  const raw = value as Record<string, unknown>
  return {
    results: Array.isArray(raw.results) ? raw.results : [],
    blocked: raw.blocked === true,
    title: typeof raw.title === 'string' ? raw.title : '',
    pageUrl: typeof raw.pageUrl === 'string' ? raw.pageUrl : ''
  }
}

function normalizeReadable(value: unknown): ReadableResult {
  if (!value || typeof value !== 'object') {
    return { title: '', text: '', finalUrl: '', blocked: false }
  }
  const raw = value as Record<string, unknown>
  return {
    title: typeof raw.title === 'string' ? raw.title : '',
    text: typeof raw.text === 'string' ? raw.text : '',
    finalUrl: typeof raw.finalUrl === 'string' ? raw.finalUrl : '',
    blocked: raw.blocked === true
  }
}

function normalizeResults(value: unknown, limit: number): WebSearchResultItem[] {
  if (!Array.isArray(value)) return []
  const results: WebSearchResultItem[] = []
  const seen = new Set<string>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const raw = entry as Record<string, unknown>
    const title = typeof raw.title === 'string' ? raw.title.trim() : ''
    const url = typeof raw.url === 'string' ? raw.url.trim() : ''
    if (!title || !url || seen.has(url)) continue
    if (!/^https?:\/\//i.test(url)) continue
    try {
      if (isPrivateHostname(new URL(url).hostname)) continue
    } catch {
      continue
    }
    seen.add(url)
    results.push({
      title: title.slice(0, 300),
      url: url.slice(0, 2048),
      snippet: typeof raw.snippet === 'string' ? raw.snippet.trim().slice(0, 1000) : ''
    })
    if (results.length >= limit) break
  }
  return results
}

/**
 * Rejects a page that belongs to a different query. With a per-request window
 * this should never happen, but a redirect / stale event must not be cached.
 */
function pageMatchesQuery(
  pageUrl: string,
  query: string,
  engine: EngineConfig
): boolean {
  try {
    const url = new URL(pageUrl)
    const value = url.searchParams.get(engine.id === 'baidu' ? 'wd' : 'q')
    if (!value) return false
    const normalize = (text: string): string =>
      text.replace(/\s+/g, ' ').trim().toLowerCase()
    return normalize(value) === normalize(query)
  } catch {
    return false
  }
}

/**
 * Searches through a dedicated hidden Chromium window.
 *
 * Each request gets its own window: the persistent partition still shares
 * cookies / consent, but navigation and DOM extraction can never borrow another
 * request's page. The queue keeps the number of live windows bounded.
 */
export class BrowserSearchProvider {
  readonly id = 'browser' as const
  private readonly windows = new Set<BrowserWindow>()
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly getOwnerWindow?: () => BrowserWindow | null) {}

  search(
    query: string,
    count: number,
    settings: WebSearchSettings,
    signal: AbortSignal
  ): Promise<WebSearchResultItem[]> {
    return this.enqueue(() => this.runSearch(query, count, settings, signal))
  }

  fetch(
    url: string,
    settings: WebSearchSettings,
    signal: AbortSignal
  ): Promise<{ title: string; content: string; finalUrl: string }> {
    return this.enqueue(() => this.runFetch(url, settings, signal))
  }

  dispose(): void {
    for (const window of [...this.windows]) this.destroyWindow(window)
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task)
    this.queue = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }

  private async runSearch(
    query: string,
    count: number,
    settings: WebSearchSettings,
    signal: AbortSignal
  ): Promise<WebSearchResultItem[]> {
    const engine = engineFor(settings.engine)
    const window = this.createWindow()
    let keepOpen = false
    const deadline = Date.now() + settings.timeoutMs
    try {
      if (settings.visible) window.showInactive()
      const locale = detectWebSearchLocale(query)
      const headers =
        `Accept-Language: ${
          locale === 'zh' ? 'zh-CN,zh;q=0.9,en;q=0.5' : 'en-US,en;q=0.9'
        }\n` +
        'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8\n' +
        'Upgrade-Insecure-Requests: 1\n' +
        'Sec-Fetch-Dest: document\n' +
        'Sec-Fetch-Mode: navigate\n' +
        'Sec-Fetch-Site: none\n' +
        'Sec-Fetch-User: ?1\n'
      let lastError: unknown = null
      for (let index = 0; index < engine.variants.length; index += 1) {
        const variant = engine.variants[index]
        const variantDeadline = Math.min(
          deadline,
          Date.now() +
            Math.max(3_000, Math.floor(settings.timeoutMs / engine.variants.length))
        )
        try {
          await this.navigate(
            window,
            variant.searchUrl(query, count, locale),
            signal,
            headers
          )
          await this.waitForResults(
            window,
            variant.resultSelector,
            variantDeadline,
            signal
          )
          if (signal.aborted) {
            throw new WebSearchError('timeout', 'The browser search timed out.')
          }
          // Let client-rendered result lists finish before extraction.
          await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
          if (signal.aborted) {
            throw new WebSearchError('timeout', 'The browser search timed out.')
          }
          const extracted = await this.extract(window, variant, count, variantDeadline)
          if (extracted.blocked) {
            throw new WebSearchError(
              'blocked',
              `${engine.label} asked for verification. Enable SHOW BROWSER WINDOW, finish it in the window, then retry.`
            )
          }
          if (!pageMatchesQuery(extracted.pageUrl, query, engine)) {
            throw new WebSearchError(
              'network',
              `${engine.label} loaded a page for a different query; the result was discarded.`
            )
          }
          if (engine.id === 'bing' && locale === 'en') {
            let host = ''
            try {
              host = new URL(extracted.pageUrl).hostname.toLowerCase()
            } catch {
              host = ''
            }
            if (host === 'cn.bing.com' || host.endsWith('.cn.bing.com')) {
              throw new WebSearchError(
                'empty',
                'Bing localized the English query to cn.bing.com; falling back.'
              )
            }
          }
          const results = normalizeResults(extracted.results, count)
          if (results.length === 0) {
            throw new WebSearchError(
              'empty',
              `${engine.label} returned no results from this layout.`
            )
          }
          return results
        } catch (error) {
          lastError = error
          // A verification wall is actionable (the visible window is kept open);
          // an empty / alternate layout may succeed on the next variant.
          if (error instanceof WebSearchError && error.code === 'blocked') throw error
          if (signal.aborted) throw error
        }
      }
      throw (
        lastError ??
        new WebSearchError('empty', `${engine.label} returned no results.`)
      )
    } catch (error) {
      keepOpen =
        settings.visible &&
        error instanceof WebSearchError &&
        error.code === 'blocked'
      throw error
    } finally {
      if (keepOpen) this.scheduleDestroy(window)
      else this.destroyWindow(window)
    }
  }

  private async runFetch(
    url: string,
    settings: WebSearchSettings,
    signal: AbortSignal
  ): Promise<{ title: string; content: string; finalUrl: string }> {
    const window = this.createWindow()
    let keepOpen = false
    const deadline = Date.now() + settings.timeoutMs
    try {
      if (settings.visible) window.showInactive()
      await this.navigate(window, url, signal)
      if (signal.aborted) {
        throw new WebSearchError('timeout', 'The page did not load in time.')
      }
      const remaining = Math.max(EXTRACTION_MIN_MS, deadline - Date.now())
      const raw = await withTimeout(
        window.webContents.executeJavaScript(readableScript(), true),
        remaining,
        'The page did not finish loading.'
      )
      const page = normalizeReadable(raw)
      if (page.blocked) {
        throw new WebSearchError(
          'blocked',
          'The page asked for verification. Enable SHOW BROWSER WINDOW, finish it, then retry.'
        )
      }
      const content = page.text.trim()
      if (!content) throw new WebSearchError('empty', 'The page returned no readable text.')
      return { title: page.title, content, finalUrl: page.finalUrl || url }
    } catch (error) {
      keepOpen =
        settings.visible &&
        error instanceof WebSearchError &&
        error.code === 'blocked'
      throw error
    } finally {
      if (keepOpen) this.scheduleDestroy(window)
      else this.destroyWindow(window)
    }
  }

  private createWindow(): BrowserWindow {
    const window = new BrowserWindow({
      show: false,
      width: 1100,
      height: 840,
      title: 'Ditto Web Search',
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        partition: SEARCH_PARTITION,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        spellcheck: false,
        devTools: false
      }
    })
    const contents = window.webContents
    contents.setUserAgent(USER_AGENT)
    contents.setAudioMuted(true)
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    const searchSession = contents.session
    searchSession.setPermissionRequestHandler((_webContents, _permission, callback) =>
      callback(false)
    )
    searchSession.setPermissionCheckHandler(() => false)
    contents.on('will-attach-webview', (event) => event.preventDefault())
    contents.on('render-process-gone', () => this.destroyWindow(window))
    window.on('closed', () => this.windows.delete(window))
    this.positionWindow(window)
    this.windows.add(window)
    return window
  }

  private positionWindow(window: BrowserWindow): void {
    const owner = this.getOwnerWindow?.()
    if (!owner || owner.isDestroyed()) return
    try {
      const [x, y] = owner.getPosition()
      const [width] = owner.getSize()
      window.setPosition(x + Math.max(0, Math.round((width - 1100) / 2)), y + 80)
    } catch {
      // Best effort; the window still opens on the default display.
    }
  }

  private destroyWindow(window: BrowserWindow): void {
    this.windows.delete(window)
    if (!window.isDestroyed()) window.destroy()
  }

  private scheduleDestroy(window: BrowserWindow): void {
    const timer = setTimeout(() => this.destroyWindow(window), BLOCKED_WINDOW_TTL_MS)
    timer.unref?.()
  }

  private navigate(
    window: BrowserWindow,
    url: string,
    signal: AbortSignal,
    extraHeaders?: string
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new WebSearchError('timeout', 'The browser search timed out.'))
        return
      }
      const contents = window.webContents
      let settled = false
      const cleanup = (): void => {
        contents.removeListener('did-finish-load', onFinish)
        contents.removeListener('did-fail-load', onFail)
        signal.removeEventListener('abort', onAbort)
      }
      const finish = (error?: Error): void => {
        if (settled) return
        settled = true
        cleanup()
        if (error) reject(error)
        else resolve()
      }
      const onFinish = (): void => finish()
      const onFail = (
        _event: Electron.Event,
        code: number,
        description: string,
        validatedURL: string,
        isMainFrame: boolean
      ): void => {
        if (!isMainFrame || code === -3) return
        finish(
          new WebSearchError(
            'network',
            `Could not load ${validatedURL || url}: ${description || code}`
          )
        )
      }
      const onAbort = (): void => {
        try {
          contents.stop()
        } catch {
          // The window may already be gone.
        }
        finish(new WebSearchError('timeout', 'The browser search timed out.'))
      }
      contents.once('did-finish-load', onFinish)
      contents.on('did-fail-load', onFail)
      signal.addEventListener('abort', onAbort, { once: true })
      contents
        .loadURL(url, {
          userAgent: USER_AGENT,
          ...(extraHeaders ? { extraHeaders } : {})
        })
        .catch((error: unknown) => {
          const message =
            error instanceof Error ? error.message : 'Could not load the search page.'
          // A redirect makes the first navigation abort; the final page still
          // emits did-finish-load. Treating -3 as a failure caused most searches
          // to fall through to the remote provider.
          if (/ERR_ABORTED|\(-3\)/i.test(message)) return
          finish(new WebSearchError('network', message))
        })
    })
  }

  private async waitForResults(
    window: BrowserWindow,
    resultSelector: string,
    deadline: number,
    signal: AbortSignal
  ): Promise<void> {
    while (Date.now() < deadline && !signal.aborted) {
      const state = await this.probe(window, resultSelector)
      if (state !== '') return
      try {
        await delay(POLL_INTERVAL_MS, signal)
      } catch {
        return
      }
    }
  }

  private async probe(window: BrowserWindow, selector: string): Promise<string> {
    try {
      const value = await window.webContents.executeJavaScript(probeScript(selector), true)
      return typeof value === 'string' ? value : ''
    } catch {
      return ''
    }
  }

  private async extract(
    window: BrowserWindow,
    variant: EngineVariant,
    count: number,
    deadline: number
  ): Promise<ExtractResult> {
    const remaining = Math.max(EXTRACTION_MIN_MS, deadline - Date.now())
    const raw = await withTimeout(
      window.webContents.executeJavaScript(extractScript(variant, count), true),
      remaining,
      'The search page did not finish loading.'
    )
    return normalizeExtract(raw)
  }
}
