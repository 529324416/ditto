import { session, type ProxyConfig, type Session } from 'electron'
import {
  webSearchProxyRules,
  type WebSearchProxyConfig
} from '../../../shared/web-search'
import { WebSearchError } from './errors'

/** Shared by the hidden browser and the DeepSeek request path. */
export const SEARCH_PARTITION = 'persist:ditto-search'

export function searchSession(): Session {
  return session.fromPartition(SEARCH_PARTITION)
}

export function toElectronProxyConfig(proxy: WebSearchProxyConfig): ProxyConfig {
  if (proxy.mode === 'direct') return { mode: 'direct' }
  if (proxy.mode === 'system') return { mode: 'system' }
  const rules = webSearchProxyRules(proxy.url)
  if (!rules) {
    throw new WebSearchError(
      'config',
      'The manual web-search proxy URL is empty or invalid.'
    )
  }
  return {
    mode: 'fixed_servers',
    proxyRules: rules,
    ...(proxy.bypass ? { proxyBypassRules: proxy.bypass } : {})
  }
}

export async function applyWebSearchProxy(
  proxy: WebSearchProxyConfig
): Promise<void> {
  try {
    await searchSession().setProxy(toElectronProxyConfig(proxy))
  } catch (error) {
    if (error instanceof WebSearchError) throw error
    throw new WebSearchError(
      'config',
      `Could not apply the web-search proxy: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}
