# Notes collections and tags

A collection is a **browsing mode for an existing folder**, not a new file type.
Marking a folder as a collection keeps its documents in place, opens a card
rail inside the focused Notes panel, and lets that panel keep showing the
current document on the right. Another panel stays a normal document panel.

## Collection mode

- The marker lives in `notes/.ditto/notes.json` as `collectionFolders` (notes-relative
  folder paths). It is not a `NotesEntry`, a sidecar per folder, or a Workspace
  module document.
- The folder context menu toggles `MARK AS COLLECTION` / `UNMARK COLLECTION`.
  Renaming / moving a folder remaps the marker; deleting a folder clears it.
- A marked folder shows a `CARDS` badge and opens the collection rail when
  clicked; its child documents are no longer expanded in the file tree. The
  folder's own note / folder actions remain available.
- A collection source is either a folder or a tag. Child folders appear as
  folder cards inside the rail; mode B enters one folder inside the same rail,
  while mode A opens nested folder rails as described below.
- The rail is a panel-local column: card navigation on the left, the current
  Markdown / Canvas / Timeline / PDF document on the right. Opening a card uses
  the panel's existing document area and keeps the rail; normal tree, search and
  Ditto Link opens clear it. `New Panel` still creates a normal panel.
- The rail carries a source title, breadcrumb (folder sources), filter,
  modified/title sort, refresh, close, selection bar and item count. Panel
  persistence stores the source on each persisted panel entry (version 4
  remains readable; the field is optional), and saved Notes views carry the same
  field. The panel layout remains shared with normal panels.
- The root folder rail has an A / B mode toggle:
  - **B (single rail)** is the original behavior: clicking a folder card
    replaces the rail's contents with that child folder and the breadcrumb
    returns to an ancestor.
  - **A (nested rails)** keeps the clicked rail where it is and opens a new
    child folder rail to its right. Child rails inherit A, cannot switch the
    mode, and can open further rails. Clicking a folder from an earlier rail
    replaces that branch's deeper rails. Closing a child rail removes it and
    everything to its right; closing the root rail closes the collection.
  - The root plus six child rails is the maximum recursion depth (rail index
    0..6). At index 6 folder cards are disabled and do not open another rail.
    Too many rails horizontally scroll instead of being treated as a software
    defect; the user is expected to restructure the folder tree when the stack
    becomes unwieldy.
  - The A/B mode is a per-panel preference persisted with the panel layout and
    Saved Views; child rails are folder paths only and are only rendered while
    the panel is in A. Switching modes collapses child rails and keeps the root
    source.
  - A is the default mode. Panels without a stored `collectionMode` (including
    data written before this field existed) read as A; only an explicit
    toggle to B persists `replace` on that panel.
  - The root rail body uses the same semantic surface as the Notes file tree;
    it is not given a separate darker background. Child rails use the same
    surface and only their borders / hierarchy separate them.
- Right-clicking a document card toggles its selection checkbox and suppresses
  the system context menu; folder cards are not selectable. It feeds the same
  selection bar and bulk actions as clicking the checkbox.
- Only Markdown cards render a title and a first-lines excerpt. Canvas, Timeline
  and PDF cards are type cards (type glyph, file name, tags and actions) and
  show `PREVIEW NOT AVAILABLE`; no content renderer is required for them. A
  folder card is a navigation card. Card animations are not part of the first
  version.

## Tags

- Tags are per-document data and follow the document:
  - Markdown: YAML frontmatter at the top of the file (`tags` / legacy `tag`
    fields). Ditto hides the frontmatter in WYSIWYG and keeps it in SOURCE; other
    frontmatter fields are preserved byte-for-byte. The generated field is a
    quoted flow list (`tags: ["code", "prompt"]`).
  - Canvas and Timeline: a top-level `tags` array in their JSON metadata.
  - PDF references: `tags` on the `pdfRefs` row in `notes.json`; the stable
    reference id survives moves and renames.
- Normal tags are stored without a leading `#`. Unicode is allowed; whitespace,
  commas, `#` and control characters are rejected. A namespace is optional
  (`model:qwen-image`, `engine:comfyui`).
- The reserved system prefix is `___systag___`. The first system tags are
  `___systag___fav` (favorite) and `___systag___status:<value>` (status, one per
  document). System tags live in the same tag list, are hidden from normal tag
  chips, and are rendered as the favorite star and the status control.
- The document title bar has a tag button for Markdown / Canvas / Timeline. The
  collection rail has per-card and bulk tag editors for all document kinds,
  including PDF references.
- The tag index is reachable from the Notes tree header and the Notes Menu.
  It groups Favorites, Status values and normal tags; choosing one opens the same
  collection panel with a tag source (across folders). Clicking a tag chip on a
  card switches the rail to that tag.
- Tag changes are document edits: they use the normal draft / save / mtime
  conflict path and are committed to the document file or reference metadata.
  The collection cache and card list are invalidated after a write.

## Management

- Cards support checkboxes and Ctrl/Cmd-click selection; the selection bar
  offers tags, favorite, move, open-in-panels, delete and clear.
- Moving uses the existing `move` path (including the PDF reference move), via
  the rail's Move dialog or by dragging a card onto a folder row in the tree.
- Opening selected documents in panels reuses the existing 2–4 panel layout for
  side-by-side reading. There is no text diff.
- Bulk deletion uses the existing recycle bin. The collection rail never copies
  a document; it only addresses the real Notes entries.

## Storage and compatibility

- Folder markers and PDF reference tags travel in `notes/.ditto/notes.json`;
  `.ditto` ZIP v2, Folder cloud and Git cloud include them through the Notes
  archive / `notes/` tree. Tags in Markdown / Canvas / Timeline files travel
  with the files themselves.
- Older notes archives omit `collectionFolders` and PDF `tags`; they import as
  no markers / no tags. Notes metadata keeps schema version 1 with optional
  fields, so the metadata reader tolerates documents written before this
  feature.
- Tag renaming / merging, colors, cross-file batch rename UI and structured
  document templates are not part of this version.

## Files

- `src/shared/notes-tags.ts` — tag grammar, system tags, favorites / status
- `src/shared/notes-frontmatter.ts` — Markdown frontmatter split / read / write
- `src/shared/notes-canvas.ts`, `src/shared/notes-timeline.ts` — document `tags`
- `src/main/tools/notes-store.ts` — collection markers, PDF reference tags,
  metadata remap
- `src/main/tools/notes-archive.ts` — archive collection markers
- `src/renderer/src/features/notes/collection-model.ts` — collection source and
  card model, A/B mode, maximum depth and rail-stack sanitizers
- `src/renderer/src/features/notes/collection-data.ts` — lazy card / tag loading
- `src/renderer/src/features/notes/collection-cache.ts` — bounded content cache
- `src/renderer/src/views/notes/NotesCollectionRail.vue` — panel rail
- `src/renderer/src/views/notes/NotesTagEditorModal.vue`,
  `NotesTagIndexModal.vue`, `NotesCollectionMoveModal.vue`
- `src/renderer/src/views/notes/notes.css` — base rail / card / tag material;
  Hangar / Retro-Futurism / Techwear material overrides live in their
  `*-ui.css`
