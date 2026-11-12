# FLOW dependency canvas

FLOW is the Tasks canvas that draws one Project's leaf Tasks as nodes, connects prerequisites as
edges, and lets you create, link and reposition Tasks in place.

## Entry and data scope

- entry: the seventh Tasks browse mode `flow`; `TodoFlowView.vue` replaces the entire Tasks surface
- the Tasks top bar, page header, Project rail and side panel are intentionally not rendered; only
  the global app HeaderBar / StatusBar remain
- the floating panel owns Project selection and `BACK TO EDIT`
- data: leaf Tasks of exactly one active Project; TaskGroups are structure only and are not nodes,
  and a Task's group path is rendered as metadata; archived Projects cannot be selected
- browse modes and the shared mode switch are described in [views](views.md)

## Coordinates and auto layout

- `flowX` / `flowY` live on `TodoTask` (schema 23) and may be negative
- explicit coordinates win; Tasks with both values `null` are auto-laid out by dependency depth
  (`buildTodoFlowLayout`), one column per depth and one row per task
- node drags do not clamp at the origin, so a node can be moved in any direction past `{ x: 0, y: 0 }`;
  the world and link layers use overflow-visible rendering, and the live drag override map is
  view-local until pointer-up
- world size is at least 1600×1000 and grows with positive nodes (`todoFlowWorldSize`)

## Canvas versus native scrolling

- FLOW is a transform canvas, not a native scroll surface
- `.flow-canvas` is the viewport (`overflow: hidden`) and owns the infinite grid background;
  `.flow-world` is translated with `translate3d(viewport.x, viewport.y, 0)`
- **right-button drag** on empty canvas updates the viewport in both axes without scrollbars or
  clamping, including negative offsets; a plain left click only clears the selection
- a right-click without movement still opens the create menu; once the right button moved more than
  3px the following `contextmenu` event is swallowed, so pan and create never fire together
- the wheel is intentionally inert until zoom is designed; no zoom / minimap is implemented yet

## Viewport memory

- `flow-session.ts` keeps one viewport per Project in localStorage (`ditto:tasks:flow-viewports`), so
  switching Project, leaving / re-entering FLOW and restarting the app restore the last pan
- the last FLOW Project id is stored separately (`ditto:tasks:flow-project`); on mount FLOW restores
  it when it still resolves to an active Project, and pending viewport writes are flushed on unmount
  / `beforeunload`; both keys are UI state only and never enter `todos.json`
- on first entry, or when the saved viewport contains no visible node (for example after `HIDE
  FREE`), the view recenters the first visible node near the upper-left canvas area (x≈360, y≈120)
  and saves that viewport; this prevents opening onto a blank canvas
- `hasVisibleNodeInViewport` checks the filtered node set, so hidden nodes do not count as visible

## Right-click creation

- right-click on empty canvas opens the create menu when the button did not pan the view; the shared
  `TodoTaskModal` opens with Project locked and `taskOnly`, so the new Task is equivalent to an
  EDIT-created Task
- its position is written to the right-click world point (snapped when `SNAP GRID` is on)

## Panel settings

- `LINE` toggles `CURVED` / `STRAIGHT` / `ELBOW`; `todoFlowEdgePath` renders cubic, direct `M … L …`,
  or right-angle `M … H … V … H …` links for both persisted edges and the temporary connection line
- `SNAP GRID` snaps every rendered node to the 32px grid (`snapFlowPoint`), and snaps node drags and
  right-click creation before writing. It is a display/edit preference, not a bulk Task write
- `HIDE FREE` removes nodes whose input and output degree are both zero. Other nodes keep their
  existing positions, so hiding does not reflow the graph. The panel shows visible / total nodes
- line style / snap / hide-free preferences persist in localStorage under `ditto:tasks:flow-prefs`;
  unlike the viewport they survive a reload, but they are not Workspace data

## Nodes

- `TodoFlowNode.vue` + `TodoFlowNodeBody.vue` render status, title, two-line notes, priority, due
  date, group path, link marker, input/output counts and `FREE NODE`
- token nodes are fixed 280×200; ports sit on the left input and right output edges
- a milestone node renders the star `MILESTONE` badge and gets a theme-specific highlight (Business
  accent wash, Sci-Fi accent glow, Hangar ink plate, Retro-Futurism ink fill + red rule)

### Hangar node exception

- `FLOW_HANGAR_NODE_HEIGHT = 150`
- the Path plate is 25% flatter, has no CSS outer border, 38×9 concave input notch / outward output
  tab, 6px body gap, and omits notes, input/output counts and the footer
- the link marker moves into the metadata row
- its fixed height is passed through layout / edge / world-size helpers so ports and links stay
  centred
