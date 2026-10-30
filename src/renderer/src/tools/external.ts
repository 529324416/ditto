import { sanitizeExternalUrl } from '@shared/links'

/**
 * Opens an external http(s) URL through the typed preload bridge. Returning
 * false means the value was rejected locally; the main process validates again.
 */
export async function openExternalUrl(raw: string): Promise<boolean> {
  const url = sanitizeExternalUrl(raw)
  if (!url) return false
  if (!window.ditto?.shell) return false
  try {
    return await window.ditto.shell.openExternal(url)
  } catch {
    return false
  }
}
