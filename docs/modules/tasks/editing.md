# Task editing

Editing is the widest Tasks surface: an inline property panel, a full settings modal, batch operations and a global search entry. All writes go through `useTodoView` and the store.

## Project task template

- `TodoProjectModal.vue` shows a `TASK TEMPLATE` panel beside the Project fields on wide windows; below 900px it stacks under a divider and the form scrolls normally
- the same modal owns the Project's `VERSIONS` block (edit mode only): existing codes can be renamed, given a due date, a release-notes description or deleted inline, and a new code is added with an optional due date. Version rules live in [versions](versions.md)
- the template presets default TaskGroup, priority, tags and a relative due offset; title, notes, link, dependencies and all other fields stay task-specific
- `TodoTaskModal` prefills those values for the selected Project, with caller intent (Calendar / KANBAN due date, a parent group) taking precedence; the full list and precedence rules are in [project task template](task-template.md)

## Compact property panel

- the panel has no explicit Save button and keeps only title, priority, due date, tags and dependencies
- notes and link render as read-only summaries under the title: notes clamp to three lines, the link is a host chip that opens the browser, and both sections disappear when empty
- a milestone Task shows a star `MILESTONE` badge under the title; the badge is absent otherwise, and the completed read-only card renders it when true. The flag itself lives in the [data model](data-model.md)
- an AI-pending open Task shows an `AI PENDING` chip with an ON/OFF state under the title; clicking it toggles `aiPending` immediately
- `DETAILS` opens `TodoTaskSettingsModal.vue`

## Full settings modal

