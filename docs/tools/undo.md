# Undo tool

Undo is a tool-layer primitive, not a feature module concern. It owns bounded
command stacks and the keyboard contract; each feature decides which state it
records and which surface owns the stack.

## Contract

- `src/renderer/src/tools/undo.ts`
- `UndoCommand` is `{ label, undo, redo }`: the feature captures the inverse of
  the mutation it just performed, not a full document snapshot unless the
  feature already worked that way
- `UndoStack(limit = 100)` keeps `canUndo`, `canRedo`, `depth`, `redoDepth` and
  `labels` as Vue computeds; `record()` drops the forward history, `undo()` /
  `redo()` execute the matching callback, `clear()` resets both lists
- `undoStackFor(key)` is the process-wide registry keyed by a stable surface
  name (`todo:flow`, `todo:edit`, …); `clearAllUndoStacks()` clears every
  registered stack
- `isUndoApplying()` is true while a callback executes, so feature stores do not
  record the commands that an undo / redo itself performs
- `undoShortcutAction(event)` maps `Ctrl/Cmd+Z` to undo and
  `Ctrl/Cmd+Shift+Z` / `Ctrl+Y` to redo
- `isEditableTarget(target)` protects inputs, textareas, selects,
  `contenteditable`, CodeMirror and ProseMirror; text editors keep their own
  native history
- `useUndoShortcut(() => stack, { enabled })` binds the window listener for the
  lifetime of the calling component and removes it on unmount

## Ownership rules

- One stack per user-facing surface, never one global document history: two
  surfaces cannot undo each other's commands
- The surface also owns clearing: a document switch (Notes canvas file) or a
  module teardown decides when history is no longer meaningful
- A module that already has its own editor history (Tiptap, CodeMirror) keeps
  it. The shared stack covers document-level commands, not keystrokes inside an
  editor
- Background work (timers, import, hydration) must not add commands; features
  suspend recording around it

## Current consumers

- **Notes canvas**: one 200-step document stack; every `commit()` records the
  serialized before / after document and the toolbar / `Ctrl+Z` / `Ctrl+Shift+Z`
  / `Ctrl+Y` drive the same `UndoStack`. Text editing inside a card or the
  Markdown editor still uses the editor's own undo.
- **Tasks**: one stack per browse mode; routing and the recorded command list
  are in [tasks undo](../modules/tasks/undo.md).
