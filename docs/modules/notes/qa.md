# Notes tests and QA

Notes has unit coverage for the contracts and a dedicated Electron gate, `npm run qa:notes`, that renders twenty-seven surfaces per theme and drives the editor and the canvas end to end. This page lists the tests, the fixture, the surface set and every flow assertion; the shared harness mechanics are documented in the [QA harness](../../desktop/qa-harness.md).

## Unit tests

- `tests/notes.test.ts` covers path/name validation, extensions, icon ids, sorting, flattening, move guards, breadcrumbs, unique names, word stats, typography family / size / tab normalization, the Markdown outline parser and the Notes archive validator
- `tests/notes-canvas.test.ts` covers the canvas extension gate, tolerant parsing, JSON Canvas sanitize / clamp / unknown-field preservation, serialization round-trip, card defaults, Bézier geometry, side resolution, descendant closure, nested collapse and tension clamping ([canvas](canvas.md))
- `tests/notes-store.test.ts` covers the real fs store: create, list, read, write, conflict, missing, BOM, hidden/unsupported-extension filtering, rename/move, icon persistence / remapping / cleanup, trash deletion and symlink rejection
- `tests/notes-archive.test.ts` covers export/import, empty folders, icon metadata and traversal rejection
- `tests/workspace-notes.test.ts` verifies `.ditto` export/import round-trips the Notes tree
- `tests/git-sync.test.ts` covers Git staging, remote validation and pull of `notes/`
- `tests/notes-multimedia.test.ts` covers the FileImage / FileVideo / FilesLink Markdown round-trip
- `tests/notes-table.test.ts` covers table Markdown round-trip and the empty-Markdown document shape
- `tests/notes-slash.test.ts` covers English id / keyword filtering, Chinese-label non-matching, wrapping arrow navigation and group order
- `tests/notes-search.test.ts` covers tree flattening, case-insensitive literal matching, segment highlighting, whitespace collapse / long-line snippets, per-file line caps with full totals, canvas text / rows / labels / files / urls, invalid canvas JSON and empty queries ([search](search.md))

## QA fixture

- `npm run qa:notes` uses `scripts/qa/notes-fixture.mjs` to write a workspace containing only `notes/` (no `todos.json`)
- the same fixture seeds a minimal Files library (PNG / VP9 WebM / PDF / TXT) for the FilePicker and multimedia surfaces
- the fixture also writes `Boards/Canvas Demo.canvas` with four text cards and three links for the canvas surfaces
- the fixture contains a fenced JS block and inline / block KaTeX expressions so the code palette and math rendering are visible in the standard editor shot
- the fixture is disposable and never touches another module's data

## Surfaces

The gate renders twenty-seven surfaces per theme:

- WYSIWYG
- the global search modal (progressive results, highlight, click-to-open)
- hovered outline
- icon pool picker
- applied custom icon
- SOURCE
- Settings
- the font picker popover (open, filtered)
- context menu
- collapsed tree
- New Note
- the conflict modal
- the FilePicker
- the multimedia note
- the image Media Viewer
- the video Media Viewer
- the multimedia context menu
- the empty-note caret
- the table-editing view
- the slash insert menu
- the canvas board
- the WYSIWYG card editor (with the WYSIWYG / SOURCE header switch)
- a collapsed canvas subtree
- a canvas marquee selection
- snap-to-grid on
- the list card row editor
- canvas settings

Not yet in this gate: the Notes sidebar and its embedded AI chat. The sidebar has
ad-hoc six-theme empty-state captures plus 1440×920 / 1120×720 mount and
same-session mirror smokes; it still needs a committed `qa:notes` surface for
Zen, Canvas and a running mirror conversation. See [sidebar](sidebar.md).
The detached [Notes browser window](panel-window.md) is also outside this gate;
`npm run qa:panel` covers its opening, file browser, document switch, autosave
and locked topmost state.

## End-to-end flows

- autosave / conflict
  - inserts text in SOURCE, waits for the on-disk file to contain it, and checks that WYSIWYG renders it
  - writes the file externally, types again and waits for the conflict modal
- search
  - opens the modal from `Ctrl+Shift+F` and from the file tree Menu
  - types `Markdown`, waits for progressive results and the highlighted snippet, captures `search`
  - clicks the `Markdown Notes` result and asserts the note opens
- icon
  - selects a pool icon and verifies the `notes/.ditto/notes.json` entry
- math
  - clicks an existing formula, checks the inline editor value and closes it with Esc
  - inserts another inline formula through the toolbar and checks the KaTeX node count
- settings
  - picks `Arial` in the `BODY / FONT` picker and `Cascadia Code` in `CODE / FONT` through the themed combobox (open, type to filter, click the row)
  - sets tab size 4 and 20px, then switches the outline side left and right
  - toggles the formatting toolbar and slash menu off / on and checks both DOM state and localStorage
  - verifies computed styles and the persisted localStorage value (including both per-role fallback fields) and panel side class, captures the open, filtered `font-picker`, then resets
- code / outline
  - toggles the per-note outline off (handle removed) and on again, hovers the edge to show the outline, leaves to hide it
  - checks Wide mode's 1180px / 780px max width
  - switches the fence language, checks Tab indentation and Enter auto-indent
- multimedia
  - clicks the image / video `.notes-media__expand` buttons, double-clicks the inline video and clicks the native fullscreen hotspot
  - waits for the decoded image or video metadata and captures `media-viewer` / `media-viewer-video`
- table
  - inserts a table, types into the first, third and second header/cell positions and adds a row
  - asserts the caret never leaves the table, asserts the editor host has no focus outline, and captures `table-editing`
- slash
  - types `/`, checks the menu, filters `header`, moves with ArrowDown
  - closes with Esc, asserts the typed `/header` remains as text, clears it, then closes a new menu with an outside click
  - filters `table` and inserts a table, and captures `slash-menu`
- empty note
  - creates a note and asserts the first block is a centered paragraph and the first typed character stays in that column
- canvas
  - opens the fixture canvas, asserts four cards and three links, and captures `canvas`
  - creates a card from the toolbar, waits for the WYSIWYG card editor and captures `canvas-editing`, types into it, blurs, and waits for the text in `Boards/Canvas Demo.canvas`
  - right-clicks a link, collapses downstream, checks the stub and the reduced card count, and captures `canvas-collapsed`
  - expands the stub again and checks the cards return
  - drags a marquee across the board and checks at least three cards are selected, capturing `canvas-selection`
  - toggles `SNAP`, drags a card and asserts the saved `x` / `y` are multiples of the 24 px grid, capturing `canvas-snap`
  - opens the list card row editor (three inputs), captures `canvas-list`, closes it with Esc, then double-clicks the connected `Design` row and asserts its target card is focused
  - opens the canvas settings modal, captures `canvas-settings`, and closes it
  - any renderer error during the canvas flow fails the run

## Gate exception

- Notes is not registered in `capture.mjs`'s `MODULE_GROUPS`: it has its own gate because the shared Tasks fixture seeds TODO data
- `npm run qa:notes` remains the module gate; shared-layer changes still require the full `npm test` / `npm run qa:themes`
- references ([references](references.md)) do not have a dedicated unit or QA surface yet; the current `qa:notes` gate still covers 27 surfaces
- the [QA harness](../../desktop/qa-harness.md) documents how the shared capture groups and the full matrix fit together
