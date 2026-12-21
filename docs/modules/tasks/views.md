# Browse modes and analytic views

Tasks has nine browse modes behind one shared switch, and the read-only modes reuse cross-mode
helpers instead of mutating Task data. The active mode is stored in the Workspace Tasks document;
the tool ranges and selected days described here are session-only UI state.

## Browse modes

- `features/todo/browse-mode.ts` owns the shared mode ref and the switch order, also used by the
  ← / → shortcut; the modes are `edit`, `kanban`, `version`, `report`, `stats`, `gantt`, `calendar`,
  `loop` and `flow` (VERSION is the third slot, directly after KANBAN, and REPORT follows VERSION)
- the switch sits in each Task page top bar; shared `TodoModeSwitch.vue` avoids a new row
- the mode lives in `todos.json` as `lastBrowseMode` (schema 30): entering Tasks restores the view
  of the current Workspace, and switching views uses the same debounced save as the filter. The
  value therefore travels with `.ditto`, Folder cloud and Git cloud instead of staying machine-local
- a schema-29 Workspace is seeded once from the legacy `ditto:tasks:browse-mode` localStorage key
- ← / → cycle the views in switch order, with wrap-around. The shortcut is ignored while text
  input / `<select>` / contenteditable has focus, while any dialog or popup menu (modal, date
  picker, select, tag filter, command palette) is open, and with Ctrl / Cmd / Alt held; FLOW is
  part of the cycle
- the [Project Repository](repository.md) is a large Modal opened from the Project rail, not a
  browse mode. It keeps the Tasks page underneath and closes back to the current mode.
- each theme view keeps the top bar and branches its body: `edit` renders the existing editor, `stats` renders `TodoStatsView`, `gantt` renders `TodoGanttView`, `calendar` renders `TodoCalendarView`, `version` renders `TodoVersionView`, `report` renders `TodoReportView`, `kanban` renders `TodoKanbanView` with the active theme variant, and `loop` renders `TodoLoopView`
- FLOW is the one exception: `flow` replaces the whole Tasks surface and deliberately does not render the Tasks top bar, header, Project rail or side panel. It uses `TodoFlowView`, whose floating panel owns Project selection and `BACK TO EDIT`; the global app HeaderBar and StatusBar remain
- switching modes resets the Task page scroll container to the top
- the mode is Workspace data (see [persistence](persistence.md)); the `version`, `loop` and `flow`
  surfaces are covered in [versions](versions.md), [recurring tasks](loop.md) and [flow](flow.md)
- undo is scoped to the active mode: each mode owns its own stack, so a FLOW drag cannot be undone from EDIT or KANBAN — see [undo](undo.md)

### Shared task modal

`TodoTaskModal` is mounted once outside the mode branches, so EDIT and KANBAN share the same modal. The caller supplies `initialProjectId` / `initialGroupId` / `initialDueDate` plus optional `lockProject` / `lockGroup` / `taskOnly` flags:

- EDIT root add: Project locked, TaskGroup editable
- EDIT `ADD SUBTASK`: both Project and TaskGroup locked to the selected group
- KANBAN column add: Project and TaskGroup editable, task-only, due date prefilled by column
- FLOW right-click create: FLOW mounts its own `TodoTaskModal` with Project locked to the FLOW Project and `taskOnly` enabled
- the task form shows PROJECT / VERSION / TASK GROUP in one row: VERSION lists the selected Project's release codes plus `NO VERSION`, resets when the Project changes, and is hidden when creating a TaskGroup
- VERSION's `NEW TASK` mounts the same modal with the Project locked and the selected version prefilled through `initialVersionId`

### Cross-mode helpers

Cross-mode jumps use three shared helpers in `useTodoView`:

- `focusTask(id)` sets the owning Project (archived view included), selects the Task and resets filters only when they would hide it
- `focusProject(id)` activates a Project for the ranking jump
- `focusCompletedDay(date)` applies the ephemeral completed-date filter and picks a Project with completions that day

Both theme pages pass these helpers to Stats / Gantt / Calendar through events, then switch to EDIT; the read-only modes never mutate Task data themselves.

## Global stats

