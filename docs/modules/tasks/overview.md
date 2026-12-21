# Tasks module overview

Tasks (TODO) is the app's main work surface: user-owned Projects holding a tree of Tasks and TaskGroups, persisted per Workspace. This page maps the module and states the contracts every surface follows; the sibling pages carry the detail.

## Files

Feature code lives in `src/renderer/src/features/todo/`; page code lives in
`src/renderer/src/views/todo/`.

Model, store and view state:

- model and sanitizers: `model.ts`
- dependency graph rules / validation: `dependencies.ts`
- repository: `repository.ts`
- headless store: `store.ts`
- CLI bridge / query / create / mutate layer (main → renderer commands from the LocalServer `cli` route): `cli-bridge.ts`, `cli-query.ts`, `cli-create.ts`, `cli-mutate.ts`, `cli-error.ts`
- view state: `useTodoView.ts`
- active metrics: `metrics.ts`
- browse mode: `browse-mode.ts`; ← / → shortcut: `mode-shortcuts.ts`

Pure builders and adapters:

- FLOW layout / edge paths: `flow.ts`; milestone timeline: `flow-timeline.ts`; per-Project session viewport: `flow-session.ts`
- stats: `stats.ts`, `useTodoStats.ts`; Gantt: `gantt.ts`, `useTodoGantt.ts`; Calendar: `calendar.ts`, `useTodoCalendar.ts`
- Focus / Kanban: `focus.ts`, `kanban.ts`; adapters `useTodoFocus.ts`, `useTodoKanban.ts`
- completion history + Project health: `health/model.ts`, `health/repository.ts`, `health/store.ts`
- recurring tasks: `loop.ts`; store actions `createLoop` / `updateLoop` / `deleteLoop` / `refreshTodoLoops`
- Project versions: `version.ts` (version tasks and derived completion), `version-timeline.ts` (VERSION roadmap layout), `version-changelog.ts` (AI changelog grouping / prompt); store actions `createVersion` / `updateVersion` / `deleteVersion`
- daily work report: `report.ts` (completion collection, 24-hour / 168-hour buckets, seven-day `weekEvents`, Project grouping, derived rhythm stats); report-day session `report-session.ts`; AI prompt / parser `report-ai.ts`, AI state / cache `useTodoReportAi.ts`
- today brief: `brief/model.ts`, `brief/snapshot.ts`, `brief/fingerprint.ts`, `brief/prompt.ts`; Worker side `workers/runtime.ts`, `workers/definitions/todo-ai-helper.ts`
- global search: `search.ts`; batch selection / editing: `batch.ts`

Browse surfaces:

- pages: `views/todo/`
- FLOW canvas / nodes: `views/todo/TodoFlowView.vue`, `TodoFlowNode.vue`, `TodoFlowNodeBody.vue`; timeline / inspector: `TodoFlowTimeline.vue`, `TodoFlowInspector.vue`
- loop editor: `views/todo/TodoLoopView.vue`
- version roadmap: `views/todo/TodoVersionView.vue`; AI changelog modal: `views/todo/TodoVersionChangelogModal.vue`
- daily work report: `views/todo/TodoReportView.vue`
- stats presentation: `TodoStatsView.vue`, `TodoProjectActivityChart.vue`, `TodoProjectRanking.vue`
- Gantt / Calendar / Kanban presentation: `TodoGanttView.vue`, `TodoCalendarView.vue`, `TodoKanbanView.vue`
- health presentation: `TodoProjectHealthPanel.vue`, `TodoProjectHealthRanking.vue`
- global search modal: `TodoGlobalSearch.vue`; batch panel: `TodoBatchPanel.vue`

Shared shell, controls and dialogs:

