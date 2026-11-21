# Completion history and project health

Completion history is a separate document, and project health is derived from it plus the live task
snapshots. The same history drives the header heatmap, so the two surfaces share one persisted
source while the scores themselves stay in memory.

## The todo-health document

- completion history is a separate document: `<workspace>/modules/todo-health.json`, key
  `todo-health`, not part of `todos.json` and not governed by its schema
- data (schema 2): `seeded`, `completionDays` (local `YYYY-MM-DD` + per-Project counts), `healthDays`
  (one overall score per active Project per local day, trailing 7 days), `weights`,
  `lastCalculatedOn`
- completion history is retained for 400 days
- schema 1 documents load with an empty `healthDays` array

## Today's entry

- today's `healthDays` entry is rebuilt from the current snapshots on hydrate, date rollover and
  every TODO mutation
- it is overwritten, never appended twice, and Projects with an `insufficient` score are omitted
- a one-minute renderer clock records a new day when the app stays open across midnight

## Seeding and counting

- when the document is first created, history is seeded from the currently retained Tasks whose
  `status` is `done`, using `completedDate` then `completedAt`
- later “clear completed” actions intentionally do not remove history
- open → done records +1 on the local completion date
- done → open records -1 on the original completion date
- completed LOOP instances are retirement records: they increment the template's `completedCount` and
  do **not** add to completion history or the day's completed total
- counts never go below zero and empty days are removed

## Independent writes

- the two document writes are independent
- workspace switch / module reload / cloud pull flush and reload `todos.json` and `todo-health.json`
  together

## Health model

- pure calculation lives in `features/todo/health/model.ts`
- the primary API is `calculateProjectHealth(project, nodes, completionDays, today, weights)`; the
  batch helper `calculateWorkspaceHealth` maps active projects only
- all dimensions are absolute, so adding or improving another Project never changes this Project's
  score

### Dimensions

- **activity**: latest of Project `lastActivityAt/createdAt/updatedAt` and all node
  `createdAt/updatedAt/completedAt`; 14 days = 1, 30 days = .5, 60 days = 0, linear between
- **stale open**: average age score of open Tasks since `createdAt` using the same 14/30/60 decay
- **overdue**: `1 - overdueOpen / open`
- **due week**: `1 - dueThisWeek / open`, with the week running from today through local Sunday
- **scheduling**: `scheduledOpen / open`; an open Task is scheduled only when `dueDate` is set. A
  project with no open Tasks is 100 (nothing left to schedule)
- **completion trend**: `(recent7 + 1) / (recent7 + previous7 + 2)`; no completion history → N/A
- **date churn**: average number of post-creation date edits per Task
  (`sum(dateChangeCount) / taskCount`). The score is linear from 0 edits = 1 to 3 edits per Task = 0;
  more rescheduling always lowers the score. Editing `dueStartDate` and `dueDate` in one update still
  counts once, and the initial creation dates are not changes. A Task's counter lives in `todos.json`
  (schema 26) and is not reset by reopen / complete

### Weights and coverage

- default weights: activity .2, staleOpen .16, overdue .22, dueWeek .12, scheduling .09,
  completionTrend .11, dateChurn .1
- overall = weighted average over available dimensions only, rounded once to 0–100; `coverage`
  reports the available weight share
- an empty Project with no history returns `insufficient` and `overall: null` instead of a
  misleading 100
- health documents written before date churn (schema 2 weights without `dateChurn`) reset their
  stored weights to the current defaults, matching how the scheduling dimension was introduced

## Health store

- `features/todo/health/store.ts` hydrates after the TODO store, recalculates snapshots on launch,
  stores `lastCalculatedOn`, and refreshes in-memory snapshots on every TODO mutation
- snapshots are derived memory state; the persisted source is completion history and daily overall
  scores
- workspace export / import already includes every document under `modules/`, so `todo-health.json`
  travels with the workspace bundle

## Trend

- `calculateProjectHealthTrend(days, projectId, today)` returns today's overall score minus a
  recency-weighted average of the recorded week: yesterday weighs 6, six days ago 1, and missing
  days drop out
- both today and at least one earlier day are required
- `healthTrendLevel` maps the change to five levels: `> 10` → 5, `> 5` → 4, `> -5` → 3, `> -10` → 2,
  otherwise 1
- the panel renders two green up arrows / one green up arrow / nothing / one red down arrow / two red
  down arrows
- arrow colours use `--health-high` / `--health-low` because some themes (Hangar / Retro-Futurism)
  intentionally map `--success` to ink

## Panel and ranking

- `TodoProjectHealthPanel.vue` sits directly below `LOCAL PROGRESS` in the EDIT right rail (no
  selected Task); the old empty `TASK DETAIL / NO SELECTION` placeholder was removed, while a
  selected Task or Group still opens its editor
- the panel leads with the large overall score and bar, then the seven dimension rows and coverage
- the score row's right side holds `OVERALL` and the 7-day trend arrows; the tooltip reports the
  point change and sample count
- colour is a per-theme interpolation from `--health-low` to `--health-high` by the 0–100 score;
  `color-mix(in srgb, ...)` is applied per overall score and per dimension row so low scores read
  red and high scores read green
- STATS renders completion ranking and `TodoProjectHealthRanking.vue` in a two-column
  `.project-rankings` grid (stacked under 980px); the health ranking defaults to descending and
  exposes a `HIGH → LOW` / `LOW → HIGH` toggle, and both lists emit `openProject`
- STATS layout and the other browse modes are covered in [views](views.md)

## Completion heatmap

- data builder: `features/todo/heatmap.ts` (pure, no Vue/store imports)
- store adapter: `features/todo/useTodoHeatmap.ts`
- presentational component: `components/CompletionHeatmap.vue`
- window: trailing 12 calendar months ending today; the oldest month drops after a month rollover
- scope: all Tasks in the Workspace, regardless of Project or archive state
- counts use `completedDate`; reopened tasks have no completion count
- `maxDaily` is the largest single-day count in the window; `count > 0` maps to levels 1-4 with
  `ceil(sqrt(count / maxDaily) * 4)`, while `count = 0` stays level 0
- each month is a 7-row grid filled sequentially from day 1: each column is one consecutive 7-day
  block, with no weekday alignment and no leading blanks; only the final column can have transparent
  tail cells
- square day cells: 8x8 px at wide widths, 6x6 px below 1280 px, with a 1.5 px radius; the stats page
  opts into a 14x14 px large mode (10x10 below 1280 px, 8x8 below 1000 px)
- the Task pages render the bare heatmap inside the header's middle column; the Dashboard or future
  surfaces can use the framed default mode
- Business uses the theme accent for levels; Sci-Fi uses the red accent with a restrained
  `box-shadow` bloom on level 2-4 cells
- month labels use short month + two-digit year (`NOV '25`) so twelve blocks fit in the header
  without wrapping at the default window width
- the composable refreshes the window once a minute so midnight / month rollover is picked up without
  a reload
- clicking a day with completions emits `selectDay(date)`; the Task page and Stats page both open
  EDIT and set an ephemeral `completedOn` date filter
- the filter prefers the active Project when it has completions that day, otherwise jumps to the
  first Project that does
- a `COMPLETED ON` banner shows the date, Project and visible Task count, with an explicit clear
  action; future days and days with no completions are disabled
- the completed-day filter is session-only; it is not written to `todos.json`, and clearing the date
  (banner, `CLEAR` or resetting the view) restores the normal filter state
- the component only consumes data; the Dashboard or future surfaces can reuse the builder and the
  component