- data builder: `features/todo/stats.ts` (pure, no Vue/store imports); store adapter: `features/todo/useTodoStats.ts`, which refreshes the date window once a minute; page: `views/todo/TodoStatsView.vue`, with section components `TodoProjectActivityChart.vue` and `TodoProjectRanking.vue`
- scope: all Tasks in the current Workspace; the heatmap and totals include archived Projects
- totals: DONE / TOTAL, completion %, OPEN, DUE TODAY / OVERDUE, active and archived Project counts
- peaks: maximum single-day completions, maximum consecutive-7-day completions, the active-day count and current / longest completion streak, all inside the trailing 12-month window
- momentum: `recent7` = completions in the last seven days; `max7` = maximum completion count in any seven consecutive days in the window; `activityRate = round(recent7 / max7 * 100)`
- other momentum values: previous seven days, delta, and 30-day average completions per day; 7-day windows are true sliding windows, not calendar-week buckets
- project activity: each Project carries `lastActivityAt`, touched by Task completion / reopen, Task or group creation, Task or group deletion and clear-completed
- `lastActivityAt` intentionally ignores title, notes, priority, due-date and project metadata edits; task moves are not counted as activity in this version
- legacy / imported Projects without the field fall back to the latest task `createdAt` or `completedAt`; otherwise editing metadata cannot reorder the activity chart
- the activity bar chart shows the 10 most recently active Projects with at least one Task, sorted by `lastActivityAt`; bars show total Tasks with DONE / OPEN segments and mark archived Projects
- completion ranking covers active Projects with at least one Task, sorted by completion percentage; the list shows the first 10 and expands to all active Projects
- Project completion is `round(done / total * 100)`; archived Projects are excluded from ranking
- ranking rows are clickable: the row emits `openProject(id)`, the Task page switches the active Project (including the archived view when needed), clears any completed-day focus, and opens EDIT

## Gantt

- data builder: `features/todo/gantt.ts` (pure, no Vue/store imports); session adapter: `features/todo/useTodoGantt.ts`, which keeps range, scope and length mode for the current app session only; page: `views/todo/TodoGanttView.vue`
- themed toolbar controls: `TodoSelect.vue` for Project scope and `TodoDatePicker.vue` for FROM / TO; the Gantt does not use native `<select>` or date-picker popups
- scope: `ALL PROJECTS` grouped by Project, or one Project selected from the Gantt toolbar; archived Projects are included and tagged `ARCHIVED`
- `PLANNED`: `dueStartDate ?? createdDate → dueDate ?? completedDate`; includes open Tasks when they have an expected end, and completed Tasks; Tasks with neither expected nor actual end are excluded
- `ACTUAL`: `createdDate → completedDate`; only completed Tasks are included
- if the computed end is before the start, the bar is clamped to one day
- time range: inclusive `FROM` / `TO` themed date pickers with month/year navigation; presets `LAST 30 DAYS`, `THIS MONTH`, `LAST 3M`, `THIS YEAR`, `ALL`; the default range is the trailing 30 days ending today (`ganttAddDays(today, -29)` → `today`), so work that started at the end of the previous month is visible without touching the range
- `ALL` uses the builder's pre-range bounds for the active scope and length mode; bars crossing the range are clipped to the range edges and tasks outside are omitted
- rows: leaf Tasks only, grouped by Project in global mode, sorted by effective start date
- timeline: day-accurate, month headers, horizontal scrolling, sticky left label column and sticky header; day width is bucketed from the range length
- layout: the view is a flex column that fills the remaining Tasks-page height; the page header and toolbar stay fixed, the card is `flex: 1` with `min-height: 0`, and only `.gantt-chart` scrolls
- the page itself must not gain a vertical scrollbar when there are many rows; the legend stays visible below the chart
- read-only: no drag, resize, dependency editing or date mutation

### Dependency lines

- `GanttBar` carries `dependsOn`; `buildTodoGantt` reports `dependencyCount` for edges whose source and target bars are both visible under the current range / mode / Project scope
- `TodoGanttView.vue` measures rendered bars (`data-gantt-bar-id`) and draws an absolutely positioned SVG layer inside `.gantt-chart`
- coordinates are content coordinates (chart scroll offsets are removed), so scrolling moves lines and bars together without a remeasure; bars, group headers, sticky labels and the sticky header are all layered above the line layer
- `ganttDependencyPath` routes each line orthogonally: source bar end → vertical corridor → target bar start. The final segment always runs left-to-right into the target so the arrowhead points at the dependent bar; overlapping / backward dependencies use a corridor just left of the target
- only direct dependencies are drawn; a line is skipped when either endpoint is omitted by the current range, ACTUAL mode or Project scope
- the data model is project-scoped, so lines never cross Projects; the layer is `pointer-events: none` and has no drag, edit or hit target
- line colour is the theme accent (`business` blue-grey, Sci-Fi red, Hangar blue, Retro-Futurism red); the footer shows the visible dependency link count
- bars are buttons: clicking one emits `openTask(id)`; the Task page selects that Task, switches to its Project (archived included) and opens EDIT, keeping existing filters unless they would hide the Task
- theme variants share the page; Business uses the accent fill, Sci-Fi uses the red fill with a restrained bloom
- range / scope / length state survives switching EDIT / STATS / GANTT but resets when the app restarts; the dependency contract is in [dependencies](dependencies.md)

