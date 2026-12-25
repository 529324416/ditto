# PDF excerpts

A PDF excerpt turns text the user selected in the read-only PDF viewer into a
block inside a Markdown note. The card stays clickable: activating it focuses the
source PDF in the same Notes window and marks the selected page region again.
The feature is text-only by design; images are rejected rather than silently
omitted. The PDF document kind itself is documented in [pdf](pdf.md).

## Entry point and target note

- Select text in a PDF panel's text layer. A floating `EXCERPT` action appears
  above or below the selection only while at least one Markdown panel is open in
  the same Notes window.
- The target is the most recently focused Markdown panel in that window, or the
  first open Markdown panel when no panel has been focused yet. The excerpt is
  appended to the end of the note body; the current caret position is not used.
- The insertion goes through the Notes store (`appendMarkdownToDocument`), not
  through an editor transaction. Frontmatter is preserved, the normal draft /
  autosave path runs, and the target editor mirrors the change when it next
  receives the draft. It is therefore not an editor undo step.
- A conflict or missing target note is rejected. A Markdown panel in the
  detached Notes browser or the Draft window is not a target; only a Markdown
  panel in the same Notes window is. The panel can be collapsed because the
  store owns the draft; the excerpt is visible when the panel is expanded.
- If no Markdown panel exists, the selection action is not shown. The PDF
  viewer never creates a Markdown note by itself.

## Selection capture

- The selection must start and end inside the PDF scroller. The text comes from
  the browser selection over the pdf.js `TextLayer`: NBSP becomes a normal
  space, line endings are normalised, runs of three or more newlines collapse to
  two, and leading / trailing whitespace is trimmed.
- Text-layer formulas are captured as their selected characters. The feature
  does not convert PDF math to LaTeX; the excerpt displays what the text layer
  can select. Vector-only or image formulas have no selectable text and are not
  recovered.
- For each page touched by the selection, the client rectangles are intersected
  with that page's `.notes-pdf__sheet` and reduced to one normalized bounding box
  `[x, y, width, height]`. The same steps are used for the stored metadata and
  for the image-intersection test.
- `pdf-images.ts` walks the page operator list (annotations disabled) with its
  save / restore / transform stack. It records `paintImageXObject`,
  `paintInlineImageXObject`, their repeat / group forms, and images inside Form
  XObjects, together with the image pixels when the placement overlaps the
  selection. The selection rectangle is mapped through the image placement into
  image space and that area is sampled from the decoded image (`page.objs` /
  `page.commonObjs`, raw RGB/RGBA data or an `ImageBitmap` drawn to a canvas).
- An overlapping image rejects the excerpt only when the sampled area contains
  non-background content: a page scan or a figure image with a large blank paper
  margin under the selection is ignored, while dark/coloured/high-contrast
  pixels (a real diagram, photo or logo under the selection) still fail the
  check. Fully transparent pixels and near-white, low-contrast, neutral areas
  count as background. If the image pixels cannot be read, the action reports
  that the selected content could not be inspected instead of guessing.
- Stencil image-mask operators are deliberately not counted as images: PDF
  engines also use them for Type3 glyphs and formula glyphs, so counting every
  mask would reject ordinary text selections. Image masks are therefore a known
  blind spot; images painted as XObjects or inline images are covered. The
  operator list is cached per page in the viewer for the lifetime of the open
  PDF.

## Markdown node

The excerpt is a custom Tiptap block (`pdfExcerpt`) serialized as a fenced block:

````markdown
```ditto-pdf-excerpt
{"fileId":"<files-id>","title":"document.pdf","pages":[{"page":2,"rect":[0.1,0.2,0.7,0.05]}]}
---
selected text
```
````

- The first body line is compact JSON metadata; the second line is `---`; the
  remaining body is the selected text verbatim (apart from the normalisation
  above). `rect` is page-normalized so zoom and window-size changes do not move
  the locator. Duplicate pages are merged to their bounding box when parsing.
- The fence length grows past any backtick run in the body, so text may contain
  fenced code without ending the excerpt fence early.
- `src/shared/notes-pdf-excerpt.ts` owns the data shape, validation, clamping,
  text normalisation, parsing and Markdown rendering. Invalid fences are left to
  the ordinary code-block renderer; they never become a broken excerpt node.
