# Architecture / Stages 1–4

Stage 1 established the theme/page contract, module data split and minimal tool
layer. Stage 2 added the first real feature module: Tasks / TODO. Stage 3 added
the Workspace data layer, module migration/backups and full workspace
export/import. Stage 4 added module import/export, workspace relocation and the
Folder cloud-sync adapter; the test and QA harness came in afterwards.

## Active surface

Only two theme experiences are exposed:

- Business — default; shared Library / Settings / Module Shell, plus its TODO page.
- Sci-Fi — dedicated Dashboard, Library, Settings, Module Shell and TODO page.

The five checkpoint themes remain in the repository, but their CSS, fonts and
Dashboard components are no longer imported by the active renderer entry. They
are not part of the active bundle and cannot be selected at runtime.

## Desktop shell lifecycle

- The main process owns one `BrowserWindow` and one `Tray` icon.
- Closing the window hides it to the tray instead of quitting; `window-all-closed`
  is intentionally a no-op so the process keeps running in the background.
- Left-clicking the tray icon restores and focuses the window.
- Right-clicking the tray icon opens the native menu: `Show Ditto` restores the
  window and `Quit Ditto` is the only UI path that sets `isQuitting` and exits.
- macOS `activate` and the `second-instance` handler both restore a hidden window.
- The tray icon is `build/tray.png`, imported with electron-vite's `?asset` and
  emitted into `out/main/chunks/` so it is packaged with the main-process bundle.
- `before-quit` and the window's Windows `session-end` event both set
  `isQuitting`, so system quit/shutdown is not blocked by the hide-to-tray handler.

## Layers

```text
Renderer shell + Theme Experience
        ↓
Feature layer
  Tasks / TODO (implemented)
  reminders / notes / focus (next)
        ↓ uses narrow contracts
Tool layer
  WorkspaceManager (implemented)
  JsonDocumentStore (implemented)
  File / AI / Notifier / Timer (later)
        ↓ implemented by
Main process adapters + typed preload IPC
```

Rules:

- Themes own composition and tokens, never domain state.
- Features own schemas, commands, validation and feature state.
- Features use tools through interfaces; they do not call `fs` or Electron APIs
  directly.
- Main-process tools own filesystem access, path validation and atomic writes.
- Modules are always workspace-scoped; app settings and appearance stay application-global.
- UI never receives arbitrary filesystem paths from a feature.
- Shared theme stores are single instances; Business/Sci-Fi render the same data.

## Workspace data layer

Files:

- contracts: `src/shared/workspace.ts`, `src/shared/app.ts`
- local repository: `src/main/tools/workspace-manager.ts`
- renderer state: `src/renderer/src/stores/workspace.ts`
- module data client: `src/renderer/src/stores/moduleData.ts`
- module migration registry: `src/renderer/src/features/data/module-migrations.ts`
- titlebar switcher: `src/renderer/src/components/WorkspaceSwitcher.vue`
- Settings data panel: `src/renderer/src/components/WorkspaceDataPanel.vue`

Workspace is a user-owned folder plus a logical data boundary; it is not a
specific database engine. A future cloud adapter can implement the same
repository shape without changing feature modules.

Local layout:

```text
<userData>/
  workspaces/
    registry.json
    Local Workspace/       # automatic default only
  documents/               # legacy pre-workspace documents, imported once

<any user-selected folder>/
  workspace.json
  modules/
    todos.json             # module-owned layout; TODO currently uses one file
  backups/
    todos-3-<timestamp>.json
```

Lifecycle:

- the registry stores id, absolute rootPath and lastOpenedAt; workspace names are
  derived from the folder basename, never stored separately
- on first launch, create `Local Workspace` if the registry has no workspace
- import legacy `<userData>/documents/*.json` into that default workspace once
- expose the current workspace through `window.ditto.workspace`
- `window.ditto.documents` operates on the current workspace's `modules/`
- switching flushes pending module writes first, then reloads module stores
- `OPEN / NEW FOLDER` validates the selected folder:
  - empty folder → initialize `workspace.json`, `modules/`, `backups/`
  - folder with a valid `workspace.json` → open and register it
  - non-empty folder without a valid manifest → reject with a reason
- importing a `.ditto` bundle also asks for an empty destination folder; the
  folder name becomes the imported workspace name
- moving or renaming a workspace folder is the user's responsibility; selecting
  the moved folder again relocates its registry entry by workspace id
- a workspace whose folder is missing stays in the registry with
  `available: false`; selecting its row opens a folder picker and only accepts a
  `workspace.json` whose id matches the missing entry
- a non-current workspace can be removed from the registry without deleting its
  folder or data; the active workspace must be switched first
- Workspace data is never copied into userData; userData only owns the registry,
  the sync config and the automatic fallback workspace
- an existing registered path that no longer resolves is not silently recreated

Persistence and migration:

- registry and workspace manifest each carry a schema version
- module documents keep their own schema version
- module migrations run before hydration and on import
- a module write that increases schemaVersion first copies the previous module
  document into the workspace `backups/` directory
- migration failure does not overwrite the original document
- invalid JSON or invalid workspace manifests are treated as errors; manual
  editing is not a supported data path
- TODO still normalizes internal references during migration, but this is not a
  promise to repair hand-edited files

Workspace bundle:

```json
{
  "format": "ditto.workspace",
  "formatVersion": 1,
  "appId": "dev.ditto.desktop",
  "appVersion": "0.1.0",
  "exportedAt": "...",
  "workspace": { "name": "...", "createdAt": "...", "updatedAt": "..." },
  "modules": [
    { "id": "todos", "schemaVersion": 3, "updatedAt": "...", "data": {} }
  ]
}
```

- exports contain every module in the current workspace and record the folder
  name as the workspace name
- imports create a workspace in the selected empty folder; the current workspace
  is never overwritten
