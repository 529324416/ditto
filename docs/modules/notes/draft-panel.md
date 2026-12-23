# Notes draft panel

The draft panel is a compact Notes window for quick capture: one hotkey opens a
Tiptap editor, restores the last draft, autosaves it into a Notes folder, and
closes to the tray without a save/discard prompt.

It is a consumer of the generic [external panel](../tools/panels.md) tool; the
window lifecycle, bounds and locked topmost state do not live in Notes.

## Behavior

- One window, owned by the `notes-draft` panel id.
- Header: `DRAFT`, folder label, draft history popover, new draft, hide. The
  window is locked topmost, so there is no pin button.
- Body: the same Tiptap WYSIWYG editor as Notes (`NotesEditor.vue`) with the
  formatting toolbar hidden for compactness; keyboard shortcuts and the `/`
  insertion menu still work. An empty draft shows a compact `START WRITING…`
  hint.
- Leading YAML frontmatter in the draft is hidden from the WYSIWYG body and
  reattached on save, using the same body / prefix split as the main Notes editor
  (`notes-frontmatter.ts`); SOURCE is not available in the draft panel, so
  tags are normally assigned later through the collection rail / tag index.
- Footer: save status, word count, `OPEN IN NOTES`, folder label.
- Reopening the window returns focus to the editor without moving an existing
  caret: `PanelManager.show()` sends a `focus` action and the panel also listens
  for the window `focus` event.
- The panel uses a native window shadow and no outer border; the shell is opaque
  so the theme wallpaper / texture cannot show through.
- Opens the last draft for the current Workspace; if none exists, the editor is
  empty and the first input creates a file.
- `new draft` creates an empty `draft-YYYYMMDD-HHmmss.md` immediately, so hiding
  and reopening restores that blank draft rather than the previous one.
- Close / `Esc` hides the window. There is no discard dialog; autosave owns the
  content.

## Storage

- Draft content: normal Markdown files under the configured Notes folder
  (default `Drafts/`); the folder is created lazily on the first save.
- Draft folder: `notes/.ditto/notes.json` → `panel.draftFolder` (validated by
  `NotesStore`). It travels with the Notes archive because `NotesArchive.panel`
  is optional and exported/imported with the tree.
- The folder and shortcut display are editable in Notes Settings → `DRAFT
  PANEL`; changing the folder applies on the next panel show (the panel re-reads
  the config and moves to the latest draft in the new folder). The window is
  always on top and cannot be unpinned.
- Last opened draft: `ditto:notes:draft-last:<workspaceId>` in localStorage
  (machine-level UI state, like Notes' last-file pointer).
- Panel bounds / locked always-on-top state: `<userData>/panels.json`.
- Shortcut: `<userData>/commands.json` (`notes.draft.toggle`).

## Commands

| Command | Default | Scope |
| --- | --- | --- |
| `notes.draft.toggle` | `Ctrl+Alt+N` | system |
| `notes.draft.new` | `Ctrl+Alt+Shift+N` | system |

Both are `runtime: 'main'`: the panel opens even when the main window is hidden,
and the palette routes through `commands.runMain`.

`notes.draft.toggle` is registered by the main process as an OS-global shortcut,
independent of which window is focused. It is visibility-based: a visible panel
is closed even if another app owns focus; only a hidden panel is shown. This is
why losing DRAFT Panel focus does not break `Ctrl+Alt+N`.

## OPEN IN NOTES

- The footer action flushes the draft, calls `window.ditto.notes.openInMain(path)`,
  and hides the panel.
- Main restores/focuses the main window and sends `notes:open-in-main-event`; the
  main renderer navigates to `/module/notes` when needed and calls `openNote(path)`
  after the Notes store is hydrated.
- The action is disabled until the draft has a file path.

## Autosave and conflicts

- Edits debounce for 450 ms before `notes.write(path, content, mtimeMs)`.
- `saved` updates the stored mtime; `conflict` shows a compact banner with
  `RELOAD` / `OVERWRITE`; `missing` reports that the file is gone.
- Re-showing the panel re-reads the current draft mtime: a clean draft reloads
  external changes, a dirty draft turns into the conflict banner.
- Hiding sends a `flush` action and the panel window disables background
  throttling, so a debounced save finishes while the window is hidden.
- Every save re-checks the active workspace id; after a workspace switch the
  panel reinitializes instead of writing an old relative path into the new
  workspace.
- Switching drafts or creating a new one flushes first and is blocked while a
  conflict is unresolved, so the in-memory text is not silently dropped.
- Text typed during an in-flight save keeps the draft dirty and schedules the
  next save.

## Current scope / follow-ups

- Draft folder and shortcut display are available in Notes Settings; the sidecar
  field and IPC (`notes.panelConfig` / `notes.setPanelConfig`) are the source of
  truth.
- `OPEN IN NOTES` is implemented.
- Cross-window external-change broadcast and quit-time flush are not implemented
  yet; both windows use the existing mtime conflict contract.
- History rows use the generated file name; a first-line title is a follow-up.
- The panel-only six-theme check (`npm run qa:panel:themes`) covers every active
  theme, including Studio dark; the panel is still not part of the full project
  theme matrix.
- FilePicker / Media Viewer / `/` menu inside the panel window still need a full
  interaction pass (Media Viewer is mounted in the panel entry).
