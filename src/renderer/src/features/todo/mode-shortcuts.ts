import { onBeforeUnmount, onMounted } from 'vue'
import { stepTodoBrowseMode, useTodoBrowseMode } from './browse-mode'

/**
 * Targets where ← / → belong to the control or the text caret, not the Tasks
 * page. Composed IME input also owns the arrow keys.
 */
const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"], [role="textbox"]'

function ownsArrowKey(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest(EDITABLE_SELECTOR))
}

/**
 * Any open dialog or popup menu (modal, date picker, select, filter menu,
 * command palette) owns the arrow keys, so the page underneath never switches
 * while one is open.
 */
const OPEN_OVERLAY_SELECTOR =
  '[role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"]'

function hasOpenOverlay(): boolean {
  return Boolean(document.querySelector(OPEN_OVERLAY_SELECTOR))
}

/**
 * ← / → cycle the browse views in the same order as the mode switch. The
 * listener lives with the Tasks page, so it disappears on every other module.
 */
export function useTodoModeShortcuts(): void {
  const { mode, setMode } = useTodoBrowseMode()

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    if (event.defaultPrevented || event.isComposing) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (ownsArrowKey(event.target) || hasOpenOverlay()) return

    setMode(stepTodoBrowseMode(mode.value, event.key === 'ArrowRight' ? 1 : -1))
    event.preventDefault()
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