- known older module schemas migrate before the main process writes anything
- unknown modules, future schema versions, malformed envelopes and non-empty
  destination folders fail the import and leave no partial workspace
- workspace IDs are UUIDs and exports contain no machine-specific paths, keeping
  the format suitable for a future cloud backend
- module storage layout inside `modules/` is module-owned; the shared JSON
  document adapter currently uses flat `<module>.json` files, and a future
  module may introduce its own layout behind a module adapter

Module data bundle:

```json
{
  "format": "ditto.module",
  "formatVersion": 1,
  "appId": "dev.ditto.desktop",
  "appVersion": "0.1.0",
  "exportedAt": "...",
  "workspaceName": "Client Work",
  "module": { "id": "todos", "schemaVersion": 3, "updatedAt": "...", "data": {} }
}
```

- exported from Settings → `MODULE DATA`; file extension `.ditto-module`
- import validates the file and migrates the module to the current schema
- import asks `Merge` or `Replace`:
  - merge keeps current data and appends the incoming task tree, assigning new
    ids and remapping incoming parentId references; custom tag templates are
    imported with fresh template/item ids, project bindings follow them, and
    imported task `tagIds` are remapped (built-in ids stay stable)
  - replace overwrites that module in the current workspace
- both modes create a versioned backup of the previous module first
- after import, the registered renderer module reload hook runs (`todos` reloads
  the TODO store)
- `BACKUPS` in Settings lists current-workspace backup documents; restore
  validates the envelope, backs up the current module again, then writes the
  selected backup
- restore and module import use native confirmation dialogs
- module IPC is exposed as `window.ditto.moduleData`

Cloud sync:

- `CloudSyncAdapter` is implemented by the current workspace manager
- the implemented adapter is a **folder adapter**, so a OneDrive/Dropbox synced
  folder works without a vendor SDK
- sync config lives in `<userData>/workspaces/sync.json`; remote snapshots are
  `ditto-workspace-<workspace-id>.ditto` in the linked folder
- modes are manual Push / Pull; no background daemon
- status is derived from local manifest timestamp, remote snapshot timestamp and
  the last common sync baseline:
  - `local-only`, `clean`, `local-ahead`, `remote-ahead`, `conflict`, `error`
- Push overwrites the cloud snapshot after native confirmation
- Pull replaces current modules after native confirmation and copies the entire
  previous `modules/` directory to `backups/cloud-<timestamp>/`
- Pull returns module ids and reloads registered modules
- a hosted provider (WebDAV/S3/custom API) can implement `CloudSyncAdapter`
  without changing the UI or module contracts

Windows identity:

- `appId`: `dev.ditto.desktop`
- `productName` / app name: `Ditto`
- package `build` config mirrors the same identity
- packaged userData stays under the Ditto application data directory

## Theme contract

`src/renderer/src/themes/experiences.ts` exports:

```ts
interface ThemeExperience {
  dashboard: Component
  homeLabel: string
  library?: Component
  settings?: Component
  moduleShell?: Component
}
```

Hosts use `themePage(themeId, page)`. There are no host-level `if (themeId ===
'scifi')` branches. A page with no override falls back to the shared Business
implementation.

Adding a theme now means:

1. Register `available` metadata and modes in `src/shared/theme.ts`.
2. Add token CSS and import it in `main.ts`.
3. Add a `ThemeExperience`; provide a dashboard and optionally page overrides.
4. Add visual preview styles if the theme switcher needs a custom thumbnail.

## Module registry

`src/shared/modules.ts` is the domain registry. It contains only IDs, names,
descriptions, tags and route helpers. It has no Vue, icons or demo numbers.

`src/renderer/src/data/modules.ts` merges domain definitions with presentation
metadata:

- icon
- display index
- demo metric / unit / metric label

Those demo metrics are still presentation fixtures. A real feature must source
its metrics from a feature store; they are not domain state.

A future module registration will be:

1. Add a `ModuleDefinition` to the shared domain registry.
2. Add presentation metadata for Library / Dashboards.
3. Add a feature store and route/view.
4. Register its theme-specific feature views in `features/index.ts`.

## Module feature views

`src/renderer/src/features/index.ts` maps a module + theme to a full page:

```ts
moduleFeaturePage(moduleId, themeId): Component | undefined
```

If a view exists, `ModuleView` renders it directly. Otherwise it falls back to
the theme's Module Shell or the shared placeholder. Tasks currently provides:

- business → `views/todo/TodoBusinessView.vue`
- scifi → `views/todo/TodoSciFiView.vue`

Both consume `useTodoView()`, which exposes the same shared store and actions.

## Feature: Tasks / TODO

Files:

- model and sanitizers: `renderer/src/features/todo/model.ts`
- repository: `renderer/src/features/todo/repository.ts`
- headless store: `renderer/src/features/todo/store.ts`
- view state: `renderer/src/features/todo/useTodoView.ts`
- active metrics: `renderer/src/features/todo/metrics.ts`
- browse mode: `renderer/src/features/todo/browse-mode.ts`
- stats builder / adapter: `stats.ts`, `useTodoStats.ts`
- Gantt builder / adapter: `gantt.ts`, `useTodoGantt.ts`
- Calendar builder / adapter: `calendar.ts`, `useTodoCalendar.ts`
- Focus / Kanban builders: `focus.ts`, `kanban.ts`; adapters: `useTodoFocus.ts`, `useTodoKanban.ts`
- pages: `renderer/src/views/todo/`
- shared project rail and editor: `TodoProjectRail.vue`, `TodoProjectModal.vue`
- shared filter menu: `TodoFilterSelect.vue`
- shared browse switch: `TodoModeSwitch.vue`
- shared themed controls: `TodoSelect.vue`, `TodoDatePicker.vue`
- completed-task read-only card: `TodoCompletedTaskCard.vue`
- stats presentation: `TodoStatsView.vue`, `TodoProjectActivityChart.vue`,
  `TodoProjectRanking.vue`
