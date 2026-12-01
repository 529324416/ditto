# Tasks undo

Tasks uses the shared [undo tool](../../tools/undo.md) with one stack per browse
mode. The stack routing is deliberately view-scoped: a FLOW drag can never be
undone from EDIT or KANBAN, and switching views keeps each sequence intact.

## Routing

- keys: `todo:edit`, `todo:kanban`, `todo:calendar`, `todo:version`, `todo:loop`,
  `todo:flow`, `todo:gantt`, `todo:stats`
- `features/todo/undo.ts` sets the active view from `browse-mode.ts`; every store
  mutation records into the stack that was active at that moment
- commands only run while that view is mounted on the Tasks page; the shortcut
  is not registered from other modules
- STACK limit is 100 commands per view; a Workspace reload clears every Tasks
  stack (`clearTodoUndo()`)
- `Ctrl/Cmd+Z` undoes the active view; `Ctrl/Cmd+Shift+Z` / `Ctrl+Y` redoes.
  The binding ignores focused inputs, textareas, selects, contenteditable,
  CodeMirror and ProseMirror, so typing keeps the native editor history
- background work (LOOP timer generation, hydration, import / merge) runs with
  recording suspended and never appears as an undo step

## Recorded commands

The store records an inverse command after a successful user mutation:

- `updateNode`: task fields (title, notes, priority, link, tags, `dueStartDate`,
  `dueDate`, `versionId`, milestone, Calendar flag, plus `updatedAt` /
  `dateChangeCount`) and TaskGroup title / notes
- `clearTaskVersion`: removing a Task from a version (VERSION detail drawer);
  works for completed Tasks because version membership is planning metadata
- `setTaskTags`, `setTaskDependencies`
- `setTaskFlowPosition` (one command per completed FLOW node drag),
  `setTaskFixed`
- `moveNode` (group / root moves; restores list order, parent and dependency
  edges)
- `createNode`: undo removes the new node without sending it to Trash; redo
  reinserts the creation snapshot
- `removeNode`, `removeTasks`, `clearCompletedTasks`: undo restores the Trash
  snapshot through the existing restore path; redo deletes the restored nodes
  again (the existing Undo toast and Ctrl+Z share the same restore contract)
- `toggleTask`: normal complete / reopen, including reopened dependents and the
  `todo-health` completion deltas
- `createLoop`, `updateLoop`, `deleteLoop`: template fields plus any Task the
  action generated; undo of a delete reinserts the template without regenerating

## Not undoable

- Project, Collection and tag-template create / edit / delete / archive
- version create / rename / due-date move / description / delete
  (`createVersion` / `updateVersion` / `deleteVersion`); assigning a Task to a
  version still goes through `updateNode`, so that step is undoable from the
  VERSION stack
- permanent Trash deletion and `empty trash` (the UI already warns that these
  cannot be undone)
- Workspace import, merge, cloud pull and the initial hydration
- LOOP daily generation on the clock
- completing a LOOP-generated instance (it retires the Task and increments the
  template counter; Ctrl+Z intentionally leaves that retirement alone)

## Notes on cross-view use

The stacks are independent by design, so an older EDIT command still points at
the Task ids it captured even after the user has changed the same Task in
another view. The command applies to the stored snapshot of its own fields; it
does not reload or merge unrelated later edits. This is the same trade-off as
any per-surface history and keeps a FLOW drag from undoing an EDIT rename.
