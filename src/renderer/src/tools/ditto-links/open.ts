/**
 * Opening a Ditto Link from any Ditto surface.
 *
 * The main window owns module routing, so it resolves the link in place. A
 * panel (`panel.html`) runs the same renderer code but must not navigate the
 * main window from its own router, so it forwards the address to the main
 * process bridge instead.
 */

import { openDittoLink } from './registry'

export function isPanelWindow(): boolean {
  if (typeof window === 'undefined') return false
  if (/panel\.html$/i.test(window.location.pathname)) return true
  return new URLSearchParams(window.location.search).has('panel')
}

/**
 * Jumps to a link from the current window. Returns false when the address is
 * invalid, the target module has no provider, or the target no longer exists.
 */
export async function openDittoLinkEverywhere(href: string): Promise<boolean> {
  if (!isPanelWindow()) return openDittoLink(href)
  const bridge = window.ditto?.links
  if (!bridge) return false
  return bridge.open(href)
}
