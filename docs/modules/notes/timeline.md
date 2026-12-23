# Timeline (`.timeline`)

Notes can hold Ditto Timeline files next to Markdown notes and Canvas boards. A
timeline is still a JSON file, but it is rendered around one horizontal or
vertical main axis with dated milestones, date-range regions, optional emphasis
levels, short-dashed time pins and toggleable divider lines. Records store only data; their pixel
positions are always derived from their dates and the active view settings.

## Files

- extension / file-kind gate: `src/shared/notes.ts` (`NOTES_TIMELINE_EXTENSION`,
  `notesFileKind`, `isNotesTimelinePath`)
- document model, sanitizer, date helpers, axis and layout: `src/shared/notes-timeline.ts`
- renderer compatibility alias: `src/renderer/src/features/notes/timeline.ts`
- machine-local view settings: `src/renderer/src/features/notes/timeline-storage.ts`
- view: `src/renderer/src/views/notes/NotesTimelineView.vue`
- PDF print pagination: `src/renderer/src/features/notes/timeline-print.ts`
- print-only view: `src/renderer/src/views/notes/NotesTimelinePrintView.vue`
- milestone editor: `src/renderer/src/views/notes/NotesTimelineEditorModal.vue`
- region editor: `src/renderer/src/views/notes/NotesTimelineRegionEditorModal.vue`
- timepin editor: `src/renderer/src/views/notes/NotesTimelinePinEditorModal.vue`
- surface styles: `src/renderer/src/views/notes/notes-timeline.css`
- creation: `NotesTree.vue` footer / tree context menu and the `createTimeline`
  action in `src/renderer/src/features/notes/store.ts`
- search / Ditto Link preview: `src/renderer/src/features/notes/search.ts`,
  `src/renderer/src/features/notes/ditto-link.ts`
- AI record additions (shared with the CLI): `src/shared/notes-timeline-edit.ts`
- Timeline diff: `src/main/tools/ai/diff/timeline-diff.ts`

## File contract

`<workspace>/notes/**/*.timeline` is a JSON document:

An optional top-level `tags` string array carries Ditto document tags (see
[collections](collections.md)); it is preserved by record edits and omitted when
empty.

```json
{
  "nodes": [
    {
      "id": "0123456789abcdef",
      "date": "2026-12-21",
      "title": "First milestone",
      "description": "What happens here.",
      "importance": "important"
    }
  ],
  "regions": [
    {
      "id": "fedcba9876543210",
      "start": "2026-12-01",
      "end": "2026-12-20",
      "title": "Build phase",
      "description": "What this range covers."
    }
  ],
  "pins": [
    {
      "id": "0011223344556677",
      "date": "2026-12-22",
      "title": "现在"
    }
  ]
}
```

- `nodes`, `regions` and `pins` are top-level arrays (`pins` is the `TIMEPIN`
  structure). All three share one id namespace: records without a unique `id` or
  valid calendar date are dropped on load. A region whose `start` is later than
  its `end` is normalised by swapping the two dates. Unknown record fields
  survive a round-trip.
- Milestones require a valid `YYYY-MM-DD` `date`; regions require valid `start`
  and `end` dates (the same day is allowed).
- Time pins (`TIMEPIN`) are manual event / time markers such as `现在`, `过年`
  or `元旦节`; each needs a valid `date` and a `title` (the editor requires a
  non-empty title). They have no description.
- Milestone `importance` is optional: `important` (重要) renders with
  `--accent`, `secondary` (次重要) renders with `--warm`. Any other value is
  dropped.
- Limits: 500 milestones, 200 regions, 500 time pins, 200-character titles,
  100,000-character descriptions. `id` is a 16-character lowercase hex string
  like Canvas ids.
- Dates are local calendar dates; day math uses UTC day numbers so DST never
  shifts a placement.
- `.timeline` is part of `NOTES_FILE_EXTENSIONS`, so the Notes tree listing,
  store read / write, `.ditto` archives and cloud remote validation accept it
  through `isNotesFilePath`. Timeline files are included in AI context and
  exposed to the read / diff and record-add AI / CLI note tools; Markdown /
  Canvas edit tools still reject them.
