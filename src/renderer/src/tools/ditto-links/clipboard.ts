/**
 * Clipboard writes shared by `COPY` actions.
 *
 * Prefers Electron's clipboard through the preload bridge: Chromium's async
 * Clipboard API is subject to its permission model, and `navigator.clipboard`
 * can reject even with a focused window, which made `COPY LINK` fail. The
 * renderer API stays as a fallback for any surface without the bridge.
 */

import { formatDittoLink, type DittoLinkTarget } from '@shared/ditto-link'
import { notify } from '@renderer/stores/notices'

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false
  const bridge = window.ditto?.clipboard
  if (bridge) {
    try {
      if (await bridge.writeText(text)) return true
    } catch {
      // Fall through to the browser API.
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** Writes the canonical Ditto Link as plain text and reports the result. */
export async function copyDittoLink(target: DittoLinkTarget): Promise<boolean> {
  const href = formatDittoLink(target)
  if (!href) return false
  const copied = await copyTextToClipboard(href)
  notify(
    copied
      ? { level: 'success', title: 'DITTO LINK COPIED', message: href, source: 'DITTO LINK' }
      : {
          level: 'error',
          title: 'COPY FAILED',
          message: 'The clipboard is unavailable.',
          source: 'DITTO LINK'
        }
  )
  return copied
}
