/**
 * Per-note scroll memory shared by WYSIWYG and SOURCE.
 *
 * A single ratio (0..1) covers both modes: the document is the same, and a
 * ratio survives font / viewport / editor-layout differences better than a raw
 * scrollTop. The key includes the workspace id and note path.
 */
const STORAGE_PREFIX = 'ditto:notes:scroll:'

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function storageKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`
}

export function readNotesScroll(key: string): number | null {
  if (!key) return null
  try {
    const raw = storage()?.getItem(storageKey(key))
    if (!raw) return null
    const value = Number(raw)
    if (!Number.isFinite(value)) return null
    return Math.min(1, Math.max(0, value))
  } catch {
    return null
  }
}

export function writeNotesScroll(key: string, ratio: number): void {
  if (!key || !Number.isFinite(ratio)) return
  try {
    storage()?.setItem(storageKey(key), String(Math.min(1, Math.max(0, ratio))))
  } catch {
    // Scroll memory is best-effort; do not break the editor when storage is full.
  }
}

export function notesScrollRatio(element: HTMLElement | null): number | null {
  if (!element) return null
  const max = element.scrollHeight - element.clientHeight
  if (max <= 1) return null
  return Math.min(1, Math.max(0, element.scrollTop / max))
}

export function applyNotesScroll(element: HTMLElement | null, ratio: number | null): void {
  if (!element || ratio === null) return
  const max = element.scrollHeight - element.clientHeight
  if (max <= 0) return
  element.scrollTop = ratio * max
}
