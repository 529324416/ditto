# Tasks persistence, filtering and creation

The Tasks state is one Workspace-scoped document plus a separate Worker output. This page covers the document schema, the migration chain, sanitize rules and the two flows that sit on top of the model: filtering and creation.

## The document

- document key `todos` via `window.ditto.documents`, scoped to the current Workspace (see [workspace data](../../desktop/workspace.md))
- schema version 34: `{ projects, collections, repositoryFolders, items, filter, lastBrowseMode, tagTemplates, lastTagTemplateId, trash, loops, versions }`
- items carry `projectId`; Tasks carry `softDone`, `aiPending`, `tagIds`, `link`, `dueStartDate`, `createdDate`, `completedDate`, `dateChangeCount`, `loopTemplateId` and `versionId`; Projects carry `collectionId`, `lastActivityAt`, `tagTemplateId`, `tagSingle`, `activity`, `repositoryFolderId`, `repositoryOrder` and `taskTemplate`; `repositoryFolders` carries the flat repository tree; `trash` carries soft-deleted subtree snapshots; `loops` carries recurring-task templates (`enabled`, `allowMulti`, `completedCount`); `versions` carries Project release series (`projectId`, `title`, `description`, `dueDate`)
- completed Tasks with a `loopTemplateId` are retired, never kept as DONE rows
- the schema 21–26 Task fields (`dependsOn`, `isMilestone`, `flowX` / `flowY`, `fixed`, `markCalendar`, `dateChangeCount`) are described in [data model](data-model.md)
- writes serialize the whole document to plain JSON before crossing IPC: nested Vue reactive proxies (such as `tagIds`) are not structured-cloneable, and an unnormalized payload makes the debounced save fail silently in the status bar
- mutations trigger a short debounced write; the UI stays optimistic
- filter mutations use the same debounced persist path as task changes, so closing the app preserves the current TODO view
- `lastBrowseMode` uses that same path: switching EDIT / KANBAN / STATS / GANTT / CALENDAR / VERSION / LOOP / FLOW writes the view into the document, so the next entry into Tasks on this Workspace restores it and the value travels with `.ditto`, Folder cloud and Git cloud
- a schema-29 workspace without the field is seeded once from the legacy machine-local `ditto:tasks:browse-mode` key; the key is no longer read or written afterwards
- switching Workspace flushes pending writes before the main process changes scope
- migration writes create a versioned backup in the Workspace `backups/` directory
- a machine-level high-water mark (`ditto:tasks:doc-guard:<workspaceId>` in the renderer profile) stores the last successfully loaded/saved Task count. If the document later reads as empty while the mark expects items, hydration throws and the store blocks every write until a backup is restored; this catches a downgrade save from an older build and prevents that empty file from being normalized and re-saved. The mark is best-effort and per machine profile

## Today brief (separate document)

- separate document `modules/todo-brief.json`, key `todo-brief`, schema 2. It is TODO-owned data, not part of `todos.json` and does not change schema 34
- a regenerable Worker output, intentionally outside the TODO migration chain: its own sanitizer validates timestamps, arrays, task refs, due dates and lengths, and a corrupt or schema-1 document falls back to empty output without ever affecting `todos.json`
- refresh settings and provider binding live in the app-level Worker config, not here
- Workspace export/import includes `todo-brief.json` because it lives under `modules/`; module import of `todos` does not touch it, and the next Worker fingerprint check regenerates a now-stale brief
- generation and presentation: [worker hub](../../workers/todo-ai-helper.md)

## Migrations

Per-version summary, newest first:

