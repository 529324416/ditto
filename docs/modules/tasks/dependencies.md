# Task dependencies

A `TodoTask` can declare the Tasks it needs before it is completed, and Ditto keeps the resulting
graph acyclic and project-scoped. The rules live in the data model and the store, so every completion
surface shares them, while Gantt and [FLOW](flow.md) only read the graph; the field itself belongs to
the [data model](data-model.md).

## Direction and scope

- a `TodoTask` carries `dependsOn: string[]`, the Task ids it needs first. Direction is
  `Task → prerequisite`; TaskGroups never carry dependencies
- scope is one Project: a dependency may only point at another live Task in the same Project
- self-references, TaskGroup targets, missing ids, cross-project ids and duplicates are dropped by
  sanitize
- each Task keeps at most `TODO_DEPENDENCY_LIMIT = 50` prerequisites

## Acyclicity

- the graph stays acyclic
- a new edge is rejected when the candidate is a descendant of the owner, or when the candidate can
  already reach the owner through dependency edges, so no selection order can create a cycle

## Completion gate

- `toggleTask` checks every direct prerequisite before marking a Task done, including the
  [LOOP](loop.md) retirement path
- if any prerequisite is still `open`, the status is not written and a global `TASK BLOCKED` warning
  Notice lists the open prerequisite titles
- reopening a done Task is never blocked; instead it cascades: every completed Task downstream of the
  reopened node is reopened (including completed nodes reached through open intermediates), so the
  invariant “done ⇒ every direct prerequisite is done” is restored
- a `DEPENDENTS REOPENED` Notice reports the count
- the check lives in the store, so the row checkbox, FLOW `COMPLETE TASK` and any future completion
  surface share the same rule
- missing ids cannot block because sanitize removes them first

## Pure API

`dependencies.ts` owns the pure rules:

- `todoDependencyBlocker` — the UI-facing reason a candidate is rejected: `self`, `group`, `project`,
  `descendant` or `cycle`
- `sanitizeTodoDependencySelection` — per-owner filtering
- `sanitizeTodoDependencies` — document-wide stable validation
- `dropTodoDependencyReferences` — deletion cleanup
- `todoCompletedDependents` — the reopen cascade
- the limit constant itself

## Validation

- `sanitizeTodoDocument` validates the graph after the parent tree and parent-cycle repair, so a
  hand-edited or imported document cannot contain an illegal edge
- the data layer only persists prerequisites, as described in [persistence](persistence.md)

## Creation

- `TodoTaskModal` mounts `TodoDependencyPicker` for `TASK` nodes
- candidates follow the selected Project; changing Project clears the draft selection
- `createNode` validates again before writing

## Management

- the EDIT property panel shows `TodoDependencySummary` — the prerequisite count and how many are
  still open
- `MANAGE` opens `TodoDependencyModal`, which shows the selected prerequisite chips, supports add /
  remove / clear all, and applies through `setTaskDependencies`
- completed Tasks and archived Projects are read-only

## Deletion, restore and moves

- removing a Task / TaskGroup / Clear Completed strips deleted ids from other Tasks
- Restore re-validates the graph after inserting the snapshot
- moving a node inside a Project re-validates descendant edges
- moving between Projects drops every edge that now crosses the boundary

## Merge

- merge remaps incoming `dependsOn` ids through the same id table as the task tree
- sanitize then re-checks project scope and cycles

## Schema additions

- v20 → v21 adds an empty `dependsOn` list to every existing Task; no user-visible migration
- v21 → v22 adds `isMilestone: false` to every existing Task; no user-visible migration
- v22 → v23 adds `flowX: null` / `flowY: null` to every existing Task, and FLOW auto-lays out nodes
  that have no saved position
- v23 → v24 adds `fixed: false` to every existing Task; no user-visible migration
- v24 → v25 adds `markCalendar: false` to every existing Task; TaskGroups are left untouched
- v25 → v26 adds `dateChangeCount: 0` to every existing Task; TaskGroups are left untouched
- v26 → v27 adds `taskTemplate` to every Project; existing Tasks are not changed

## Read-only consumers

- the data layer only persists prerequisites. Gantt dependency lines and [FLOW](flow.md) read this
  graph without changing it
- the graph is written only through `setTaskDependencies`, which reuses the same scope, duplicate,
  completed-task read-only and cycle rules in every surface
