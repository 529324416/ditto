# Recurring tasks

LOOP turns a template into fresh Tasks on a schedule, with the recurrence math kept in a pure module
and generation owned by the store. Templates live in the task document alongside the [task and group
tree](data-model.md); the LOOP view never creates Tasks itself.

## Template fields

A `TodoLoop` stores:

- `id`, `title`, `notes`, `priority`, `tagIds`
- target `projectId` / `parentId`
- `enabled`
- `allowMulti` (default `false`; when true, open instances no longer block generation)
- `frequency` (`daily` / `weekly` / `monthly`), `interval`, ISO `weekdays` (1 = Monday), `monthDay`
- `startDate`, `lastGeneratedOn`, `lastCheckedOn`, `completedCount`
- timestamps

## Recurrence anchoring

Recurrence is anchored to `startDate`:

- daily: every `interval` days from the start date
- weekly: within active weeks counted from the Monday of the start week; `weekdays` may contain
  several days and defaults to the start weekday
- monthly: in active months counted from the start month, on `monthDay` (which defaults to the start
  day); a month shorter than `monthDay` is skipped

## Pure date API

`loop.ts` owns the pure date math:

- `latestTodoLoopOccurrence`
- `nextTodoLoopOccurrence`
- `matchesTodoLoopDate`
- `describeTodoLoop`
- `planTodoLoopRefresh`

## Refresh

- `hydrateTodoStore` evaluates templates on launch
- the LOOP logical day starts at **06:00 local time**, not midnight: a check at 05:59 still belongs to
  the previous day, and the new day's occurrence is generated at 06:00
- a one-minute renderer clock calls `refreshTodoLoops()` so an app left open across the boundary
  catches up without a reload
- each enabled template is evaluated at most once per logical day and stores `lastCheckedOn`
- disabled templates are skipped entirely and keep their existing history

## Generation

A Task is created only when all of these hold:

- the template is enabled
- the latest due occurrence is newer than `lastGeneratedOn`
- the target Project is live and not archived
- the template has `allowMulti` on, or it has no open generated Task (`loopTemplateId`)

The generated Task inherits title / notes / priority / tags, gets `dueDate` = occurrence date, and is
created at the target TaskGroup or Project root.

## Allow multi

- `allowMulti` defaults to `false`: at most one generated Task stays open, and a due date that arrives
  while an earlier instance is still open is skipped
- with `allowMulti` on, every due occurrence creates its own Task even while older instances are
  unfinished, so "do 10 push-ups / 3 pages" daily increments stack up
- it is still one Task per occurrence date, and the 06:00 logical day plus the no-backfill rule stay
  unchanged: a multi-day gap creates only the latest occurrence
- turning it on forces one immediate re-evaluation. `lastGeneratedOn` is preserved, so an occurrence
  already generated today is not duplicated, while a date previously skipped because an older
  instance stayed open can be created right away
- turning it off affects future generation only; Tasks that were already generated stay

## No backfill

- missed periods are not backfilled: a multi-day gap creates at most the latest occurrence
- without `allowMulti`, a template with an open instance stays blocked until that instance is
  completed; the next launch or the next 06:00 boundary then creates the next occurrence
- with `allowMulti`, each new logical day creates that day's occurrence while older open instances
  keep accumulating; days the app was closed are still not backfilled

## Completion as retirement

- completing a generated Task is a retirement, not a normal DONE state
- `toggleTask` increments the template's `completedCount`, removes the Task from `items` and never sends it to the recycle bin; it does not add to the daily completion history (recurring work is tracked on the template instead)
- `lastGeneratedOn` stays so the same occurrence is not recreated
- the v19 → v20 migration performs the same retirement for existing done Tasks with a
  `loopTemplateId`, counting them into their template

## Enable, disable and delete

- enabling / disabling is a template-level switch, not a delete: `updateLoop` persists
  `enabled: false` and stops generation
- re-enabling clears `lastCheckedOn` so the template is evaluated immediately, but `lastGeneratedOn`
  is preserved; a completed occurrence that was already generated is therefore not generated again
  when the template is paused and resumed on the same day
- deleting a template only removes the template: generated Tasks keep their `loopTemplateId` and are
  never deleted
- a stale TaskGroup reference falls back to the Project root on sanitize
- deleting a Project removes its templates, and their generated Tasks are removed with the Project

## LOOP view

- `TodoLoopView.vue` is the sixth browse surface (`LOOP`): template list plus editor
- it configures content, status (enabled / paused), `ALLOW MULTI` (OFF / ON), target Project / TaskGroup,
  priority, tags, frequency / interval / weekdays / month day and start date
- it shows the template's `completedCount` in the list and editor; templates with `allowMulti` show a
  `MULTI` marker in the list
- the view calls `createLoop` / `updateLoop` / `deleteLoop`; the store owns generation so the view
  never creates Tasks directly
- there is no SAVE button: edits are debounced (450 ms) into `updateLoop`, and a new draft is created
  with `createLoop` as soon as it has a title and a Project. Switching templates, starting a new one
  and leaving the LOOP surface flush the pending edit; an empty title keeps the last saved title
  instead of deleting the template
- deleting still uses the two-step `DELETE` → `CONFIRM DELETE`, which cancels a pending save first
- disabled templates show `OFF` in the list; a disabled target Project additionally shows the
  archived state
- browse modes and the shared mode switch are described in [views](views.md)

## Merge

- merge remaps template ids, target Project / TaskGroup ids, tag ids and each imported Task's
  `loopTemplateId`
- Replace keeps the incoming document as-is
