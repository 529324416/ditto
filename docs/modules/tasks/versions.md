# Project versions

A version is a Project-scoped release series. Tasks are grouped under it by a
reference, so a Task can always stay unassigned: the field is optional and old
documents read as "no version". VERSION is the roadmap browse surface; version
records themselves are created and edited in the Project editor.

## Model

`TodoVersion` lives in the Tasks document (`versions`, introduced in schema 32;
`description` added in schema 33; current document schema 34):

- `id`, `projectId`
- `title` — the user-facing code (`0.1.1`, `0.5.12`). It is unique inside one
  Project (trimmed, case-insensitive); the first entry wins when a hand-edited
  document repeats a title
- `description` — free-form release notes (`versionDescription`, max 2000
  characters) shown in the roadmap block
- `dueDate` — optional `YYYY-MM-DD`; it is the version's position on the roadmap
  axis. A version without a date sits in the `UNSCHEDULED` strip
- `createdAt`, `updatedAt`

A Task carries `versionId: string | null`:

- `null` is the default and means "not part of a version"; it is never an error
  and never blocks completion, dependencies or the Calendar
- a reference must point at a version of the same Project. Sanitize clears stale
  or cross-project ids; moving a Task to another Project clears it, and deleting
  a version clears it on every live Task (and on trash snapshots at restore time)

## Derived completion

`completeDate` is not stored. `features/todo/version.ts` derives it:

- `todoVersionTasks(versionId, nodes)` returns the Tasks that carry the version
- `todoVersionCompleteDate(versionId, nodes)` returns a date only when every Task
  of the version is done, and then the latest `completedDate` among them
- an empty version, a version with an open Task, or done Tasks without a
  `completedDate` all yield `null`

States used by the roadmap: `UNKNOWN` (empty, completion unknown), `IN PROGRESS`
(at least one Task still open) and `COMPLETE` (every Task done).

## Editing

- Project editor (`TodoProjectModal.vue`, edit mode only): the `VERSIONS` block
  lists codes with an inline title input, a due date, a release-notes textarea and
  a delete button; the add row takes a new code plus an optional due date
- Task creation (`TodoTaskModal.vue`): `VERSION` sits between `PROJECT` and
  `TASK GROUP`, lists the selected Project's codes plus `NO VERSION`, and resets
  when the Project changes. TaskGroup creation hides the field
- Task settings (`TodoTaskSettingsModal.vue`): `VERSION` is the field directly
  below `TASK GROUP`; changing it writes `updateNode(id, { versionId })`
- VERSION view (`TodoVersionView.vue`): `NEW VERSION` creates a version from an
  inline code / due-date form; `NEW TASK` opens the shared `TodoTaskModal` locked
  to the roadmap Project and prefilled with the selected version; clicking a
  version block opens a detail drawer that renames the code, edits the
  description, completes / reopens each Task through the same `toggleTask` the
  EDIT row uses (dependency gate, completion history, LOOP retirement and undo
  included), toggles each open Task's `aiPending` flag (`toggleAiPending`) and
  removes Tasks from the version (`clearTaskVersion`, which also
  works for completed Tasks because membership is planning metadata). The
  drawer also deletes the version itself (two-step confirmation); referenced
  Tasks stay in place and only lose their `versionId`
- version creation / rename / due-date / description / delete are store actions
  (`createVersion` / `updateVersion` / `deleteVersion`), so the Project form's
  own Save button only commits the Project fields

## VERSION roadmap

`views/todo/TodoVersionView.vue` is the VERSION browse surface (the third mode,
directly after KANBAN), laid out by the pure `features/todo/version-timeline.ts`
builder and grouped by `todoVersionTaskSections` in `features/todo/version.ts`.
It is a planning canvas, not a second EDIT form:

- left rail: local Project switch, an `EDIT` button that switches to EDIT with
  that Project active, plus every open Task with no `versionId`; the selected
  Project is remembered per Workspace in machine-local `localStorage`. The rail
  is persistent and collapses to a narrow vertical strip
  (`ditto:tasks:version-rail:<workspaceId>`)
- stage bar: `NEW VERSION` (inline code + optional due date), `NEW TASK`
  (shared task modal, prefilled with the selected version) and the single
  detail-mode toggle
