# PDF documents

PDF is a read-only Notes document kind: a Files blob shown in a panel, optionally
beside a Markdown note. It never writes a draft; the Files manifest owns the file.
A PDF can also appear in the Notes file tree as a **virtual reference** — a row
that points at a Files blob — without copying it into `notes/`. See
[panels](panels.md) for the container.

Text selected in the viewer can also become a [PDF excerpt](pdf-excerpts.md)
inside a Markdown note; the excerpt embeds the selected text and enough page
geometry to locate the source region again.

## Entry points

- Files → details panel → `OPEN IN NOTES` on a PDF entry. `FilesView` calls
  `openPdfInMain(fileId, name)`, which hydrates Notes, routes to
  `/module/notes` and opens the panel.
- A PDF reference row in the file tree → click / `Enter`, or
  `OPEN IN NEW PANEL` from its context menu.
- Drag a PDF from the OS onto the Notes page. The drop is captured before the
  editor sees it, the file is imported into the **hidden Notes attachment
  scope** with `files.importPaths(..., 'hidden')` (content-addressed,
  deduplicated by `(sha256, ext)`) and the imported `FilesFile` opens in the
  focused panel. Notes does not open arbitrary paths; the copy in Files is the
  source of truth. A library PDF picked through `OPEN IN NOTES` / the tree
  picker stays visible in Files.
- Drag a PDF from the OS onto the **file tree** (root, empty space, or a folder
  row) imports it into the hidden Notes scope, then creates a reference in that
  folder and opens the first imported PDF. The page-level drop handler ignores
  drops inside the tree.
- a PDF panel is persisted by `fileId` and restored only while the Files manifest
  still contains that id; the display name comes from the lightweight Files name
  index (`files.names()`, library + hidden, any folder depth), so moving the PDF
  in Files does not drop a saved view or a restored panel

## Tree references

- Storage: `notes/.ditto/notes.json` → `pdfRefs: [{ id, fileId, name, parentPath,
  iconId, createdAt }]`. The file stays in `files/`; deleting the reference never
  deletes the blob. Because the list lives in the notes sidecar it travels with
  `.ditto` exports, folder cloud and Git cloud, and is included in
  `NotesArchive.pdfRefs`.
- Limits: 200 references per workspace; `fileId` must match the Files id
  pattern; `name` is the Files file name; the same PDF may be referenced again
  in a different folder but not twice in one folder.
- Identity: a reference is rendered with a synthetic tree path
  `<parent>/#pdf:<refId>`. `:` is illegal in a Windows file name, so a real note
  or folder path can never collide with it. The synthetic path is renderer-only
  and never reaches a file operation.
- Creating one:
  - the tree-head `PDF` icon button (shared `FilePicker`, locked to `PDF`) adds a
    reference to the active note's folder;
  - folder / row context menu → `REFERENCE PDF HERE` targets that folder;
  - Files → `REFERENCE IN NOTES` adds it at the tree root.
- Managing one: click opens the viewer in the focused panel; drag it between
  folders; `SET ICON` uses the same icon map as notes; `REMOVE REFERENCE` asks
  for confirmation and keeps the PDF in Files. Renaming / moving / deleting a
  folder re-parents or drops the references inside it, exactly like icons.
- A reference whose parent folder disappeared is rendered at the root so it can
  never become invisible.

## Data model

- document id: `pdf:<fileId>`; `NotesDocument.kind = 'pdf'`, `path = ''`,
  `fileId` set, `title` is the Files file name, `file` stays null.
- `state.activePath` is `null` while a PDF is focused. Save, conflict, outline,
  WYSIWYG/SOURCE, Wide mode and PDF export all ignore the PDF document.
- the persisted panel shell is version 4: each entry is `{ path }` for a note or
  `{ fileId }` for a PDF. Version 1–3 tab shells migrate to the panel list.
