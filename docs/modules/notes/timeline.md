# Timeline (`.timeline`)

Notes can hold Ditto Timeline files next to Markdown notes and Canvas boards. A
timeline is still a JSON file, but it is rendered around one horizontal or
vertical main axis with dated milestone nodes instead of a free-form board.
Nodes store only data; their pixel positions are always derived from their
dates and the active view settings.

## Files

- extension / file-kind gate: `src/shared/notes.ts` (`NOTES_TIMELINE_EXTENSION`,
  `notesFileKind`, `isNotesTimelinePath`)
- document model, sanitizer, date helpers, axis and layout: `src/shared/notes-timeline.ts`
- renderer compatibility alias: `src/renderer/src/features/notes/timeline.ts`
- machine-local view settings: `src/renderer/src/features/notes/timeline-storage.ts`
- view: `src/renderer/src/views/notes/NotesTimelineView.vue`
- milestone editor: `src/renderer/src/views/notes/NotesTimelineEditorModal.vue`
- surface styles: `src/renderer/src/views/notes/notes-timeline.css`
- creation: `NotesTree.vue` footer / tree context menu and the `createTimeline`
  action in `src/renderer/src/features/notes/store.ts`
- search: `src/renderer/src/features/notes/search.ts`

## File contract

`<workspace>/notes/**/*.timeline` is a JSON document:

```json
{
  "nodes": [
    {
      "id": "0123456789abcdef",
      "date": "2026-12-21",
      "title": "First milestone",
      "description": "What happens here."
    }
  ]
}
```

- `nodes` is the only top-level field. A node needs a unique `id` and a valid
  `YYYY-MM-DD` date; records without them are dropped on load. Unknown node
  fields survive a round-trip.
- Limits: 500 nodes, 200-character titles, 100,000-character descriptions.
  `id` is a 16-character lowercase hex string like Canvas ids.
- `date` is a local calendar date; day math uses UTC day numbers so DST never
  shifts a placement.
- `.timeline` is part of `NOTES_FILE_EXTENSIONS`, so the Notes tree listing,
  store read / write, `.ditto` archives and cloud remote validation accept it
  through `isNotesFilePath`. Timeline files are currently excluded from AI
  context and rejected by the Markdown / Canvas AI and CLI note tools until AI
  Timeline support is designed.
- A new file is seeded with `{"nodes":[]}\n`.

## View settings

The toolbar above the viewport exposes three controls; none of them is written
into the `.timeline` JSON.

- **DIRECTION** — `HORIZONTAL` (cards alternate above / below the axis) or
  `VERTICAL` (cards alternate left / right). Each `.timeline` remembers its own
  settings per Workspace in localStorage under
  `ditto:notes:timeline-view:<workspaceId>:<path>`; defaults are horizontal,
  proportional and month.
- **MODE** — `PROPORTIONAL` maps the whole first-to-last range (plus the 5%
  extension on each side) into the available axis length, so every milestone
  fits the view along the time direction. `FIXED` gives each selected calendar
  interval a fixed 120 px width; when the resulting axis is longer than the
  viewport the browser scroll viewport appears automatically.
- **INTERVAL** — `DAY`, `WEEK`, `MONTH`, `3 MONTHS`, `HALF YEAR` or `YEAR`.
  It is only used in fixed mode and is disabled while proportional is active.
  Months, quarters, half-years and years are equal-width calendar blocks, not
  averages of 30 / 91 / 182 / 365 days.

The toolbar and content use the normal Notes menus and `UiSelect` primitive
material; the timeline surface itself stays on semantic tokens.

## Axis and layout

- The main axis exists only when there is at least one node. An empty file
  renders an empty hint and no axis.
- The base span is the first-to-last node date. The rendered axis extends by
  5% of that span before the first date and 5% after the last date, so a
  100-day node span renders as 110 days. Both node positions and the axis are
  derived from this range.
- A very short or single-date span uses a 14-day base window centered on the
  nodes so the axis stays usable; spans of 14 days or more use the exact
  first-to-last range.
- Proportional mode fits the axis into the available along-axis viewport (minus
  card-side padding), so there is no time-axis scroll; fixed mode uses interval
  coordinates and may exceed that length, producing scroll. Ticks are adaptive
  dates in proportional mode and interval boundaries in fixed mode.
- Milestones alternate on the two sides of the axis. Milestones whose date
  positions would overlap on the same side move into stacked lanes; cards never
  overlap. Each card is 260 × 140 px with a date / `MILESTONE` header, a title
  (two-line clamp) and a description (three-line clamp). The layout algorithm is
  pure (`layoutTimelineDocument`); it maps dates to along-axis pixels and then
  stacks cards across the axis. The JSON never stores coordinates.
- Along the time direction the axis is centered when it is shorter than the
  view; proportional mode always uses the available length. Across the axis, the
  axis line stays at the viewport center whenever both card sides fit with 24 px
  padding; otherwise the whole timeline content is centered when it fits, or
  keeps 24 px edge padding and scrolls in the native viewport. Vertical
  orientation rotates the date tick labels inside the cross-axis gap.

## Interactions

- A timeline file is created from the tree footer `TIMELINE` button or the tree
  context menu `NEW TIMELINE HERE`; the prompt adds `.timeline` and writes the
  empty seed immediately.
- Right-clicking empty surface opens a context menu with `CREATE MILESTONE`
  (`today` as the initial date). Right-clicking the axis hit strip opens
  `CREATE MILESTONE HERE`; its date is estimated from the clicked position along
  the active axis scale (proportional or fixed). The estimated date may fall
  before the first or after the last node, which expands the axis after saving.
- Creating a milestone opens the milestone editor (date / title / description);
  only `CREATE` inserts it and records one document edit. Double-clicking a card
  or using its context menu edits it. The card context menu can delete it after a
  confirmation.
- Edits update the shared Notes draft through `updateDocumentDraft`, so the
  normal autosave, save state and conflict handling apply. The view also
  reparses external draft changes when no editor is open.
- Right-click menus reuse the Notes `.notes-menu` surface and the milestone
  editor reuses `NotesModal` + `.notes-field` + `UiInput` / `UiTextarea`.

## Known limits

- No node dragging, pan / zoom controls, undo / redo, copy / paste or batch
  selection yet; the viewport uses native scrolling. Many cards can still
  require cross-axis scroll in proportional mode; fixed `DAY` / `WEEK` on a long
  span can produce a very large scroll surface.
- Title and description are rendered as plain text (with line clamping), not
  Markdown.
- AI reading / editing of Timeline files is intentionally not implemented.
- Timeline has no automated screenshot capture group yet.
