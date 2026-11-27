import {
  isPrivateHostname,
  type WebSearchResultItem,
  type WebSearchSettings
} from '../../../shared/web-search'
import { WebSearchError, delay } from './errors'
import { searchSession } from './proxy'

/** DeepSeek allows 5 QPS; keep a small gap between queued Search/Fetch calls. */
const MIN_REQUEST_INTERVAL_MS = 220

export interface DeepSeekCredentials {
  apiKey: string
  baseUrl: string
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function deepSeekToolUrl(baseUrl: string, tool: 'search' | 'fetch'): string {
  const base = (baseUrl || 'https://api.deepseek.com').trim().replace(/\/+$/, '')
  const root = /\/v1$/i.test(base) ? base : `${base}/v1`
  return `${root}/tools/${tool}`
}

function statusError(status: number, body: string): WebSearchError {
  const detail = body.replace(/\s+/g, ' ').trim().slice(0, 300)
  const suffix = detail ? ` ${detail}` : ''
  if (status === 401 || status === 403) {
    return new WebSearchError('config', `DeepSeek rejected the API key (${status}).${suffix}`)
  }
  if (status === 429) {
    return new WebSearchError('rate', `DeepSeek rate limit reached (429).${suffix}`)
  }
  if (status === 400 || status === 422) {
    return new WebSearchError('invalid', `DeepSeek rejected the request (${status}).${suffix}`)
  }
  return new WebSearchError('network', `DeepSeek returned HTTP ${status}.${suffix}`)
}

function normalizeResults(payload: unknown): WebSearchResultItem[] {
  const record = asRecord(payload)
  const data = asRecord(record.data)
  const source = Array.isArray(record.results)
    ? record.results
    : Array.isArray(data.results)
      ? data.results
      : Array.isArray(payload)
        ? payload
        : []
  const results: WebSearchResultItem[] = []
  const seen = new Set<string>()
  for (const entry of source) {
    const raw = asRecord(entry)
    const title = text(raw.title)
    const url = text(raw.url)
    if (!title || !url || seen.has(url)) continue
    if (!/^https?:\/\//i.test(url)) continue
    try {
      if (isPrivateHostname(new URL(url).hostname)) continue
    } catch {
      continue
    }
    seen.add(url)
    const item: WebSearchResultItem = {
      title: title.slice(0, 300),
      url: url.slice(0, 2048),
      snippet: text(raw.snippet).slice(0, 1000)
    }
    const summary = text(raw.summary)
    if (summary) item.summary = summary.slice(0, 4_000)
    const siteName = text(raw.site_name)
    if (siteName) item.siteName = siteName.slice(0, 200)
    const publishedAt = text(raw.date)
    if (publishedAt) item.publishedAt = publishedAt.slice(0, 64)
    if (typeof raw.rerank_score === 'number' && Number.isFinite(raw.rerank_score)) {
      item.score = raw.rerank_score
    }
    results.push(item)
  }
  return results
}

/**
 * DeepSeek Search / Fetch adapter.
 *
 * These are the standalone tool endpoints (`/v1/tools/search`,
 * `/v1/tools/fetch`), not the model-side `deepseek_web_search` tool: the model
 * would not call that inside a Ditto `web_search` tool, and it requires a
 * DeepSeek chat request. Credentials are independent from the AI provider.
 *
 * Requests use the shared `persist:ditto-search` session so the Web Search page
 * proxy applies to both DeepSeek and the hidden browser.
 */
export class DeepSeekSearchProvider {
  readonly id = 'deepseek' as const
  private queue: Promise<unknown> = Promise.resolve()
  private lastRequestAt = 0

  constructor(private readonly credentials: () => DeepSeekCredentials) {}

  search(
    query: string,
    count: number,
    _settings: WebSearchSettings,
    signal: AbortSignal
  ): Promise<WebSearchResultItem[]> {
    return this.enqueue(() => this.runSearch(query, count, signal))
  }

  fetch(
    url: string,
    _settings: WebSearchSettings,
    signal: AbortSignal
  ): Promise<{ title: string; content: string; finalUrl: string }> {
    return this.enqueue(() => this.runFetch(url, signal))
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
    signal: AbortSignal
  ): Promise<WebSearchResultItem[]> {
    const payload = await this.request('search', { query, count, need_content: false }, signal)
    const results = normalizeResults(payload)
    if (results.length === 0) {
      throw new WebSearchError('empty', 'DeepSeek returned no results.')
    }
    return results
  }

  private async runFetch(
    url: string,
    signal: AbortSignal
  ): Promise<{ title: string; content: string; finalUrl: string }> {
    const payload = await this.request('fetch', { url }, signal)
    const record = asRecord(payload)
    const content =
      text(record.content) || text(record.markdown) || (typeof payload === 'string' ? payload : '')
    if (!content) throw new WebSearchError('empty', 'DeepSeek returned no page content.')
    return {
      title: text(record.title),
      content,
      finalUrl: text(record.url) || url
    }
  }

  private async request(
    tool: 'search' | 'fetch',
    body: Record<string, unknown>,
    signal: AbortSignal
  ): Promise<unknown> {
    const { apiKey, baseUrl } = this.credentials()
    const key = apiKey.trim()
    if (!key) {
      throw new WebSearchError(
        'config',
        'The DeepSeek search key is not configured on the Web Search page.'
      )
    }
    const endpoint = deepSeekToolUrl(baseUrl, tool)
    await this.waitForSlot(signal)
    let response: Awaited<ReturnType<ReturnType<typeof searchSession>['fetch']>>
    try {
      response = await searchSession().fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(body),
        signal
      })
    } catch (error) {
      if (signal.aborted) {
        throw new WebSearchError('timeout', 'The DeepSeek request timed out.')
      }
      throw new WebSearchError(
        'network',
        error instanceof Error ? error.message : 'Could not reach DeepSeek.'
      )
    }
    const raw = await response.text().catch(() => '')
    if (!response.ok) throw statusError(response.status, raw)
    if (!raw) throw new WebSearchError('empty', 'DeepSeek returned an empty response.')
    try {
      return JSON.parse(raw) as unknown
    } catch {
      return raw
    }
  }

  private async waitForSlot(signal: AbortSignal): Promise<void> {
    const wait = this.lastRequestAt + MIN_REQUEST_INTERVAL_MS - Date.now()
    if (wait > 0) await delay(wait, signal)
    this.lastRequestAt = Date.now()
  }
}