- CONTENT: title, milestone toggle, calendar reminder, AI pending toggle, notes, link, TaskGroup, VERSION (the Project's release series, `NO VERSION` allowed)
- SCHEDULE: priority, expected start, expected end
- RELATIONS: tags, dependencies
- METADATA: Project, TaskGroup path, created / completed dates
- both surfaces autosave. Title saves on Enter or blur; notes on Ctrl/Cmd+Enter or blur; link on Enter or blur; priority and dates on change. Closing the settings modal commits pending text fields and calls `reloadDraft()`, so the compact title / priority / dates never show stale values
- an empty title is rejected, the stored title is kept and the draft reverts; an invalid link is rejected, the draft reverts and the modal shows an error
- `EXPECTED START` is edited in the settings modal; empty means "use created date" in the Gantt
- task expected start / due date use the themed `TodoDatePicker.vue`. Its popover is teleported to `body` and positioned `fixed`, because the side column and the settings modal body can both scroll and an absolutely positioned popover would be clipped

## Completed and archived Tasks

- there is no CREATED / COMPLETED board and no bottom COMPLETE button. Completion uses the row checkbox; reopening a completed Task uses the read-only card's `REOPEN TO EDIT`
- a completed Task renders a read-only detail card instead of the edit form; the card shows title, notes, priority, Project and all four dates, plus its prerequisites
- editing a completed Task requires `REOPEN TO EDIT`; `updateNode` also rejects patches while the Task is done, so the rule cannot be bypassed by the UI
- completed TaskGroups are not covered by this rule; they remain editable and continue to derive completion from descendants
- archived Projects keep the panel read-only and expose only the restore action
- the right column is a bounded scroll area (`min-height: 0` + `overflow-y: auto`). It can no longer push the whole Tasks page taller, so the page does not gain a second scrollbar next to the task list; the main list keeps its own internal scroll

## Task list rows

- an EDIT row renders at most two lines: the title line carries the priority tag and the due date on the right, the second line is the notes preview
- an open Task has a small play/pause control next to delete. Play marks it **IN PROGRESS** (`softDone`): the row gets a subtle accent tint and an `IN PROGRESS` badge, but the Task stays open. Pause clears the mark. Task Settings → SCHEDULE exposes the same `IN PROGRESS` ON/OFF control. Completed Tasks are always cleared and read-only
- an open Task also has a small `Sparkles` quick toggle at the start of its title line for `aiPending`; clicking it marks/unmarks the Task for the external AI work queue. An `AI PENDING` badge appears while it is true. It uses the same accent-on-active language as the other Task flags, and is hidden for completed Tasks
- in-progress Tasks are omitted from the TODO AI Helper snapshot; they remain in EDIT / KANBAN / focus lists so the user can keep working on them
- rows without notes stay single-line; group rows use the same shape with the `GROUP` tag and the leaf-task count in place of the priority tag
- priority and due keep their right-aligned column so the eye can scan dates without reading the whole row; the list does not stack title / notes / meta as three separate lines
- a linked Task shows a compact host chip after its title, ahead of the priority column; the chip is the only one-click action in the list besides completion and selection
- double-clicking an editable Task row opens the same full TASK SETTINGS modal as `DETAILS`. Groups, completed Tasks and archived Projects are excluded, and clicks on the row's own controls (complete, in-progress, delete, link chip) do not trigger it

## External links

- the Task row renders `TodoLinkChip.vue` after the title when `link` is set. The chip shows the hostname without `www.` and keeps the full URL in `title`; clicking it opens the system browser without selecting the row (`@click.stop`)
- full edit and clear live in the `TASK SETTINGS` modal, not in the compact panel
- `TodoTaskModal.vue` also exposes an optional `LINK` input for new Tasks; it normalizes the pasted value, validates on submit and keeps the modal open with an error when the value is invalid
- the renderer calls `window.ditto.shell.openExternal`, a typed preload bridge; the main process validates the URL again before `shell.openExternal`
- the existing `setWindowOpenHandler` also uses the same sanitizer, so any future `target=_blank` link goes through one rule set
- links are plain data: Gantt, Calendar, stats, Kanban and Focus ignore them, and deleting a Task keeps its link in the trash snapshot
- validation / normalization lives in `src/shared/links.ts`; the sanitizer contract is documented in [external links](../../tools/external-links.md)

## Batch selection and operations

Batch editing is schema-free; it never changes the stored document shape.

- selection state lives in `useTodoView`: `selectedIds` (first id is the single editor's primary Task) plus a `selectionAnchorId`. Group rows stay single-selection and keep their expand / collapse click behaviour
- plain click selects one Task; `Ctrl` / `Cmd` adds or removes; `Shift` selects the contiguous visible Task range between the anchor and the target, regardless of direction. The range includes DONE Tasks because they are still Tasks; the batch panel only appears with two or more selected Tasks
- the side panel switches to `TodoBatchPanel.vue` when more than one Task is selected, so the normal `DETAILS` button is absent by construction. It edits:
  - `PRIORITY` and `DUE`: common values or `MIXED`, applied to every selected OPEN Task
  - `TAGS`: starts from the common tag intersection and applies an add / remove delta, so tags that are not shared are preserved; SINGLE Projects stay single-tag through `setTaskTags`
  - `DEPENDENCIES`: add one prerequisite to all selected OPEN Tasks, remove a common prerequisite from all, or clear all dependencies. Every write goes through `setTaskDependencies`, so project / cycle / 50-link validation still applies; partial failures raise a global Notice
  - DONE Tasks can be selected and deleted but their properties remain read-only; an all-DONE selection shows a read-only note
- `store.removeTasks(ids)` moves the whole selection to the recycle bin as one undoable operation, grouped by Project, with dependency references cleaned up. A multi-Task entry uses the existing `clear-completed` / `BATCH` trash kind
- selection shrinks when filters hide rows; a single selected DONE Task hidden by an OPEN filter keeps the old read-only-card behaviour. Project switches clear the selection

## Global search

Global search is schema-free; it never writes the document.

- the trigger is `views/todo/TodoGlobalSearch.vue`, mounted immediately right of `TodoModeSwitch` in the Business / Sci-Fi Tasks page; Hangar and Retro-Futurism reuse the Business page. The modal closes with `Escape`, the overlay, or the close button. It is rendered through `Teleport` and uses the `todo-gsearch__*` class prefix so it cannot collide with the existing EDIT filter input (`.todo-search`)
- `features/todo/search.ts` owns the pure filter:
  - `scope: 'all'` includes archived Projects; `scope: 'open'` excludes them
  - `query` is a case-insensitive title contains-match; notes are not indexed
  - `status` (`all` / `open` / `done`), `priority` (`all` / `high` / `normal` / `low`), `aiPending` and `tags` / `tagMatch` (`any` / `all`) combine with AND
  - only Tasks are indexed; TaskGroups never appear as results
  - results carry the project, archived flag, flattened TaskGroup path and resolved tags, sorted open-first, non-archived-first, then priority, due date and title
- filters are session state; search never writes `todos.json` and does not change the document schema
- the right pane is a read-only summary (status, priority, Project / group, dates, tags, notes, link, direct prerequisites). `FOCUS TASK` emits the task id; the page handler calls `focusTask(id)` and switches to EDIT
- `focusTask` expands collapsed TaskGroups before selecting, switches the rail into the archived view for archived Projects, and calls `resetView()` only when the target would be hidden by the persisted EDIT filter. A DONE task under an OPEN filter (or an OPEN task under DONE) therefore lands on an ALL view; a compatible filter is preserved

## Where to go next

- Stored fields and the tag system: [data model](data-model.md)
- Schema, sanitize and filtering: [persistence](persistence.md)
- Moving, trash and group rows: [lists](lists.md)
