# Project task template

A Project can preset the values that most of its new Tasks share. The template is
saved on the Project (`taskTemplate`, introduced in Tasks schema 27; current
document schema 29) and prefills the shared
new-Task modal; programmatic creation paths fall back to it only when a caller
omits the field.

## Preset-able properties

Only fields that are meaningful for most Tasks and visibly selected at creation
are presets:

| Field | Stored as | Notes |
| --- | --- | --- |
| Default TaskGroup | `parentId` | must be a live group in this Project; `null` = root |
| Priority | `priority` | `low` / `normal` / `high` |
| Tags | `tagIds` | must belong to the Project's current tag template; `tagSingle` keeps the first |
| Due offset | `dueOffsetDays` | whole days after creation, `0–365`; `null` = no due preset |

### Not preset-able

- Task title / name and notes / description — the user called these out as
  task-specific
- Link and dependency list — a URL and prerequisites are per-Task facts
- Status, completion dates and `dateChangeCount` — creation always starts open
- Absolute dates — a fixed calendar date is not reusable; due is a relative
  offset instead
- FLOW coordinates / `fixed` — layout state
- LOOP source — generated Tasks use the LOOP template, not the Project template
- Project assignment — creation always uses the selected/current Project

## Precedence

1. an explicit value from the caller (for example Calendar's selected due date,
   KANBAN's column date, or a parent group passed by a subtask button)
2. the Project task template
3. the normal creation default (`normal` priority, no tags, no due date, root)

`TodoTaskModal` resolves this when it opens; `createNode` applies the same
fallback only when the input field is `undefined` (so explicit `null` / `[]`
means "the user chose none").

## Creation paths

- EDIT root / group add, KANBAN `+`, Calendar `+`, FLOW right-click create and
  the shared modal all use the same prefill.
- Calendar and KANBAN pass an explicit due date, so the relative due preset does
  not override the date chosen by that surface.
- LOOP-generated Tasks pass their own title, tags, priority, parent and due date;
  the Project template deliberately does not apply.
- Direct `createNode` callers that omit fields inherit the Project defaults.

## Editing and validation

- The Project editor shows the template beside the Project fields (two columns
  on wide windows, stacked with a divider below 900px).
- Tags are restricted to the selected tag template; switching templates or
  turning on `SINGLE` trims the template tags in the same update.
- A TaskGroup preset that was deleted or moved to another Project is cleared by
  the store/sanitize pass.
- Existing Tasks are never rewritten by a template change; the template only
  affects Tasks created afterwards.