- modal shell: `TodoModal.vue` (`UiModal` thin wrapper) + `todo.css` (width, fixed footer, TODO spacing, field recipe); the New Task Modal form fields use `UiInput` / `UiSelect` / `UiTextarea`, and `TodoTaskModal.vue` / `TodoProjectModal.vue` / `TodoCollectionModal.vue` / `TodoTagTemplateModal.vue` / `TodoTrashModal.vue` / `TodoTaskSettingsModal.vue` / `TodoDependencyModal.vue` / `TodoGlobalSearch.vue` are the current shell consumers
- EDIT view fields: the selected-task TITLE / group NOTES / PRIORITY use `UiInput` / `UiTextarea` / `UiSelect`; rows, filters, the mode switch and the read-only detail blocks stay bespoke
- KANBAN: the columns, cards and dashed `+` tile are a bespoke read-only view; theme material stays in `hangar-ui.css` / `retro-futurism-ui.css` / `techwear-ui.css`, with 1440×920 and 1120×720 baselines
- CALENDAR: month grid + selected-day detail are bespoke; Retro-Futurism's ink toolbar uses paper buttons and month text, with 1440×920 and 1120×720 baselines
- LOOP editor fields: TITLE / NOTES / PROJECT / TASK GROUP / PRIORITY / START DATE / INTERVAL / DAY OF MONTH use `UiInput` / `UiTextarea` / `UiSelect`; STATUS / FREQUENCY / WEEKDAYS stay bespoke
- GANTT: the left task table, timeline, bars and dependency lines are bespoke; SCOPE uses `TodoSelect` and FROM / TO use `TodoDatePicker`; 1440×920 and 1120×720 baselines
- STATS: read-only heatmap / board / ranking charts; no shared primitive fits; Retro-Futurism's ink board header uses paper first-column text; 1440×920 and 1120×720 baselines
- project rail and editor: `TodoProjectRail.vue`, `TodoProjectModal.vue` (Project fields, TASK TEMPLATE and VERSIONS); collection manager: `TodoCollectionModal.vue`; repository: `TodoRepositoryView.vue` / `features/todo/repository-tree.ts`
- filter menu: `TodoFilterSelect.vue`; multi-select tag filter: `TodoTagFilter.vue`; browse switch: `TodoModeSwitch.vue`
- themed controls: `TodoSelect.vue`, `TodoDatePicker.vue`
- recycle bin: `TodoTrashModal.vue`, `TodoUndoToast.vue`; date focus: `TodoDateFocusBanner.vue`
- completed-task read-only card: `TodoCompletedTaskCard.vue`; full property editor: `TodoTaskSettingsModal.vue`
- external links: `TodoLinkChip.vue`, `shared/links.ts`, `tools/external.ts`

Dashboard and shared widgets:

- Dashboard widget host: `views/dashboards/widgets/DashboardSummaryWidget.vue`
- today brief widget: `DashboardTodoBriefWidget.vue`
- shared heatmap: `components/CompletionHeatmap.vue`

## Module contract

- theme pages (`TodoBusinessView.vue`, `TodoSciFiView.vue`) own the top bar and mount one browse surface at a time; shared mode state is the only switch between them
- the surfaces are EDIT, KANBAN, VERSION, REPORT, STATS, GANTT, CALENDAR, LOOP, FLOW (plus the FLOW task inspector) and REPOSITORY
- the left Project rail lists active Projects only; idle/archived Projects live in the [Project Repository](repository.md), which owns the folder tree and Project state management
- EDIT reads and writes through `useTodoView` + the store; STATS, GANTT, CALENDAR, REPORT and KANBAN are read-only consumers (KANBAN can navigate into EDIT and its `+` tile, like the Calendar `+` tile, creates a Task through the shared modal, but neither mutates existing Task data); LOOP edits templates through store actions and never creates Tasks from the view; VERSION creates versions and Tasks (shared modal), assigns / removes version membership and edits version code / description, but never edits Task content
- Dashboard Today Brief is a dashboard summary consumer; it is never a second task editor
- completed Tasks are read-only at both the view and store layer; `toggleTask` is the only way back to an editable state. Version membership is planning metadata, so VERSION may still remove a completed Task from its version
- new data aggregation belongs in a pure `features/todo/*.ts` builder plus a thin composable; presentational Vue files should not mutate the document
- surface behaviour is documented in these module pages first; the large theme views stay a layout shell rather than the source of truth for data behaviour

## Persisted and ephemeral state

Persisted in the Tasks document (schema 34):

