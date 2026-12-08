import type { BrowserWindow } from 'electron'
import {
  WEB_SEARCH_MAX_RESULTS,
  WEB_SEARCH_PROVIDER_LABELS,
  dedupeWebSearchResults,
  filterWebSearchResultsByOperators,
  filterWebSearchResultsByQueryLanguage,
  isLowRelevanceBrowserResults,
  isWebSearchProviderId,
  normalizeWebSearchQuery,
  parsePublicHttpUrl,
  parseWebSearchQueryOperators,
  type WebFetchOutcome,
  type WebSearchAttempt,
  type WebSearchConfig,
  type WebSearchOutcome,
  type WebSearchProviderId,
  type WebSearchResultItem
} from '../../../shared/web-search'
import { BrowserSearchProvider } from './browser-provider'
import { DeepSeekSearchProvider } from './deepseek-provider'
import { WebSearchError, describeWebSearchError, delay } from './errors'
import { applyWebSearchProxy } from './proxy'

const MAX_CACHE_ENTRIES = 48
/** Bump when result semantics change, so a stale in-memory entry cannot win. */
const CACHE_VERSION = 3

interface CacheEntry {
  expiresAt: number
  outcome: WebSearchOutcome
}

export interface WebSearchServiceOptions {
  getConfig: () => WebSearchConfig
  /** Keeps the visible search window on the same display as the Ditto window. */
  getOwnerWindow?: () => BrowserWindow | null
}

export interface WebSearchRunOptions {
  /** Test hook for the Web Search page; normal tool calls use the configured chain. */
  provider?: WebSearchProviderId
  signal?: AbortSignal
  /**
   * Include DeepSeek's longer `summary` (600–800 chars each). Off by default:
   * snippets are enough for link discovery and `web_fetch` reads the page.
   */
  includeSummary?: boolean
}

export interface WebFetchRunOptions {
  signal?: AbortSignal
}

function combineSignals(
  signal: AbortSignal | undefined,
  timeoutMs: number
): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

function attemptSummary(attempts: readonly WebSearchAttempt[]): string {
  return attempts
    .map((attempt) => `${WEB_SEARCH_PROVIDER_LABELS[attempt.provider]}: ${attempt.error}`)
    .join(' · ')
}

function stripSummary(result: WebSearchResultItem): WebSearchResultItem {
  if (!result.summary) return result
  const { summary: _summary, ...rest } = result
  return rest
}

/**
 * Owns the configured search provider chain, the in-memory result cache and the
 * hidden browser provider. Registered once in the main process and shared by AI
 * Sessions, the MCP server and future tool-layer consumers such as Hot news.
 */
export class WebSearchService {
  private readonly browser: BrowserSearchProvider
  private readonly deepseek: DeepSeekSearchProvider
  private readonly getConfig: () => WebSearchConfig
  private readonly cache = new Map<string, CacheEntry>()
  private proxySignature = ''

  constructor(options: WebSearchServiceOptions) {
    this.getConfig = options.getConfig
    this.browser = new BrowserSearchProvider(options.getOwnerWindow)
    this.deepseek = new DeepSeekSearchProvider(() => this.getConfig().deepseek)
  }

  config(): WebSearchConfig {
    return this.getConfig()
  }

  /**
   * Applies the configured proxy to the shared search session. Other consumers
   * of `persist:ditto-search` (the General Toolbar search window) call this
   * before navigating so they do not silently fall back to the system proxy.
   */
  async syncProxy(): Promise<void> {
    await this.ensureProxy()
  }

  private async ensureProxy(): Promise<void> {
    const proxy = this.getConfig().proxy
    const signature = `${proxy.mode}\n${proxy.url}\n${proxy.bypass}`
    if (signature === this.proxySignature) return
    await applyWebSearchProxy(proxy)
    this.proxySignature = signature
  }