- A new file is seeded with one `现在` time pin dated to the creation day:
  `{"nodes":[],"regions":[],"pins":[{"id":"…","date":"YYYY-MM-DD","title":"现在"}]}`.
  Existing files without `pins` load with an empty pin list.

## View settings

The toolbar above the viewport exposes these controls; none of them is written
into the `.timeline` JSON.

- **DIRECTION** — `HORIZONTAL` (cards alternate above / below the axis) or
  `VERTICAL` (cards alternate left / right). Each `.timeline` remembers its own
  settings per Workspace in localStorage under
  `ditto:notes:timeline-view:<workspaceId>:<path>`; defaults are horizontal,
  proportional, month, dividers off and divider scale month.
- **MODE** — `PROPORTIONAL` maps the whole first-to-last range (plus the 5%
  extension on each side) into the available axis length, so every record fits
  the view along the time direction. `FIXED` gives each selected calendar
  interval a fixed width (150 px at the 125% view scale); when the resulting
  canvas is larger than the viewport, the canvas scrolls normally in the native
  scroll viewport.
- **INTERVAL** — `DAY`, `WEEK`, `2 WEEKS`, `3 WEEKS`, `MONTH`, `3 MONTHS`,
  `HALF YEAR` or `YEAR`. It is only used in fixed mode and is disabled while
  proportional is active. Two- and three-week intervals are continuous 14- /
  21-day blocks aligned to the same Monday boundaries as `WEEK`; months,
  quarters, half-years and years are equal-width calendar blocks, not averages
  of 30 / 91 / 182 / 365 days.
- **DIVIDERS** — a toggle button that shows or hides the dashed divider lines.
  **SCALE** chooses `MONTH`, `3 MONTHS`, `HALF YEAR` or `YEAR`; it is disabled
  while dividers are hidden and is persisted with the other view settings.
- **Scrolling** — in horizontal mode vertical scrolling is disabled and the
  mouse wheel scrolls the timeline horizontally (Shift is not required; horizontal
  trackpad deltas also work). Vertical mode keeps normal vertical scrolling.

The whole Timeline surface is drawn at 125% (`TIMELINE_VIEW_SCALE = 1.25`):
card width can compress while height grows with content (see the card sizing
rule below), and stems / gaps / fixed interval widths and tick, card and toolbar
typography are scaled together. Card heights are measured from the rendered
DOM and fed back into the layout. The canvas is never scaled to fit; it uses the viewport's
native scrolling.

The toolbar and content use the normal Notes menus and `UiSelect` / `UiButton`
primitive material; the timeline surface itself stays on semantic tokens.

## Axis and layout

- The main axis exists only when there is at least one milestone, region or time
  pin. An empty file renders an empty hint and no axis.
- The base span is the first-to-last date among milestone dates, region
  `start` / `end` dates and time pin dates. The rendered axis extends by 5% of that span before
  the first date and 5% after the last date, so a 100-day content span renders
  as 110 days. Both record positions and the axis are derived from this range.
- A very short or single-date span uses a 14-day base window centered on the
  content so the axis stays usable; spans of 14 days or more use the exact
  first-to-last range.
- Proportional mode fits the axis into the available along-axis viewport (minus
  card-side padding); fixed mode uses interval coordinates and may exceed that
  length, after which the canvas scrolls normally. Ticks are
  adaptive dates in proportional mode and interval boundaries in fixed mode.
- Milestones alternate on the two sides of the axis. Cards keep their date
  anchor centered and never slide side to side. In horizontal orientation a
  card's width compresses from `TIMELINE_CARD_WIDTH` (325 px) down to
  `TIMELINE_CARD_MIN_WIDTH` (120 px) according to the spacing of the nearest
  same-side milestone anchors; a narrower card lets its title / description
  wrap and grow the card height from 175 px up to `TIMELINE_CARD_MAX_HEIGHT`
  (350 px). When both width and height reach their limits and content still
  overflows, the text is clipped and an ellipsis marker is shown. Vertical
  orientation keeps the fixed card width and content-driven height. Cards whose
  along-axis ranges still overlap on the same side stack outward, so a later
  conflicting card stretches farther from the axis and its connector stays
  perpendicular. The layout algorithm is pure (`layoutTimelineDocument`, with
  measured heights passed in as an option); it maps dates to along-axis pixels
  and then places cards outward. The JSON never stores coordinates.