- Gantt presentation: `TodoGanttView.vue`
- Calendar presentation: `TodoCalendarView.vue`
- Kanban presentation: `TodoKanbanView.vue`
- Dashboard widget host: `views/dashboards/widgets/DashboardSummaryWidget.vue`
- shared heatmap: `components/CompletionHeatmap.vue`

Data model:

- outer unit: `TodoProject` with `id`, `title`, `description`, `tagTemplateId`, `tagSingle`, `archivedAt`, `lastActivityAt`, timestamps
- projects are user-owned: there is no built-in or protected project, and the stored array order is the rail order
- a workspace may legitimately have zero projects; nodes always require an existing project and are dropped otherwise
- `TodoTagTemplate` groups `TodoTag` items (`id`, `title`, `iconId`, `color`) and carries `singleTag`; built-in templates live in code, custom templates persist in the document
- the document carries `tagTemplates` (custom templates only) and `lastTagTemplateId`, the default for the next new project
- conceptual hierarchy: `Project → TaskBase → Task | TaskGroup`; implemented as a discriminated union, not serialized classes
- every node: `id`, `projectId`, `type`, `title`, `notes`, `parentId`, `createdAt`, `updatedAt`
- `Task` adds `status`, `priority`, `tagIds`, `dueStartDate`, `dueDate`, `createdDate`, `completedDate`, `completedAt`
- `tagIds` references tag items from the workspace's templates; sanitize drops ids that are not defined
- tag ids are resolved at render time (title/icon/colour live in the template), so editing a template
  updates every task that carries one of its tags without a data migration
- `dueStartDate`, `dueDate`, `createdDate` and `completedDate` are calendar dates in `YYYY-MM-DD`; `completedAt` remains an ISO timestamp for activity metrics
- calendar dates are validated by round-tripping through `Date`, so impossible
  values such as `2026-02-31` are rejected and sanitize to `null` instead of
  silently rolling into the next month
- `createdDate` is assigned when the Task is created; completing writes `completedDate`, reopening clears both `completedDate` and `completedAt`
- `dueStartDate` is optional and edited manually; Gantt falls back to `createdDate` when absent
- `dueDate` is optional; Gantt falls back to `completedDate` when absent and excludes open tasks with neither end date
- `TaskGroup` adds no task fields; it is a container and derives progress from leaf tasks
- nodes stay in one flat list; `parentId` points at a parent TaskGroup (or `null` for a project root)
- the renderer builds `childrenByParent` and group progress maps from that list
- the current project scopes the visible roots, stats and task mutations

Project lifecycle:

- the vertical project rail selects, creates, edits, deletes, archives and restores projects
- project cards are draggable: dropping one before/after another reorders the rail and persists the order in `todos.json`
- project name and description are edited through `TodoProjectModal`; deletion asks for confirmation
- archive moves a project out of the active list into the archived view; its tasks become read-only
- restore clears `archivedAt`, selects the project again and re-enables task mutations
- deleting a project cascades to its nodes; every project can be deleted, including the last one
- with no active project the rail keeps the archived toggle and the main panel asks for a project; creating one activates it
- dashboard/ticker metrics count only non-archived projects

Tag system (schema 11–13):

- built-in templates live in `features/todo/tag-templates.ts` with stable ids: `builtin-dev`
  ("程序开发": 新增/修复/移除/优化/调整), `builtin-writing`, `builtin-design`, `builtin-meeting`,
  `builtin-personal`, `builtin-qa`; every tag pairs an icon-pool id with a palette colour
- custom templates live in `todos.json.tagTemplates`; a project binds one template through
  `project.tagTemplateId`, and `lastTagTemplateId` is preselected when the next project is created
- the tag item is a flat tuple (`title`, `iconId`, `color`); icons are references only, so replacing
  an icon in the pool updates every tag that uses it
- sanitize validates template/name/tag ids, colours (hex), titles and icon ids, drops empty titles
  and duplicate ids, and refuses to store a built-in id as a custom template
- deleting a custom template falls back every bound project to the built-in template and clears the
  "last used" pointer when it referenced the deleted one; switching templates keeps existing task tags
- tag mode: `singleTag` on a template is only a reference default for new projects; the project's
  `tagSingle` is the final rule. Creating a project inherits the template value, and the project
  modal can override it (`SINGLE` / `MULTIPLE`)
- `SINGLE` projects render the same pickers, but choosing another tag replaces the current one and
  clicking the active tag clears it; saving a project as `SINGLE` trims existing tasks to their first
  tag, so the invariant holds for old data
- row chips render before the task title as 19px chips with 9px labels and cap at three with a `+n`
  overflow marker; the detail panel and completed card show the full set
- the project modal owns the `TAG TEMPLATE` selector and the `TAG MODE` toggle;
  `TodoTagTemplateModal` is a separate modal (template list + editor) opened from `MANAGE`, with
  duplicate-to-custom, add/remove tags, the `IconPicker`, the fixed palette and the template's
  reference `SINGLE` / `MULTIPLE` setting
- task tagging: `TodoTaskModal` offers the project template's tags when creating a task, the task
  detail panel toggles them (`TodoTagEditor` → `setTaskTags`), and rows show a compact strip
  (`TodoTagStrip`, max three + overflow count). Completed tasks keep their tags read-only
- selection is bound to the project template for new tags, but `setTaskTags` validates against every
  known tag, so older tags survive a template switch; the editor also shows task tags that are not
  part of the current template so they can still be removed
- removing a tag item (or deleting its template) shows the task usage count, then strips the tag id
  from every task that references it
- merge remaps custom template ids, item ids and the tasks' `tagIds` together with the imported
  projects' bindings; built-in ids are stable across workspaces

TaskGroup behavior:

