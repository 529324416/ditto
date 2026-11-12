/**
 * TODO undo routing.
 *
 * Every browse mode owns an independent stack (`edit`, `kanban`, `calendar`,
 * `loop`, `flow`, `gantt`, `stats`). Store mutations record one inverse command
 * into the stack of the mode that is active at that moment, so a FLOW drag can
 * never be undone from EDIT, and switching views keeps each sequence intact.
 */
import { onBeforeUnmount, watch } from 'vue'
import { UndoStack, isUndoApplying, undoStackFor, useUndoShortcut } from '@renderer/tools/undo'
import { TODO_BROWSE_MODES, useTodoBrowseMode, type TodoBrowseMode } from './browse-mode'

const STACK_LIMIT = 100
const STACK_PREFIX = 'todo:'

let activeView: TodoBrowseMode | null = null
let suppressed = 0

export function todoUndoStack(view: TodoBrowseMode): UndoStack {
  return undoStackFor(`${STACK_PREFIX}${view}`, STACK_LIMIT)
}

export function activeTodoUndoStack(): UndoStack | null {
  return activeView ? todoUndoStack(activeView) : null
}

/**
 * Skips recording for store-internal work (LOOP generation on a timer, import,
 * hydration). User actions that call other store actions should normally keep
 * recording enabled and let the inner action record exactly once.
 */
export function suspendTodoUndo<T>(run: () => T): T {
  suppressed += 1
  try {
    return run()
  } finally {
    suppressed -= 1
  }
}

export function recordTodoUndo(label: string, undo: () => void, redo: () => void): void {
  if (!activeView || suppressed > 0 || isUndoApplying()) return
  todoUndoStack(activeView).record({ label, undo, redo })
}

/** Drops every per-view sequence; used when the Workspace document is replaced. */
export function clearTodoUndo(): void {
  for (const view of TODO_BROWSE_MODES) todoUndoStack(view).clear()
}

/** Mounts the per-view stacks and the Ctrl/Cmd+Z binding for the Tasks page. */
export function useTodoUndo(): void {
  const { mode } = useTodoBrowseMode()

  watch(
    mode,
    (value) => {
      activeView = value
    },
    { immediate: true }
  )

  useUndoShortcut(() => activeTodoUndoStack())

  onBeforeUnmount(() => {
    activeView = null
  })
}