## Calendar

- data builder: `features/todo/calendar.ts` (pure, no Vue/store imports); session adapter: `features/todo/useTodoCalendar.ts`, which keeps the current month and selected day for the current app session only; page: `views/todo/TodoCalendarView.vue`
- layout: Header, then a two-column body — roughly 80% month calendar and the remaining column for the selected-day status and cards
- calendar: Monday-first week, 7 columns, dynamic 4/5/6 week rows; adjacent-month days are displayed muted and disabled and never contribute counts
- month controls: previous month, next month and `TODAY`; the default month/day is the current month and today
- scope: all Projects in the current Workspace, including archived Projects
- three daily metrics: `START` = `dueStartDate ?? createdDate`, `END` = `dueDate` only, `DONE` = `completedDate`
- a Task can match several metrics on the same day; it still produces one card with multiple tags, while each metric count is incremented independently
- day cell: date number plus START / END / DONE counts; today and the selected day have distinct states
- cells with `markCalendar` Tasks also get an accent tint and a vertical list of up to three Task titles; the mark date is `dueDate ?? dueStartDate`, titles are sorted by priority then title and capped at three, and a Task without either date has no Calendar mark. Completed Tasks keep their END / DONE counts but are no longer listed in the cell, so a finished Task does not linger in the month grid
- `markCalendar` is a Task-only boolean (schema 25, default `false`), toggled in `TASK SETTINGS`; it has no completion or dependency semantics and does not appear on TaskGroups
- right column: fixed selected-day header and three-metric status, followed by an internally scrolling card list; the page itself must not scroll because of card volume
- the card list starts with a `+` add tile, the same control as the KANBAN column add: clicking it emits `createTask(date)` for the selected day and the page opens the shared `TodoTaskModal` with Project and TaskGroup editable, `taskOnly`, `initialDueDate` = that day and `markCalendar` set on the created Task. The rule lives in the Business / Sci-Fi pages, so Hangar / Retro-Futurism / Techwear inherit it
- only creation goes through the modal; the Calendar still never edits existing Task data
- cards: title, notes, Project title, archived marker and metric tags
- cards are keyboard-focusable buttons: clicking / Enter / Space emits `openTask(id)` and jumps to the Task in EDIT, switching Project when necessary
- ephemeral state: month and selected day survive browse-mode switches but reset when the app restarts

## Version roadmap

