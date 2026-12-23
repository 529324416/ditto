# Canvas (`.canvas`)

Notes can hold JSON Canvas files next to Markdown notes. A canvas is a small
Obsidian-compatible board of cards and links, opened in the same page as a note
but rendered as a pannable canvas instead of a text editor.

## Files

- contract / extension gate: `src/shared/notes.ts` (`NOTES_CANVAS_EXTENSION`,
  `notesFileKind`, `isNotesCanvasPath`)
- document model, sanitizer, geometry and collapse: `src/shared/notes-canvas.ts`
  (renderer compatibility alias: `src/renderer/src/features/notes/canvas.ts`)
- in-session card clipboard (shared across canvas files): `src/renderer/src/features/notes/canvas-clipboard.ts`
- machine-local view state and canvas settings: `src/renderer/src/features/notes/canvas-storage.ts`
- page: `src/renderer/src/views/notes/NotesCanvasView.vue`
- card WYSIWYG editor: `src/renderer/src/views/notes/CanvasCardEditor.vue`
- document reference card: `src/renderer/src/views/notes/CanvasDocumentCard.vue`
- document reference picker: `src/renderer/src/views/notes/CanvasDocumentPicker.vue`
- static Markdown → HTML for cards: `src/renderer/src/views/notes/canvas-markdown.ts`
- canvas-only settings modal: `src/renderer/src/views/notes/NotesCanvasSettingsModal.vue`
- surface styles: `src/renderer/src/views/notes/notes-canvas.css`
- creation entry points: `NotesTree.vue` (footer + context menu) and the
  `createCanvas` action in `src/renderer/src/features/notes/store.ts`
- tests: `tests/notes-canvas.test.ts`; QA: `scripts/qa/notes.mjs` canvas surfaces

## File contract

`<workspace>/notes/**/*.canvas` is a JSON Canvas document:

An optional top-level `tags` string array carries Ditto document tags (see
[collections](collections.md)); it is preserved by node / edge edits and omitted
when empty.

```json
{
  "nodes": [
    {
      "id": "0123456789abcdef",
      "type": "text",
      "text": "## Card\n\nMarkdown text.",
      "x": 80,
      "y": 140,
      "width": 260,
      "height": 180
    }
  ],
  "edges": [
    {
      "id": "fedcba9876543210",
      "fromNode": "0123456789abcdef",
      "toNode": "othernodeid",
      "fromSide": "right",
      "toSide": "left",
      "toEnd": "arrow"
    }
  ]
}
```

- `type` is `text` / `file` / `group` / `link`; Ditto authors **text** cards,
  its own `list` cards (see below), and two `file` card kinds: Notes document
  references and Files image cards. Remaining file targets, group labels and
  URLs render read-only. Unknown node / edge types fall back to the same
  read-only card.
- A `file` node is a **document reference** when `file` is a notes-relative
  Markdown / Canvas / Timeline path. Ditto stores the display `title` next to it as an
  extra JSON Canvas field, renders a document card with the target's title,
  path and content preview, and opens it through the Notes Ditto Link provider.
  The target's content is never copied into the node; moving or renaming the
  target makes the card `MISSING`, like other Ditto Links.
- A `file` node is an **image card** when `file` is a Files reference
  `files/ref/<fileId>.<ext>` whose extension resolves to an image. It renders
  the asset through `ditto-file://` without a node title bar; clicking it opens
  the tool-layer Media Viewer and dragging moves the card. A new image card is
  sized to the image's own aspect ratio (largest side fits the default 260 px
  card width), and resizing scales the card proportionally. An existing image
  node whose stored ratio disagrees with its image is refitted on load while
  keeping its current longest side. Other `files/ref` file types keep the plain
  read-only path rendering.
- Ditto defines one extra node type, `list`, and one extra edge field,
  `fromRow`:
  - `list` rows live in a `rows` array of `{ "id", "text" }`; the card height is
    always `2 + 24 + rows × 24` and only its width is resizable.
  - An edge that starts on a list row stores `fromRow: "<row id>"`; the curve is
    anchored at that row's right edge and falls back to the card side when the
    row is gone.
  - This is a **Ditto-only extension**: import is one-way (an Obsidian `.canvas`
    is read as-is), and Obsidian would render a `list` node as an unknown type.
