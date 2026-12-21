# Saved views

**Status: implemented.** A saved view is a named Notes layout snapshot: which
documents sit in which panel, the focused panel, panel widths, the per-panel
WYSIWYG / SOURCE mode, Zen and the AI sidebar. Applying one restores that whole
arrangement without reopening documents one by one.

## Capture

- The file tree Menu has a `SAVED VIEWS` section; its rows list saved views and
  the section ends with `SAVE CURRENT VIEW…`. The Zen bar has its own save
  button, because the tree and its Menu are hidden in Zen.
- Saving opens a title modal. When views already exist, a `SAVE TO` dropdown can
  target one of them (`OVERWRITE · <title>`); the title field is prefilled with
  the chosen view's title, so saving replaces its panels, widths, editor modes,
  Zen and sidebar state (renaming it at the same time is allowed). Otherwise the
  modal creates a new view; a typed title that already exists still asks for
  confirmation before overwriting. Titles are compared case-insensitively and
  must stay unique.
- A view saved from Zen records `zen: true`. Switching views is intentionally
  disabled in Zen; saving is not.
- Panel widths are captured as the relative `panelWeights` ratio. They are only
  restored when the saved panel count still matches; otherwise the panels come
  back as equal widths.
- **Not captured on purpose**: scroll offsets, PDF page / zoom and the AI
  session. Scroll resumes from `scroll-memory.ts` (workspace + note path) and
  PDF pages resume from `ditto:notes:pdf:<fileId>`, so a view reopens each
  document where the reader actually left it instead of at the moment the view
  was saved. The sidebar only records open / closed.

## Applying a view

- Choosing a row replaces **every** panel, not just the focused one.
- `restoreNotesPanels` validates and loads the whole list before touching the
  layout: Markdown paths must still exist in the tree, PDFs must still be in the
  Files manifest. Missing documents are dropped and reported; when nothing is
  left, the current layout is kept.
- PDF names come from the Files name index (`files.names()`), which covers the
  library and hidden Notes attachments at any folder depth. Moving a PDF inside
  Files therefore does not invalidate a saved view.
- Open notes are flushed first. An unresolved conflict or a failed save blocks
  the switch, so the new layout can never discard a draft.
- The focused panel, per-panel editor modes and (when the count matches) panel
  widths are restored. A PDF panel is always read-only.
- The AI sidebar is opened or closed to match the view; its width stays global.
- A view saved in Zen enters Zen after the panels are restored. If the focused
  document is a Canvas the Zen request is ignored (Zen does not support Canvas).

## Managing views

- The dropdown rows apply a view on click and expose rename / delete on hover.
  Delete asks for confirmation; the notes and PDFs themselves are untouched.
- Renaming rejects a title that another view already uses.

## Storage

- Key: `ditto:notes:view-templates:<workspace-id>`.
- Version 1 shape:
  `{ version: 1, templates: [{ id, title, panels, active, weights, zen, sidebarOpen, createdAt, updatedAt }] }`.
  A Markdown / Canvas / Timeline panel is `{ path, mode }` (`mode` is only
  meaningful for Markdown), a PDF panel is `{ fileId }`.
- Machine-local UI state only: it does not enter the Workspace, `.ditto`,
  cloud sync or `ditto-config`.
- Renaming or moving a note rewrites the stored panel paths, the same way the
  store already remaps `expanded` and outline keys.

## Known limits

- maximum 4 panels, same as the Notes panel limit
- deleted notes / PDF blobs are dropped on apply and reported; the view itself
  keeps the stale entry until it is saved again
- two panels showing the same document are restored as two panels, but they
  still share one scroll memory and one PDF page state
- views do not sync across machines and are lost when the renderer storage is
  cleared
- AI sidebar records open / closed, never the conversation

## Files

- `features/notes/view-templates.ts` — types, sanitize, localStorage, path remap
- `features/notes/store.ts` — `restoreNotesPanels`, atomic panel replacement
- `views/notes/NotesTreeMenu.vue` — file tree Menu and its `SAVED VIEWS` section
- `views/notes/NotesMenuButton.vue` — shared menu trigger / teleported shell
- `views/notes/NotesView.vue` — capture / apply, title & confirm modals, Zen bar
- `views/notes/notes.css` — `notes-view-*` styles; the popover reuses the
  themed `.notes-menu` shell