- any TaskGroup can contain Tasks and other TaskGroups; nesting is unbounded
- clicking a group row selects it and toggles expansion; the chevron toggles without changing selection
- a group property panel exposes `ADD SUBTASK`, which opens the shared modal with `parentId`
- group rows carry no folder icon: they use a stronger accent tint across the whole row, an
  accent-tinted title and the `GROUP` badge right after the title; the chevron still collapses them
- groups are structure only: they have no independent completion state or completion checkbox
- a group whose leaf tasks are all completed shows a solid accent dot with a check next to its task
  count (`groupComplete`); empty groups show no marker, and the row stays visible either way
- groups have no priority or due date; editing is limited to title and notes
- deleting a group cascades to all descendants

Moving and ordering:

- rows are HTML5 draggable
- dropping on the upper/lower edge of a row orders before/after it within that row's parent
- dropping on the middle band of a Group moves the node inside that Group
- the root drop zone detaches a node back to root; it is an absolutely positioned overlay that only
  appears while a nested node is dragged, so starting a drag never shrinks or reflows the list
- dragging near the list's top or bottom edge scrolls it (`onListDragOver`), which is what makes a
  long list reorderable in one gesture; Chromium's own auto-scroll stops working once the pointer
  leaves the scroll container, so the list handles it explicitly
- `moveNode` changes only `parentId` plus the flat sibling position; the subtree follows automatically
- `canMoveNode` rejects self/descendant targets, so a Group can never be moved into its own subtree
- only Groups can be parents; the moved node follows its new branch
- dropping into a collapsed Group expands that Group
- dragging a Task or TaskGroup onto another active Project in the rail calls `moveNodeToProject`
- the moved node becomes a root of the target Project and its whole subtree receives the target `projectId`
- source/target Project `updatedAt` values are refreshed; archived Projects reject the move

Task editing:

- the property panel has no explicit Save button
- title saves on Enter or blur; an empty title is rejected, the stored title is kept and the draft reverts
- notes save on Ctrl/Cmd+Enter or blur; whitespace-only notes are stored as an empty string
- priority, expected start and due date save on their change/commit events
- task expected start / due date use the themed `TodoDatePicker.vue`; both are clearable, and the
  due field opens its popover right-aligned inside the detail column
- `EXPECTED START` is editable per Task; empty means "use created date" in the Gantt
- a completed Task renders a read-only detail card instead of the edit form; the card shows title,
  notes, priority, Project and all four dates
- editing a completed Task requires `REOPEN TO EDIT`; `updateNode` also rejects patches while the
  Task is done so the rule cannot be bypassed by the UI
- completed TaskGroups are not covered by this rule; they remain editable and continue to derive
  completion from descendants
- archived Projects keep the panel read-only and expose only the restore action

Task list rows:

- an EDIT row renders at most two lines: the title line carries the priority tag and the due date on
  the right, the second line is the notes preview
- rows without notes stay single-line; group rows use the same shape with the `GROUP` tag and the
  leaf-task count in place of the priority tag
- priority and due keep their right-aligned column so the eye can scan dates without reading the
  whole row; the list no longer stacks title / notes / meta as three separate lines

Completion heatmap:

- data builder: `features/todo/heatmap.ts` (pure, no Vue/store imports)
- store adapter: `features/todo/useTodoHeatmap.ts`
- presentational component: `components/CompletionHeatmap.vue`
- window: trailing 12 calendar months ending today; the oldest month drops after a month rollover
- scope: all Tasks in the Workspace, regardless of Project or archive state
- counts use `completedDate`; reopened tasks have no completion count
- `maxDaily` is the largest single-day count in the window; `count > 0` maps to levels 1-4 with
  `ceil(sqrt(count / maxDaily) * 4)`, while `count = 0` stays level 0
- each month is a 7-row grid filled sequentially from day 1: each column is one consecutive
  7-day block, with no weekday alignment and no leading blanks; only the final column can have
  transparent tail cells
- square day cells: 8x8 px at wide widths, 6x6 px below 1280 px, with a 1.5 px radius; the stats
  page opts into a 14x14 px large mode (10x10 below 1280 px, 8x8 below 1000 px)
- the Task pages render the bare heatmap inside the header's middle column; the Dashboard or
  future surfaces can use the framed default mode
- Business uses the theme accent for levels; Sci-Fi uses the red accent with a restrained
  `box-shadow` bloom on level 2-4 cells
- month labels use short month + two-digit year (`NOV '25`) so twelve blocks fit in the header
  without wrapping at the default window width
- the composable refreshes the window once a minute so midnight / month rollover is picked up
  without a reload
- the component only consumes data; Dashboard or future surfaces can reuse the builder + component

Browse modes:

- `features/todo/browse-mode.ts` owns the shared mode ref and localStorage key
  `ditto:tasks:browse-mode`
- modes are currently `edit`, `kanban`, `stats`, `gantt` and `calendar`
- the mode switch sits in each Task page top bar; shared `TodoModeSwitch.vue` avoids a new row
- each theme view keeps the top bar and branches its body: `edit` renders the existing editor,
  `stats` renders `TodoStatsView`, `gantt` renders `TodoGanttView`, `calendar` renders
  `TodoCalendarView`, and `kanban` renders `TodoKanbanView` with the active theme variant
- switching modes resets the Task page scroll container to the top
- mode is a UI preference and never enters the Workspace document

Global stats:

- data builder: `features/todo/stats.ts` (pure, no Vue/store imports)
- store adapter: `features/todo/useTodoStats.ts`; refreshes the date window once a minute
- page: `views/todo/TodoStatsView.vue`; section components:
  `TodoProjectActivityChart.vue`, `TodoProjectRanking.vue`
- scope: all Tasks in the current Workspace; the heatmap and totals include archived Projects
- totals: DONE / TOTAL, completion %, OPEN, DUE TODAY / OVERDUE, active and archived Project counts
- peaks: maximum single-day completions, maximum consecutive-7-day completions, the active-day
  count and current / longest completion streak, all inside the trailing 12-month window
