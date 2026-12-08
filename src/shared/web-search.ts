/**
 * Web search contracts shared by the main process, preload and the Web Search
 * page.
 *
 * The AI tool layer calls a host-side search service; the service prefers a
 * dedicated hidden Electron window (local browser) and can fall back to the
 * DeepSeek Search / Fetch APIs. Configuration is a tool-layer object in
 * `<userData>/web-search.json` and is independent from AI Provider config.
 */

export const WEB_SEARCH_PROVIDERS = ['browser', 'deepseek'] as const
export type WebSearchProviderId = (typeof WEB_SEARCH_PROVIDERS)[number]

export const WEB_SEARCH_ENGINES = ['bing', 'google', 'duckduckgo', 'baidu'] as const
export type WebSearchEngine = (typeof WEB_SEARCH_ENGINES)[number]

export const WEB_SEARCH_QUERY_MAX_LENGTH = 300
export const WEB_SEARCH_MAX_RESULTS = 10
export const WEB_SEARCH_MIN_TIMEOUT_MS = 4_000
export const WEB_SEARCH_MAX_TIMEOUT_MS = 30_000
export const WEB_SEARCH_MAX_CACHE_MINUTES = 120
export const WEB_SEARCH_MIN_FETCH_CHARS = 2_000
export const WEB_SEARCH_MAX_FETCH_CHARS = 80_000
export const WEB_SEARCH_BASE_URL_MAX_LENGTH = 2_048
export const WEB_SEARCH_API_KEY_MAX_LENGTH = 4_096
export const WEB_SEARCH_PROXY_URL_MAX_LENGTH = 2_048
export const WEB_SEARCH_PROXY_BYPASS_MAX_LENGTH = 2_048
export const WEB_SEARCH_CONFIG_SCHEMA_VERSION = 1
export const WEB_SEARCH_DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com'
export const WEB_SEARCH_PROXY_MODES = ['system', 'direct', 'manual'] as const
export type WebSearchProxyMode = (typeof WEB_SEARCH_PROXY_MODES)[number]

export const WEB_SEARCH_PROVIDER_LABELS: Record<WebSearchProviderId, string> = {
  browser: 'LOCAL BROWSER',
  deepseek: 'DEEPSEEK API'
}

export const WEB_SEARCH_ENGINE_LABELS: Record<WebSearchEngine, string> = {
  bing: 'BING',
  google: 'GOOGLE',
  duckduckgo: 'DUCKDUCKGO',
  baidu: 'BAIDU'
}

export interface WebSearchSettings {
  enabled: boolean
  /** Ordered fallback chain; the first entry is the preferred provider. */
  providers: WebSearchProviderId[]
  engine: WebSearchEngine
  /** Show the hidden search window while it works (captcha / inspection). */
  visible: boolean
  maxResults: number
  timeoutMs: number
  /** 0 disables the in-memory result cache. */
  cacheTtlMinutes: number
  fetchMaxChars: number
}

export interface WebSearchResultItem {
  title: string
  url: string
  snippet: string
  /** DeepSeek returns a longer summary than the display snippet. */
  summary?: string
  siteName?: string
  publishedAt?: string
  score?: number
}

export interface WebSearchAttempt {
  provider: WebSearchProviderId
  error: string
}

export interface WebSearchOutcome {
  ok: boolean
  query: string
  provider: WebSearchProviderId | null
  engine: WebSearchEngine | null
  results: WebSearchResultItem[]
  attempts: WebSearchAttempt[]
  error: string
  cached: boolean
}

export interface WebFetchOutcome {
  ok: boolean
  url: string
  finalUrl: string
  title: string
  provider: WebSearchProviderId | null
  content: string
  truncated: boolean
  attempts: WebSearchAttempt[]
  error: string
}

export interface WebSearchDeepSeekConfig {
  baseUrl: string
  apiKey: string
}

export interface WebSearchProxyConfig {
  mode: WebSearchProxyMode
  /** Manual proxy URL; ignored for system / direct. */
  url: string
  /** Chromium proxy bypass rules; ignored for system / direct. */
  bypass: string
}

/**
 * Full machine-level web-search configuration.
 *
 * The DeepSeek Search credentials are an optional sub-object of the tool, not
 * part of any AI provider: future consumers such as the Hot news worker use the
 * same service without an AI session or chat key. The proxy is shared by the
 * local browser and the DeepSeek request path.
 */
