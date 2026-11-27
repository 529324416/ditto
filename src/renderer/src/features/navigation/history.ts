/**
 * Navigation history for the in-app jump stack.
 *
 * Ditto has no browser history: module switches, Tasks Project / view changes
 * and Notes document changes are all renderer state. This module records those
 * locations so `back` / `forward` can replay them.
 *
 * The core is pure and tested on plain Node; `stores/navigation.ts` wires it to
 * the router and the module stores.
 */

import type { TodoBrowseMode } from '@renderer/features/todo/model'

export type NavigationLocation =
  | { type: 'route'; path: string }
  | { type: 'tasks'; projectId: string | null; mode: TodoBrowseMode }
  | { type: 'notes'; path: string }

export interface NavigationEntry {
  /** Stable identity of the location; consecutive duplicates are ignored. */
  key: string
  label: string
  location: NavigationLocation
  at: number
}

export interface NavigationHistory {
  entries: NavigationEntry[]
  index: number
}

export const NAVIGATION_HISTORY_MAX = 100

export function createNavigationHistory(): NavigationHistory {
  return { entries: [], index: -1 }
}

export function navigationLocationKey(location: NavigationLocation): string {
  if (location.type === 'tasks') {
    return `tasks:${location.projectId ?? '-'}:${location.mode}`
  }
  if (location.type === 'notes') return `notes:${location.path}`
  return `route:${location.path}`
}

export function currentNavigationEntry(history: NavigationHistory): NavigationEntry | null {
  return history.entries[history.index] ?? null
}

export function canNavigateBack(history: NavigationHistory): boolean {
  return history.index > 0
}

export function canNavigateForward(history: NavigationHistory): boolean {
  return history.index >= 0 && history.index < history.entries.length - 1
}

/**
 * Records a location. A repeat of the current entry is a no-op (so a re-render
 * does not flood the stack); navigating after going back drops the forward
 * entries, like a browser.
 */
export function recordNavigation(
  history: NavigationHistory,
  location: NavigationLocation,
  label: string,
  at: number = Date.now()
): NavigationEntry | null {
  const key = navigationLocationKey(location)
  const current = currentNavigationEntry(history)
  if (current && current.key === key) return null

  if (history.index < history.entries.length - 1) {
    history.entries.splice(history.index + 1)
  }

  history.entries.push({ key, label, location, at })
  if (history.entries.length > NAVIGATION_HISTORY_MAX) {
    history.entries.splice(0, history.entries.length - NAVIGATION_HISTORY_MAX)
  }
  history.index = history.entries.length - 1
  return currentNavigationEntry(history)
}

export function stepBack(history: NavigationHistory): NavigationEntry | null {
  if (!canNavigateBack(history)) return null
  history.index -= 1
  return currentNavigationEntry(history)
}

export function stepForward(history: NavigationHistory): NavigationEntry | null {
  if (!canNavigateForward(history)) return null
  history.index += 1
  return currentNavigationEntry(history)
}