- WYSIWYG renders `NotesPdfExcerpt.vue`: a title / page header, the full text
  with `white-space: pre-wrap`, and a `LOCATE` affordance. The card is an atom,
  not editable prose.
- SOURCE shows the fenced block. Search, word counts and AI / CLI Markdown
  readers see the metadata line and the body, because the excerpt is ordinary
  Markdown content on disk; no sidecar, schema version, migration, import
  transform or cloud special case is needed. `.ditto` and cloud sync carry it
  with the note.

## Locating the source region

- Activating the card (click, Enter or Space) dispatches the
  `ditto:pdf-excerpt-locate` window event with the excerpt payload. The
  containing Notes view finds a PDF panel with that `fileId` and calls
  `preventDefault()` synchronously; otherwise the card reports `PDF NOT OPEN`.
- The view activates the PDF panel (revealing it when it is a collapsed strip),
  waits for its viewer, and calls the viewer's exposed `focusExcerpt`. The
  viewer closes the outline drawer, scrolls to the first page rectangle with the
  selection area about a quarter of the way down the viewport, and draws an
  accent-tinted overlay over every stored page rectangle. The overlay is
  positioned by percentage and never intercepts pointer events.
- Only the same Notes window is searched. The detached Notes browser and Draft
  windows have no Notes view listener, so an excerpt there cannot focus a PDF in
  another window. If several PDF panels in one window show the same file, the
  first matching panel is used.
- The source PDF is not opened automatically when it is closed; the card shows
  the not-open notice. The mark persists until the PDF reloads or another
  excerpt is focused.

## Surfaces and theme

- The Markdown card uses `surface` / `line` / `text*` / `accent` tokens and the
  normal `radius-card`; the floating action is a `UiButton` with
  `shadow-popover`. Hangar / Retro-Futurism / Techwear / Studio / Echo / Paper
  inherit their material through the existing token system; no module-specific
  theme rule is added except the Techwear focus-visible override that keeps the
  card from using the neon focus ring.
- The selection action and the locate overlay belong to the existing Notes PDF
  viewer surface. The new card is documented in `docs/THEME-DESIGN.md`. It is not
  yet part of the automated `qa:notes` capture matrix.

## Known limits

- no OCR, so scanned pages and image-only formulas cannot produce text;
- formulas are plain selected text, not reconstructed LaTeX;
- stencil image masks are not considered images (see above);
- the pixel test uses the decoded image, not the final composited page: Form
  XObject / group clipping is not subtracted, so content clipped away from the
  selection can still count; an extremely light or low-contrast picture that is
  mostly neutral paper may be treated as background;
- no automatic opening of a closed PDF and no focus across Notes windows;
- only a Markdown panel in the same Notes window is a target; Canvas, Timeline,
  Draft and the detached Notes browser are not targets;
- insertion happens at the note end through the store and is not part of the
  target editor's undo history;
- the app does not add a dedicated AI / CLI command for excerpts; agents read the
  fence as Markdown text.

## Files

- `src/shared/notes-pdf-excerpt.ts` — data shape, parser / renderer, sanitizers
- `src/renderer/src/features/notes/pdf-images.ts` — operator-list image placement and pixel-content sampling
- `src/renderer/src/features/notes/pdf-excerpt-navigation.ts` — locate request event
- `src/renderer/src/views/notes/extensions/PdfExcerpt.ts` — Markdown node
- `src/renderer/src/views/notes/NotesPdfExcerpt.vue` — card and locate trigger
- `src/renderer/src/views/notes/NotesPdfView.vue` — selection action, image check, focus overlay
- `src/renderer/src/views/notes/NotesDocumentPane.vue` — viewer ref and event forwarding
- `src/renderer/src/views/notes/NotesView.vue` — target selection, insertion, locate handling
- `src/renderer/src/features/notes/store.ts` — `appendMarkdownToDocument`
- `src/renderer/src/views/notes/NotesEditor.vue` — PDF excerpt extension registration
- `src/renderer/src/views/notes/notes.css` — card, selection action and focus mark styles
- `src/renderer/src/themes/techwear-ui.css` — neutral card focus override
