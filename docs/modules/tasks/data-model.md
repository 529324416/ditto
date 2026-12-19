# Tasks data model

The Tasks document is a Workspace-scoped set of Project trees: `Project → TaskBase → Task | TaskGroup`, plus collection labels, tag templates, the recycle bin and recurring templates. This page describes the stored data; writes, migrations and sanitize live in [persistence](persistence.md).

## Containers

- outer unit: `TodoProject` with `id`, `title`, `description`, `collectionId`, `tagTemplateId`, `tagSingle`, `taskTemplate`, `activity`, `repositoryFolderId`, `repositoryOrder`, `archivedAt`, `lastActivityAt`, timestamps
- `taskTemplate` (introduced in schema 27; current document schema 34) presets the common attributes of new Tasks: default TaskGroup, priority, tags and a relative due offset. Allowed fields, precedence and exclusions are in [project task template](task-template.md); the template never rewrites existing Tasks
- `TodoCollection` is a flat, user-created Project label: `{ id, title }`; the document stores `collections` in display order and each Project has an optional `collectionId`
- a Collection is a classification, not a container: no tasks, no nesting, no completion state and no independent archive state
- Projects are user-owned: there is no built-in or protected Project, and the stored array order is the rail order. The repository tree is a separate hierarchy: `repositoryFolders` is a flat list of `{ id, title, parentId, order, timestamps }`, and each Project carries `repositoryFolderId` / `repositoryOrder`. See [repository](repository.md)
- Project state is derived: `archivedAt` wins (archived), otherwise `activity` (`active` / `idle`). Only active Projects enter the left Project rail; idle and archived Projects live in the repository
- a Workspace may legitimately have zero Projects; nodes always require an existing Project and are dropped otherwise
- `TodoTagTemplate` groups `TodoTag` items (`id`, `title`, `iconId`, `color`) and carries `singleTag`; built-in templates live in code, custom templates persist in the document
- the document carries `tagTemplates` (custom templates only) and `lastTagTemplateId`, the default for the next new Project
- the document carries `trash`: a bounded list of soft-deleted subtree snapshots (schema 14), and `loops`: recurring-task templates (schema 18) — see [lists](lists.md) and [recurring tasks](loop.md)
- the document carries `versions`: Project release series (schema 32; `description` added in schema 33) — see [versions](versions.md)
- a `TodoTrashEntry` stores `id`, `projectId`, the `projectTitle` at deletion time, `kind` (`node` / `clear-completed`), `title`, the deleted subtree `rootId`, `deletedAt` and a flat `nodes` snapshot with the original ids and parent links

## Node tree

- conceptual hierarchy: `Project → TaskBase → Task | TaskGroup`, implemented as a discriminated union, not serialized classes
- every node: `id`, `projectId`, `type`, `title`, `notes`, `parentId`, `createdAt`, `updatedAt`
- `Task` adds `status`, `softDone`, `aiPending`, `priority`, `tagIds`, `dueStartDate`, `dueDate`, `createdDate`, `completedDate`, `completedAt`, `loopTemplateId` and `versionId`
- nodes stay in one flat list; `parentId` points at a parent TaskGroup (or `null` for a project root), and the renderer builds `childrenByParent` and group progress maps from that list
- the current Project scopes the visible roots, stats and task mutations

### Tag references

- `tagIds` references tag items from the Workspace's templates; sanitize drops ids that are not defined
- tag ids are resolved at render time (title / icon / colour live in the template), so editing a template updates every Task that carries one of its tags without a data migration

### Calendar dates

- `dueStartDate`, `dueDate`, `createdDate` and `completedDate` are calendar dates in `YYYY-MM-DD`; `completedAt` remains an ISO timestamp for activity metrics
- calendar dates are validated by round-tripping through `Date`, so impossible values such as `2026-02-31` are rejected and sanitize to `null` instead of silently rolling into the next month
- `createdDate` is assigned when the Task is created; completing writes `completedDate`, reopening clears both `completedDate` and `completedAt`
- `dueStartDate` is optional and edited manually; Gantt falls back to `createdDate` when absent
- `dueDate` is optional; Gantt falls back to `completedDate` when absent and excludes open Tasks with neither end date

### Task-only flags

