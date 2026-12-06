# Daily work report (REPORT)

REPORT reviews one **report day**. It is not the active-Project scope of
EDIT / KANBAN / VERSION and it is not necessarily the clock's current day: the
report date is frozen for the app session so a late-night review does not jump
to a new, empty day at midnight. The page has three columns: a fixed heat
panel, a scrollable seven-day timeline and the report-day paper with an optional
AI review.

## Files

- data builder: `src/renderer/src/features/todo/report.ts` (pure, no Vue / store
  imports)
- report-day session: `src/renderer/src/features/todo/report-session.ts`
- AI prompt / parser: `src/renderer/src/features/todo/report-ai.ts` (pure)
- AI state / cache / one-shot call: `src/renderer/src/features/todo/useTodoReportAi.ts`
- page: `src/renderer/src/views/todo/TodoReportView.vue` (Business and Sci-Fi
  variants share it)
- mode registration: `TODO_BROWSE_MODES` in
  `src/renderer/src/features/todo/model.ts` (`report` sits directly after
  `version`); the shared switch, ← / → cycle and `lastBrowseMode` validation
  derive from that list

## Report day

- `todoReportDate` is a session-level ref initialized to the local today when
  the first REPORT mount in this app session happens. It deliberately **does not
  advance at midnight**.
- the page header, paper, AI review, heat panel and timeline all use that date;
  `todayActual` is tracked separately only to decide whether the report day is
  the real today and to draw the `NOW` line.
- when the report day is not the real today, the page kicker shows
  `REVIEWING <date>`, the heat panel's last column says `REPORT` and the
  timeline's last section says `REPORT DAY`. When it is the real today those
  labels read `TODAY`.
- the timeline header's `TODAY` / `GO TO TODAY` button resets the session date to
  the real today, recomputes the report, loads the AI cache for the new date and
  scrolls the timeline to the new report day. When the report day is already
  today, the button just scrolls the timeline back to that day.
- app restart / a fresh renderer starts on the actual today; the report date is
  not persisted to localStorage. There is no arbitrary date picker.
- the timeline always draws the full 00:00 → 24:00 of the report day. Hours after
  `now` (only meaningful when the report day is today) have ticks but no
  content. The seven-day range ends at the report day, so future days are not
  shown.

## Data

`buildTodoDailyReport({ items, trash, projects, versionTitleById,
tagTitleById, now })` is fed the report-day noon, so it returns that day:

- **the report day's completions** = Tasks with `status === 'done'`, a local-day
  `completedAt` matching the report date, and no `loopTemplateId`, collected
  from live `items` **and** `trash` snapshots. `CLEAR COMPLETED` moves finished
  Tasks to Trash, so reading only `items` would blank the report as soon as the
  day is tidied. Duplicates are deduped by Task id; a live Task wins.
- **LOOP instances are always excluded.** Completing one retires the Task,
  removes it from `items` and intentionally writes no `completedAt`, so there is
  no completion moment to report.
- **reopen** clears `completedAt`: a Task that was completed and then reopened
  and is still open does not appear; completing it again records only the latest
  moment.
- **archived Projects** are included and marked `ARCHIVED`; **deleted Projects**
  have no live Tasks, so they do not appear.
- the only time evidence is `completedAt`. The app does not track work sessions,
  so REPORT describes completion rhythm, not time spent working. The builder
  keeps legacy date-only timestamps at local midnight and marks a Task without a
  usable time (`minutes: null`) so it still appears in the paper.
- derived output: the report day's chronological events, per-Project sections
  (completion count, tag / version / milestone metadata, live open / overdue /
  due-today counts), first / last completion, longest gap between consecutive
  completions, Project switch count, a 48-cell half-hour bucket array, a
  seven-day 168-hour bucket array (`days168`) for the heat panel, a seven-day
  event list with full metadata (`weekEvents`) for the timeline, a filtered
  seven-day heat event list (`heatEvents`) for the AI prompt, and a `signature`
  of the completion set plus backlog counts and seven-day heat events (used for
  the AI cache stale check).

## Layout

One page header (kicker, title, report-day completed / projects / switches
summary), then one row of three columns:

- **left — heat panel.** Fixed 168px, not resizable, always visible. The content
  is left-aligned with a 54px day-label column, a 6px gap and 10px padding; the
  block is 148px wide and fills the panel's inner width, so there is no unused
  left gutter. It shows the last seven report-relative days (oldest first,
  report day last) stacked vertically; each day is a **6-column × 4-row tile
  group** of 24 fixed **13px** square hour cells, filled **row-major**: the first
  row is 00–05, the second 06–11, the third 12–17 and the fourth 18–23. The day
  label sits to the left; each cell's native tooltip carries the exact date /
  hour / count, so no column header is needed. The report day's label and tile
  group are accent-outlined. Cells keep a square shape instead of stretching.
  The four-level ramp is scaled against the busiest hour in the seven-day window.