- momentum: `recent7` = completions in the last seven days; `max7` = maximum completion count in
  any seven consecutive days in the window; `activityRate = round(recent7 / max7 * 100)`
- other momentum values: previous seven days, delta, and 30-day average completions per day
- 7-day windows are true sliding windows, not calendar-week buckets
- project activity: each Project carries `lastActivityAt`; it is touched by Task completion /
  reopen, Task or group creation, Task or group deletion and clear-completed
- `lastActivityAt` intentionally ignores title, notes, priority, due-date and project
  metadata edits; task moves are not counted as activity in this version
- legacy / imported Projects without the field fall back to the latest task `createdAt` or
  `completedAt`; otherwise editing metadata cannot reorder the activity chart
- the activity bar chart shows the 10 most recently active Projects with at least one Task, sorted by
  `lastActivityAt`; bars show total Tasks with DONE / OPEN segments and mark archived Projects
- completion ranking covers active Projects with at least one Task, sorted by completion percentage;
  the list shows the first 10 and expands to all active Projects
- Project completion is `round(done / total * 100)`; archived Projects are excluded from ranking

Gantt:

- data builder: `features/todo/gantt.ts` (pure, no Vue/store imports)
- session adapter: `features/todo/useTodoGantt.ts`; range, scope and length mode are kept for the
  current app session and are not written to `todos.json`
- page: `views/todo/TodoGanttView.vue`
- themed toolbar controls: `TodoSelect.vue` for Project scope and `TodoDatePicker.vue` for
  FROM / TO; the Gantt does not use native `<select>` or date-picker popups
- scope: `ALL PROJECTS` grouped by Project, or one Project selected from the Gantt toolbar;
  archived Projects are included and tagged `ARCHIVED`
- length modes:
  - `PLANNED`: `dueStartDate ?? createdDate → dueDate ?? completedDate`; includes open Tasks when
    they have an expected end, and completed Tasks; Tasks with neither expected nor actual end are
    excluded
  - `ACTUAL`: `createdDate → completedDate`; only completed Tasks are included
  - if the computed end is before the start, the bar is clamped to one day
- time range:
  - inclusive `FROM` / `TO` themed date pickers with month/year navigation
  - presets: `THIS MONTH`, `LAST 3M`, `THIS YEAR`, `ALL`
  - default range is the current calendar month
  - `ALL` uses the builder's pre-range bounds for the active scope and length mode
  - bars crossing the range are clipped to the range edges; tasks outside are omitted
- rows: leaf Tasks only, grouped by Project in global mode; sorted by effective start date
- timeline: day-accurate, month headers, horizontal scrolling, sticky left label column and sticky
  header; day width is bucketed from the range length
- read-only: no drag, resize, dependency editing or date mutation
- theme variants share the page; Business uses the accent fill, Sci-Fi uses the red fill with a
  restrained bloom
- range/scope/length state survives switching EDIT / STATS / GANTT but resets when the app restarts

Calendar:

- data builder: `features/todo/calendar.ts` (pure, no Vue/store imports)
- session adapter: `features/todo/useTodoCalendar.ts`; current month and selected day are kept for
  the current app session and are not written to `todos.json`
- page: `views/todo/TodoCalendarView.vue`
- layout: Header, then a two-column body — roughly 80% month calendar and the remaining column for
  the selected-day status and cards
- calendar: Monday-first week, 7 columns, dynamic 4/5/6 week rows; adjacent-month days are displayed
  muted and disabled and never contribute counts
- month controls: previous month, next month and `TODAY`; default month/day is the current month and
  today
- scope: all Projects in the current Workspace, including archived Projects
- three daily metrics:
  - `START`: `dueStartDate ?? createdDate`
  - `END`: `dueDate` only
  - `DONE`: `completedDate`
  - a Task can match several metrics on the same day; it still produces one card with multiple tags,
    while each metric count is incremented independently
- day cell: date number plus START / END / DONE counts; today and selected day have distinct states
- right column: fixed selected-day header and three-metric status, followed by an internally scrolling
  card list. The page itself must not scroll because of card volume.
- cards: title, notes, Project title, archived marker and metric tags
- ephemeral state: month and selected day survive browse-mode switches but reset when the app restarts

Kanban / Focus:

- data builder: `features/todo/focus.ts` (pure) and `features/todo/kanban.ts`
- store adapters: `useTodoFocus.ts`, `useTodoKanban.ts`
- scope: leaf Tasks from non-archived Projects; completed Tasks are excluded from the board and only
  counted in `DONE TODAY`
- due buckets: `OVERDUE`, `TODAY`, `NEXT 3 DAYS`, `NEXT 7 DAYS`, `LATER`, `NO DATE`
- `focusScore = priorityWeight * 2 + urgencyWeight`:
  - priority: high 3, normal 2, low 1
  - urgency: overdue 10, today 7, next3 4, next7 2, later 1, none 0
- columns are ordered by due bucket; cards within a column are sorted by score, due date, priority,
  created date and title
- `TodoKanbanView.vue` is read-only: clicking a card opens the Task in EDIT and switches to its
  Project; the saved EDIT filters are kept unless they would hide that Task, in which case they are
  reset so the clicked Task is selected and visible
- Dashboard `TASK FOCUS` uses the same focus builder but only shows coarse counts and up to
  three items; the whole block is a single link to Tasks → KANBAN, with no nested action
- the board and Dashboard Focus intentionally exclude archived Projects

Dashboard summary widgets:

- contract / registry: `features/dashboard/summary.ts`
- host: `views/dashboards/widgets/DashboardSummaryWidget.vue`
- a module owns its widget component and receives only `variant`; Dashboard owns placement
- current widget: `DashboardTaskFocusWidget.vue` (`tasks-focus`)
- Hot is intentionally not registered yet; adding it later should only add a registry entry and a
  Dashboard slot, not import Hot internals into the Dashboard