- `softDone` (schema 28) marks an open Task as **in progress**. It is a soft completion: the Task stays open for lists, filters and completion, but TODO AI Helper omits it from its snapshot. Completing or reopening clears the flag; done Tasks are always `softDone: false`
- `aiPending` is a Task-only boolean (schema 34, default `false`) used as an external AI work queue. Only open Tasks can carry it; completion clears it, done Tasks sanitize to `false`, and reopening does not restore it. TaskGroups never carry it. It is editable from the EDIT row quick toggle, the compact TASK DETAIL chip, TASK SETTINGS and the VERSION detail drawer, and can be filtered as `AI PENDING` or through the CLI `--ai-pending` filter
- `link` is an optional absolute http(s) URL; it is Task-only and renders as a host chip in the row — presentation in [editing](editing.md)
- `dependsOn` is a bounded list of same-project prerequisite Task ids (schema 21); TaskGroups never carry it — rules in [dependencies](dependencies.md)
- `isMilestone` is a boolean Task flag (schema 22); TaskGroups never carry it. It has no completion semantics: the compact property panel renders a star `MILESTONE` badge only when it is true, and the full task settings modal toggles it. The star comes from the icon pool (`AppIcon id="star"`)
- `markCalendar` is a Task-only boolean (schema 25, default `false`). It has no completion or dependency semantics; `TASK SETTINGS` toggles it, and the Calendar uses `dueDate ?? dueStartDate` to show a tinted cell with up to three marked titles. A marked Task cannot change its date by dragging in KANBAN: the card returns to its column and a notice explains the lock. TaskGroups never carry it
- `dateChangeCount` is a Task-only non-negative integer (schema 26, default `0`). `updateNode` increments it once whenever a patch actually changes `dueStartDate` or `dueDate` (both changing together still counts once); creation, reopen and completion do not touch it. Project health uses the Project average as the `dateChurn` dimension — see [health](health.md)
- `flowX` / `flowY` are optional FLOW canvas coordinates (schema 23). `null` means the view auto-lays the node out from dependency depth; dragging a node writes both values without touching `updatedAt` or project activity. TaskGroups never carry positions
- `fixed` is a Task-only FLOW lock (schema 24, default `false`). Fixed nodes can still be selected and edited, but `startNodeDrag` refuses to move them. The flag is only exposed in the FLOW inspector; it never changes completion, dependencies or Project health
- dependency presentation: `TodoDependencySummary.vue` (property-panel entry), `TodoDependencyModal.vue` (manager), `TodoDependencyPicker.vue` (shared checklist in the manager and NEW TASK modal)

### Versions

- a `TodoVersion` belongs to one Project: `{ id, projectId, title, description, dueDate, createdAt, updatedAt }`; `title` is the user-facing code (for example `0.1.1`), `description` is the release notes shown on the roadmap, and `dueDate` is optional
- `title` is unique inside its Project (case-insensitive, trimmed); versions are stored in the document's `versions` array in creation order
- a Task points at a version through `versionId: string | null`; `null` is the default and means "no version planning", so documents written before schema 32 stay valid
- stale or cross-project references sanitize to `null`; moving a Task to another Project and deleting its version both clear `versionId`
- `completeDate` is derived, not stored: a version is complete only when every Task carrying it is done, and its completion date is the latest `completedDate` among them — pure helpers live in `features/todo/version.ts`; editing rules are in [versions](versions.md)

### TaskGroup

- `TaskGroup` adds no task fields; it is a container and derives progress from leaf tasks
- `TASK SETTINGS` exposes an editable `TASK GROUP` selector for Tasks; applying it calls `moveNode` so the group / project / cycle guards are reused. The selector is Task-only; TaskGroup rows do not open this editor and keep their structural expand / collapse behaviour

## Project collections and lifecycle

- the vertical Project rail selects, creates, edits, deletes, archives and restores Projects
- the rail header has a session-only Collection filter: `ALL COLLECTIONS` plus one entry per Collection with a count. `ALL` includes unfiled Projects; filtering affects only the rail list
- the Project editor selects a Collection, can create one inline, and opens `TodoCollectionModal` for rename / delete. New Projects default to the active Collection filter
- deleting a Collection clears `collectionId` on its Projects (they become unfiled) and the rail filter falls back to `ALL`; the Projects themselves are never deleted
- Project cards are draggable: dropping one before / after another reorders the rail and persists the order in `todos.json`
- Project name and description are edited through `TodoProjectModal`; deletion asks for confirmation
- a Project with at least one open `softDone` Task gets the rail's **pushing forward** treatment: an accent-tinted card background plus an `IN PROGRESS n` tag; the marker is derived from the Tasks and is not stored on the Project
- archive moves a Project out of the active list into the archived view; its tasks become read-only
- restore clears `archivedAt`, selects the Project again and re-enables task mutations
- deleting a Project cascades to its nodes; every Project can be deleted, including the last one
- with no active Project the rail keeps the archived toggle and the main panel asks for a Project; creating one activates it
- dashboard / ticker metrics count only non-archived Projects
- merge reuses an existing Collection with the same title (case-insensitive); otherwise the incoming Collection gets a fresh id and imported Projects are rebound to it

