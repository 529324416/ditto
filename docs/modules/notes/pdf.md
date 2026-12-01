# PDF documents

PDF is a read-only Notes document kind: a Files blob shown in a panel, optionally
beside a Markdown note. It never enters the notes tree and never writes a draft;
the Files manifest owns the file. See [panels](panels.md) for the container.

## Entry points

- Files → details panel → `OPEN IN NOTES` on a PDF entry. `FilesView` calls
  `openPdfInMain(fileId, name)`, which hydrates Notes, routes to
  `/module/notes` and opens the panel.
- Drag a PDF from the OS onto the Notes page. The drop is captured before the
  editor sees it, the file is imported with `files.importPaths` (content-addressed,
  deduplicated by hash) and the imported `FilesFile` opens in the focused panel.
  Notes does not open arbitrary paths; the copy in Files is the source of truth.
- A PDF panel is persisted by `fileId` and restored only while the Files manifest
  still contains that id; a missing blob drops the panel on the next restore /
  reload.

## Data model

- document id: `pdf:<fileId>`; `NotesDocument.kind = 'pdf'`, `path = ''`,
  `fileId` set, `title` is the Files file name, `file` stays null.
- `state.activePath` is `null` while a PDF is focused. Save, conflict, outline,
  WYSIWYG/SOURCE, Wide mode and PDF export all ignore the PDF document.
- the persisted panel shell is version 4: each entry is `{ path }` for a note or
  `{ fileId }` for a PDF. Version 1–3 tab shells migrate to the panel list.
- opening a PDF uses the same rules as a note: it replaces the focused panel's
  document, counts toward the 4-panel limit, and `OPEN IN NEW PANEL` duplicates
  the viewer (the top-bar `Columns2` button does the same).
- a PDF panel is `READ ONLY` in the title bar; there is no autosave and no
  conflict state. If the blob disappears the viewer shows its load error and the
  panel survives until the next restore / reload.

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
- toolbar: previous / next page, `page / total`, zoom out / in, `FIT W` (fit
  width) and `FIT P` (fit whole page). Zoom is clamped to 25–400%; device pixel
  ratio is capped at 2 for crisp but bounded canvases.
- read state (`scale`, `fit`, `page`) is stored per blob in
  `localStorage["ditto:notes:pdf:<fileId>"]`; it is machine-level and never
  enters the Workspace. Two panels showing the same PDF share that key, so the
  last view to write wins.

## Known limits

- no text layer, selection, `Ctrl+F`, outline, thumbnails or annotations yet
- no rotation, page spread or continuous-horizontal mode
- the page toolbar is inside the viewer, so PDF export (Markdown-only) is
  disabled while a PDF is focused
- the `ditto-pdf` handler only serves `out/renderer/pdfjs`; a dev profile that
  never ran the copy script has no CMaps / standard fonts until `predev` runs

## Files

- `views/notes/NotesPdfView.vue` — viewer
- `views/notes/NotesDocumentPane.vue` — PDF branch, `READ ONLY` title bar, no
  outline / mode switch, panel close button
- `features/notes/store.ts` — `openPdf`, `pdfDocumentId`, PDF document, v4 panel
  persistence, Files-name lookup on restore
- `features/notes/open-in-main.ts` — `openPdfInMain`
- `views/files/FilesView.vue` — `OPEN IN NOTES`
- `src/main/index.ts` — `ditto-pdf` scheme / handler
- `build/copy-pdfjs-assets.mjs` — CMap / standard-font copy