- Dashboard remains a coarse overview; detailed task work stays in Tasks

TODO module contract:

- theme pages (`TodoBusinessView.vue`, `TodoSciFiView.vue`) own the top bar and mount one browse
  surface at a time; shared mode state is the only switch between them
- EDIT reads/writes through `useTodoView` + the store; STATS, GANTT, CALENDAR and KANBAN are
  read-only consumers (KANBAN can navigate into EDIT but does not mutate Task data)
- Dashboard Focus is a dashboard summary consumer; it never becomes a second task editor
- completed Tasks are read-only at both the view and store layer; `toggleTask` is the only way back
  to an editable state
- new data aggregation belongs in a pure `features/todo/*.ts` builder plus a thin composable;
  presentational Vue files should not mutate the document
- persisted data: schema 13 Tasks with `tagIds`, `dueStartDate`, `dueDate`, `createdDate`, `completedDate`;
  `filter` at document root; Project `lastActivityAt`, `tagTemplateId` and `tagSingle`; custom
  `tagTemplates` (with `singleTag`) and `lastTagTemplateId`
- ephemeral UI: browse mode in localStorage; Gantt range/scope/length in a session composable;
  Calendar month/selected day in a session composable
- archived Projects: editable views are read-only; stats totals include them but ranking omits them;
  Gantt and Calendar include them with an `ARCHIVED` marker
- adding a new browse mode requires: extend `TODO_BROWSE_MODES`, add the switch option, add a branch
  in both theme pages, and add the new surface; do not duplicate the top bar
- further detail for any surface should be documented here first; the large theme views remain a
  layout shell rather than the source of truth for data behavior

Collection (removed in schema 9):

- schemas 2–8 stored a root-only `collection` string on nodes and filtered on it
- `Project` + `TaskGroup` already express the same grouping, so schema 9 drops the field from
  nodes and from the document filter; there is no replacement field
- the v8 → v9 migration deletes the key, and `sanitizeTodoFilter` / `sanitizeTodoNode` ignore it,
  so a hand-edited schema 8 document cannot reintroduce it

Persistence:

- document key `todos` via `window.ditto.documents`, scoped to the current Workspace
- schema version `13`: `{ projects, items, filter, tagTemplates, lastTagTemplateId }`; items carry
  `projectId`, Tasks carry `tagIds`, `dueStartDate`, `createdDate` and `completedDate`, Projects
  carry `lastActivityAt`, `tagTemplateId` and `tagSingle`
- v12 data keeps every existing task tag (projects and custom templates default to `MULTIPLE`) and
  gains `tagSingle: false` / `singleTag: false`; v11 data receives `tagIds: []` on every Task; v10
  data receives an empty `tagTemplates` list,
  `lastTagTemplateId: builtin-dev` and binds every existing Project to the built-in development
  template; v9 data retires the legacy
  `project-default`: an empty one is dropped, and one that still holds tasks is renamed to a fresh
  id so every task keeps its project; v8 data loses `collection`; v7 data receives
  `dueStartDate: null`; v6 data receives `lastActivityAt` seeded from each Project's latest
  task `createdAt` / `completedAt`; v5 data receives the default document filter; v4 data receives
  derived calendar dates; v3 data (flat items without projects) migrates into the legacy project,
  which v9 → v10 then converts; v2/v1 data follow the earlier chain first
- migration chain: v1 → v2 adds collection, v2 → v3 adds node type/parentId, v3 → v4 adds Projects,
  v4 → v5 adds Task date fields, v5 → v6 adds the document filter, v6 → v7 adds Project activity
  timestamps, v7 → v8 adds the optional Task expected start date, v8 → v9 drops collection,
  v9 → v10 removes the automatic default project, v10 → v11 adds tag templates,
  v11 → v12 adds Task tag ids, v12 → v13 adds the template reference default and per-project
  tag mode
- writes serialize the whole document to plain JSON before crossing IPC: nested Vue reactive
  proxies (such as `tagIds`) are not structured-cloneable, and an unnormalized payload makes the
  debounced save fail silently in the status bar
- filter mutations use the same debounced persist path as task changes, so closing the app preserves the current TODO view
- migration writes create a versioned backup in the Workspace `backups/` directory
- sanitize on load; 120 character project title, 2000 character description, 200 character node title, 4000 character notes
- sanitize keeps the stored project order, creates no project, and drops nodes whose project is missing
- custom tag templates are sanitized (80-character names, 60-character tag titles, hex colours,
  icon ids) and project bindings to unknown templates are cleared; task `tagIds` are deduplicated
  and filtered against the workspace's known tag ids (max 12 per task); template `singleTag` and
  project `tagSingle` are booleans that default to `false` when absent
- invalid parents, cross-project parents, non-group parents and cycles are repaired to root nodes on load
- mutations trigger a short debounced write; UI stays optimistic
- switching Workspace flushes pending writes before the main process changes scope

Filtering:

- all filters operate inside the active Project
- string search across title and notes
- status: ALL / OPEN / DONE
- priority: ALL / HIGH / NORMAL / LOW
- TaskGroups are never hidden by the status filter: an empty group, a group with open tasks and a
  fully completed group all stay in the list. Only the task-level filters (priority, text search)
  prune a group, and only when neither the group itself nor a descendant matches.
- a group whose leaf tasks are all done keeps its row and shows the solid check marker
- changing a filter expands every Group once (`expandAllGroups`), so matches are visible immediately;
  after that a Group can still be collapsed manually while the filter stays active