- opening a PDF uses the same rules as a note: it replaces the focused panel's
  document, counts toward the 4-panel limit, and `OPEN IN NEW PANEL` duplicates
  the viewer (each panel's `New Panel` button does the same).
- a PDF panel is `READ ONLY` in the title bar; there is no autosave and no
  conflict state. If the blob disappears the viewer shows its load error and the
  panel survives until the next restore / reload.
- the tree reference model is `NotesPdfRef` in `src/shared/notes.ts`; the
  renderer merges references into the tree in `features/notes/model.ts`
  (`mergeNotesPdfRefs`) instead of writing them into `state.entries`.

## Viewer

`views/notes/NotesPdfView.vue` renders with `pdfjs-dist`:

- URL: `ditto-file://asset/<fileId>`; the Files protocol already streams with
  Range and CORS.
- worker: `pdfjs-dist/build/pdf.worker.min.mjs?url`; the URL is resolved against
  the module so it works in dev and in the packaged renderer. The packaged page
  is loaded from `ditto://app/`, so the renderer protocol must answer `.mjs`
  files as `text/javascript` — an `application/octet-stream` response makes both
  the module Worker and PDF.js's fake-worker `import()` fail. PDF.js then falls
  back to its main-thread fake worker if the module worker cannot start.
- CMap / standard-font data: `build/copy-pdfjs-assets.mjs` copies them into
  `src/renderer/public/pdfjs` on `predev` / `prebuild` / `prestart` (git-ignored).
  Dev serves them over HTTP; the packaged page fetches `ditto://app/pdfjs/...`
  through the same renderer protocol (CMaps / fonts are read as binary, so their
  MIME does not matter). The `ditto-pdf://` scheme (`registerPdfAssetsProtocol`)
  remains the fallback for a `file://` page and allows the renderer CSP
  `connect-src` entry.
- continuous vertical scroll: page placeholders reserve the real aspect ratio,
  pages within ~900px of the viewport render to canvas lazily, and bitmaps more
  than four pages away are released so a long PDF cannot grow unbounded.
- resizing a panel / window (or changing FIT W / FIT P / zoom) captures the
  page under the reader's scroll probe plus the relative offset inside that
  page before re-fitting, then restores that anchor after page heights are laid
  out. The current page therefore stays put instead of drifting several pages
  when page height changes.
- every rendered page also gets a pdf.js `TextLayer` inside a `.notes-pdf__sheet`
  wrapper sized by the canvas, so text is selectable and `::selection` follows the
  theme accent. The layer is rebuilt with the bitmap on zoom and destroyed when
  the bitmap is released.
- the page currently at the top of the reader (`data-page`) and the text selected
  in the viewer are published to the AI context; see
  [ai-pdf-tools](../../tools/ai-pdf-tools.md). The selected text is what an AI
  session reads as "the part I am reading".
- toolbar: previous / next page, `page / total`, zoom out / in, `FIT W` (fit
  width) and `FIT P` (fit whole page). Zoom is clamped to 25–400%; device pixel
  ratio is capped at 2 for crisp but bounded canvases.
- outline drawer: the `OUTLINE` toolbar button toggles a left drawer over the
  reader. The tree comes from `pdf.getOutline()`; each destination is resolved
  to a 1-based page (`getDestination` / `getPageIndex`), nested items expand and
  collapse, and clicking a row calls the same `goToPage` used by the toolbar.
  URL-only rows go through the allow-listed `openExternalUrl`. The active row
  follows the current page and is scrolled into view. A PDF without bookmarks
  shows `NO OUTLINE IN THIS PDF`. The drawer reuses the `.notes-outline`
  material and only adds positioning / row styles under `notes-pdf__outline*`.
- incomplete bookmarks fallback: some translated / rebuilt PDFs carry a bookmark
  tree (and printed TOC) that stops after the first chapter. When the native
  outline has no entries or does not reach half of the document, opening the
  drawer scans page text for large-font numbered headings (`2.1 …`), builds a
  section tree and merges in the synthetic chapter roots the native bookmarks do
  not cover. Synthetic chapter nodes are labelled `第 N 章` and the drawer shows a
  `PDF BOOKMARKS ARE INCOMPLETE …` note. The scan result is cached per Files blob
  for the session; it never replaces a complete native outline.
- read state (`scale`, `fit`, `page`) is stored per blob in
  `localStorage["ditto:notes:pdf:<fileId>"]`; it is machine-level and never
  enters the Workspace. Two panels showing the same PDF share that key, so the
  last view to write wins.

## Known limits

- no in-app `Ctrl+F`, thumbnails, annotations or in-page destination offsets yet
  (the outline jumps to the page start; the text layer is selectable, and the
  browser's native find can see it, but it does not drive the viewer)
- outline rows with only an external URL open the browser; they cannot jump
  inside the document
- the synthetic heading scan is heuristic: it relies on a body / heading
  font-size gap and a `1.2.3 title` pattern. Multi-column PDFs, PDFs that render
  headings as images, or unnumbered headings may produce fewer or merged rows.
  It only runs when the native outline is sparse; the native tree is always
  kept
- no rotation, page spread or continuous-horizontal mode
- the page toolbar is inside the viewer, so PDF export (Markdown / vertical
  Timeline) is disabled while a PDF is focused
- the `ditto-pdf` handler only serves `out/renderer/pdfjs`; a dev profile that
  never ran the copy script has no CMaps / standard fonts until `predev` runs
- tree references have no in-app rename: the display name comes from the Files
  file name (renaming the Files entry changes it on the next list)
- a reference to a deleted blob stays in the tree and shows the viewer's load
  error; delete it with `REMOVE REFERENCE`
- references are not part of Notes global search or the AI `OPEN NOTES` context

## Files

- `views/notes/NotesPdfView.vue` — viewer, text layer, outline drawer (native
  bookmarks + synthetic heading fallback), page / selection publishing
- `views/notes/NotesDocumentPane.vue` — PDF branch, `READ ONLY` title bar, no
  outline / mode switch, panel close button
- `views/notes/notes.css` — `notes-pdf__outline*` positioning and row styles;
  the drawer body / rows reuse `.notes-outline*`
- `views/notes/NotesTree.vue` — reference rows, tree-head picker, OS PDF drop
- `views/notes/NotesView.vue` — reference picker, menu items, confirm copy, AI
  context publishing and the renderer side of the AI PDF bridge
- `features/notes/pdf-view-state.ts` — page / focus / selection published to AI
- `features/notes/pdf-service.ts`, `features/notes/pdf-text.ts` — AI page text
  extraction and page-image rendering (see
  [ai-pdf-tools](../../tools/ai-pdf-tools.md))
- `features/notes/model.ts` — `mergeNotesPdfRefs`, synthetic reference entries
- `features/notes/store.ts` — `openPdf`, `pdfDocumentId`, `activeDocumentId`,
  reference CRUD, v4 panel persistence, Files-name lookup on restore (via
  `files.names()`, which covers library + hidden at any folder depth)
- `features/notes/open-in-main.ts` — `openPdfInMain`, `referencePdfInMain`
- `views/files/FilesView.vue` — `OPEN IN NOTES`, `REFERENCE IN NOTES`
- `src/main/tools/notes-store.ts` — `pdfRefs` metadata CRUD
- `src/main/tools/notes-archive.ts` — archive `pdfRefs` round-trip
- `src/main/index.ts` — `ditto-pdf` scheme / handler, reference IPC handlers
- `build/copy-pdfjs-assets.mjs` — CMap / standard-font copy