- Tasks with `softDone`, `aiPending`, `tagIds`, `link`, `dependsOn`, `isMilestone`, `markCalendar`, `dateChangeCount`, `flowX`, `flowY`, `fixed`, `dueStartDate`, `dueDate`, `createdDate`, `completedDate`, `loopTemplateId` and `versionId`
- `filter` at document root (`status`, `priority`, `query`, `tags`, `tagMatch`, `aiPending`) and `lastBrowseMode` (the view restored when the Workspace's Tasks page opens)
- Project `collectionId`, `lastActivityAt`, `tagTemplateId`, `tagSingle`, `activity`, `repositoryFolderId`, `repositoryOrder` and `taskTemplate`; `collections`; `repositoryFolders`
- custom `tagTemplates` (with `singleTag`) and `lastTagTemplateId`
- `trash` snapshots and recurring `loops` (with `enabled`, `allowMulti` and `completedCount`)
- Project `versions` (title, description, optional due date, derived completion) — see [versions](versions.md)

Ephemeral UI state:

- Gantt range / scope / length in a session composable
- Calendar month / selected day in a session composable
- VERSION scale, drawing mode and its local Project selection are remembered per Workspace in machine-local `localStorage` (`ditto:tasks:version-scale:<workspaceId>`, `ditto:tasks:version-drawmode:<workspaceId>`, `ditto:tasks:version-project:<workspaceId>`); the view never changes the page's active Project
- REPORT's report day is a session-level ref (`todoReportDate`) initialized on the first mount and deliberately not advanced at midnight; `TODAY` resets it to the real today. The timeline width (the heat panel is fixed) and the `TASKS` / `HEAT` visibility are remembered per Workspace in machine-local `localStorage` (`ditto:tasks:report-split:<workspaceId>`, `ditto:tasks:report-blocks:<workspaceId>`); REPORT is workspace-wide and never changes the active Project
- REPORT AI configuration and review cache are machine-local per Workspace (`ditto:tasks:report-ai:<workspaceId>`, `ditto:tasks:report-ai-cache:<workspaceId>:<date>`); they are regenerable data and never enter `todos.json`, `.ditto` or cloud sync. The AI API key stays in the machine-level AI config
- the Undo toast in the store session

Schema, migrations and sanitize rules live in [persistence](persistence.md).

## Archived Projects

- editable views are read-only
- stats totals include them but ranking omits them
- Gantt and Calendar include them with an `ARCHIVED` marker
- REPORT includes today's completions from them and marks the Project `ARCHIVED`
- archive / restore itself is described in [data model](data-model.md)

## Adding a browse mode

A new browse mode requires:

- extend `TODO_BROWSE_MODES` (the mode switch, ← / → cycle and `lastBrowseMode` validation derive from it)
- add a branch in both theme pages
- add the new surface

Do not duplicate the top bar.

## Dashboard summary widgets

- contract / registry: `features/dashboard/summary.ts`
- host: `views/dashboards/widgets/DashboardSummaryWidget.vue`
- a module owns its widget component and receives only `variant`; Dashboard owns placement
- Dashboard Tasks / Today Brief entry points never set the browse mode: they open Tasks directly and restore the Workspace's last view
- current default widget: `DashboardTodoBriefWidget.vue` (`tasks-brief`); the older `DashboardTaskFocusWidget.vue` (`tasks-focus`) remains registered but is no longer mounted
- Hot is intentionally not registered yet; adding it later should only add a registry entry and a Dashboard slot, not import Hot internals into the Dashboard
- Dashboard remains a coarse overview; detailed task work stays in Tasks

## Where the detail lives

- [data model](data-model.md): Projects, collections, tags, node fields, TaskGroups
- [persistence](persistence.md): schema, migrations, sanitize, filtering, creation
- [editing](editing.md): property panels, list rows, links, batch selection, search
- [task template](task-template.md): Project-scoped creation defaults
- [lists](lists.md): moving, recycle bin, TaskGroup rows and visibility
- [dependencies](dependencies.md), [recurring tasks](loop.md), [health](health.md)
- [views](views.md) and [flow](flow.md) for the read-only surfaces
- [daily work report](report.md) for REPORT data and layout
- [undo](undo.md): per-browse-mode undo stacks and their recorded commands
- [worker hub](../../workers/todo-ai-helper.md) for today brief generation
- [external links](../../tools/external-links.md) for the URL contract
- [workspace data](../../desktop/workspace.md) for document scope and export