- v33 data receives `aiPending: false` on every Task and `filter.aiPending: null`
- v32 data receives `description: ''` on every version
- v31 data receives `versions: []` and `versionId: null` on every Task
- v30 data receives `allowMulti: false` on every template
- v29 data receives `lastBrowseMode: 'edit'`; the loader may then seed a legacy machine-local view before the migrated document is written
- v28 data receives the Project repository: `activity: 'active'`, `repositoryFolderId: null`, `repositoryOrder` from rail order, and `repositoryFolders: []`
- v27 data receives `softDone: false` on every Task
- v26 data receives the neutral `taskTemplate` on every Project
- v25 data receives `dateChangeCount: 0` on every Task
- v19 data receives `completedCount: 0` on every template and retires completed Tasks carrying a `loopTemplateId` into that counter
- v16 data receives `collections: []` and `collectionId: null` on every Project
- v15 data receives `filter.tags: []` / `filter.tagMatch: 'any'`
- v14 data receives `link: null` on every Task
- v13 data receives `trash: []`
- v12 data keeps every existing task tag (Projects and custom templates default to `MULTIPLE`) and gains `tagSingle: false` / `singleTag: false`
- v11 data receives `tagIds: []` on every Task
- v10 data receives an empty `tagTemplates` list, `lastTagTemplateId: builtin-dev` and binds every existing Project to the built-in development template
- v9 data retires the legacy `project-default`: an empty one is dropped, and one that still holds tasks is renamed to a fresh id so every task keeps its project
- v8 data loses `collection`; v7 data receives `dueStartDate: null`; v6 data receives `lastActivityAt` seeded from each Project's latest task `createdAt` / `completedAt`; v5 data receives the default document filter; v4 data receives derived calendar dates; v3 data (flat items without Projects) migrates into the legacy Project, which v9 → v10 then converts; v2 / v1 data follow the earlier chain first

Chain:

