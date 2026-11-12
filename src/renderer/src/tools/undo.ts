/**
 * App-level undo/redo primitives.
 *
 * A feature owns one stack per surface (for example TODO keeps one stack per
 * browse mode) and registers the inverse of each command at the moment it
 * mutates state. The stack itself knows nothing about feature data, so Notes,
 * Tasks and future modules share the same bounded history contract.
 */
import { computed, onBeforeUnmount, ref, type ComputedRef } from 'vue'

export interface UndoCommand {
  /** Human-readable label; used by toolbars / tests, never persisted. */
  label: string
  undo: () => void
  redo: () => void
}

export const DEFAULT_UNDO_LIMIT = 100

let applyingDepth = 0

/** True while a stack is executing an undo / redo callback. */
export function isUndoApplying(): boolean {
  return applyingDepth > 0
}

export class UndoStack {
  private readonly undoEntries: UndoCommand[] = []
  private readonly redoEntries: UndoCommand[] = []
  private readonly revision = ref(0)
  readonly canUndo: ComputedRef<boolean>
  readonly canRedo: ComputedRef<boolean>
  readonly depth: ComputedRef<number>
  readonly redoDepth: ComputedRef<number>
  readonly labels: ComputedRef<string[]>

  constructor(private readonly limit = DEFAULT_UNDO_LIMIT) {
    this.canUndo = computed(() => {
      this.revision.value
      return this.undoEntries.length > 0
    })
    this.canRedo = computed(() => {
      this.revision.value
      return this.redoEntries.length > 0
    })
    this.depth = computed(() => {
      this.revision.value
      return this.undoEntries.length
    })
    this.redoDepth = computed(() => {
      this.revision.value
      return this.redoEntries.length
    })
    this.labels = computed(() => {
      this.revision.value
      return this.undoEntries.map((command) => command.label)
    })
  }

  /** Adds one completed command and drops any forward history. */
  record(command: UndoCommand): void {
    this.undoEntries.push(command)
    if (this.undoEntries.length > this.limit) {
      this.undoEntries.splice(0, this.undoEntries.length - this.limit)
    }
    this.redoEntries.length = 0
    this.revision.value += 1
  }

  undo(): boolean {
    const command = this.undoEntries.pop()
    if (!command) return false
    applyingDepth += 1
    try {
      command.undo()
    } finally {
      applyingDepth -= 1
    }
    this.redoEntries.push(command)
    this.revision.value += 1
    return true
  }

  redo(): boolean {
    const command = this.redoEntries.pop()
    if (!command) return false
    applyingDepth += 1
    try {
      command.redo()
    } finally {
      applyingDepth -= 1
    }
    this.undoEntries.push(command)
    this.revision.value += 1
    return true
  }

  clear(): void {
    if (this.undoEntries.length === 0 && this.redoEntries.length === 0) return
    this.undoEntries.length = 0
    this.redoEntries.length = 0
    this.revision.value += 1
  }
}

const stacks = new Map<string, UndoStack>()

/** One stack per stable surface key (module + view). */
export function undoStackFor(key: string, limit = DEFAULT_UNDO_LIMIT): UndoStack {
  let stack = stacks.get(key)
  if (!stack) {
    stack = new UndoStack(limit)
    stacks.set(key, stack)
  }
  return stack
}

export function clearAllUndoStacks(): void {
  for (const stack of stacks.values()) stack.clear()
}

export type UndoShortcutAction = 'undo' | 'redo'

/** Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z or Ctrl+Y. Null when the event is unrelated. */
export function undoShortcutAction(event: KeyboardEvent): UndoShortcutAction | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null
  const key = event.key.toLowerCase()
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (key === 'y' && !event.shiftKey) return 'redo'
  return null
}

/** Text editors keep their own native history; never steal their shortcuts. */
export function isEditableTarget(target: EventTarget | null): boolean {
  const element = target instanceof HTMLElement ? target : null
  if (!element) return false
  const tag = element.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (element.isContentEditable) return true
  return Boolean(element.closest('.cm-editor, .ProseMirror, [contenteditable="true"]'))
}

/**
 * Binds the window-level undo shortcut to one stack. `enabled` lets a surface
 * pause the binding while a modal or a drag owns the interaction.
 */
export function useUndoShortcut(
  getStack: () => UndoStack | null,
  options: { enabled?: () => boolean } = {}
): void {
  if (typeof window === 'undefined') return

  const onKeyDown = (event: KeyboardEvent): void => {
    if (options.enabled && !options.enabled()) return
    const action = undoShortcutAction(event)
    if (!action || isEditableTarget(event.target)) return
    const stack = getStack()
    if (!stack) return
    const applied = action === 'undo' ? stack.undo() : stack.redo()
    if (applied) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  window.addEventListener('keydown', onKeyDown)
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown))
}