- `id` is a 16-character lowercase hex string, matching Obsidian. Missing edge
  ids are generated on load; duplicate node ids cause the later record to be
  dropped.
- ID uniqueness, numeric clamping (40–4000 px), and a 500-node / 1000-edge cap
  are enforced by `sanitizeCanvasDocument`. Edges whose endpoints are absent are
  dropped; self edges are legal.
- **Every unknown field survives a round-trip.** The sanitizer spreads the raw
  record and only overwrites the fields Ditto owns, so Obsidian `color`,
  `subpath`, `background`, `backgroundStyle`, labels and future fields are kept
  when Ditto rewrites the file.
- An empty file parses as an empty board; a file that is not JSON, or whose root
  is not an object, parses to an empty board **and** raises the in-view warning
  instead of being overwritten silently.
- New canvases are seeded with `{"nodes": [], "edges": []}` on creation, so the
  file is always valid JSON Canvas.

Storage, sync and export need no canvas-specific code: `.canvas` joins
`NOTES_FILE_EXTENSIONS`, so `isNotesFilePath` lets it through the tree listing,
the Notes store, `.ditto` ZIP v2 validation and Git cloud remote validation. The
usual Notes limits apply (5 MB per file, 320 levels, 5000 entries). The
Markdown-only assumptions that remain are documented under
[storage](storage.md).

## Canvas view

- The view replaces the editor area when `notesState.activePath` ends in
  `.canvas`. WYSIWYG / SOURCE, Wide mode and the outline are hidden for a canvas;
  the document header, save state and footer stay.
- The canvas is an infinite surface: `viewport = { x, y, scale }`. Pan lives on a
  translate wrapper; zoom is applied to the world layer with **CSS `zoom`**, not
  `transform: scale()`, so fonts, 1px borders and SVG strokes are laid out at the
  target size and stay crisp at every zoom level.
- Zoom is **discrete**: `CANVAS_ZOOM_LEVELS` is a fixed ladder
  `25 · 33 · 50 · 67 · 80 · 90 · 100 · 110 · 125 · 150 · 175 · 200 · 250%`.
  One wheel notch, one toolbar press or one keyboard-free step moves exactly one
  rung; the ends are hard stops. Because 100% is a rung, stepping out and back
  always returns to exactly 100% (a multiplicative factor never could).
  - Wheel deltas accumulate and become one rung per ~100 px of scroll, so a
    trackpad does not fly through the ladder; a pause over 300 ms resets the
    accumulator.
  - The percentage readout is the rung itself; clicking it resets to exactly
    100%. Toolbar `−` / `+` also move one rung and zoom around the viewport
    centre.
  - A stored scale that is not on the ladder (older builds, or an exact fit) is
    snapped to the nearest rung on open; `FIT` snaps down to the largest rung
    that still contains the content.
  - Every rung zooms around the pointer, so the world point under it stays put.
- Navigation: the **wheel zooms** around the pointer, `Shift` + wheel pans,
  right-drag pans (a right-click without movement still opens the context menu),
  `Space` + left-drag pans, middle-drag pans, and the toolbar has `−` /
  percentage / `+` (`100%` resets). `FIT` frames every visible card, never
  zooming past 100%.
  - A card that is being edited owns the wheel: while the Markdown `textarea` or
    the list row editor is open, the wheel scrolls that editor and the canvas
    does not zoom. A tall card body or a code block also scrolls itself first;
    the canvas zooms only once that surface cannot move further in that
    direction.
- A **minimap** sits in the bottom-right corner: cards, links and the current
  viewport rectangle. Clicking or dragging inside it moves the view. It can be
  turned off in Canvas settings; the choice is machine-local.
- Cards are absolutely positioned in world coordinates (`x` / `y` / `width` /
  `height` from the file). Dragging a card moves it; dragging any card that is
  part of the selection moves the whole selection. A card is resized from the
  bottom-right grip, clamped to 40–4000 px; sizes are written on pointer-up.
  Image cards keep their aspect ratio while resizing: the resize factor is
  clamped so both sides stay inside 40–4000 px, and the other side is derived
  from the same factor.
