# Task lists and grouping

The list is where a Project is actually worked: rows can be reordered and nested, deletions are recoverable, and group rows are structure only. This page covers list interaction; the row layout itself is in [editing](editing.md).

## Moving and ordering

- rows are HTML5 draggable
- dropping on the upper / lower edge of a row orders before / after it within that row's parent
- dropping on the middle band of a Group moves the node inside that Group
- the root drop zone detaches a node back to root; it is an absolutely positioned overlay that only appears while a nested node is dragged, so starting a drag never shrinks or reflows the list
- dragging near the list's top or bottom edge scrolls it (`onListDragOver`), which is what makes a long list reorderable in one gesture; Chromium's own auto-scroll stops working once the pointer leaves the scroll container, so the list handles it explicitly
- `moveNode` changes only `parentId` plus the flat sibling position; the subtree follows automatically
- `canMoveNode` rejects self / descendant targets, so a Group can never be moved into its own subtree
- only Groups can be parents; the moved node follows its new branch
- dropping into a collapsed Group expands that Group
- dragging a Task or TaskGroup onto another active Project in the rail calls `moveNodeToProject`
- the moved node becomes a root of the target Project and its whole subtree receives the target `projectId`
- source / target Project `updatedAt` values are refreshed; archived Projects reject the move

## Task recycle bin

- deleting a Task or TaskGroup snapshots the whole subtree (flat nodes with their original ids and parent links) into `todos.json.trash`; nothing is dropped immediately
- the delete also sets an ephemeral `lastUndo` state. `TodoUndoToast.vue` renders it as a fixed `UNDO` toast for nine seconds; the toast is never persisted and auto-dismisses without touching the trash
- `CLEAR COMPLETED` becomes one `clear-completed` trash entry containing every removed completed Task, so the batch is restored together
- `TodoTrashModal.vue` lists trash entries across the Workspace, shows the current Project title, the node / batch kind, node count and deletion time, and offers `RESTORE`, `DELETE` (two-step confirmation) and `EMPTY TRASH` (two-step confirmation)
- restore reinserts the snapshot after validating the parent: a parent inside the snapshot or a live Group in the same Project is kept, otherwise the node becomes a root. Live ids win, so a hand-edited duplicate id is skipped rather than overwriting an active node
- entries older than 30 days are pruned on hydrate and the pruned document is saved back; the list is also capped at 200 entries, dropping the oldest
- deleting a Project purges its trash entries: their Project no longer exists, so they could never be restored
- merge keeps the current Workspace's trash and never imports another Workspace's deleted snapshots; Replace imports the incoming document as-is
- the trash is left out of every derived view: stats, heatmap, Kanban, Focus, Gantt and Calendar all read `items` only

## TaskGroup behaviour

- any TaskGroup can contain Tasks and other TaskGroups; nesting is unbounded
- clicking a group row selects it and toggles expansion; the chevron toggles without changing selection
- a group property panel exposes `ADD SUBTASK`, which opens the shared modal with `parentId`
- the shared modal also exposes a `TASK GROUP` picker; `buildTodoGroupOptions` flattens one Project's tree into `A/A1/A1a` paths, keeps sibling insertion order and treats cross-project / orphan parent links as roots so the picker never loses a group
- group rows carry no folder icon: they use a stronger accent tint across the whole row, an accent-tinted title and the `GROUP` badge right after the title; the chevron still collapses them
- groups are structure only: they have no independent completion state or completion checkbox
- a group whose leaf Tasks are all completed shows a solid accent dot with a check next to its task count (`groupComplete`); empty groups show no marker, and the row stays visible either way
- groups have no priority or due date; editing is limited to title and notes
- deleting a group cascades to all descendants; the whole subtree is snapshotted into the recycle bin
- the `TASK GROUP` selector in `TASK SETTINGS` moves a Task through `moveNode`; see [data model](data-model.md)

## Group visibility and SHOW FINISHED

- TaskGroups are not pruned by task status, but empty groups and groups whose leaf Tasks are all done are hidden by default (`features/todo/group-visibility.ts`)
- `SHOW FINISHED` / `HIDE FINISHED` in the toolbar toggles them back in; the state is session-only
- the DONE filter and the completed-day view explicitly ask for completed work, so fully completed groups stay visible there; empty groups still require the toggle in every view
- task-level filters (priority, tags, text search) still prune a group when neither the group title nor a descendant matches
- a group whose leaf Tasks are all done keeps its row and shows the solid check marker when visible
- changing a filter expands every Group once (`expandAllGroups`), so matches are visible immediately; after that a Group can still be collapsed manually while the filter stays active
- creating an empty TaskGroup turns `SHOW FINISHED` on, so creation never looks like a failure — see [creation](persistence.md)

## Project rail

The rail itself — Project selection, the Collection filter, card reordering, archive / restore and cascade delete — is documented in [data model](data-model.md). This page covers node-level list interaction only.

## Where to go next

- Row layout, links and batch actions: [editing](editing.md)
- Stored fields, tag system and the rail: [data model](data-model.md)
- Filtering, creation and schema: [persistence](persistence.md)
- Recurring templates and completion history: [recurring tasks](loop.md), [health](health.md)