## Tag system (schema 11–16)

- built-in templates live in `features/todo/tag-templates.ts` with stable ids: `builtin-dev` ("程序开发": 新增/修复/移除/优化/调整), `builtin-writing`, `builtin-design`, `builtin-meeting`, `builtin-personal`, `builtin-qa`; every tag pairs an icon-pool id with a palette colour
- custom templates live in `todos.json.tagTemplates`; a Project binds one through `project.tagTemplateId`, and `lastTagTemplateId` is preselected for the next new Project
- the tag item is a flat tuple (`title`, `iconId`, `color`); icons are references only, so replacing an icon in the pool updates every tag that uses it
- sanitize validates template / name / tag ids, colours (hex), titles and icon ids, drops empty titles and duplicate ids, and refuses to store a built-in id as a custom template
- deleting a custom template falls back every bound Project to the built-in template and clears the "last used" pointer when it referenced the deleted one; switching templates keeps existing task tags
- tag mode: `singleTag` on a template is only a reference default for new Projects; the Project's `tagSingle` is the final rule. Creating a Project inherits the template value, and the Project modal can override it (`SINGLE` / `MULTIPLE`)
- `SINGLE` Projects render the same pickers, but choosing another tag replaces the current one and clicking the active tag clears it; saving a Project as `SINGLE` trims existing Tasks to their first tag, so the invariant holds for old data
- row chips render before the Task title as 19px chips with 9px labels and cap at three with a `+n` overflow marker; the detail panel and completed card show the full set

### Tag editing and filtering

- the Project modal owns the `TAG TEMPLATE` selector and the `TAG MODE` toggle
- `TodoTagTemplateModal` is a separate modal (template list + editor) opened from `MANAGE`, with duplicate-to-custom, add / remove tags, the `IconPicker`, the fixed palette and the template's reference `SINGLE` / `MULTIPLE` setting
- task tagging: `TodoTaskModal` offers the Project template's tags when creating a Task, the Task detail panel toggles them (`TodoTagEditor` → `setTaskTags`), and rows show a compact strip (`TodoTagStrip`, max three + overflow count). Completed Tasks keep their tags read-only
- selection is bound to the Project template for new tags, but `setTaskTags` validates against every known tag, so older tags survive a template switch; the editor also shows Task tags that are not part of the current template so they can still be removed
- removing a tag item (or deleting its template) shows the Task usage count, then strips the tag id from every Task that references it, and also removes it from the active tag filter
- the filter bar has a multi-select `TAGS` popover: it lists every built-in and custom template's tags, supports `ANY` (at least one) / `ALL` (every selected tag), and persists `filter.tags` + `filter.tagMatch`. TaskGroups are kept only when a descendant Task matches; deleting a tag also drops it from the saved filter so the list cannot become permanently empty
- the filter bar also exposes `AI PENDING` with ALL / MARKED / UNMARKED, persisted as `filter.aiPending` (`boolean | null`). Global Search offers the same filter in session state, and the CLI exposes it as `--ai-pending true|false`
- merge remaps custom template ids, item ids and the Tasks' `tagIds` together with the imported Projects' bindings; built-in ids are stable across Workspaces

### Title-derived tags

- `inferTagIdFromTitle(title, template)` in `features/todo/tag-templates.ts` is the pure rule: a Task whose trimmed title starts with one of the Project template's tag titles receives that tag (`修复登录崩溃` under 程序开发 gets `修复`). Matching is case-insensitive and the longest matching tag title wins, so a template holding both `修复` and `修复回归` stays deterministic
- creation: `createNode` applies it when the incoming Task has no tags. The rule runs on the trimmed title and only for `task` nodes; `tagSingle` Projects still end up with exactly one tag
- title edits: `updateNode` applies it only when the patch changes `title`, the patch does not write `tagIds`, and the Task currently has zero tags. A tagged Task is never rewritten by a title edit, and clearing tags never re-infers them
- both paths live in the store, so the create modal, KANBAN `+`, FLOW right-click create, the compact property panel, `TASK SETTINGS` and the FLOW inspector all share the same rule. LOOP-generated Tasks inherit their template's tags and therefore skip inference

## Where to go next

- Task editing, rows, batch selection and search: [editing](editing.md)
- Document writes, migration, sanitize and filtering: [persistence](persistence.md)
- Moving, trash and group rows: [lists](lists.md)