- **middle — timeline.** A resizable panel (default 30% of the row, 24–40%,
  minimum 240px) with its own header (`TIMELINE · range`, weekly event count and
  the `TODAY` / `GO TO TODAY` button). The body scrolls vertically through the
  seven day sections; each section has a sticky date / weekday header. The time
  axis is a **24px heat band**: each of the 24 hours contributes its own
  `0–4` level (the same levels as the heat panel), sampled at the hour centre
  into one continuous gradient, so adjacent hours blend instead of breaking into
  separate segments. A day with no completions is uniformly faint with no accent
  gradient; an active day shows clear hot hours and smooth transitions. The band
  carries **one dot per local hour**, labelled with that hour's completion count.
  Every hour with completions gets **one permanent info block**: a compact header
  (hour label + task count) and one row per task (exact time, title, Project,
  trashed / milestone). Its height is `24 + 18 × tasks`; blocks alternate left /
  right when both sides fit (two-sided width ≥ 110px), otherwise all blocks sit
  to the right. Blocks on the same side keep a 6px gap and are pushed downward in
  hour order; the day section grows when the stack needs more room, while the
  axis stays a consistent 420px time scale. There is no hover tooltip and no
  density ribbon: the heat band owns the density and the hour blocks carry the
  detail. The current time is a dashed line only when the report day is the real
  today. The timeline header has a **`TASKS` / `HEAT` toggle**. `TASKS`
  (default) draws the hourly dots, hour info blocks and leader lines; `HEAT`
  hides all three and collapses each day section to the 420px band plus its 16px
  bottom padding, leaving only the heat band, time ticks, `NOW` line and sticky
  day header so the weekly heat rhythm can be read without task marks. The state
  is remembered per Workspace as `ditto:tasks:report-blocks:<workspaceId>`
  (`shown` / `hidden`).
- **right — paper.** A fixed AI bar, then the newspaper-style read-only page:
  masthead with the report date, weekday, first / last completion, longest gap
  and the open backlog of the Projects worked on that day; one section per
  Project ordered by completion count (ties: first completion). Rows show
  `HH:mm`, title, `TRASHED` / `MILESTONE` / version / tag chips; the section
  footer shows remaining `OPEN` / `OVERDUE` / `DUE TODAY` counts. A day with no
  completions shows an empty state.

The heat panel is fixed width; the resizer only separates the timeline from the
paper. The timeline width is remembered per Workspace as
`ditto:tasks:report-split:<workspaceId>` (double-click resets, keyboard
adjustable). The timeline scrolls to the report-day section on mount and on
workspace changes; it is not auto-scrolled when midnight passes.

Read-only: REPORT never navigates, edits, completes or deletes. Completing a Task
anywhere else updates it immediately through the store.

## AI review

- the right panel has a fixed AI bar: status (`NOT GENERATED` /
  `GENERATING · n CHARS` / `GENERATED HH:mm` / `CANCELLED` / `ERROR`), a `STALE`
  chip, the current provider / model / exclusion count, and
  `CONFIG` / `GENERATE` (`REGENERATE`) / `CANCEL`
- `CONFIG` opens a small popover: provider (the four shared `AI_PROVIDERS`),
  model id (defaults to the provider's configured model) and a Project exclusion
  list. The list contains Projects with completions in the report day's seven-day
  window (plus the report day); an excluded Project still renders in the paper
  but is removed from the prompt data, including the seven-day heat
- generation is **manual only**. It is disabled when the report day has no
  completions or every Project is excluded; nothing is generated on mount, mode
  switch or data change
- the prompt includes the report day's filtered completions (title, `HH:mm`,
  milestone / version / tags), per-Project remaining counts, the 48 half-hour
  buckets and the filtered seven-day 24-hour heat, plus a data note that only
  completion moments exist. The system prompt requires Chinese Markdown with
  `## 今日概览`, one `### <Project>` block per Project in input order and
  `## 工作模式建议`; it forbids claiming slacking / focus time and caps the
  response at 600 characters
- parsing: overview / per-Project blocks / advice are split by headings. A
  response that does not use the structure at all is rendered as one fallback AI
  block, so content is never lost. Project blocks are assigned by order when the
  count matches, otherwise by normalized title with a sequential fallback
- the overview renders under the masthead, each Project summary under its Project
  heading, and the advice after the last Project. Project summaries of excluded
  Projects are hidden
- result cache: `ditto:tasks:report-ai-cache:<workspaceId>:<YYYY-MM-DD>`
  (localStorage, the last seven days are kept). A cache stores the Markdown,
  generation signature, `generatedAt`, provider, model and the AI input Project
  order. Changed data / provider / model / exclusions marks it `STALE`; the user
  regenerates manually. Generated text is never written into the Workspace,
  `.ditto` or cloud sync
- config: `ditto:tasks:report-ai:<workspaceId>` (provider, model, excluded
  Project ids). It is machine-local and per Workspace; the API key stays in the
  machine-level AI config

## Theme

The scoped layout uses semantic tokens; the density scale reuses the same
`--heat-color` (accent) ramp as `CompletionHeatmap` (26 / 48 / 72% mixes plus
`--heat-hot`). Hangar, Retro-Futurism and Techwear carry heat-panel, timeline
hourly heat band, hourly info blocks, leader lines, sticky day header, chip, AI
bar / config and AI review block material in `themes/*-ui.css`; Techwear maps the
density ramp, legend, report-day frame, band heat and AI review marker to
`--tw-neon` while keeping dots on the neutral accent. Studio and Echo are
token-only.

## Limits / not implemented yet

- emptying the Trash (or deleting a Trash entry) permanently removes those
  completion snapshots, so they disappear from REPORT as well
- the report day is session-frozen; at midnight the page keeps reviewing the
  previous day until `TODAY` is pressed. There is no arbitrary date picker and
  the report day is not persisted across app restarts
- the timeline range ends at the report day; future days are not shown, and the
  remaining hours of the report day are ticks only
- AI generation is manual and its result is machine-local; clearing browser
  storage removes the settings and cached reviews, and the next generate fetches
  a fresh result. Provider / network / quota errors are surfaced in the AI bar
- the AI prompt only contains completion moments, not work sessions; the prompt
  therefore asks for rhythm observations instead of focus-time or slacking claims
- REPORT is outside the automated screenshot matrix
