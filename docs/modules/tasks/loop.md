# Recurring tasks

LOOP turns a template into fresh Tasks on a schedule, with the recurrence math kept in a pure module
and generation owned by the store. Templates live in the task document alongside the [task and group
tree](data-model.md); the LOOP view never creates Tasks itself.

## Template fields

A `TodoLoop` stores:

- `id`, `title`, `notes`, `priority`, `tagIds`
- target `projectId` / `parentId`
- `enabled`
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
- the template has no open generated Task (`loopTemplateId`)

The generated Task inherits title / notes / priority / tags, gets `dueDate` = occurrence date, and is
created at the target TaskGroup or Project root.

## No backfill

- missed periods are not backfilled: a multi-day gap creates at most the latest occurrence
- a template with an open instance stays blocked until that instance is completed; the next launch or
  the next 06:00 boundary then creates the next occurrence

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
- it configures content, status (enabled / paused), target Project / TaskGroup, priority, tags,
  frequency / interval / weekdays / month day and start date
- it shows the template's `completedCount` in the list and editor
- the view calls `createLoop` / `updateLoop` / `deleteLoop`; the store owns generation so the view
  never creates Tasks directly
- disabled templates show `OFF` in the list; a disabled target Project additionally shows the
  archived state
- browse modes and the shared mode switch are described in [views](views.md)

## Merge

- merge remaps template ids, target Project / TaskGroup ids, tag ids and each imported Task's
  `loopTemplateId`
- Replace keeps the incoming document as-is
