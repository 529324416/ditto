/**
 * External link validation shared by the main process and the renderer.
 *
 * A Task link is untrusted input: it can come from a hand-edited document or an
 * imported `.ditto` bundle. Only absolute http(s) URLs are accepted, and the
 * main process validates again before handing anything to `shell.openExternal`.
 */
export const EXTERNAL_URL_MAX_LENGTH = 2048

export function sanitizeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  if (!value || value.length > EXTERNAL_URL_MAX_LENGTH) return null

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  // User-info URLs are a classic phishing shape; ignore them entirely.
  if (url.username || url.password) return null
  return value
}

/**
 * Accepts what a person usually pastes (`zhihu.com/question/…`) and resolves it
 * to an absolute URL. Returns null when the result is still not http(s).
 */
export function normalizeExternalUrl(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) || /^(mailto|tel):/i.test(value)
  return sanitizeExternalUrl(hasScheme ? value : `https://${value}`)
}

/** Short, readable label for a row chip or a read-only card. */
export function externalUrlHost(raw: string): string {
  try {
    const host = new URL(raw).hostname.replace(/^www\./i, '')
    return host || raw
  } catch {
    return raw
  }
}