- page: `views/todo/TodoVersionView.vue` (Business / Sci-Fi variants); pure layout builder: `features/todo/version-timeline.ts`; completion rule: `features/todo/version.ts`
- layout: a left backlog rail plus a vertical timeline. The rail has its own Project switch (VERSION does not change the page's active Project), an `EDIT` button that switches to EDIT with that Project active, a count and every **open Task with no `versionId`** in that Project. The rail is persistent and collapses to a 36px strip (remembered per Workspace as `ditto:tasks:version-rail:<workspaceId>`). The selected Project is remembered per Workspace in machine-local `localStorage` (`ditto:tasks:version-project:<workspaceId>`) and restored on the next visit; a removed Project falls back to the active Project
- the detail drawer has two render modes switched by one toggle in the stage bar (remembered per Workspace as `ditto:tasks:version-detail-mode:<workspaceId>`, with the docked collapse state in `ditto:tasks:version-detail-collapsed:<workspaceId>`): `FLOATING` is the original overlay that closes when another area is clicked; `DOCKED` is a persistent third column with its own `COLLAPSE` / expand strip that squeezes the timeline when the rail is open. In docked mode an outside click never clears the selection, and clicking a block expands a collapsed panel. The docked panel shows a `SELECT A VERSION BLOCK` empty state when nothing is selected
- the stage bar owns `NEW VERSION` and `NEW TASK`. `NEW VERSION` opens a small inline form (code + optional due date) and calls `createVersion`; a version without a date lands in the `UNSCHEDULED` strip
- `NEW TASK` reuses the shared `TodoTaskModal`, locked to the roadmap's Project and prefilled with the selected version (`initialVersionId`), so the task is created already inside that version
- dragging a rail Task onto a version block calls `updateNode(id, { versionId })`; the Task leaves the backlog and joins the version summary
- the timeline is vertical and scrollable; `DAY / 3 DAY / WEEK / MONTH / QUARTER / HALF YEAR / YEAR` change only the description density (pixels per day), never the Project's real duration. A fixed 320px scroll inset sits above the first tick so a tall DETAIL block is not pinned to the top edge and can be dragged towards an earlier date; the y↔date conversions subtract it. The selected scale and the `NORMAL / DETAIL` drawing mode are remembered per Workspace (`ditto:tasks:version-scale:<workspaceId>`, `ditto:tasks:version-drawmode:<workspaceId>`) so a theme switch or remount does not snap back
- the axis always includes today and the dated versions, with one unit of padding on both ends; ticks follow the scale and the `TODAY` marker is dashed
- every dated version is a point on the axis: its block sits at its `dueDate` (blocks alternate left / right) and can be dragged along the axis. Movement snaps to whole days, so one day is the smallest step; dropping writes the new `dueDate`
- versions without `dueDate` live in the `UNSCHEDULED` strip above the timeline; dragging one onto the axis sets its date
- the drawing mode is `BRIEF`, `NORMAL` or `DETAIL`. BRIEF draws only the code and description; NORMAL adds the meta row and the three newest Tasks plus a `+N MORE` line; DETAIL shows every Task. Blocks on the same side never overlap: a block that would collide is pushed down, its axis anchor stays on the due date, and the connector becomes a diagonal SVG line from the date point to the shifted block
- a version block has an explicit title bar (code, status and, for a completed version, a solid `--success` circle with a `--surface` check before the code) followed by the due date, `versionDescription`, `done / total` and the Tasks; the Task list is split by owning TaskGroup with a small group heading per section and a `ROOT` heading for ungrouped Tasks, and only groups carrying a visible Task are listed (`features/todo/version.ts`, `todoVersionTaskSections`). The SVG connector ends on the measured centre of this title bar, not on the middle of the growing block. Clicking the block (or an UNSCHEDULED chip) opens the VERSION detail drawer; the drawer title carries the same completed icon. Clicking a Task inside the block also opens the detail drawer; VERSION never navigates a Task click to EDIT
- the detail drawer edits `title` and `description` in place, shows every Task in the version, copies all Task titles (one per line) with `COPY`, and removes a Task from the version with `clearTaskVersion` (completed Tasks included; version membership is planning metadata, not Task content). It can also delete the whole version after a second click; referenced Tasks are not deleted and their `versionId` becomes `null`. The drawer is read-only for archived Projects. Each Task row has a completion switch (same `toggleTask` as EDIT) and a clickable title that opens the shared `TodoTaskSettingsModal`
- the bottom of the drawer has `GENERATE CHANGELOG`, which opens the standalone `TodoVersionChangelogModal`. An empty description generates immediately from every Task of the version (open or done, all treated as completed); an existing description is shown without calling AI until `REGENERATE` is clicked. The modal can switch provider / model and language (`中文` / `English`, a generation parameter only) and regenerate; the latest result writes into `description`. Empty versions and archived Projects disable the entry
- the drawer reuses the same TaskGroup split, but only groups holding a Task of this version get a heading (empty groups are hidden); Tasks whose parent is not a group land under a `ROOT` heading that appears only when such a Task exists. Every heading carries a `+` button that opens the shared task modal prefilled with this version and that group (`ROOT` passes no group); the `TASKS` head keeps its own `+ TASK`, which prefills only the version. Each Task row starts with a grip; dragging it onto another section calls `moveNode(id, groupId)` (`null` for `ROOT`), so regrouping reuses the store's tree order, dependency sanitize, save and undo. While dragging, a hidden `ROOT` surfaces as a trailing `MOVE TO ROOT` drop row so ungrouping stays reachable. The grip only shows when the Project has groups, and the drag payload is separate from the rail → block assignment drag
- clicking a blank part of the rail or timeline closes the detail drawer; clicks inside the drawer stop propagation, and version clicks keep their own behaviour
- version status: `UNKNOWN` when empty, `COMPLETE` when every Task carrying it is done, otherwise `IN PROGRESS`; `completeDate` is the last completed Task's date and only displays when complete
- archived Projects are view-only: backlog dragging, block dragging, creation, Task removal and version deletion are disabled
- version deletion is available in the Project editor and in the VERSION detail drawer; VERSION does not duplicate the full EDIT form
- VERSION is not part of the automated QA capture matrix yet

## Daily work report

- data builder: `features/todo/report.ts` (pure, no Vue/store imports); report-day session: `features/todo/report-session.ts`; page: `views/todo/TodoReportView.vue`
- scope: the report day's completed Tasks across all Projects (active, idle and archived). The view is workspace-wide and does not use the page's active Project.
- report day: `todoReportDate` is initialized to the local today when REPORT first mounts in this app session and does not advance at midnight. The page header, paper, AI review, heat panel and timeline all use it; `todayActual` is tracked separately only for the `NOW` line and the `TODAY` / `GO TO TODAY` button. Pressing that button resets the session date to the real today, reloads the new date's AI cache and scrolls the timeline to the new report day. App restart starts on the real today; there is no arbitrary date picker.
- source: live `items` plus `trash` snapshots, so `CLEAR COMPLETED` does not erase the day. Trashed Tasks keep their `completedAt`; duplicates are deduped by Task id and a live Task wins. LOOP instances are always excluded: completing one retires the Task without writing `completedAt`.
- the only time evidence is `completedAt`. There is no start / stop session data, so the surface describes completion rhythm, not working time.
- layout: three columns. The **heat panel** is fixed at 168px and always visible (no mode toggle): the last seven report-relative days, each a 6-column × 4-row group of fixed 13px square hour cells, filled row-major (row 1 = 00–05, row 2 = 06–11, row 3 = 12–17, row 4 = 18–23); the exact hour is in each cell's tooltip; the report day outlined and labelled `TODAY` (real today) or `REPORT`; the ramp scaled against the seven-day busiest hour. Its content is left-aligned (54px day label + 6px gap + 10px padding) and fills the panel inner width. The **timeline** is a resizable panel (default 30%, 24–40%, minimum 240px) containing seven day sections in a scroll container; each has a sticky date/weekday header and a 24px heat band as the 00:00 → 24:00 axis. The band samples the same 0–4 hourly levels as the heat panel at each hour centre into one continuous gradient: empty days are uniformly faint and adjacent hours blend instead of breaking into segments. The band carries one dot per local hour (with the hour's task count); every hour with completions gets one permanent info block with an hour header + task count and one compact row per task (time, title, Project, trashed / milestone), connected by a diagonal leader line. Block height is `24 + 18 × tasks`; blocks alternate left / right when both sides fit (two-sided width ≥ 110px), otherwise they all sit to the right. Blocks on the same side keep a 6px gap and are pushed downward in hour order; the day section grows to fit the stack while the time axis stays 420px. The timeline header's `TASKS` / `HEAT` toggle hides the dots, hour blocks and leader lines in `HEAT` mode and collapses each day to the 420px band (the state is remembered per Workspace as `ditto:tasks:report-blocks:<workspaceId>`). There is no hover tooltip; the band owns the density and the hour blocks carry the detail. The current time is a dashed line only when the report day is the real today. The timeline scrolls to the report-day section on mount / workspace change; midnight does not auto-scroll it. The **paper** is the read-only newspaper with the AI bar.
- split: the heat panel is fixed; the resizer only separates the timeline from the paper. The timeline width is remembered per Workspace as `ditto:tasks:report-split:<workspaceId>`; double-click resets it and the separator is keyboard-adjustable. The `TASKS` / `HEAT` visibility is remembered per Workspace as `ditto:tasks:report-blocks:<workspaceId>`.
- paper: masthead = report date, weekday, first / last completion, longest gap and the open backlog of the Projects worked on that day. Sections are ordered by completion count (ties: first completion); each lists `HH:mm`, titles, TRASHED / MILESTONE / version / tag chips, remaining open / overdue / due-today counts, and an `ARCHIVED` marker. A day with no completions shows an empty state.
- REPORT is read-only and never navigates or edits; completing a Task anywhere in Tasks feeds the report day immediately.
- AI review: pure prompt / parser `features/todo/report-ai.ts`, state and cache `useTodoReportAi.ts`, one-shot call through `window.ditto.ai.chat`. A fixed bar in the right panel shows the status, provider, model and exclusion count and hosts `CONFIG` / `GENERATE` / `CANCEL`. Generation is manual only and disabled on an empty report day or when every Project is excluded.
- the prompt receives the report day's filtered completions, per-Project remaining counts, the 48 half-hour buckets and the filtered seven-day heat. It asks for `## 今日概览`, one `### <Project>` block in input order and `## 工作模式建议`, forbids slacking / focus-time claims and caps the response at 600 characters.
- the response is split by headings into overview / per-Project / advice; a response without the structure falls back to one sanitized Markdown block. Overviews and advice use the shared `renderAssistantMarkdown` renderer.
- config (`ditto:tasks:report-ai:<workspaceId>`) stores provider, model and excluded Project ids; the result cache (`ditto:tasks:report-ai-cache:<workspaceId>:<date>`) stores the Markdown, generation signature, timestamp, provider, model and AI input Project order. Both are machine-local localStorage, per Workspace; the API key stays in the machine AI config.
- changing the data / provider / model / exclusions marks the cached review `STALE`; the user regenerates manually. Excluded Projects still render in the report but are removed from the prompt data, including the seven-day heat.
- REPORT is outside the automated screenshot matrix.

