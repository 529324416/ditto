export type GitProxyKind = 'http' | 'socks5'

export interface GitProxyInfo {
  url: string
  kind: GitProxyKind
  host: string
  port: number
  /** connect.exe flag: -H for HTTP CONNECT, -S for SOCKS5 */
  connectFlag: '-H' | '-S'
}

/**
 * Accepts the local proxy URL forms used by Clash / v2ray / other desktop
 * proxies. Proxy authentication is intentionally not supported yet: connect.exe
 * has no credential option and storing a proxy password would add another secret
 * to protect. A local unauthenticated proxy is the supported shape.
 */
export function parseGitProxy(input: unknown): GitProxyInfo | null {
  if (typeof input !== 'string') return null
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > 512) return null

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }

  if (url.username || url.password) return null
  if (url.pathname && url.pathname !== '/' && url.pathname !== '') return null
  if (url.search || url.hash) return null

  let kind: GitProxyKind
  if (url.protocol === 'http:' || url.protocol === 'https:') kind = 'http'
  else if (url.protocol === 'socks5:' || url.protocol === 'socks5h:') kind = 'socks5'
  else return null

  const host = url.hostname.trim()
  if (!host) return null
  const port = url.port
    ? Number.parseInt(url.port, 10)
    : url.protocol === 'https:'
      ? 443
      : kind === 'socks5'
        ? 1080
        : 80
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null

  return {
    url: `${url.protocol}//${host}${url.port ? `:${url.port}` : ''}`,
    kind,
    host,
    port,
    connectFlag: kind === 'socks5' ? '-S' : '-H'
  }
}

export function sanitizeGitProxyUrl(input: unknown): string | null {
  return parseGitProxy(input)?.url ?? null
}