- v1 → v2 adds collection; v2 → v3 adds node type / parentId; v3 → v4 adds Projects; v4 → v5 adds Task date fields; v5 → v6 adds the document filter; v6 → v7 adds Project activity timestamps; v7 → v8 adds the optional Task expected start date; v8 → v9 drops collection; v9 → v10 removes the automatic default project; v10 → v11 adds tag templates; v11 → v12 adds Task tag ids; v12 → v13 adds the template reference default and per-project tag mode; v13 → v14 adds the empty task recycle bin; v14 → v15 adds the optional Task link; v15 → v16 adds the persisted tag filter (`tags: []`, `tagMatch: any`); v16 → v17 adds Project collections (`collections: []`, `collectionId: null`); v17 → v18 adds recurring templates (`loops: []`) and `loopTemplateId: null` on every Task; v18 → v19 adds `enabled: true` to every template; v19 → v20 adds `completedCount: 0` to every template and retires completed generated Tasks into that counter
- v20 → v27 adds the dependency, milestone, FLOW position, `fixed`, Calendar-mark, date-change counter and Project template fields; each step is recorded under [dependencies](dependencies.md#schema-additions), and v25 → v26 adds `dateChangeCount: 0` to every Task; v26 → v27 adds the neutral `taskTemplate` (no group, normal priority, no tags, no due offset) to every Project
- v27 → v28 adds `softDone: false` to every Task; v28 → v29 adds the repository folder list and the three Project repository fields
- v29 → v30 adds `lastBrowseMode: 'edit'`; a legacy localStorage value may be seeded before that write, and invalid stored values fall back to `edit` during sanitize
- v30 → v31 adds `allowMulti: false` to every LOOP template; existing templates keep the single-open-instance behaviour
- v31 → v32 adds the empty `versions` list and `versionId: null` on every Task; old Tasks read as "no version"
- v32 → v33 adds `description: ''` to every version
- v33 → v34 adds `aiPending: false` to every Task and `filter.aiPending: null`

## Sanitize on load

- 120 character project title, 2000 character description, 200 character node title, 4000 character notes
- keeps the stored project order, creates no project, and drops nodes whose project is missing
- repository folders are sanitized to unique ids, validated titles, existing parent ids and acyclic parent chains; a Project `repositoryFolderId` that does not resolve becomes `null`
- collections are sanitized to unique ids and case-insensitive unique titles (80 chars); a Project `collectionId` that does not resolve is cleared to `null`
- trash sanitize drops entries whose Project is gone, entries without their subtree root, duplicate entry ids, and snapshot nodes that collide with live ids; `pruneTodoTrash` applies the 30-day window on hydrate
- Task `link` is validated through `sanitizeExternalUrl`; a value that is not absolute http(s), contains credentials, or exceeds 2048 characters becomes `null`
- filter tag ids are deduplicated, capped and validated against the Workspace's known tags; `tagMatch` falls back to `any` for unknown values
- versions are sanitized to unique ids, a live Project and a 40-character title; duplicate titles inside one Project are dropped (first wins), descriptions are capped at 2000 characters, and a Task `versionId` that does not resolve to a version of its own Project becomes `null`
- `lastBrowseMode` must be one of the nine browse modes; an unknown or missing value falls back to `edit`
- custom tag templates are sanitized (80-character names, 60-character tag titles, hex colours, icon ids) and Project bindings to unknown templates are cleared; task `tagIds` are deduplicated and filtered against the Workspace's known tag ids (max 12 per task); template `singleTag` and project `tagSingle` are booleans that default to `false` when absent
- invalid parents, cross-project parents, non-group parents and cycles are repaired to root nodes on load
- a done Task always sanitizes `aiPending` to `false`; an unknown or missing filter value falls back to `null` (ALL)

## Filtering

- all filters operate inside the active Project
- string search across title and notes
- status: ALL / OPEN / DONE
- priority: ALL / HIGH / NORMAL / LOW
- AI pending: ALL / MARKED / UNMARKED (`filter.aiPending` is `boolean | null`); it is task-level, so groups are pruned when no descendant matches. The EDIT filter bar and Global Search both expose it; the CLI uses `--ai-pending true|false`
- tags: multi-select across all templates; `ANY` matches at least one selected tag and `ALL` requires every selected tag. The selected ids and match mode live in the persisted document filter (popover detail in [data model](data-model.md))
- group pruning and the finished-row toggle are described in [lists](lists.md)
- filter state lives at the document root as `filter: { status, priority, query, tags, tagMatch, aiPending }`
- the store is the single source of truth for filters; `useTodoView` exposes computed bindings and writes changes back through `updateFilter`
- the document filter is restored on app start and when switching Workspace
- the right-side `FILTER STATE` panel displays the current filters and a `REFRESH` button resets them
- selecting a Task or TaskGroup hides `FILTER STATE` and `LOCAL PROGRESS` so the right column stays focused on the editor
- the priority and AI pending filters use `TodoFilterSelect`, a theme-aware custom menu (no native white popup)
- selection clears when the selected node leaves the visible set or the active Project changes; the exception is a Task that was just completed while a filter hides it — the selection stays so the read-only completed card remains visible until the user picks something else

## Creation

- `NEW TASK` / `NEW NODE` opens a root modal for the active Project
- the modal can switch between `TASK` and `TASK GROUP`
- `ADD SUBTASK` opens the same modal with the selected group as parent
- the KANBAN column `+` and the Calendar `+` use the same modal with Project and TaskGroup editable, `taskOnly` and a prefilled due date (Calendar also sets `markCalendar`); LOOP runs create Tasks in the store without the modal
- Enter submits; Esc closes; title is required
- a new empty TaskGroup turns `SHOW FINISHED` on so it appears without touching the current filter; a new Task that a priority / text filter would hide clears the filter, and both kinds scroll themselves into view, so creation never looks like a failure
- archived Projects hide the creation actions and reject node mutations in the store

## Removed Task `collection` field

- schemas 2–8 stored a root-only `collection` string on nodes and filtered on it
- `Project` + `TaskGroup` already express the same grouping, so schema 9 drops the field from nodes and from the document filter; there is no replacement field
- the v8 → v9 migration deletes the key, and `sanitizeTodoFilter` / `sanitizeTodoNode` ignore it, so a hand-edited schema 8 document cannot reintroduce it
- schema 17's `collections` / `Project.collectionId` is a different, Project-level classification added much later; it is not the old Task `collection` field