export interface WebSearchConfig extends WebSearchSettings {
  schemaVersion: number
  deepseek: WebSearchDeepSeekConfig
  proxy: WebSearchProxyConfig
}

export const DEFAULT_WEB_SEARCH_SETTINGS: WebSearchSettings = {
  enabled: true,
  providers: ['browser', 'deepseek'],
  engine: 'bing',
  visible: false,
  maxResults: 6,
  timeoutMs: 12_000,
  cacheTtlMinutes: 10,
  fetchMaxChars: 20_000
}

export const DEFAULT_WEB_SEARCH_DEEPSEEK: WebSearchDeepSeekConfig = {
  baseUrl: WEB_SEARCH_DEFAULT_DEEPSEEK_BASE_URL,
  apiKey: ''
}

export const DEFAULT_WEB_SEARCH_PROXY: WebSearchProxyConfig = {
  mode: 'system',
  url: '',
  bypass: 'localhost,127.0.0.1'
}

export function createDefaultWebSearchConfig(): WebSearchConfig {
  return {
    schemaVersion: WEB_SEARCH_CONFIG_SCHEMA_VERSION,
    ...DEFAULT_WEB_SEARCH_SETTINGS,
    providers: [...DEFAULT_WEB_SEARCH_SETTINGS.providers],
    deepseek: { ...DEFAULT_WEB_SEARCH_DEEPSEEK },
    proxy: { ...DEFAULT_WEB_SEARCH_PROXY }
  }
}

export function isWebSearchProviderId(value: unknown): value is WebSearchProviderId {
  return (
    typeof value === 'string' &&
    (WEB_SEARCH_PROVIDERS as readonly string[]).includes(value)
  )
}

export function isWebSearchEngine(value: unknown): value is WebSearchEngine {
  return typeof value === 'string' && (WEB_SEARCH_ENGINES as readonly string[]).includes(value)
}

export function clampInteger(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function sanitizeWebSearchProviders(value: unknown): WebSearchProviderId[] {
  const source = Array.isArray(value) ? value : []
  const providers: WebSearchProviderId[] = []
  for (const entry of source) {
    if (isWebSearchProviderId(entry) && !providers.includes(entry)) providers.push(entry)
  }
  return providers.length > 0 ? providers : [...DEFAULT_WEB_SEARCH_SETTINGS.providers]
}

export function sanitizeWebSearchSettings(value: unknown): WebSearchSettings {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const defaults = DEFAULT_WEB_SEARCH_SETTINGS
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    providers: sanitizeWebSearchProviders(raw.providers),
    engine: isWebSearchEngine(raw.engine) ? raw.engine : defaults.engine,
    visible: typeof raw.visible === 'boolean' ? raw.visible : defaults.visible,
    maxResults: clampInteger(raw.maxResults, 1, WEB_SEARCH_MAX_RESULTS, defaults.maxResults),
    timeoutMs: clampInteger(
      raw.timeoutMs,
      WEB_SEARCH_MIN_TIMEOUT_MS,
      WEB_SEARCH_MAX_TIMEOUT_MS,
      defaults.timeoutMs
    ),
    cacheTtlMinutes: clampInteger(
      raw.cacheTtlMinutes,
      0,
      WEB_SEARCH_MAX_CACHE_MINUTES,
      defaults.cacheTtlMinutes
    ),
    fetchMaxChars: clampInteger(
      raw.fetchMaxChars,
      WEB_SEARCH_MIN_FETCH_CHARS,
      WEB_SEARCH_MAX_FETCH_CHARS,
      defaults.fetchMaxChars
    )
  }
}

function sanitizeWebSearchBaseUrl(value: unknown): string {
  if (typeof value !== 'string') return WEB_SEARCH_DEFAULT_DEEPSEEK_BASE_URL
  const trimmed = value.trim().slice(0, WEB_SEARCH_BASE_URL_MAX_LENGTH)
  if (!trimmed) return WEB_SEARCH_DEFAULT_DEEPSEEK_BASE_URL
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return WEB_SEARCH_DEFAULT_DEEPSEEK_BASE_URL
    }
    if (url.username || url.password) return WEB_SEARCH_DEFAULT_DEEPSEEK_BASE_URL
    return trimmed.replace(/\/+$/, '')
  } catch {
    // Keep an in-progress invalid value visible so the page can flag it.
    return trimmed
  }
}

