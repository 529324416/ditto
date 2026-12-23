# Panels

**Status: implemented. The tab strip and preview tabs were removed.** A panel is
the only document container: it shows exactly one Markdown, Canvas or PDF
document, has its own title bar and can sit beside up to three other panels.
The whole arrangement can be saved and restored as a named view — see
[view-templates.md](view-templates.md).

The detached [Notes browser window](panel-window.md) is an external window, not
part of this in-page panel layout; it reuses the document view with one
browse-only file tree and has no create / new-panel / AI-sidebar controls.

## Opening documents

- A single click on a file-tree row, a search result or a Ditto Link opens the
  document in the focused panel, replacing that panel's document after flushing
  its draft. Double-click and middle-click no longer have a special meaning.
- A folder marked as a collection opens its [card rail](collections.md) in the
  focused panel without replacing the current document; other panels stay
  ordinary document panels. Searching, following a Ditto Link or opening a
  normal tree row clears that panel's rail. Selecting a card keeps the rail.
- Right-click a file row → `OPEN IN NEW PANEL` creates a side-by-side panel with
  that document and focuses it. The same action is available for a panel's
  document through the `New Panel` button in that panel's title bar. Files'
  `OPEN IN NOTES` for a PDF and a PDF dropped onto the Notes page open in the
  focused panel (replacing its document); use `New Panel` afterwards to put that
  PDF beside another one.
- Opening a document that is already visible in another panel is allowed; the
  two panels share one document buffer (draft, save state, conflicts) but have
  independent scroll positions.
- Dragging a file-tree row onto an existing panel's title bar opens that document
  in a new panel inserted on the half of the title bar where it is dropped: the
  left half inserts before that panel, the right half after it. Markdown / Canvas / Timeline
  rows send their Notes path and PDF-reference rows send their Files id, so a PDF
  opens as a read-only panel; folder rows carry no payload and are ignored. The
  new panel becomes focused, the 4-panel limit still applies, and the title bar
  shows a 3px accent edge on the insertion side while dragging.
- The panel limit is 4. `OPEN IN NEW PANEL` at the limit shows a warning and
  leaves the layout unchanged.

## Layout

- Panels start as equal-width flex columns; the tree, the panel row and the
  sidebar are independent cards with the same border and radius, so their header
  lines line up.
- Every pair of expanded panels is separated by a 6px drag area. Dragging it
  resizes the two neighbours (minimum 220px each) and the other panels keep
  their ratio; there is no visible divider line or handle — only the column
  resize cursor. Double-clicking the divider restores equal widths. The ratio is
  stored per workspace in `ditto:notes:panel-weights:<workspace-id>` and is
  dropped when the panel count changes.
- Each panel's title bar carries the breadcrumb, title, save state, the
  Markdown-only Wide mode and WYSIWYG / SOURCE switch, `New Panel`, a
  side-panel toggle, a WYSIWYG Markdown comment toggle, a panel Menu and a
  close button. The side-panel toggle sits immediately after `New Panel` and
  opens / closes the right Notes sidebar; the comment toggle opens / closes the
  Markdown comment rail documented in [comments](comments.md).
  Markdown panel menus hold Export PDF and the per-note Show / Hide outline
  toggle; Timeline panel menus hold Export PDF only. PDF panels show `READ ONLY`
  and no mode switch.
- A collection panel has a card navigation column on the left of its body and
  the current document on the right. The rail has its own source title /
  breadcrumb, search, sort, refresh, close button, selection bar and item
  count; Markdown cards show a title and first-lines excerpt while Canvas,
  Timeline and PDF cards are type placeholders. Folder cards open the child
  folder in the current rail (mode B) or in a new rail to its right (mode A,
  root toggle, at most six nested rails); see [collections](collections.md). The
  panel title bar and document footer remain the panel's own.
- When `panels × 300px + gaps` does not fit the surface, the trailing panel(s)
  collapse to a 48px strip whose title is `…` (the full title is in the
  tooltip). Clicking a collapsed strip swaps it with the last full panel, so the
  clicked one expands and the previous last one collapses. The active panel is
  always kept expanded by the same swap; dividers are not rendered next to a
  collapsed strip.
