# AI PDF tools

Lets an AI session read the PDF the user is studying in Notes: the page being
read, the text highlighted in the viewer, and, when a page has no text layer, the
rendered page image. The tools are model-invoked (like the note tools); nothing
is attached to a turn automatically.

## Why the renderer extracts

The renderer owns the working pdf.js setup — worker, CMaps, standard fonts and
the packaged asset paths. Loading a second pdf.js in the main process would have
to solve `file://` fetch and asar CMap access again, and it still could not render
a page bitmap. So main owns the *contract* (tools, caps, timeouts) and the
renderer owns the *bytes*.

## Context pointer

`AiContextUpdate` carries `pdfs: AiOpenPdf[]` (`src/shared/ai-context.ts`):

- `fileId` (Files content id), `title`, `page` (1-based), `pageCount`
- `updatedAt` and `focused` pick "the PDF being read": focused first, then the
  most recently scrolled
- `selection: { text, page, pageEnd } | null` — the text highlighted in the
  viewer right now, capped at 4000 characters

The Notes view publishes it from `features/notes/pdf-view-state.ts`; readers
report page / focus changes, and `selectionchange` publishes the selection (and
clears it when the highlight leaves the viewer). The main `AiContextBroker`
validates the payload (`isFilesId`, page clamps, selection cap) and exposes
`listOpenPdfs()` / `pdfWindow(fileId?)`.

## Tools

`src/main/tools/ai/tools/modules/pdf.ts`, registered per live session only (MCP
has no renderer, so it is not exposed there).

### `pdf_read`

`{ fileId?, page?, pages? }` — no arguments means "the page I am reading".

1. Resolve the target: the given `fileId`, else the first open PDF.
2. Read `page` (default: the reader's current page) for `pages` pages (1–4,
   default 1) through `AiPdfBroker.readPages`.
3. If `pages` was not given and the first page has fewer than 200 characters,
   read one more page so a scan or a figure page is not returned empty.
4. Return `{ fileId, title, page, pageCount, pages:[{page,text,hasText}],
   selection, scanned, truncated }` in the standard
   `{result,success,error_message}` envelope.

`selection` is the highlighted text from the context. The prompt tells the model
to treat it as the primary subject when present.

### `pdf_view_page`

`{ fileId?, page? }` — renders the page to JPEG and returns it as a `tool`
attachment, the same plumbing `notes_view_image` uses. Used for scanned pages
and figures. Text-only models receive the standard media placeholder; the tools
never swap the model.

## Renderer bridge

`src/main/tools/ai/context/pdf-broker.ts` sends `aiPdfRequest` to the window that
reported the PDF (falling back to the most recent Notes window) and waits up to
20 s for `aiPdfResult`:

- `{ kind: 'read', fileId, page, pages }` → page texts
- `{ kind: 'image', fileId, page, maxSize }` → JPEG bytes + mime + name

`NotesView` handles both with `features/notes/pdf-service.ts`:

- a small in-memory cache of `pdf.js` documents (3 files) opened from
  `ditto-file://asset/<fileId>` with the same CMaps as the viewer
- `readPdfPages` — `getTextContent()` per page, `joinPdfTextItems`, per-page and
  total character caps (`AI_PDF_MAX_PAGE_CHARS` 6000,
  `AI_PDF_MAX_TOTAL_CHARS` 10000), `scanned` when no page has a usable text layer
- `renderPdfPage` — offscreen canvas, longest edge `AI_PDF_MAX_IMAGE_EDGE` (2000),
  white base, JPEG q0.85, capped at 4 MB

Main re-caps every response; a request that times out returns a tool error rather
than hanging the run.

## Text layer and selection

`NotesPdfView.vue` now renders a pdf.js `TextLayer` over each rendered canvas
inside a `.notes-pdf__sheet` wrapper, so transparent selectable spans line up
with the glyphs at every zoom level. The layer is created and destroyed with the
page bitmap; `--scale-factor` is set per layer from the page viewport.

`selectionchange` turns the DOM selection into `{ text, page, pageEnd }` by
mapping the range anchors to their `.notes-pdf__page[data-page]`. Crossing pages
keeps both ends; the payload is debounced and published through the context.

`joinPdfTextItems` (pure, `features/notes/pdf-text.ts`) rebuilds readable text:
CJK items stay tight, baseline changes become line breaks, and a space is only
inserted between Latin items with a real x gap. This avoids the one-space-per-
glyph result of `join(' ')` on Chinese pages.

## Limits

- no OCR: a scanned page is readable only through `pdf_view_page` and an
  image-capable model
- no drag-region capture; selection is text-layer based, figures need the full
  page image
- multi-column reading order is whatever `getTextContent()` returns; a figure-heavy
  page should be read as an image
- the tools need a live Ditto window (the renderer does the extraction); MCP does
  not expose them
- the reader state lives in memory only and is cleared with the workspace

## Files

- `src/shared/ai-context.ts` — `AiOpenPdf`, `AiPdfSelection`, request/result
  types, caps
- `src/shared/ai.ts`, `src/shared/ipc.ts`, `src/preload/index.ts` — bridge
  (`onPdfRequest` / `respondPdf`, `aiPdfRequest` / `aiPdfResult`)
- `src/main/tools/ai/context/broker.ts` — `pdfs` parsing, `listOpenPdfs`,
  `pdfWindow`
- `src/main/tools/ai/context/pdf-broker.ts` — main ↔ renderer requests
- `src/main/tools/ai/tools/modules/pdf.ts` — `pdf_read` / `pdf_view_page`
- `src/main/tools/ai/tools/modules/notes.ts` — `notes_open` also lists PDFs
- `src/main/tools/ai/runtime/service.ts` — per-session registration
- `src/renderer/src/features/notes/pdf-service.ts` — extraction / page render
- `src/renderer/src/features/notes/pdf-text.ts` — text join
- `src/renderer/src/features/notes/pdf-view-state.ts` — panel page / selection
  state published to AI
- `src/renderer/src/views/notes/NotesPdfView.vue` — text layer, selection,
  publishing
- `src/renderer/src/views/notes/NotesView.vue` — context publishing and the
  renderer side of the PDF bridge