- Regions live on the negative side (above the cards in horizontal mode, left
  of them in vertical mode). A region's range bracket sits close to the main
  axis (`TIMELINE_REGION_AXIS_GAP`), spans its start / end dates with end caps,
  and its title and description sit further outward and are centered; each is
  clamped to two lines. Overlapping regions move outward into lanes. Region
  endpoints expand the axis range when they fall outside the milestone dates.
- Milestone cards on the region side that overlap a region band are pushed
  outward beyond the region band, so their connector to the axis is stretched
  while staying perpendicular. Cards are never shifted sideways to avoid region
  text; the distance from the axis is the only layout variable affected by a
  region. Card placement respects region bands and other cards, so a pushed
  card never covers region text or another card.
- Milestone importance colours the card border, dot and header label: important
  uses `--accent`, secondary uses `--warm`; an unmarked milestone keeps the
  neutral card border.
- Time pins render as a short dashed connector and a title-only label (no
  description or date header) on the negative side. Their label starts at
  `TIMELINE_PIN_BASE_DISTANCE` (48 px) from the axis, farther than the region
  bracket; a region conflict pushes the pin outward beyond that region band.
  Pins yield to both regions and milestones: when a pin label overlaps a
  milestone card, the label shifts left or right along the axis and its dashed
  connector becomes diagonal from the date anchor to the label. Overlapping pins
  stack outward into their own lanes. The priority order is region > milestone
  > timepin.
- Divider lines are dashed lines across the full canvas at calendar boundaries
  for the chosen scale (months, quarters, half-years or years), positioned with
  the active proportional / fixed coordinate system. With the month scale each
  line ends in a `YYYY年MM月` label; other scales are unlabelled. The number of
  rendered divider lines is capped at 1600.
- Along the time direction the axis is centered when it is shorter than the
  view; proportional mode always uses the available length. Across the axis, the
  axis line stays at the viewport center whenever both sides fit with padding;
  otherwise the whole timeline content is centered within the canvas and the
  native viewport scrolls to show the rest. Vertical orientation rotates the
  date tick labels inside the cross-axis gap.

## Interactions

- A timeline file is created from the tree footer `TIMELINE` button or the tree
  context menu `NEW TIMELINE HERE`; the prompt adds `.timeline` and writes the
  seed with a `现在` time pin immediately.
- Right-clicking empty surface opens a context menu with `CREATE MILESTONE`
  (today as the initial date), `CREATE REGION` (today as the start date) and
  `CREATE TIMEPIN` (today as the initial date).
  Right-clicking the axis hit strip opens `CREATE MILESTONE HERE` /
  `CREATE REGION HERE` / `CREATE TIMEPIN HERE`; the date is estimated from the clicked position along
  the active axis scale (proportional or fixed). A new region defaults to seven
  days from its start date. Estimated dates may fall beyond the current range,
  which expands the axis after saving.
- Creating or editing a milestone opens its editor (date / importance / title /
  description); only `CREATE` inserts it and records one document edit.
  Double-clicking a card or using its context menu edits it. The card context
  menu can delete it after a confirmation.
- Regions open the region editor (start / end / title / description) from the
  surface / axis menu, by double-clicking the region label or from the region
  context menu; deletion also requires confirmation.
- Time pins open the timepin editor (date / title) from the surface / axis menu,
  by double-clicking the pin title or from the pin context menu; deletion also
  requires confirmation.
- Edits update the shared Notes draft through `updateDocumentDraft`, so the
  normal autosave, save state and conflict handling apply. The view also
  reparses external draft changes when no editor is open.
- Right-click menus reuse the Notes `.notes-menu` surface and all three editors use
  `NotesModal` + `.notes-field` + `UiInput` / `UiTextarea`. The three editor
  modals additionally use the `notes-timeline-form-modal` 1.5x form scale
  (780px width, larger title / labels / inputs / select / buttons).