- the detail drawer has two render modes, remembered per Workspace
  (`ditto:tasks:version-detail-mode:<workspaceId>`): `FLOATING` overlays the
  timeline and closes on an outside click (the original behaviour), `DOCKED`
  becomes a persistent third column next to the timeline that can collapse to a
  strip (`ditto:tasks:version-detail-collapsed:<workspaceId>`). With the rail
  open, docking squeezes the timeline narrower. The stage bar carries one toggle
  button instead of two buttons; clicking a version block expands a collapsed
  docked panel
- dragging a Task onto a version block assigns it (`updateNode`), so it leaves
  the backlog and joins the block
- a vertical day-snapped axis; `DAY / 3 DAY / WEEK / MONTH / QUARTER / HALF YEAR`
  `/ YEAR` set the description density (pixels per day), not the Project's real
  duration. DAY is 48 px per day, 3 DAY is 30 px per day in buckets snapped to a
  fixed 3-day grid. The axis reserves 320 px of scroll room above its first tick
  (`TODO_VERSION_TOP_INSET`) so a tall DETAIL block is not pinned to the top edge
  and can be dragged towards an earlier date; date calculations subtract the
  inset. Scale and the `NORMAL / DETAIL` drawing mode are remembered per
  Workspace so a remount does not reset them
- each dated version block sits at its `dueDate`, alternates sides, and can be
  dragged along the axis to rewrite `dueDate`; versions without a date are
  draggable from the `UNSCHEDULED` strip onto the axis
- drawing modes: `BRIEF` shows only the version code and description (no status
  text, due date, `done / total`, Tasks or completion date), `NORMAL` adds the
  meta row and the newest three Tasks, `DETAIL` shows every Task. Same-side
  blocks never overlap: a colliding block is pushed down while its axis anchor
  stays on the date. The connector is a diagonal SVG line from the date anchor to
  the **middle of the block's title bar**, not the middle of the whole block. The
  header centre is measured from the rendered block, so a block growing with its
  description / Task list / `+N MORE` row no longer moves the connector away from
  the title bar
- block content: a distinct title bar (code, status and, for a completed version,
  a completed icon) followed by the meta row, description, `done / total` and
  Tasks; the Task list is grouped by owning TaskGroup with a section heading
  (larger than the Task rows) showing the flattened path (`A/A1` for nested
  groups) and a `ROOT` heading for ungrouped Tasks (only groups with a visible
  Task appear). The completed icon is a solid `--success` circle with a
  `--surface` check, placed before the code in both the block title bar and the
  detail drawer title. Clicking the block opens the detail drawer, and Task rows
  inside VERSION do not navigate to EDIT
- the detail drawer edits code and description, completes / reopens each Task
  with a compact switch (no trip to EDIT), toggles its AI-pending mark with an
  `AI` chip, opens the shared
  `TodoTaskSettingsModal` from a Task title (completed Tasks and archived
  Projects open it read-only), lists every Task, copies all Task titles one per
  line (`COPY`) and removes Tasks from the version
- the drawer uses the same TaskGroup split but only renders groups that hold a
  Task of this version; `ROOT` gets a heading only when an ungrouped Task exists.
  A grip on each Task row drags it into another section, which calls
  `moveNode(id, groupId)` (`null` = `ROOT`); regrouping therefore reuses the
  store's tree ordering, dependency sanitize, save and undo. While a Task is
  being dragged and `ROOT` has no heading, a trailing `MOVE TO ROOT` row appears
  as the ungroup target; moving into a group that holds no Task of this version
  still goes through the TASK SETTINGS modal
- every group heading carries a `+` button that opens the shared task modal
  prefilled with this version and that TaskGroup (`ROOT` passes no group), so a
  Task can be planned into a group without leaving the roadmap. The `+ TASK`
  button in the `TASKS` head keeps the version but leaves the group to the modal
- completion, statistics and filtering work on the same `versionId`; version
  deletion is available in the Project editor and in the VERSION detail drawer

Details and the mode list live in [views](views.md#version-roadmap).

## Merge and import

- merge remaps version ids and their `projectId` to the imported Projects, and
  remaps each imported Task's `versionId` through the same table
- Replace keeps the incoming document as-is; sanitize validates references

## Not built yet

- version filtering, version statistics and version-aware Gantt / Calendar
- a version preset on the Project task template
- a VERSION capture group in the automated QA matrix
