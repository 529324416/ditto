import type { GeneralToolbarAppSelection, GeneralToolbarRect } from '@shared/general-toolbar'

/**
 * Reports Ditto's own text selection to the General Toolbar.
 *
 * The system-wide hook also sees Ditto windows, but a DOM selection is exact —
 * no UIA round-trip, no clipboard fallback and correct multi-line rectangles —
 * so the main window and the panels report theirs and the native path skips
 * our own program.
 */
export function installGeneralToolbarSelection(): void {
  const bridge = window.ditto?.generalToolbar
  if (!bridge) return

  let reported = false
  let pending = 0

  const clear = (): void => {
    if (!reported) return
    reported = false
    bridge.select(null)
  }

  const read = (): { text: string; rect: GeneralToolbarRect } | null => {
    // Inputs and textareas keep their selection outside `window.getSelection`.
    const active = document.activeElement
    if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
      const start = active.selectionStart ?? 0
      const end = active.selectionEnd ?? 0
      if (end > start) {
        const text = active.value.slice(start, end).trim()
        if (text) {
          const box = active.getBoundingClientRect()
          return {
            text,
            rect: { left: box.left, top: box.top, right: box.right, bottom: box.bottom }
          }
        }
      }
    }
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
    const text = selection.toString().trim()
    if (!text) return null
    const range = selection.getRangeAt(0)
    const rects = range.getClientRects()
    const box = rects.length ? rects[rects.length - 1]! : range.getBoundingClientRect()
    if (!box || (!box.width && !box.height)) return null
    return { text, rect: { left: box.left, top: box.top, right: box.right, bottom: box.bottom } }
  }

  const report = (gesture: GeneralToolbarAppSelection['gesture']): void => {
    const found = read()
    if (!found) {
      clear()
      return
    }
    reported = true
    bridge.select({ text: found.text, rect: found.rect, gesture })
  }

  document.addEventListener(
    'mouseup',
    (event) => {
      const detail = event instanceof MouseEvent ? event.detail : 1
      window.setTimeout(() => report(detail >= 2 ? 'double' : 'click'), 0)
    },
    true
  )

  document.addEventListener(
    'keyup',
    (event) => {
      const shiftSelect = event.key === 'Shift' || event.shiftKey
      const selectAll = (event.key === 'a' || event.key === 'A') && (event.ctrlKey || event.metaKey)
      if (!shiftSelect && !selectAll) return
      window.setTimeout(() => report('click'), 0)
    },
    true
  )

  // A collapsed selection (click elsewhere, caret move) dismisses the bar.
  document.addEventListener(
    'selectionchange',
    () => {
      if (pending) window.clearTimeout(pending)
      pending = window.setTimeout(() => {
        pending = 0
        if (!read()) clear()
      }, 120)
    },
    true
  )
}
