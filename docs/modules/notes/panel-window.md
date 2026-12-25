# Notes browser window

The Notes browser is a detached [external panel](../../tools/panels.md) for
reading and editing Notes documents away from the main window. It reuses the
normal Notes document view but adds a browse-only file tree, so a third
document can live on another display while the main Notes page stays at one or
two side-by-side panels.

## Entry points

- `notes.panel.toggle` (`runtime: 'main'`): toggles the single `notes-panel`
  window; exposed in the command palette. It has no default shortcut.
- The FILE TREE header's window button and the Notes Menu's `NOTES PANEL` item
  call `panels.show('notes-panel')`.
- The panel id is `notes-panel`; preferred size 1040×820, global panel minimum
  360×280. The window is hidden, not destroyed, on close.

## Surface

- `PanelShell` header: title `NOTES`, the active document title, a file-browser
  toggle and a refresh button. The pin action is not shown because this window
  is locked to the topmost band (see [external panels](../../tools/panels.md)).
- Left side: the ordinary `NotesTree` with the `browseOnly` mode — folders
  expand / collapse, documents and PDF references open in the single Notes
  pane. Creating, renaming, deleting, dragging and the tree footer are hidden;
  right-click does not open the main tree menu. Collection folders behave as
  normal folders here so their documents remain reachable.
- Right side: `NotesDocumentPane` with the `external` prop. Markdown WYSIWYG /
  SOURCE, Canvas, Timeline, PDF, comments, tags, find, outline and panel-menu
  actions are the normal Notes implementation. The main-window-only `New
  Panel`, AI side-panel toggle and close-panel button are hidden, as is the
  empty-state new-note button.
- Footer: `ALWAYS ON TOP` and `OPEN IN NOTES` for the active non-PDF document
  (saves first, opens it in the main Notes page and hides the window).
- The file-browser visibility is a local UI preference
  (`ditto:notes:panel-browser-open`); the browse-only tree and the document
  pane use the existing Notes materials, so no new theme override is required.

## Store isolation

The window has its own renderer and therefore its own Notes store instance. To
keep the main Notes page's open panels untouched, `configureNotesPanelWindowScope()`
switches these keys to a panel-only suffix:

- `ditto:notes:workspace:<workspace-id>:panel` — restored document list;
  only one panel is restored / allowed in this window.
- `ditto:notes:last-file:<workspace-id>:panel` — last document shown here. On
  first open it falls back to the main window's last-file pointer so the window
  starts from the note that was active in Notes.

Other Notes UI preferences (editor typography, mode, tree expansion) remain
shared localStorage state. Panel bounds and the locked topmost flag stay in
`<userData>/panels.json`. The window's store hydrates the current Workspace on
mount, re-hydrates on window focus / the panel `focus` action after a workspace
switch, and flushes on `flush` and window blur. A save checks
`window.ditto.workspace.bootstrap()` first and aborts with `WORKSPACE CHANGED` if
the main process has moved to another Workspace, so a stale relative path is
never resolved against the new Workspace.

The Notes store in this window is independent of the main window's store. It
uses the normal Notes save / mtime conflict contract rather than sharing live
buffers with the main page.

## Limits

- One document per window; the tree's create / rename / delete / move actions
  intentionally stay in the main Notes page.
- The embedded AI sidebar is not mounted here, and this window does not publish
  its active note to the AI context.
- The main window's live document buffers are not shared; simultaneous edits
  rely on the existing mtime conflict state.
- PDF excerpts are scoped to one Notes window: with a single panel there is no
  Markdown target beside the PDF, and an excerpt card here cannot focus a PDF in
  another window.
- `npm run qa:panel` covers the locked pin state, opening the window, switching
  documents and autosave; it is a smoke check, not a full theme-matrix surface.

## File map

- `src/renderer/src/features/notes/panel/NotesBrowserPanel.vue` — window content
- `src/renderer/src/features/notes/panel/definition.ts` — lazy `PanelDefinition`
- `src/renderer/src/views/notes/NotesTree.vue` — `browseOnly` mode
- `src/renderer/src/views/notes/NotesDocumentPane.vue` — `external` mode
- `src/renderer/src/features/notes/store.ts` — panel-scoped storage and workspace
  guard
- `src/shared/panels.ts` — `notes-panel` id, size, command and locked-top helper