- filter state lives at the document root as `filter: { status, priority, query }`
- the store is the single source of truth for filters; `useTodoView` exposes computed bindings and writes changes back through `updateFilter`
- the document filter is restored on app start and when switching Workspace
- the right-side `FILTER STATE` panel displays the current filters and a `REFRESH` button resets them
- selecting a Task or TaskGroup hides `FILTER STATE` and `LOCAL PROGRESS` so the right column stays focused on the editor
- the priority filter uses `TodoFilterSelect`, a theme-aware custom menu (no native white popup)
- selection clears when the selected node leaves the visible set or the active Project changes;
  the exception is a Task that was just completed while a filter hides it — the selection stays so
  the read-only completed card remains visible until the user picks something else

Creation:

- `NEW TASK` / `NEW NODE` opens a root modal for the active Project
- the modal can switch between `TASK` and `TASK GROUP`
- `ADD SUBTASK` opens the same modal with the selected group as parent
- Enter submits; Esc closes; title is required
- a new TaskGroup is never hidden by a status filter, so it appears without touching the current
  filter; a new Task that a priority / text filter would hide clears the filter and both kinds
  scroll themselves into view, so creation never looks like a failure
- archived Projects hide the creation actions and reject node mutations in the store

## Tool layer

### JsonDocumentStore

- Root: `<current-workspace-folder>/modules`
- Contract: `src/shared/documents.ts`
- Main adapter: `src/main/tools/json-document-store.ts`
- Workspace facade: `src/main/tools/workspace-manager.ts`
- Renderer client: `src/renderer/src/tools/documents.ts`
- IPC bridge: `window.ditto.documents`
- Scope: the active workspace only; switching reloads module stores

API:

```ts
read<T>(key): Promise<JsonDocument<T> | null>
write<T>(key, data, options?): Promise<JsonDocument<T>>
delete(key): Promise<void>
list(): Promise<string[]>
```

Constraints and guarantees:

- flat key pattern `^[a-z0-9][a-z0-9._-]{0,63}$`
- no absolute or traversal paths
- 2 MB serialized limit
- schema version and ISO `updatedAt`
- previous document copied to `.bak` on overwrite
- schema upgrades also create a versioned workspace backup before writing
- temp-file write followed by rename; copy fallback on Windows
- storage stays inside the active workspace folder

This is intentionally not a general file editor. It is a small persistence tool
for feature state. File-editing and AI tools will be added only when a feature
needs them.

### IconLibrary

- Contract: `src/shared/icons.ts` (`IconMeta`, `IconImportResult`, sanitizer)
- Main adapter: `src/main/tools/icon-library.ts`
- Renderer client/cache: `src/renderer/src/stores/icons.ts`
- Renderer component: `src/renderer/src/components/AppIcon.vue`; management UI:
  `src/renderer/src/components/IconLibraryPanel.vue`, hosted by `IconPoolView` at `/tools/icons`
  and opened from the command palette (`Ctrl K` → `Icon Pool`)
- Picker: `src/renderer/src/components/IconPicker.vue` is the reusable "icon dropdown" for forms
  (tag templates next). It is an anchored popup, not a modal: user icons first, search across
  id/name/keywords, 120 results per page, arrow keys + Enter, Esc / outside click close, and a
  `MANAGE ICONS` link to the tool page. `z-index: 160` keeps it above modal overlays (130) so it can
  be used inside the tag-template editor later.
- Tool surfaces are one route per tool (`/tools/icons` now, `/tools/ai` later); `/tools` redirects
  to the icon pool. `AppIcon` stays the shared renderer for every tool.
- IPC bridge: `window.ditto.icons`
- Scope: application assets, not workspace data, so every module and workspace shares them

Storage:

- built-in: bundled `icons.json` (Lucide, 1,856 ids), read-only, imported into the main bundle
- user: `<userData>/icons/<id>.svg` plus `index.json` (`id`, `name`, `keywords`, timestamps, bytes)
- ids: built-in ids stay `lucide-id`; user icons use `user-<uuid>`; `index.json` is rebuilt from
  valid `user-*.svg` files when it is missing or corrupt
- single-colour normalization: when every `fill`/`stroke`/`stop-color` resolves to one colour, it is
  rewritten to `currentColor` so the icon follows the tag/theme colour; multi-colour icons and icons
  with `url(#…)` paint servers keep their palette. Applied on import and again on read, so icons
  imported before this rule also start following colours
- writes are temp-file + rename; the previous index is kept as `index.json.bak`
- limits: 128 KB per SVG, 80-character names, root `<svg>` and a `viewBox` required

Sanitizer rules (`sanitizeIconSvg`):

- allow-list of tags only: `svg/g/path/circle/ellipse/rect/line/polyline/polygon/defs/
  linearGradient/radialGradient/stop/use`
- allow-list of attributes (geometry, paint, gradients, `viewBox`, local `href`); no `style`,
  `class`, event handlers, `script`, `style`, `foreignObject`, `image` or `a`
- values may not contain markup, control characters, `javascript:`, `expression(`, `@import` or
  `data:` URLs; `url(...)` must be a local `url(#id)` and `href` must be `#id`
- numeric `width`/`height` synthesize a `viewBox` when it is missing
- applied on import *and* on read, so a hand-edited file cannot bypass validation

Rendering:

- `AppIcon` injects the sanitized SVG inline and scopes its ids by icon id before injection, so
  two icons cannot collide on `id` / `url(#…)`
- size and color are presentation only: the wrapper sets width/height and `color`, and CSS sizes
  the inner `<svg>` (`width/height` attributes are never rewritten)
- a missing icon falls back to a neutral tag glyph, so module data can reference an icon that was
  deleted without breaking
- `v-html` is limited to sanitized output; the page CSP remains the second line of defense
- `AppIcon` tracks the pool version explicitly: the SVG cache is a plain `Map`, so without that
  dependency a late-arriving icon would keep rendering the fallback forever
- user icon deletion asks for an explicit confirmation strip and the panel re-reads the pool from
  disk after every mutation, so the UI and `userData/icons` cannot drift apart