- The toolbar `SNAP` toggle aligns card moves, card sizes and new card placement
  to the 24 px world grid (the same spacing as the background dots). It is a
  machine-local preference stored with the other canvas settings.
- Selection: clicking a card selects it (Shift / Ctrl / Cmd toggles), dragging on
  empty canvas draws a **marquee** that selects every card it touches (hold
  Shift / Ctrl / Cmd to add to the current selection), a plain click on empty
  canvas clears it, `Esc` clears it, and `Delete` / `Backspace` removes the
  selected cards and their links.
- **Copy / paste**: `Ctrl`/`Cmd`+`C` snapshots the selected cards plus every link
  whose two endpoints are both selected and writes a random
  `application/x-ditto-canvas` token (plus an HTML marker) to the OS clipboard;
  `Ctrl`/`Cmd`+`V` inserts the cards only when the token matches the in-memory
  snapshot. Paste regenerates node ids, list row ids and remaps `fromRow`
  anchors, then selects the pasted cards. **When the pointer is over the
  canvas, the copied bounds are centred on the pointer**, so the copy appears
  where the user is looking; repeated pastes at one pointer cascade by 24 px.
  Without a pointer the same-canvas paste cascades from the source position and
  a paste into another canvas is centred in the current viewport. Pasting is
  one document mutation / undo step and respects the 500-node / 1000-edge caps.
  The node right-click menu has `COPY`, and the canvas menu has `PASTE CARDS`
  once something is copied; a real text selection inside a card preview keeps
  the native copy behaviour. An all-image selection additionally writes its
  `files/ref` lines on the clipboard (one per line) so Markdown paste can insert
  image nodes that reference the same Files assets; menu `COPY` writes those
  refs together with the canvas token marker. Mixed / non-image selections keep
  the placeholder text. Card data stays in memory — only the token, the HTML
  marker and, for all-image selections, the Files refs touch the OS clipboard.
- **Duplicate**: `Ctrl`/`Cmd`+`D` copies the current selection through the same
  snapshot path and pastes it **at the current pointer**. Repeating it while the
  pointer stays in one grid cell steps each copy 24 px further out instead of
  stacking; moving the pointer starts the next copy at the new position.
- Card content is rendered as **rich Markdown**: one headless Tiptap editor
  (`views/notes/canvas-markdown.ts`) serializes the card's Markdown with the same
  schema as the Markdown editor, then KaTeX fills in the formula placeholders.
  Headings, lists, task lists, tables, blockquotes, code blocks, links and
  formulas render like they do in the editor.
