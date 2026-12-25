# Notes module

Notes is a native tree of files and folders under the workspace: Markdown notes
edited in a WYSIWYG or SOURCE editor, JSON Canvas boards edited on a pannable
canvas, and Ditto Timeline boards. A folder can be marked as a collection and
opened as a card rail inside its panel; documents carry personal tags. There is
no JSON module document. This page
is the module entry point: the file map, the module position and the full-page
surface. Detail lives in [storage](storage.md), [editor](editor.md),
[multimedia](multimedia.md), [canvas](canvas.md), [timeline](timeline.md), the
[sidebar](sidebar.md), the [draft panel](draft-panel.md), the
[Notes browser window](panel-window.md) and the
[QA gate](qa.md). Text excerpts selected from the PDF viewer are
documented in [pdf-excerpts](pdf-excerpts.md).

## Module position

- root: `<workspace-folder>/notes/`; it is created lazily on the first list or mutation and is intentionally outside `modules/`
- notes files have no schema version, JSON envelope or merge path: the folder and file names are the data, and only `.md` / `.markdown` / `.canvas` files are listed and editable
- Markdown files open in the editor; `.canvas` files open in the [canvas view](canvas.md), which shares the same page, save state and conflict handling but has its own surface and settings
- the hidden metadata sidecar `notes/.ditto/notes.json` (`schemaVersion: 1`, `icons` map, the draft panel's `panel.draftFolder` and `pdfRefs`, the virtual PDF tree references) and the Markdown comment sidecars under `notes/.ditto/comments/` are read and written only by `NotesStore`; both live outside the visible tree
- notes live outside the module store, so a native note edit reaches folder-cloud status by bumping `workspace.json.updatedAt` through `WorkspaceManager.touchCurrent()`; see [workspace data](../../desktop/workspace.md)
- the renderer addresses notes only through validated relative POSIX paths over `window.ditto.notes` and never receives an absolute path

## Files

Contract / path rules:

- `src/shared/notes.ts` — path and name validation, tree and file shapes, `NotesArchive`, canvas extension helpers; `src/shared/notes-comments.ts` — comment sidecar types, limits and sanitizers; `src/shared/notes-tags.ts` — tag grammar / system tags; `src/shared/notes-frontmatter.ts` — Markdown frontmatter tag split / read / write; `src/shared/notes-pdf-excerpt.ts` — PDF excerpt fence validation / parsing / rendering

Main store:

- `src/main/tools/notes-store.ts`
- `src/main/tools/notes-archive.ts` — portable archive

IPC / preload:

- `src/shared/ipc.ts`, `src/main/index.ts`, `src/preload/index.ts` (`notes:*` and `fonts:list`)
- main → renderer CLI draft query: `src/renderer/src/features/notes/cli-bridge.ts` (see [ditto CLI](../../tools/ditto-cli.md))

Renderer model / repository / store:

- `src/renderer/src/features/notes/` — `model.ts`, `store.ts`, `repository.ts`, `editor-fonts.ts`, `canvas.ts`, `canvas-storage.ts`, `canvas-clipboard.ts`, `timeline.ts`, `timeline-storage.ts`, `timeline-print.ts`, `search.ts`, `collection-model.ts`, `collection-data.ts`, `collection-cache.ts`, `pdf-images.ts`, `pdf-excerpt-navigation.ts`

Page and components:

- `src/renderer/src/views/notes/` — `NotesView.vue`, `NotesDocumentPane.vue`, `NotesTree.vue`, `NotesTreeIcon.vue`, `NotesEditor.vue`, `NotesSourceEditor.vue`, `NotesPdfView.vue`, `NotesPdfExcerpt.vue`, `NotesCanvasView.vue`, `CanvasDocumentCard.vue`, `CanvasDocumentPicker.vue`, `NotesCanvasSettingsModal.vue`, `NotesTimelineView.vue`, `NotesTimelinePrintView.vue`, `NotesTimelineEditorModal.vue`, `NotesTimelineRegionEditorModal.vue`, `NotesTimelinePinEditorModal.vue`, `NotesOutlinePanel.vue`, `NotesCommentsRail.vue`, `NotesCollectionRail.vue`, `NotesTagEditorModal.vue`, `NotesTagIndexModal.vue`, `NotesCollectionMoveModal.vue`, `extensions/Comments.ts`, `extensions/PdfExcerpt.ts`, `NotesIconModal.vue`, `NotesModal.vue`, `NotesSearchModal.vue`, prompt / confirm / conflict / settings modals, `notes.css`, `notes-code.css`, `notes-canvas.css`, `notes-timeline.css`
- `src/renderer/src/features/notes/draft-panel/` — external draft window content, autosave store and `PanelDefinition`; the generic window lives in `tools/panels`
- `src/renderer/src/features/notes/panel/` — detached Notes browser window content and its lazy `PanelDefinition`; it reuses the Notes store, tree and document pane
- `src/renderer/src/features/notes/sidebar/` — Notes sidebar frame, AI view and layout persistence

QA:

- `scripts/qa/notes-fixture.mjs`, `notes.mjs`, `notes-matrix.mjs`
- `tests/notes.test.ts`, `tests/notes-store.test.ts`, `tests/notes-archive.test.ts`, `tests/workspace-notes.test.ts`, `tests/notes-canvas.test.ts`

## Surface

`NotesView` is a full module page with no Notes-level top bar: a row of
side-by-side document panels (one document each, no tab strip), a
resizable/collapsible file tree whose `FILE TREE` header owns the Notes Menu,
note count, PDF-reference button and hide control, and a per-panel title bar
(breadcrumb, save state, Markdown-only Wide mode and WYSIWYG/SOURCE switch,
New Panel, side-panel toggle, comment toggle (WYSIWYG Markdown), panel Menu,
close button), editor body and
word/character/line footer. The file tree
Menu holds saved views, new note / folder, search, refresh, Zen and Notes
settings; when collapsed the tree keeps a 36px rail with the Menu
and an expand button. The panel Menu holds Export PDF (Markdown and vertical
Timeline) and, for Markdown notes, the per-note outline toggle. Functional
chrome labels are roughly 9–9.5px and tree row names 13.5px;
the editor body is independently controlled by the user's Markdown font size
(15px default) so UI readability and document density can be tuned separately.
The font controls themselves are documented in [editor](editor.md).

Markdown references (`[^n]` citations with a generated `参考` list) follow the
contract in [references](references.md). The generated list is not part of the
editable prose body; it is a non-editable atom kept at the document tail.

The right edge can host the [sidebar](sidebar.md): a resizable, persisted third
column with the AI chat as its first view. It stays available in Zen and Canvas,
is hidden from PDF output, and never auto-collapses the file tree. The AI panel's
dock button and the sidebar's pop-out button open the other host as a live mirror;
see [AI chat](../../tools/ai-chat.md#multiple-hosts).

Collection folders are marked from the file tree context menu and open the
[collection rail](collections.md) inside the focused panel; other panels remain
normal documents. The root folder rail's A / B toggle (A by default) switches
between browsing inside the current rail and opening up to six nested folder
rails to the right.
The Notes tree header and Notes Menu expose the tag index, the
Markdown WYSIWYG hides leading frontmatter tags while SOURCE keeps them editable,
and the panel title bar offers per-document tag editing.

Panels are the document container: a single click replaces the focused panel's
document, right-clicking a tree row offers `OPEN IN NEW PANEL`, and each panel's
`New Panel` button duplicates that panel's document into another panel. Panels can
show Markdown, Canvas, Timeline and Files-backed PDF documents; the same buffer can be
shown in two panels with independent scroll. Up to 4 panels fit side by side;
each pair of expanded panels has an invisible draggable 6px divider (only the
column-resize cursor; double-click resets to equal widths) and trailing panels
collapse to a `…` title strip when the surface is too narrow. Panels are restored per Workspace after a restart. The full
contract is in [panels](panels.md); the PDF kind and its tree references are in
[pdf](pdf.md). Text excerpts selected in the PDF viewer are appended to the most
recently focused Markdown panel in the same window and can locate their source
region again; see [pdf-excerpts](pdf-excerpts.md).

The detached [Notes browser window](panel-window.md) is the alternative to a
third in-page panel: it has its own window, a browse-only Notes tree and one
full document pane, and is always on top. It is opened from the FILE TREE window
button, the Notes Menu or the `Notes panel` command.

The editor remembers a per-note scroll ratio, so switching WYSIWYG / SOURCE,
changing notes or leaving the Notes route does not jump back to the top; pasting
a clipboard image imports it into Files and inserts a `files/ref` image. Details
are in [editor](editor.md#scroll-memory) and
[multimedia](multimedia.md#clipboard).

The file tree Menu holds a **search** item immediately before refresh; together
with the internal `Ctrl`/`Cmd`+`Shift`+`F` shortcut it opens the
[global search](search.md) modal. The shortcut is Notes-local, not a command
binding, and the modal scans the whole tree without requiring an open note.

A `.canvas` file reuses the same page and panel header but swaps the editor body for the
[canvas view](canvas.md): the WYSIWYG/SOURCE switch, Wide mode and the outline are
hidden, the footer shows `JSON CANVAS` instead of word counts, and the canvas owns
its own toolbar and settings. The tree footer and row menu can create a canvas
next to notes and folders.

All six modals (prompt, confirm, conflict, settings, icon, canvas settings) share
`views/notes/NotesModal.vue`, a thin wrapper around the shared `UiModal`. It keeps
the Notes compact shell: `var(--overlay)` scrim, 520 / 560 / 540 widths, notes
head / body / footer padding, and the 32px borderless close button. The prompt
name input uses `UiInput` (`size="lg"`, `tone="sunken"`, no focus ring); common
Notes buttons compose `NotesButton` (`UiButton` + Notes padding / `--accent-fill`
primary). The [global search](search.md) modal uses the same wrapper with the
`notes-modal--search` wide variant (780px, scrollable result list).

Wide mode:

- Wide mode toggles `.notes-view.is-wide`: WYSIWYG content max width 780 → 1180px and horizontal padding 54 → 34px; SOURCE max width 920 → 1400px and padding 40 → 28px
- the flag is persisted in `localStorage`

Zen mode:

- `F11` or `notes.zen` toggles Zen for the active **Markdown** note; entering with a `.canvas` or `.timeline` focused is refused, a PDF is allowed
- the carrier removes `AppTitleBar` / `AppStatusBar` and collapses the app grid to one row; `ThemeAtmosphere` is hidden; the file tree, panel headers, outline handle, formatting toolbar and word-count footer are not rendered
- the panel row stays: Zen keeps every panel (and any collapsed `…` strips), so the multi-document research layout remains usable with the maximum document height. A `NEW PANEL` button in the Zen bar adds another panel without leaving Zen
- the only chrome is a 30px top strip: `ZEN`, the focused panel title, save state, a `NEW PANEL` button, a sidebar toggle, `EXIT ZEN`, and a `-webkit-app-region: drag` surface so the frameless window stays movable. The exit button is no-drag; leaving Zen returns focus to the active editor. The Notes sidebar stays visible when it is open
- WYSIWYG uses a centered 960px reading column with 40px side padding; SOURCE uses 1000px / 40px. These widths are independent of the persisted Wide mode flag
- entering Zen focuses the editor at the end; `Esc` exits only when no modal, search, slash / math editor, media viewer, command palette or other Notes surface consumed the key. The state is session-only and is cleared on unmount / route change
- focusing a Canvas or Timeline exits Zen only when it is the single panel; with several panels another one may hold a Markdown note or PDF, so Zen stays. Tree width / collapsed state and Wide mode survive the round-trip

PDF export:

- entry points: the panel Menu's `EXPORT AS PDF` item (it targets that panel's
  Markdown or vertical Timeline document, activating the panel when needed) and
  the `notes.export-pdf` command. The `.canvas` view is excluded. A horizontal
  Timeline explains that it must be switched to `VERTICAL` first.
- the renderer switches SOURCE → WYSIWYG when needed, waits for web fonts and all
  `.notes-prose img` elements to settle (3 s cap), then calls
  `window.ditto.notes.exportPdf(name)`; the previous editor mode is restored
  afterwards.
- the main process shows a save dialog and calls
  `event.sender.printToPDF` on the current window with A4 portrait,
  `printBackground`, 0.6–0.7 in margins and a page-number footer. No hidden
  window, third-party PDF library or Chromium download is involved.
- the `@media print` block in `notes.css` flattens the app shell / editor height
  chain, hides all app chrome and Notes UI, and renders a neutral light document:
  the theme atmosphere and colors are not printed, a print-only title/path block
  is emitted, headings stay with the following paragraph, and images, tables,
  code blocks, blockquotes and KaTeX blocks avoid being split across pages.
- images, file cards, tables, code blocks and formulas print; `fileVideo` nodes
  are omitted. The exported content is the current draft, including unsaved
  edits. One note is exported at a time; batch export is not implemented.
- print CSS always wins over the six screen themes, so the output is white A4
  even when the app is in a dark theme. The temporary SOURCE → WYSIWYG switch
  may cause a brief view change; no document data is rewritten.
- a vertical Timeline builds a separate print-only layout after its card
  heights are measured: A4 portrait pages with a fixed printable box, the
  timeline scaled down to fit the page width, date ticks / dividers / regions /
  TIMEPINs / milestone cards paginated without splitting cards, region labels
  or tick labels, and a light print token override. The page-number footer and
  save dialog reuse the Markdown export handler.

File tree:

- tree actions: create note / folder / canvas, rename, reveal in the OS file manager (`SHOW IN FOLDER`), delete, drag into a folder or the root drop bar, context menu, and `SET ICON`
- multi-select: `Ctrl`/`Cmd`+click toggles one row, `Shift`+click selects every visible row from the anchor to the target (folders included, collapsed children excluded), plain file click opens and resets the selection, plain folder click only expands / collapses so a selection can span folders; right-clicking an unselected row selects it, and clicking blank tree space clears the selection. The open note (`is-active`) and the multi-selection (`is-selected`) are separate states
- the selected row is an accent surface, not a black inversion
- `NotesTreeIcon` renders `AppIcon` for an `iconId` and falls back to Lucide file/folder icons, with a canvas glyph for `.canvas` rows; icon ids come from the [icon pool](../../tools/icon-pool.md)
- `NotesIconModal` hosts the shared `IconPicker` and writes the chosen `iconId` through `NotesStore.setIcon`; `body.notes-icon-picker-open` raises the shared picker panel above the Notes modal
- `REMOVE ICON` saves `null` and restores the default Lucide icon

Outline panel:

- `NotesOutlinePanel` is a hover-revealed floating overlay in `.notes-doc-body`: fixed 300px width, 13.5px heading labels, auto height up to `min(60vh, 520px)` (the body scrolls past that), vertically centered, `surface-raised` / border / popover shadow, and ATX heading items with H1–H6 indentation
- the panel Menu's `SHOW OUTLINE` / `HIDE OUTLINE` item is a per-note enable switch (default on, persisted in a localStorage map); when off, both the handle and the panel are removed
- when on, a narrow dashed edge handle (left or right, configured in Settings) reveals the panel on `mouseenter`; `mouseleave` hides it after 160ms. There is no persistent panel-open button or close button
- `notesOutline(markdown)` skips fenced code and block math, strips inline Markdown, and reports one-based source lines plus a rendered-heading index
- a click scrolls the WYSIWYG heading (text match, index fallback) or calls the exposed `NotesSourceEditor.scrollToLine`; the side and the per-note enable map are persisted in localStorage
- Hangar overrides the panel with its panel material: no border, 6px radius, soft panel shadow and a black header bar

Settings modal:

- the typography group is split into `BODY` and `CODE` subgroups; each has a `FONT` and a `FALLBACK` slot driven by the themed font picker (search, keyboard navigation, per-family preview), plus code tab size 2 / 4 / 6, an outline side (left / right), 12–24px Markdown size, a 30–100% text-opacity slider, a 0–100% text-colour brightness (HSL lightness) slider, a live preview, and a compact RESET action in the group head. Families are read once at startup; the modal states that a new system font needs a restart
- an INSERTION group exposes independent FORMATTING TOOLBAR and SLASH MENU OFF / ON controls
- a DRAFT PANEL group selects the draft folder (stored in the Notes sidecar, not localStorage), toggles the panel's always-on-top default, shows the `notes.draft.toggle` binding and opens the panel
- it writes family names, size, tab size and both insertion switches to `localStorage`; changing a control applies immediately behind the modal
- file/folder icons live in the tree context menu. A compact scope line explains `<workspace>/notes/` and Workspace export / cloud inclusion; the old empty-state contract card was removed so the modal fits 1120×720

Theme material:

- Business/Sci-Fi use semantic tokens; Hangar gets white plates, black header bars, 6px radii and soft shadows; Retro-Futurism gets paper, 1px ink rules, square controls and red signals; Techwear gets glass, bevel corners and neutral selection, with neon reserved for the primary action. These live in `hangar-ui.css` / `retro-futurism-ui.css` / `techwear-ui.css`; no page or workflow is forked. See [theme design](../../THEME-DESIGN.md)
- the file tree rail, file tree Menu and panel Menu reuse the existing `.notes-tree-head` / `.notes-menu` material; the shared `NotesMenuButton` only adds placement and dismissal, so Business/Sci-Fi tokens and Hangar/Retro-Futurism/Techwear/Studio/Echo overrides continue to carry the surface
- the canvas follows the same rule: base surface in `notes-canvas.css`, material overrides in the three `*-ui.css` files; Techwear links stay neutral rather than neon
- the slash menu follows the same materials: Hangar white plate + black search bar, Retro paper + ink rules, Techwear glass + clipped corners; Business / Sci-Fi use the token popover
- the VS code block palette is the one explicit independent surface; math nodes and the icon modal use theme tokens