## Kanban / Focus

- data builder: `features/todo/focus.ts` (pure) and `features/todo/kanban.ts`; store adapters: `useTodoFocus.ts`, `useTodoKanban.ts`
- scope: leaf Tasks from non-archived Projects; completed Tasks are excluded from the board and only counted in `DONE TODAY`
- due buckets: `OVERDUE`, `TODAY`, `NEXT 3 DAYS`, `NEXT 7 DAYS`, `LATER`, `NO DATE`
- `focusScore = priorityWeight * 2 + urgencyWeight`: priority is high 3, normal 2, low 1; urgency is overdue 10, today 7, next3 4, next7 2, later 1, none 0
- columns are ordered by due bucket; cards within a column are sorted by score, due date, priority, created date and title
- cards are draggable between columns; dropping a card calls `updateNode(id, { dueDate })` with `kanban.ts` → `todoKanbanDropDueDate`: `today` → today, `next3` / `next7` / `later` → today +3 / +7 / +14 days, `none` → `null`
- a `markCalendar` Task keeps its manual date: the drag starts and the drop is accepted as a gesture, but the card falls back to its original column and a `CALENDAR TASK LOCKED` notice explains that its due date cannot be changed from KANBAN. The board never moves the card optimistically, so no date is written
- `canTodoKanbanDrop` rejects `overdue`, so an overdue card can be dragged out but nothing can be dropped into OVERDUE; same-column drops are a no-op
- the dragged card is dimmed and valid columns highlight through `is-drop-ready` / `is-drop-target`; click handlers ignore the click that follows a drag
- `TodoKanbanView.vue` card clicks are read-only: clicking a card opens the Task in EDIT and switches to its Project; saved EDIT filters are kept unless they would hide that Task, in which case they are reset so the clicked Task is selected and visible
- TODAY / NEXT 3 DAYS / NEXT 7 DAYS / LATER also render a `+` add tile after their cards (or at the start of an empty column); the tile opens the shared task modal with both Project and TaskGroup editable and `dueDate` prefilled with `localDateOffset(0 | 3 | 7 | 15)`
- OVERDUE and NO DATE stay add-free because they have no meaningful default due date
- `NewTodoInput.projectId` lets the KANBAN modal create into a Project other than the active one; `createNode` resolves that Project, validates the parent Group against it and updates its activity timestamp without switching the active Project

## Dashboard Today Brief

- Dashboard `TODAY BRIEF` renders the Worker output and falls back to the focus builder while the output is missing or unavailable; the Worker side is documented in [todo AI helper](../../workers/todo-ai-helper.md)
- Business / Sci-Fi use the sequential borderless list, Hangar uses its own technical-poster branch and Retro-Futurism uses the paper engineering-log branch
- the whole surface is a single link to Tasks, with no nested action; it never changes the browse
  mode, so the entry restores the Workspace's last view like every other Tasks entry point
- Business keeps the existing blue focus tile (`--accent-fill` / `--on-accent` / OrbitArt), while Sci-Fi, Hangar and Retro-Futurism reuse their existing focus slots
- the widget's tokens are overridden from the host tile via `:deep()`
- the board and Dashboard Today Brief intentionally exclude archived Projects