- Closing a panel flushes a dirty document first and blocks on an unresolved
  conflict; the neighbouring panel becomes focused. Closing the last panel
  leaves the page-level empty state (with `NEW NOTE`); clicking a tree row
  creates a new panel.

## Persistence

- Key: `ditto:notes:workspace:<workspace-id>`.
- Version 4 shape:
  `{ version: 4, panels: [ { path, collection?, collectionMode?, collectionRails? } | { fileId, collection?, collectionMode?, collectionRails? } ], active: number }`.
  A Markdown / Canvas / Timeline panel stores its Notes-relative path, a PDF panel stores
  its Files blob id, and a collection panel stores its folder / tag source in
  `collection` (`{ kind: 'folder', path }` or `{ kind: 'tag', tag }`). The field
  is optional, so existing version-4 data still restores as ordinary panels.
  `collectionMode` is `replace` (B) or `nest` (A); `collectionRails` lists the
  child folder paths in A, at most six. A is the default when `collectionMode`
  is absent. Saved Notes views carry the same optional fields.
- Version 1–3 shells stored tabs (v2/v3 optionally in two panes). They are read
  once and flattened into the panel list in order; the active tab of the stored
  active pane becomes the focused panel. Extra tabs beyond the 4-panel limit are
  dropped.
- A panel whose file disappeared is dropped on restore / reload; a PDF whose
  blob is gone is dropped the same way.

## Keyboard

- `Ctrl/Cmd+W` closes the focused panel.
- `Ctrl/Cmd+F` opens the per-note find / replace bar (WYSIWYG and SOURCE);
  `Ctrl/Cmd+Shift+F` is the global note search.
- `Ctrl+Tab` / `Ctrl+Shift+Tab` cycles panels.
- `Ctrl/Cmd+1..9` focuses the nth panel.
- `Ctrl+/` switches the focused panel's editor mode; `Ctrl+Shift+F` searches.
- `Esc` exits Zen (panel shortcuts do not fire while a modal is open).

## Zen

Zen keeps every panel, including the collapsed strips, and gives the panel row
the full viewport. The Zen bar shows the focused title / save state, a
`NEW PANEL` button, the sidebar toggle and `EXIT ZEN`; per-panel headers, the
tree, and footers are hidden. Focusing a canvas exits Zen only when
there is a single panel; a PDF can stay in Zen.

## AI context

The AI session reads the focused document only. `OPEN NOTES` context lists the
documents of all panels, skipping PDFs (a `pdf:` id is not a notes path).

## Known limits

- maximum 4 panels; no drag-to-reorder panels
- a custom width ratio is reset to equal widths whenever the panel count changes
  (opening or closing a panel)
- collapsed panels reorder the list when revealed (the previous last full panel
  moves to the end)
- two panels showing the same PDF share its page / zoom read state
- closing a panel does not close the other view of the same document
- the panel title bar is the only place with a close button; there is no tab
  context menu any more

## Files

- `features/notes/store.ts` — panel list, open / close / move, v4 persistence
- `features/notes/store.ts` — panel list, collection source, open / close / move,
  v4 persistence; saved Notes views carry the same `collection` field
- `features/notes/model.ts` — panel drag payload (`NOTES_PANEL_DRAG_MIME`,
  `parseNotesPanelDrag`) shared by the tree and the title bar
- `views/notes/NotesView.vue` — panel row, divider drag / reset, overflow
  calculation, file tree menu / rail, context menu item, keyboard bindings
- `views/notes/NotesDocumentPane.vue` — title bar, panel menu, close button,
  collapsed strip
- `views/notes/NotesMenuButton.vue` — shared teleported menu trigger / shell
- `views/notes/NotesTreeMenu.vue` — file tree Menu, saved-view section and
  remaining Notes actions
- `views/notes/NotesTree.vue` — single-click open
- `views/notes/NotesCollectionRail.vue` — panel-local card rail and rail actions
- `features/notes/open-in-main.ts` — Files / external entry points
- `docs/modules/notes/pdf.md` — PDF document kind inside a panel