- Editing a text card opens the **WYSIWYG card editor** by default
  (`views/notes/CanvasCardEditor.vue`, see [Card editing](#card-editing)); the
  card header switches to `SOURCE` for the raw-Markdown textarea. `Esc` cancels,
  Ctrl/Cmd+Enter or blur commits.
- Card typography follows the Notes settings through `--notes-editor-font` /
  `--notes-code-font`: card bodies, rich headings, list rows and the raw-Markdown
  `textarea` use the body font, code blocks / inline code use the code font, and
  glyphs missing from the chosen family fall back to the shared fallback chain
  and then the theme stack. Canvas node text also follows both Notes text
  sliders (`TEXT OPACITY` and `TEXT BRIGHTNESS`), while the canvas toolbar /
  minimap / chrome stays at the theme brightness. Canvas chrome (card type label,
  `EMPTY` placeholder, toolbar, stubs) keeps the theme mono face.
- **Images and videos use the same `files/ref` nodes as Notes** (`FileImage` /
  `FileVideo`), resolved through the `ditto-file://` protocol, so no separate
  media pipeline exists. Standalone image cards use the same reference in a
  `file` node. Clicking an image or video opens the tool-layer Media Viewer;
  links inside a card open the browser (or the file) externally. Media and
  links keep their own pointer behaviour and never start a card drag.
- Rendering is cached per Markdown string, so dragging a card or panning does not
  re-parse its content. Code blocks render monochrome inside a card: the Visual
  Studio syntax palette stays scoped to the Notes editor. They also **soft-wrap
  to the card width** (`white-space: pre-wrap` + `overflow-wrap: anywhere`)
  instead of adding a horizontal scrollbar; the fenced language only chooses
  highlight tokens, it does not affect layout.
- Creating: right-click empty canvas → `ADD CARD`, double-click empty canvas,
  or the toolbar `CARD` button. The new card is placed at the pointer / viewport
  centre and immediately enters edit mode.
- The empty-canvas menu also offers `REFERENCE DOCUMENT` and `INSERT IMAGE`.
  The first opens `CanvasDocumentPicker.vue` with every Markdown / Canvas / Timeline
  document in the Notes tree (searchable; Files-backed PDF references are not
  listed). The second opens the shared `FilePicker` in image mode. Both create a
  `file` node at the menu point, select it and record one undo step. The
  floating menu is the only authoring entry point for these two card kinds.
- **List cards** (`LIST` in the toolbar, or `ADD LIST CARD` in the canvas menu)
  are the storage/outline unit:
  - A list card is an ordered stack of single-line rows. Double-clicking the card
    (header or empty space) enters row editing: `Enter` inserts a row below,
    `Backspace` on an empty row removes it, the header `+ ROW` button appends,
    `Esc` discards the edit and clicking elsewhere commits.
  - Each row has its own **right-edge port**; dragging from it creates a link
    anchored to that row, so one card can point at several different cards /
    other list cards. Row links keep the curve exit height of their row, even
    while the card is moved or resized.
  - Double-clicking a **connected** row (view mode) centres its target and
    selects it, expanding any collapsed parent that hid the target; a row without
    a link opens row editing instead.
  - The card menu's `EDIT LIST` enters row editing from a list card (same state
    as double-clicking its header); text cards show `EDIT CARD` instead, and
    read-only `file` / `group` / `link` cards show no edit entry at all.
  - `COLLAPSE LIST` in a list card's menu folds the whole list in one action:
    every outgoing link of the card gets the same treatment as
    `COLLAPSE DOWNSTREAM`, so each target becomes a `… n` stub (see
    [Collapse](#collapse)). It is hidden when the card has no outgoing link.
  - A row with an outgoing link shows a small **fold button** on its right edge
    (a themed icon, not a label). Clicking it folds that row's whole subtree into
    the list: the cards disappear completely (no stub) and the button shows
    `(n)`, the number of hidden cards counted recursively. Clicking it again
    restores the subtree around the list card's current position (see
    [Stash](#stash)).
  - Removing a row removes that row's outgoing links; rows are plain text (no
    inline Markdown), single-level, and the card height always follows the row
    count (`2 + 24 + rows × 24`), so only the width is resizable.
  - An empty list card shows one empty row while editing and the `EMPTY`
    placeholder in view mode.
- Deleting: right-click a card → `DELETE CARD`; when the card is part of a
  multi-selection the entry deletes the whole selection. Every edge that touches
  a removed card goes with it.
- Saved pan / zoom / collapse are restored per canvas; the first time a canvas is
  opened (no stored view state) the view fits automatically.

## Card editing

A text card is edited in place, inside the card box. Double-clicking the card
mounts `CanvasCardEditor.vue` (WYSIWYG) — the card is **not** turned into a page
editor:

- The editor is a small sibling of `NotesEditor`: same Markdown schema
  (`StarterKit` minus its code block / link, `FilesLink`, `CodeBlockLowlight`,
  `TaskList` / `TaskItem`, tables, the editable KaTeX nodes and the
  `FileImage` / `FileVideo` media nodes). Headings, lists, task lists, tables,
  quotes, code, links, media and formulas therefore render and edit exactly like
  the Notes editor, and `getMarkdown()` is what gets committed.
- **Slash menu**: typing `/` at an empty selection opens the same
  `NotesSlashMenu` used by Markdown notes, with the same English-id filtering and
  keyboard control (`↑` / `↓`, `Enter`, `Esc`). `Esc` closes the menu but keeps
  the typed `/query` as text; committing a command still removes the trigger. The
  basic blocks act on the current block; the media items open the shared
  `FilePicker`; the math items insert an empty editable formula.
- The card header shows a `WYSIWYG` / `SOURCE` switch while editing. `SOURCE` is
  the raw-Markdown `<textarea>` (the previous behaviour); `WYSIWYG` is the
  default for every new edit session.
- Commit: clicking outside the card, `Ctrl`/`Cmd`+`Enter` or blur (after 140 ms,
  and only if the editor actually had focus). The draft Markdown is mirrored to
  the canvas as it is typed, so a canvas-initiated commit (clicking another card
  or the background) always writes the current content. `Esc` discards the draft
  and closes the editor. An untouched card is never rewritten — the editor does
  not emit on create.
- Media inside the editor keep the Notes pointer rules: the `EXPAND` button and
  the video fullscreen hotspot open the tool-layer Media Viewer, media never
  starts a card drag, and `mousedown` on the editor never reaches the canvas
  selection / drag path.
- **Dropping / pasting media**: dropping on a text card appends the media
  Markdown to that card; dropping on empty canvas (or a non-text card) creates a
  new text card at the drop point. With no card editor open, pasting image media
  (a clipboard bitmap, a copied Files image, or copied `files/ref` text) creates
  image `file` nodes directly at the viewport centre as one undo step; several
  pasted images are laid out in a horizontal strip. Pasting a clipboard bitmap
  reuses the existing hidden Notes attachment import. Non-image media still
  creates a text card at the viewport centre. OS file drops are imported into the
  Files library first; Files drags and copied `files/ref` text reuse the existing
  asset. Inside the card editor, drop / paste inserts the media at the caret.
  See [multimedia](multimedia.md#drag-drop-and-paste).
- The editor inherits the card's typography through
  `.notes-canvas__node-body.is-rich`; only the in-place math widgets get a
  card-scoped compact style, because the Notes versions are scoped to
  `.notes-prose`.
- While a card is being edited it cannot be dragged or resized; the row / port /
  link machinery stays untouched. The list card keeps its own row editor.

## Links

- Each card exposes four ports, one per side, except list cards, which expose one
  port per row on their right edge (incoming links still target the card's side).
  A port is a **26×26 px grab box**
  with a 10 px dot inside, centred on the side and deliberately straddling the
  card border; the card does not clip it, so the reachable target is far larger
  than the visible dot (the same idea as the FLOW ports). Ports appear on card
  hover, on selection, and for every card while a link is being dragged.
- Dragging from a port draws the pending curve; dropping on another card creates
  the edge. The curve snaps to the candidate card and the candidate is outlined
  while the pointer is over it, so the result is visible before the release.
- The drop target does not have to be pixel-perfect: `nodeAtPoint` first uses the
  DOM hit test, then falls back to the nearest visible card within **48 px** of
  the pointer. Releasing outside that radius cancels, and so does `Esc`.
- `fromSide` is the port the drag started from; `toSide` is the side of the
  target facing the drop point. Imported edges without sides get auto sides
  (the side facing the other card).
- Curves are cubic Béziers (four control points) leaving and entering each card
  perpendicular to its side. The handle reach is
  `max(36px, distance × (0.12 + tension × 0.55))`, so link shape follows the
  distance and can be tuned globally.
- `toEnd: "none"` omits the arrowhead; anything else renders the themed arrow
  marker.
- Right-clicking a link opens the edge menu: `COLLAPSE DOWNSTREAM` and
  `DELETE LINK`.

## Collapse

- `COLLAPSE DOWNSTREAM` treats the edge's `to` node as the root of a subtree and
  hides every node reachable through outgoing edges (`canvasDescendants`, cycle
  safe). The root itself stays as a small `… n` stub so incoming links still
  have an endpoint; `n` is the number of hidden cards.
- `COLLAPSE LIST` (list card menu) applies that rule to every link leaving the
  card, so each target becomes its own collapsed root. A node that is already a
  collapsed root is not recorded twice, and a repeated click is a no-op.
- Clicking the stub expands it. Collapse state is recorded per node id, so a
  nested collapse survives: expanding an outer subtree does not expand a
  subtree that was collapsed on its own.
- A collapsed node that is itself hidden by an outer collapse is not shown as a
  stub, but its record is kept for when the outer node is expanded.
- Hidden edges are not rendered; a link into a collapsed root is kept and points
  at the stub.

## Stash

The row fold button is a second, stronger kind of folding. It is deliberately
**not** `COLLAPSE DOWNSTREAM`:

- A stash hides the direct target and every card reachable from it, completely —
  no `… n` stub is drawn, so the visible board only keeps the list card and the
  row button. The row itself stays; its port and its link records are untouched.
- While folded, the button shows `(n)` where `n` is the number of hidden cards
  (the link targets plus all their descendants, counted recursively).
- Every hidden card records its **offset from the list card's top-left**. On
  release the card is placed at `list.x + dx` / `list.y + dy`, so the subtree
  follows the list wherever it was moved while folded. Releasing is a document
  edit (positions change) and is written to the `.canvas` file; folding itself
  only changes machine-local view state.
- Cards already owned by another row's stash are not recorded twice; a card that
  is also a `COLLAPSE DOWNSTREAM` root keeps its collapse record, so after a
  release it comes back as a stub until expanded.
- The stash is dropped (and its cards released) when the owning list card, the
  folded row, or one of the hidden cards is deleted — nothing stays invisible
  without a way back. Removing a row inside the list row editor releases that
  row's stash before its links are removed.
- Double-clicking a connected row whose target is folded releases the stash first
  and then centres the target, exactly like expanding a collapsed parent.

## History

Undo / redo is document-level and snapshot based: every mutation that reaches
`commit()` records one command on the shared [undo tool](../../tools/undo.md)
stack. The command carries the previous and next serialized `.canvas` text, so
reverting restores the whole board rather than replaying inverse commands.

- Bounded to **200 actions** (fixed, not configurable). A new edit clears the
  redo stack; the oldest entry falls off when the limit is reached.
- Recorded: creating cards (text / list / file), moving and resizing cards, deleting
  cards or a multi-selection, editing card content (WYSIWYG or `SOURCE` commit),
  list row edits and height changes, creating / deleting links, releasing a
  stash (it changes positions), pasting cards, and `ADD CARD` / `ADD LIST CARD`.
- Not recorded: pan / zoom, selection, collapse state, stash folding, minimap,
  snap or the WYSIWYG / SOURCE switch — those are view state and never call
  `commit()`.
- Shortcuts: `Ctrl`/`Cmd`+`Z` undoes, `Ctrl`/`Cmd`+`Shift`+`Z` or `Ctrl`+`Y`
  redoes. While a card editor or the SOURCE textarea has focus its own undo
  stack owns the shortcut; the canvas handler only reacts when the canvas (or its
  toolbar) has focus. The toolbar also has Undo / Redo icon buttons that disable
  themselves when their stack is empty.
- An open card / list editor is committed before a history step, so undo can
  never apply a snapshot underneath a live draft. Applying a snapshot closes the
  editor, clears the selection and writes the restored document through the
  normal autosave path (the file is updated like any other edit).
- History is per session: switching canvas files or reloading the draft from
  disk / cloud starts a fresh history. It is not persisted in `localStorage`.

## AI access

AI tools treat a `.canvas` file as a JSON document rather than as text:

- `notes_read` (and the MCP read-only surface) returns the parsed JSON Canvas
  document: all node types (`text`, `list`, `file`, `group`, `link`), every
  edge and the layout fields. This is intentionally the complete document;
  there is no `#ignore` or non-text visibility filter.
- Document reference `file` nodes are returned with their `title` and
  notes-relative `file` path; the AI can pass that path to `notes_read`
  (Timeline targets are readable; the separate Timeline add tools can append records).
  Image `file` nodes carry their `files/ref/<fileId>.<ext>` reference, which
  `notes_view_image` accepts, so the image can be read as a tool attachment.
  `notes_canvas_add_node` / `notes_canvas_update_node` accept `title` on `file`
  nodes.
- `notes_diff` aligns nodes and edges by `id`. Text nodes produce line hunks
  tagged with `nodeId`; list nodes diff their rows one row per line. Structural
  node / edge additions, removals and semantic field updates are reported in
  `structural`. Layout / styling fields (position, size, colour, background)
  are not diffed, but a layout-only save still advances the revision.
- `notes_canvas_add_node` / `update_node` / `remove_node` and `add_edge` /
  `update_edge` / `remove_edge` edit the JSON document. They support every node
  type, geometry, colors and list rows; node / edge ids lookups are stable and
  list-row ids are returned when generated. All edit tools require approval and
  are hidden from the read-only MCP surface. Removing list rows also drops
  outgoing edges anchored to those row ids.
- When the canvas is active, the new document is applied through
  `NotesCanvasView.applyCanvasDocument`: the renderer verifies the old serialized
  document first, rejects an open card editor or pointer interaction, then
  records one `AI canvas edit` undo step and updates the normal draft / autosave
  path. A stale document returns a conflict instead of overwriting the user's
  edit.
- When the canvas is closed, the edit is written through `NotesStore` with the
  usual mtime guard.
- The shared pure model lives in `src/shared/notes-canvas.ts`, so the main
  process, the renderer and the diff system use the same sanitizer and
  serialized representation.

## Stored UI state

The `.canvas` file stays a clean JSON Canvas document; per-machine UI state lives
in `localStorage`:

- `ditto:notes:canvas-view:<workspaceId>:<path>` — `{ viewport: { x, y, scale },
  collapsed: string[], stashes: CanvasStash[] }`, where a stash is
  `{ nodeId, rowId, items: [{ id, dx, dy }] }`. Documents written before zoom
  existed have no `scale` and open at 100%; documents without `stashes` open
  with none.
- `ditto:notes:canvas-settings` — `{ tension, minimap, snapGrid }`, shared by
  every canvas. `minimap` defaults to `true`, `snapGrid` to `false`.

Both are machine-local and never part of the workspace, `.ditto` export, Folder
cloud or Git. `notes-canvas.css` plus the `*-ui.css` material blocks own the
presentation; canvas settings are independent from the Markdown editor settings
in `ditto:notes:editor`.

## Canvas settings

`NotesCanvasSettingsModal.vue` is opened from the canvas toolbar `SETTINGS`
button. It has two groups:

- `LINKS` — `TENSION` (0.1–1, step 0.05, default 0.55) with a live preview curve
  and a `RESET` action that restores only the link tension.
- `VIEW` — the `MINIMAP` ON / OFF switch. The toolbar `SNAP` toggle shares the
  same settings document but is not repeated in this modal.

Changes write `ditto:notes:canvas-settings` immediately; the canvas re-renders on
change.

## Known scope for this version

- `group` and `link` cards, and non-image `file` targets, remain read-only and
  cannot be created from the Canvas UI; text, list, document-reference and image
  cards are the UI-authored types. The AI Canvas tools can add / update / remove
  all five node types, including these read-only UI cards, and their edges.
- Document references store the notes-relative path and a title; moving or
  renaming the target breaks the link (the Ditto Link v1 limitation applies).
- `list` cards and `fromRow` row anchors are Ditto extensions — import from
  Obsidian is one-way, and Obsidian does not render Ditto list cards.
- List rows are single-level plain text; there is no row-level Markdown and no
  automatic child layout (children are placed by hand).
- The card editor has no formatting toolbar or link popover — those stay in the
  Notes page. Code-block language switching and raw HTML / frontmatter edits
  still require `SOURCE` mode. Only one card editor is mounted at a time.
- Collapse and stashes are machine-local view state; they do not travel with the
  file, and a stash only rebases positions on release in the same session /
  browser profile, because the hidden offsets live in `localStorage`.
- Code blocks inside a card render without the editor's syntax palette.
- Collapse, pan, zoom, snap and minimap visibility are machine-local; they do not
  travel with the file.

## Tests

`tests/notes-canvas.test.ts` covers the extension gate, tolerant parsing,
sanitize / clamping / field preservation, serialization round-trip, card
defaults, Bézier geometry and side resolution, descendant closure, nested
collapse, tension and scale clamping, anchored zoom, viewport world rect,
content bounds, marquee hit testing and the fit viewport. The Notes QA gate
captures `canvas`, `canvas-collapsed` and `canvas-settings` in every active
theme. See [notes qa](qa.md) and [qa harness](../../desktop/qa-harness.md).