- Timeline search and Ditto Link previews include milestone, region and time pin
  text.

## PDF export

- Entry points are the panel Menu's `EXPORT AS PDF` item and the
  `notes.export-pdf` command. Export requires `VERTICAL`; a horizontal Timeline
  returns a clear "switch to VERTICAL" error. Canvas remains excluded.
- The live canvas is not printed. `NotesTimelineView` exposes
  `preparePdfPrint()` / `finishPdfPrint()`; while printing, a print-only
  `NotesTimelinePrintView` is mounted and the normal toolbar / scroll viewport
  is hidden by `@media print`.
- `timeline-print.ts` builds fixed A4 portrait page models from the pure
  Timeline layout. Each page is a 650 × 950 CSS px box with 12 px padding,
  safely inside the A4 content area used by the shared `printToPDF` handler.
  The print layout forces `VERTICAL`, reuses the current proportional / fixed
  mode, interval, measured card heights and divider settings, then uniformly
  scales down when dense side lanes exceed the printable width (never above
  1×).
- Pages split along the date axis at 926 / scale logical px. Milestone cards,
  region labels, tick labels, divider labels and TIMEPIN spans are kept
  together; region brackets may continue across pages with caps only at their
  real start / end. Every page repeats its own axis segment, ticks and divider
  lines.
- `.notes-timeline-print` overrides the semantic tokens with fixed light print
  values, so Timeline PDF output is white A4 in every screen theme. This is the
  only print-specific Timeline styling; there are no per-theme Timeline
  overrides.
- Export uses the Markdown save dialog / `printToPDF` path (A4 portrait,
  page-number footer). The renderer waits for fonts and measures cards before
  printing. More than 200 pages is rejected with a message to choose a coarser
  fixed interval.

## AI read / diff

- The renderer publishes open Timeline files and the active Timeline draft in
  the AI context, so `notes_open` lists them and `notes_read` sees unsaved
  timeline edits.
- `notes_read` on a `.timeline` path returns the parsed document
  (`nodes` / `regions` / `pins`) and a `revisionId`.
- `notes_diff` compares two Timeline documents by record id. `structural`
  lists `milestone_added` / `milestone_removed` / `milestone_updated`, the same
  for `region_*` and `timepin_*`, with changed field names for updates. Timeline
  diff has no line hunks; re-read the document for full text.
- AI can append records with `notes_timeline_add_milestone`,
  `notes_timeline_add_region` and `notes_timeline_add_timepin`, and overwrite
  fields of an existing record by id with `notes_timeline_update_milestone`,
  `notes_timeline_update_region` and `notes_timeline_update_timepin`; the tools
  live in the notes module and are approval-gated. Omitted fields stay
  unchanged. `notes_timeline_remove_milestone`,
  `notes_timeline_remove_region` and `notes_timeline_remove_timepin` remove
  records by id. `notes_replace` / `notes_append` and Canvas edit tools reject
  Timeline paths. MCP exposes only the read-only Timeline tools.
- The active Timeline view applies a complete new document through
  `applyTimelineDocument` after checking the old draft; closed files use an
  mtime-guarded write.
- The ditto CLI exposes `note timeline read`, `diff`, `add-milestone`,
  `add-region`, `add-timepin`, the matching `update-*` commands and
  `remove-milestone` / `remove-region` / `remove-timepin`; the same contract applies.

## Known limits

- No node dragging, manual pan / zoom controls, undo / redo, copy / paste or
  batch selection yet. Region dates and pin dates are adjusted in their
  editors. Large horizontal spans (especially fixed `DAY` / `WEEK` / `2 WEEKS`
  / `3 WEEKS` mode) and
  tall cross-axis content use native scrolling.
- The 125% base scale is fixed; there is no canvas zoom.
- Only month-scale dividers show a text label.
- Title and description are rendered as plain text; when the card reaches its
  width / height limits the content is clipped and marked with an ellipsis.
- PDF export is limited to the vertical direction and A4 portrait output; very
  wide side-lane content is scaled down as a whole, and long fixed-interval
  timelines can reach the 200-page export limit.
- Timeline has no automated screenshot capture group yet.