  async search(
    queryInput: unknown,
    options: WebSearchRunOptions = {}
  ): Promise<WebSearchOutcome> {
    const settings = this.getConfig()
    const query = normalizeWebSearchQuery(queryInput)
    if (!query) {
      return this.failure(query, 'A non-empty search query is required.', [])
    }
    if (!settings.enabled) {
      return this.failure(query, 'Web search is disabled on the Web Search page.', [])
    }
    try {
      await this.ensureProxy()
    } catch (error) {
      return this.failure(query, describeWebSearchError(error), [])
    }

    const requested = options.provider
      ? [options.provider]
      : settings.providers.filter(isWebSearchProviderId)
    let providers = requested.filter(isWebSearchProviderId)
    if (providers.length === 0) {
      return this.failure(query, 'No web search provider is enabled.', [])
    }

    const operators = parseWebSearchQueryOperators(query)
    const hasOperators =
      operators.sites.length > 0 ||
      operators.excludedSites.length > 0 ||
      operators.phrases.length > 0
    const wantsFacts = /人口|统计|日期|时间|发布|多少|开幕|数量|排名/.test(query)
    const includeSummary = options.includeSummary === true || wantsFacts
    // Scraped engines are unreliable for site: / quotes; the DeepSeek Search
    // API documents operator support. Factual queries are also better served by
    // DeepSeek's summaries than by homepage-level scraped links.
    if ((hasOperators || wantsFacts) && providers.includes('deepseek')) {
      providers = ['deepseek', ...providers.filter((id) => id !== 'deepseek')]
    }

    const fetchCount = Math.min(WEB_SEARCH_MAX_RESULTS, settings.maxResults + 3)
    const cacheKey = [
      `v${CACHE_VERSION}`,
      settings.engine,
      settings.maxResults,
      providers.join(','),
      includeSummary ? 'detail' : 'brief',
      query.toLowerCase()
    ].join('|')
    if (!options.provider) {
      const cached = this.readCache(cacheKey)
      if (cached) return { ...cached, cached: true }
    }

    const attempts: WebSearchAttempt[] = []
    for (const providerId of providers) {
      let lastError: unknown = null
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const attemptTimeout =
            attempt === 0 ? settings.timeoutMs : Math.min(settings.timeoutMs, 8_000)
          const signal = combineSignals(options.signal, attemptTimeout)
          const rawResults =
            providerId === 'browser'
              ? await this.browser.search(query, fetchCount, settings, signal)
              : await this.deepseek.search(query, fetchCount, settings, signal)
          if (
            providerId === 'browser' &&
            !hasOperators &&
            isLowRelevanceBrowserResults(rawResults, query)
          ) {
            throw new WebSearchError(
              'empty',
              'The local engine returned results that do not match the query intent.'
            )
          }
          const filtered = filterWebSearchResultsByOperators(rawResults, operators)
          if (rawResults.length > 0 && filtered.length === 0) {
            throw new WebSearchError(
              'empty',
              'The provider did not honor the query operators.'
            )
          }
          const languageFiltered = filterWebSearchResultsByQueryLanguage(
            filtered,
            query,
            operators.sites.length > 0
          )
          if (rawResults.length > 0 && languageFiltered.length === 0) {
            throw new WebSearchError(
              'empty',
              'The provider returned no results in the query language.'
            )
          }
          const deduped = dedupeWebSearchResults(languageFiltered).slice(
            0,
            settings.maxResults
          )
          const results = includeSummary ? deduped : deduped.map(stripSummary)
          const outcome: WebSearchOutcome = {
            ok: true,
            query,
            provider: providerId,
            engine: providerId === 'browser' ? settings.engine : null,
            results,
            attempts,
            error: '',
            cached: false
          }
          if (!options.provider) {
            this.writeCache(cacheKey, outcome, settings.cacheTtlMinutes)
          }
          return outcome
        } catch (error) {
          lastError = error
          // ERR_ABORTED and other network failures are often a redirect or a
          // one-off load failure; retry the same provider once (with a shorter
          // timeout) before falling back. Blocked / empty results are not
          // transient.
          const retry =
            attempt === 0 &&
            !options.signal?.aborted &&
            error instanceof WebSearchError &&
            (error.code === 'network' || error.code === 'timeout')
          if (!retry) break
          await delay(250).catch(() => undefined)
        }
      }
      attempts.push({ provider: providerId, error: describeWebSearchError(lastError) })
    }

    return {
      ok: false,
      query,
      provider: null,
      engine: null,
      results: [],
      attempts,
      error: attemptSummary(attempts) || 'Every web search provider failed.',
      cached: false
    }
  }

  async fetch(urlInput: unknown, options: WebFetchRunOptions = {}): Promise<WebFetchOutcome> {
    const settings = this.getConfig()
    const parsed = parsePublicHttpUrl(urlInput)
    const requested = typeof urlInput === 'string' ? urlInput.trim().slice(0, 2048) : ''
    if (!parsed) {
      return this.fetchFailure(
        requested,
        'Only public http(s) URLs without credentials can be fetched.',
        []
      )
    }
    if (!settings.enabled) {
      return this.fetchFailure(
        parsed.href,
        'Web search is disabled on the Web Search page.',
        []
      )
    }
    try {
      await this.ensureProxy()
    } catch (error) {
      return this.fetchFailure(parsed.href, describeWebSearchError(error), [])
    }

    const providers = settings.providers.filter(isWebSearchProviderId)
    if (providers.length === 0) {
      return this.fetchFailure(parsed.href, 'No web fetch provider is enabled.', [])
    }

    const attempts: WebSearchAttempt[] = []
    for (const providerId of providers) {
      try {
        const signal = combineSignals(options.signal, settings.timeoutMs)
        const page =
          providerId === 'browser'
            ? await this.browser.fetch(parsed.href, settings, signal)
            : await this.deepseek.fetch(parsed.href, settings, signal)
        const truncated = page.content.length > settings.fetchMaxChars
        return {
          ok: true,
          url: parsed.href,
          finalUrl: page.finalUrl || parsed.href,
          title: page.title,
          provider: providerId,
          content: truncated ? page.content.slice(0, settings.fetchMaxChars) : page.content,
          truncated,
          attempts,
          error: ''
        }
      } catch (error) {
        attempts.push({ provider: providerId, error: describeWebSearchError(error) })
      }
    }

    return this.fetchFailure(
      parsed.href,
      attemptSummary(attempts) || 'Every web fetch provider failed.',
      attempts
    )
  }

  dispose(): void {
    this.browser.dispose()
    this.cache.clear()
  }

  private failure(
    query: string,
    error: string,
    attempts: WebSearchAttempt[]
  ): WebSearchOutcome {
    return {
      ok: false,
      query,
      provider: null,
      engine: null,
      results: [],
      attempts,
      error,
      cached: false
    }
  }

  private fetchFailure(
    url: string,
    error: string,
    attempts: WebSearchAttempt[]
  ): WebFetchOutcome {
    return {
      ok: false,
      url,
      finalUrl: '',
      title: '',
      provider: null,
      content: '',
      truncated: false,
      attempts,
      error
    }
  }

  private readCache(key: string): WebSearchOutcome | null {
    const entry = this.cache.get(key)
    if (!entry) return null
    if (entry.expiresAt <= Date.now()) {
      this.cache.delete(key)
      return null
    }
    return entry.outcome
  }

  private writeCache(key: string, outcome: WebSearchOutcome, ttlMinutes: number): void {
    if (ttlMinutes <= 0) return
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value
      if (oldest) this.cache.delete(oldest)
    }
    this.cache.set(key, {
      expiresAt: Date.now() + ttlMinutes * 60_000,
      outcome
    })
  }
}

export type { WebSearchResultItem }