- normal nodes add low-opacity dot matrices, grey diagonal cuts and corner geometry lines; milestone
  nodes replace those with a thick white warning-stripe band in the title area
- hatch / dots are `pointer-events: none` and sit below content and ports

## Selection

- `selectedTaskId` drives `TodoFlowNode` `is-selected`; token themes render an accent ring
- Hangar cannot use a border, so it tints the Path fill and shows a `SELECTED` chip in the header

## Milestone timeline

- the left panel `TIMELINE` toggle opens `TodoFlowTimeline` at the top-right
- it lists every milestone in the active Project, ordered by completion time for completed entries
  and due/created date for open entries
- completed entries use the accent dot + tinted card and show a `COMPLETED yyyy-mm-dd hh:mm` label;
  open entries use a hollow dot and `OPEN / DUE` text
- the title is the Task title; the body is its notes plus a capped, de-duplicated list of its own
  group and the groups of directly connected prerequisite / dependent Tasks (`…` after 4)
- `flow-timeline.ts` is the pure builder
- while open, the inspector is shifted left so the panels never overlap; the timeline's top-right ×
  closes it

## Property inspector

- clicking a node opens `TodoFlowInspector.vue` on the right
- it reuses the EDIT compact-panel components (`TodoDatePicker`, `TodoTagEditor`,
  `TodoDependencySummary`, `TodoMilestoneBadge`, `TodoLinkChip`, `TodoCompletedTaskCard`) for title /
  priority / due / tags / dependencies / notes-link summary
- `DETAILS` opens the shared `TodoTaskSettingsModal`; `MANAGE` opens the shared dependency modal
- `COMPLETE TASK` calls the same `toggleTask` gate, so FLOW cannot bypass prerequisites; completed
  Tasks show the read-only completed card and `REOPEN`
- the gate and the cycle rules are described in [dependencies](dependencies.md)

## Fixed nodes

- the inspector has a FLOW-only `FIXED IN FLOW` toggle backed by `setTaskFixed`
- fixed nodes remain selectable / editable but `startNodeDrag` refuses to move them
- schema 24 defaults every Task to `fixed: false`; the flag is layout state and does not touch
  `updatedAt`

## Dragging

- pointer-down on the node body moves a view-local override; pointer-up writes
  `setTaskFlowPosition` (without changing `updatedAt` / Project activity), and positions survive reload
  and are part of module export / merge

## Connecting ports

- drag from either port: output → input makes the target depend on the source; input → output makes
  the source depend on the target
- dropping an output on blank canvas opens the create menu with the source attached; choosing
  `NEW TASK + LINK` creates the Task at that point and then calls the same dependency path so the new
  Task depends on the source
- the final write always goes through `setTaskDependencies`, so same-project scope, duplicate
  handling, completed-task read-only rules and the cycle guard are reused
- a rejected link produces a `CANNOT LINK` Notice; invalid drops are ignored

## Node menu

- right-clicking a node opens `DELETE TASK` (a themed fixed menu)
- it calls `removeNode`, which moves the Task (and any structural descendants, though FLOW only
  displays Tasks) to Trash and runs `dropTodoDependencyReferences` over the remaining nodes
- the node disappears, every incoming and outgoing edge is removed, and the shared `TodoUndoToast`
  inside FLOW can restore the node; the restore path does not recreate dependency edges that were
  already dropped, matching EDIT/Trash behavior

## Edges

- cubic / straight / elbow paths run from source output to target input with an arrow marker
  (`todoFlowEdgePath`); only visible dependencies get a path
- the visible path is inert and a wider transparent hit path opens a small `REMOVE LINK` menu
- removing a link calls `setTaskDependencies(target, deps without source)`; completed targets stay
  read-only

## Theming

- Business / SciFi use a CSS card with token borders, radius, type and ports
- Hangar uses `HangarPlate` with a Path outline: top-left and bottom-right chamfers, top-right and
  bottom-left 6px fillets, a concave rounded input notch on the left and an outward rounded output
  tab on the right
- the plate has no CSS card border; the path/shadow is the surface. It uses `tone="ink"` for
  milestone nodes, and Cut 0 is supported by `HangarPlate` for the normal rounded corners
- the canvas grid, floating panel, inspector and controls have explicit Hangar / Retro-Futurism
  overrides in `hangar-ui.css` / `retro-futurism-ui.css`; theme materials are covered in
  [theme design](../../THEME-DESIGN.md)

## Mutation surface

FLOW never mutates Task data except creating a Task, writing node coordinates / fixed, or
linking/removing a dependency; all mutations reuse the existing store actions.