export function isWebSearchProxyMode(value: unknown): value is WebSearchProxyMode {
  return (
    typeof value === 'string' &&
    (WEB_SEARCH_PROXY_MODES as readonly string[]).includes(value)
  )
}

/**
 * Converts a user-entered proxy URL to Chromium proxy rules.
 * Returns null for an empty / malformed / credential-bearing URL.
 */
export function webSearchProxyRules(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`)
  } catch {
    return null
  }
  if (!url.hostname || url.username || url.password) return null
  const scheme = url.protocol.replace(':', '').toLowerCase()
  if (!['http', 'https', 'socks', 'socks4', 'socks5'].includes(scheme)) return null
  const port =
    url.port ||
    (scheme === 'https' ? '443' : scheme.startsWith('socks') ? '1080' : '80')
  // Electron's proxyRules scheme key only accepts http/https/ftp/socks; SOCKS5
  // must be expressed as a proxy URL (`socks5://host:port`), not `socks5=...`.
  return `${scheme}://${url.hostname}:${port}`
}

export function sanitizeWebSearchConfig(value: unknown): WebSearchConfig {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const rawDeepSeek =
    raw.deepseek && typeof raw.deepseek === 'object' && !Array.isArray(raw.deepseek)
      ? (raw.deepseek as Record<string, unknown>)
      : {}
  const rawProxy =
    raw.proxy && typeof raw.proxy === 'object' && !Array.isArray(raw.proxy)
      ? (raw.proxy as Record<string, unknown>)
      : {}
  return {
    schemaVersion: WEB_SEARCH_CONFIG_SCHEMA_VERSION,
    ...sanitizeWebSearchSettings(raw),
    providers: sanitizeWebSearchProviders(raw.providers),
    deepseek: {
      baseUrl: sanitizeWebSearchBaseUrl(rawDeepSeek.baseUrl),
      apiKey:
        typeof rawDeepSeek.apiKey === 'string'
          ? rawDeepSeek.apiKey.trim().slice(0, WEB_SEARCH_API_KEY_MAX_LENGTH)
          : ''
    },
    proxy: {
      mode: isWebSearchProxyMode(rawProxy.mode) ? rawProxy.mode : 'system',
      url:
        typeof rawProxy.url === 'string'
          ? rawProxy.url.trim().slice(0, WEB_SEARCH_PROXY_URL_MAX_LENGTH)
          : '',
      bypass:
        typeof rawProxy.bypass === 'string'
          ? rawProxy.bypass.trim().slice(0, WEB_SEARCH_PROXY_BYPASS_MAX_LENGTH)
          : DEFAULT_WEB_SEARCH_PROXY.bypass
    }
  }
}

export function normalizeWebSearchQuery(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, WEB_SEARCH_QUERY_MAX_LENGTH)
}

export type WebSearchLocale = 'zh' | 'en'

const CJK_PATTERN = /[\u3400-\u9fff\uf900-\ufaff]/

/**
 * Search engines localize by IP; an English technical query must not silently
 * fall into the Chinese market. Query language, not the UI locale, decides.
 */
export function detectWebSearchLocale(query: string): WebSearchLocale {
  return CJK_PATTERN.test(query) ? 'zh' : 'en'
}

/**
 * Canonical key used only for duplicate suppression, never for display.
 * Fragments, query strings and GitHub Pages `/pr-preview/<branch>` segments are
 * dropped so a preview page and its stable page count as one result.
 */
export function canonicalWebSearchUrl(value: string): string | null {
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    url.hash = ''
    const pathname = url.pathname
      .replace(/\/pr-preview\/[^/]+/gi, '')
      .replace(/\/+$/, '')
    const hostname = url.hostname.toLowerCase().replace(/^www\./, '')
    return `${url.protocol}//${hostname}${pathname || '/'}`
  } catch {
    return null
  }
}

