import { ref } from 'vue'

export const TODO_BROWSE_MODES = [
  'edit',
  'stats',
  'gantt',
  'calendar',
  'kanban',
  'loop',
  'flow'
] as const
export type TodoBrowseMode = (typeof TODO_BROWSE_MODES)[number]

const STORAGE_KEY = 'ditto:tasks:browse-mode'

function isBrowseMode(value: unknown): value is TodoBrowseMode {
  return typeof value === 'string' && (TODO_BROWSE_MODES as readonly string[]).includes(value)
}

function readStoredMode(): TodoBrowseMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return isBrowseMode(stored) ? stored : 'edit'
  } catch {
    return 'edit'
  }
}

const mode = ref<TodoBrowseMode>(readStoredMode())

export function useTodoBrowseMode(): {
  mode: typeof mode
  setMode: (next: TodoBrowseMode) => void
} {
  function setMode(next: TodoBrowseMode): void {
    if (!isBrowseMode(next)) return
    mode.value = next
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // A browser preview may not persist; the current session still works.
    }
  }

  return { mode, setMode }
}