- page scrolling: `.app-main` is `overflow: hidden`, so every routed view owns its own scroll
  container; the icon pool page uses `height: 100%` + `overflow-y: auto` and keeps the built-in
  catalog in normal flow (no nested scroll) so `SHOW MORE` stays reachable

Notes:

- user icons are app-global and are not part of a `.ditto` workspace export; a module that
  references a missing icon keeps the id and renders the fallback until the user re-adds it
- the tool deliberately exposes no "resize SVG string" API; callers pass a size to `AppIcon`


## Test and QA harness

Two layers, both dependency-free (no Vitest, no Playwright):

```text
npm run test        tsc -p tsconfig.test.json  ->  .test-build/
                    node --test --test-isolation=none ".test-build/tests/*.test.js"

npm run qa:shots    scripts/qa/fixture.mjs   ->  .qa/runtime (isolated profile + workspace)
                    scripts/qa/capture.mjs   ->  Electron + CDP -> devlog/screenshots/
```

Unit tests:

- config: `tsconfig.test.json` (CommonJS, `rootDir: "."`, `outDir: .test-build`)
- tests: `tests/*.test.ts`, fixtures in `tests/helpers/fixtures.ts`
- alias resolution: `tests/helpers/setup.ts` patches `Module._resolveFilename` for
  `@shared/*` and `@renderer/*`, because `tsc` keeps those specifiers verbatim
- covered today: `model` sanitizers and date helpers, tag template/tag sanitization, task tag
  sanitization, completion heatmap, global stats, focus/kanban scoring, Gantt planned/actual/clipping,
  calendar month grids and counts, the v1→v13 migration chain, the SVG icon sanitizer (scripts,
  event handlers, external refs, malformed markup, size limits) and TODO module merge
- `--test-isolation=none` keeps the run in one process: the default per-file
  child process needs piped stdio, which restricted Windows sandboxes reject
- invariants this protects: pure builders stay free of Vue and the store, and
  migration/sanitize behavior is pinned before schema changes

Screenshot harness:

- `scripts/qa/fixture.mjs` rewrites `.qa/runtime/` from scratch: a profile
  (`settings.json` theme/mode + one-entry workspace registry), a valid
  `workspace.json` manifest, and a schema 13 `todos.json` with three user projects
  (two active, one archived), groups, every due-date bucket and a year of
  completion history. Dates are relative to "today".
- the app derives `userData` from `process.cwd()` while unpackaged, so the harness
  launches Electron with `.qa/runtime` as the working directory and never touches
  `.ditto-data` or a real workspace
- `scripts/qa/cdp.mjs` is a small DevTools-protocol client built on Node's global
  `fetch` and `WebSocket`; `scripts/qa/capture.mjs` walks Dashboard plus the five
  Tasks modes, pins the viewport to 1440x920, captures PNGs and fails on any
  renderer console error, uncaught exception, or surface that never appears
- output names are deterministic (`<theme>-<mode>-<surface>.png` plus
  `<theme>-<mode>-report.json`), so re-running and diffing the images is a usable
  local visual-regression check; they live under `devlog/screenshots/`, which is
  git-ignored because the title-bar clock changes on every capture
- Chromium's IPC needs named pipes; the launcher adds `--no-sandbox` and must run
  in a normal user session

Behavioural flows:

- `scripts/qa/flows.mjs` (`npm run qa:flows`) drives the real UI over the same
  launcher; it covers what unit tests cannot reach:
  - project modal: Escape cancels the delete confirmation before it closes the modal
  - completing a Task under an `OPEN` filter keeps the read-only completed card
    selected, with the filter untouched
  - Kanban → EDIT keeps a filter that does not hide the clicked Task and resets
    only filters that would hide it
  - a group collapses while a filter is active, and creating a group under a
    filter reveals it (and clears the filter)
  - dragging near the list edges scrolls a long list, the last row still starts a
    drag, and dropping a row reorders the list
  - dragging a project card reorders the rail
  - every project can be deleted, the resulting empty workspace asks for a
    project, and creating one activates it
  - the icon pool opens from the command palette, accepts a pasted SVG, renders
    it at CSS-driven sizes (not the fallback), rejects a script-bearing SVG,
    survives a reload, renders the built-in catalog and keeps real icons after
    expanding it, then deletes the user icon again
  - tag templates: duplicate the built-in one, edit tags, bind it to a project,
    persist the binding, default a new project to the last template, inherit its
    tag mode and fall back to the built-in template when the custom one is deleted
  - task tags: create a task with tags, toggle them in the detail panel, keep them
    across a reload, verify that switching a project to `SINGLE` trims to one tag
    and that choosing another tag replaces it, and strip a tag from tasks after
    removing it from a template (with the usage confirmation)
- each section runs independently; a failure prints the label plus a page/error
  snapshot, saves `devlog/screenshots/qa-flows-failure.png` and exits non-zero
- the launcher disables Chromium's occlusion throttling
  (`--disable-backgrounding-occluded-windows` and friends): an automated window is
  often covered, which pauses `requestAnimationFrame` and leaves the
  `mode="out-in"` route transition stuck, so navigation would never finish

Neither layer is part of the app bundle: `.qa/`, `.test-build/` and the captured
screenshots are ignored.

## Not in this stage

- hosted cloud provider APIs (WebDAV/S3/custom) and background automatic sync
- automatic conflict merge
- automatic missing-path repair (manual locate is implemented)
- AI provider or prompt pipeline
- notification / alarm scheduler
- arbitrary filesystem browsing or editing
- functional Reminders / Notes / Focus / Files / System modules
- deletion of checkpoint themes

## Next stage

Data stage 2:

1. hosted cloud provider adapter and background sync
2. automatic conflict merge policy
3. optional workspace clone/delete flows

Then continue the feature layer one module at a time:

1. Reminders — scheduler/notification tool contract first
2. Notes — document tool / editor surface
3. Focus — timer state and session history
4. Files — scoped file tool, not generic filesystem access
5. System — real runtime metrics