export function dedupeWebSearchResults(
  results: readonly WebSearchResultItem[]
): WebSearchResultItem[] {
  const seen = new Set<string>()
  const unique: WebSearchResultItem[] = []
  for (const result of results) {
    const key = canonicalWebSearchUrl(result.url) ?? result.url
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(result)
  }
  return unique
}

export interface WebSearchQueryOperators {
  /** `site:domain` operands, normalized to a bare hostname. */
  sites: string[]
  /** `-site:domain` operands. */
  excludedSites: string[]
  /** Quoted phrases, without the surrounding quotes. */
  phrases: string[]
}

function normalizeSiteOperand(value: string): string {
  let site = value.trim().replace(/^["']|["']$/g, '').toLowerCase()
  if (!site) return ''
  if (site.includes('://')) {
    try {
      site = new URL(site).hostname
    } catch {
      return ''
    }
  }
  return site
    .replace(/^\*\./, '')
    .replace(/^www\./, '')
    .replace(/:\d+$/, '')
    .replace(/\/.*$/, '')
}

/**
 * Pulls the operators that Ditto can validate itself. Quotes are kept so a
 * provider that ignored the phrase can be rejected instead of silently cached.
 */
export function parseWebSearchQueryOperators(query: string): WebSearchQueryOperators {
  const sites: string[] = []
  const excludedSites: string[] = []
  const phrases: string[] = []
  const sitePattern = /(^|\s)site:([^\s"]+)/gi
  const excludedPattern = /(^|\s)-site:([^\s"]+)/gi
  const phrasePattern = /"([^"]{1,200})"/g
  let match: RegExpExecArray | null
  while ((match = sitePattern.exec(query)) !== null) {
    const site = normalizeSiteOperand(match[2] ?? '')
    if (site && !sites.includes(site)) sites.push(site)
  }
  while ((match = excludedPattern.exec(query)) !== null) {
    const site = normalizeSiteOperand(match[2] ?? '')
    if (site && !excludedSites.includes(site)) excludedSites.push(site)
  }
  while ((match = phrasePattern.exec(query)) !== null) {
    const phrase = (match[1] ?? '').trim()
    if (phrase && !phrases.includes(phrase)) phrases.push(phrase)
  }
  return { sites, excludedSites, phrases }
}

export function filterWebSearchResultsByOperators(
  results: readonly WebSearchResultItem[],
  operators: WebSearchQueryOperators
): WebSearchResultItem[] {
  const { sites, excludedSites, phrases } = operators
  if (sites.length === 0 && excludedSites.length === 0 && phrases.length === 0) {
    return [...results]
  }
  const hostOf = (url: string): string => {
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
    } catch {
      return ''
    }
  }
  const matchesSite = (host: string, site: string): boolean =>
    host === site || host.endsWith(`.${site}`)
  return results.filter((result) => {
    const host = hostOf(result.url)
    if (!host) return false
    if (excludedSites.some((site) => matchesSite(host, site))) return false
    if (sites.length > 0 && !sites.some((site) => matchesSite(host, site))) return false
    if (phrases.length > 0) {
      const text = `${result.title} ${result.snippet} ${result.summary ?? ''}`.toLowerCase()
      if (!phrases.some((phrase) => text.includes(phrase.toLowerCase()))) return false
    }
    return true
  })
}

const LATIN_STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'what',
  'when',
  'where',
  'how',
  'why',
  'site',
  'www'
])

const CJK_STOP_WORDS = new Set([
  '最新',
  '什么',
  '怎么',
  '如何',
  '为什么',
  '目前',
  '现在'
])

export function collectWebSearchQueryTerms(query: string): string[] {
  const terms = new Set<string>()
  for (const term of query.match(/[a-z0-9][a-z0-9.+#-]*/gi) ?? []) {
    const normalized = term.toLowerCase()
    if (normalized.length >= 2 && !LATIN_STOP_WORDS.has(normalized)) {
      terms.add(normalized)
    }
  }
  for (const term of query.match(/[\u3400-\u9fff]{2,}/g) ?? []) {
    if (!CJK_STOP_WORDS.has(term)) terms.add(term)
  }
  return [...terms]
}

function resultSearchText(result: WebSearchResultItem): string {
  return `${result.title} ${result.snippet} ${result.summary ?? ''}`.toLowerCase()
}

const NON_LATIN_SCRIPT = /[\u3040-\u30ff\uac00-\ud7af\u3400-\u9fff]/

/**
 * Drop CJK / Kana / Hangul results for an English query. A positive `site:`
 * operator is exempt because the user may deliberately target a Chinese site.
 */
export function filterWebSearchResultsByQueryLanguage(
  results: readonly WebSearchResultItem[],
  query: string,
  hasSiteOperator = false
): WebSearchResultItem[] {
  if (hasSiteOperator || detectWebSearchLocale(query) !== 'en') return [...results]
  return results.filter(
    (result) => !NON_LATIN_SCRIPT.test(`${result.title} ${result.snippet}`)
  )
}

/**
 * Browser result pages are scraped, so a soft block / recommendation feed can
 * still carry the correct `q`. Reject results that clearly do not answer the
 * query, and let the service fall back to DeepSeek.
 */
export function isLowRelevanceBrowserResults(
  results: readonly WebSearchResultItem[],
  query: string
): boolean {
  if (results.length === 0) return false

  const version = query.match(/\b\d+(?:\.\d+){1,}\b/)
  if (version && !results.some((result) => resultSearchText(result).includes(version[0] ?? ''))) {
    return true
  }

  const wantsFacts = /人口|统计|日期|时间|发布|数量|排名|多少|开幕/.test(query)
  if (wantsFacts && !results.some((result) => /\d/.test(resultSearchText(result)))) {
    return true
  }

  if (results.length >= 3) {
    const roots = results.filter((result) => {
      try {
        const pathname = new URL(result.url).pathname
        return pathname === '/' || pathname === ''
      } catch {
        return false
      }
    }).length
    if (roots / results.length >= 0.8) return true
  }

  const terms = collectWebSearchQueryTerms(query)
  if (terms.length >= 3) {
    let best = 0
    for (const result of results) {
      const text = resultSearchText(result)
      const hits = terms.filter((term) => text.includes(term)).length
      best = Math.max(best, hits / terms.length)
    }
    if (best < 0.4) return true
  }

  return false
}

/**
 * Loopback / link-local / private addresses. `web_fetch` must never turn into a
 * local-network probe when the model supplies an arbitrary URL.
 */
export function isPrivateHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!host) return true
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return true
  }

  if (host === '::' || host === '::1') return true
  if (host.startsWith('::ffff:')) return isPrivateHostname(host.slice(7))
  if (host.includes(':')) {
    return (
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host === '::1'
    )
  }

  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map((part) => Number(part))
    if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true
    const [a = 0, b = 0] = parts
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 198 && (b === 18 || b === 19)) return true
    if (a >= 224) return true
  }

  return false
}

