# Project versions

A version is a Project-scoped release series. Tasks are grouped under it by a
reference, so a Task can always stay unassigned: the field is optional and old
documents read as "no version". VERSION is the roadmap browse surface; version
records themselves are created and edited in the Project editor.

## Model

`TodoVersion` lives in the Tasks document (`versions`, schema 33):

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
  included) and removes Tasks from the version (`clearTaskVersion`, which also
  works for completed Tasks because membership is planning metadata)
- version creation / rename / due-date / description / delete are store actions
  (`createVersion` / `updateVersion` / `deleteVersion`), so the Project form's
  own Save button only commits the Project fields

## VERSION roadmap

`views/todo/TodoVersionView.vue` is the VERSION browse surface (the third mode,
directly after KANBAN), laid out by the pure `features/todo/version-timeline.ts`
builder. It is a planning canvas, not a second EDIT form:

- left rail: local Project switch, an `EDIT` button that switches to EDIT with
  that Project active, plus every open Task with no `versionId`; the selected
  Project is remembered per Workspace in machine-local `localStorage`
- stage bar: `NEW VERSION` (inline code + optional due date) and `NEW TASK`
  (shared task modal, prefilled with the selected version)
- dragging a Task onto a version block assigns it (`updateNode`), so it leaves
  the backlog and joins the block
- a vertical day-snapped axis; `WEEK / MONTH / QUARTER / HALF YEAR / YEAR` set the
  description density (pixels per day), not the Project's real duration. Scale and
  the `NORMAL / DETAIL` drawing mode are remembered per Workspace so a remount
  does not reset them
- each dated version block sits at its `dueDate`, alternates sides, and can be
  dragged along the axis to rewrite `dueDate`; versions without a date are
  draggable from the `UNSCHEDULED` strip onto the axis
- drawing modes: `NORMAL` shows the newest three Tasks, `DETAIL` shows all Tasks.
  Same-side blocks never overlap: a colliding block is pushed down while its axis
  anchor stays on the date, and the connector becomes a diagonal SVG line
- block content: code, due date, description, `done / total` and Tasks; clicking
  the block opens the detail drawer, and Task rows inside VERSION do not navigate
  to EDIT
- the detail drawer edits code and description, completes / reopens each Task
  with a compact switch (no trip to EDIT), opens the shared
  `TodoTaskSettingsModal` from a Task title (completed Tasks and archived
  Projects open it read-only), lists every Task, copies all Task titles one per
  line (`COPY`) and removes Tasks from the version
- completion, statistics and filtering work on the same `versionId`; version
  deletion stays in the Project editor

Details and the mode list live in [views](views.md#version-roadmap).

## Merge and import

- merge remaps version ids and their `projectId` to the imported Projects, and
  remaps each imported Task's `versionId` through the same table
- Replace keeps the incoming document as-is; sanitize validates references

## Not built yet

- version filtering, version statistics and version-aware Gantt / Calendar
- a version preset on the Project task template
- a VERSION capture group in the automated QA matrix
