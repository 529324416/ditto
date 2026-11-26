import { ref } from 'vue'
import { TODO_BROWSE_MODES, isTodoBrowseMode, type TodoBrowseMode } from './model'

export { TODO_BROWSE_MODES, isTodoBrowseMode }
export type { TodoBrowseMode }

/**
 * The mode used to live under this machine-local key. It is now persisted in
 * the Workspace Tasks document; the key is only read once to seed a Workspace
 * that predates the move, and accepted when importing an older config file.
 */
const LEGACY_STORAGE_KEY = 'ditto:tasks:browse-mode'

export function readLegacyTodoBrowseMode(): TodoBrowseMode | null {
  try {
    const stored = localStorage.getItem(LEGACY_STORAGE_KEY)
    return isTodoBrowseMode(stored) ? stored : null
  } catch {
    return null
  }
}

/** Steps through the switch order with wrap-around; `step` is ±1 in practice. */
export function stepTodoBrowseMode(mode: TodoBrowseMode, step: number): TodoBrowseMode {
  const index = TODO_BROWSE_MODES.indexOf(mode)
  const length = TODO_BROWSE_MODES.length
  return TODO_BROWSE_MODES[(index + step + length) % length] ?? 'edit'
}

/**
 * The shared Tasks browse mode. Session state on its own: the Tasks store
 * hydrates it from the Workspace document and registers the debounced save.
 */
export const todoBrowseMode = ref<TodoBrowseMode>('edit')

let persistMode: (() => void) | null = null

/** Called once by the Tasks store; the mode never imports the store itself. */
export function registerTodoBrowseModePersister(persist: () => void): void {
  persistMode = persist
}

/** Hydration (app start, Workspace switch) applies the document value. */
export function hydrateTodoBrowseMode(value: unknown): void {
  todoBrowseMode.value = isTodoBrowseMode(value) ? value : 'edit'
}

export function useTodoBrowseMode(): {
  mode: typeof todoBrowseMode
  setMode: (next: TodoBrowseMode) => void
} {
  function setMode(next: TodoBrowseMode): void {
    if (!isTodoBrowseMode(next) || todoBrowseMode.value === next) return
    todoBrowseMode.value = next
    persistMode?.()
  }

  return { mode: todoBrowseMode, setMode }
}