/** Parses a user/model supplied URL and rejects non-public fetch targets. */
export function parsePublicHttpUrl(value: unknown): URL | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw || raw.length > 8192) return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.username || url.password) return null
  if (!url.hostname) return null
  if (isPrivateHostname(url.hostname)) return null
  return url
}

export function webSearchProviderLabel(id: WebSearchProviderId): string {
  return WEB_SEARCH_PROVIDER_LABELS[id]
}

export function webSearchEngineLabel(id: WebSearchEngine): string {
  return WEB_SEARCH_ENGINE_LABELS[id]
}

/**
 * Plain search-page URL for a real browser view. The hidden scraper has its own
 * variant list; this helper only builds a URL a human would open.
 */
export function webSearchPageUrl(engine: WebSearchEngine, query: string): string {
  const q = query.trim()
  const locale = detectWebSearchLocale(q)
  if (engine === 'google') {
    return `https://www.google.com/search?${new URLSearchParams({
      q,
      hl: locale === 'zh' ? 'zh-CN' : 'en',
      gl: locale === 'zh' ? 'cn' : 'us'
    }).toString()}`
  }
  if (engine === 'duckduckgo') {
    return `https://duckduckgo.com/?${new URLSearchParams({ q }).toString()}`
  }
  if (engine === 'baidu') {
    return `https://www.baidu.com/s?${new URLSearchParams({ wd: q }).toString()}`
  }
  const host = locale === 'zh' ? 'https://cn.bing.com' : 'https://www.bing.com'
  return `${host}/search?${new URLSearchParams({
    q,
    setlang: locale === 'zh' ? 'zh-Hans' : 'en'
  }).toString()}`
}
