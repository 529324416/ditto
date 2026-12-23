# Markdown comments

**Status: implemented for Markdown WYSIWYG.** A comment is a plain-text note
attached to a text selection. Comments are not part of the Markdown document;
each Markdown note keeps a hidden JSON sidecar under `notes/.ditto/comments/`.

## Storage

- directory: `notes/.ditto/comments/`
- one sidecar per Markdown note, named `<sha256(notePath)>.json`; the note path
  travels inside the JSON as `notePath`
- shape: `{ schemaVersion: 1, notePath, comments: NotesComment[] }`
- comment: `{ id, body, quote, prefix, suffix, resolved, createdAt, updatedAt }`
- `body` is plain text; Markdown is not rendered. `quote` is the selected text,
  `prefix` / `suffix` are up to 160 characters of surrounding text used only to
  disambiguate repeated quotes
- limits: 200 comments per note, 4000 characters per body, 8000 characters per
  quote, 400 characters per context side, 512 KB per sidecar, 5000 sidecars per
  Workspace, 5 MB note limit and 25 MB Notes archive limit still apply
- `notes/.ditto/notes.json` is not changed; comments have their own schema so an
  older build ignores them instead of treating the metadata as corrupt
- rename / move remaps every affected sidecar (including folder descendants);
  delete clears them; creating a note clears a stale sidecar for that path
- comment writes are atomic and touch the workspace manifest so Folder cloud and
  Git cloud see the change; the notes tree never lists the hidden directory
- `.ditto` workspace ZIP v2 includes the sidecars; `NotesArchive` carries them as
  optional `comments` for folder-cloud and legacy export/import; Git remote
  preflight accepts the hashed sidecar paths with their own count / size limits

## Anchoring

- comments never store ProseMirror positions or byte offsets: those change on
  every edit
- the renderer builds `doc.textBetween(0, size, '\n')` with a position per
  character and finds `quote` in that text, using `prefix` / `suffix` to pick the
  occurrence with the strongest context
- a quote crossing paragraphs is split into one inline decoration per contiguous
  text run
- when a quote no longer exists (external edit, deleted paragraph) the comment
  stays in the rail with a `NOT IN NOTE` marker; its data is never discarded
- the renderer is a WYSIWYG-only surface. SOURCE mode does not show highlights
  or the comment rail; the sidecar and AI read path are unchanged

## UI

- select any text in Markdown WYSIWYG; a floating `COMMENT` button
  (`MessageSquarePlus`) appears above the selection, so creation still works
  when the formatting toolbar is hidden. The toolbar also carries the same
  button when it is enabled
- the comment rail is a fixed right column inside the Markdown Panel, toggled by
  a `MessageSquare` button in that Panel's title bar; the per-note preference is
  stored in `localStorage` (`ditto:notes:comments-visible`) and defaults to
  visible when the note already has comments
- the rail lists open comments first, then resolved comments; cards show the
  anchor quote, the plain-text body, `OPEN` / `RESOLVED`, and `EDIT` / `DELETE`
  actions. Clicking a card selects and scrolls to its anchor
- resolve / reopen is one click on the state label; delete uses a two-click
  confirm (`DELETE` -> `CONFIRM`); editing swaps the card body for a textarea
- newly added comments are persisted immediately through `window.ditto.notes`
  comments IPC, not through the 800 ms Markdown autosave
- comments are not included in Markdown, PDF export, or Markdown revision / diff
  content
- the external Draft Panel keeps its existing quick-capture surface and does not
  mount the comment rail in this version

## AI

- `notes_read` and `notes_read_section` for Markdown include the `comments` array
  loaded from the sidecar; comments are not part of `revisionId` or `notes_diff`
- `notes_comment_add` attaches a comment by a verbatim `quote`; the main process
  resolves the quote in the active draft or disk Markdown, captures context and
  stores the comment. `occurrence` disambiguates repeated quotes
- `notes_comment_update` changes `body` and/or `resolved`;
  `notes_comment_remove` deletes by id. These writes are approval-gated and are
  hidden from the read-only MCP surface
- comment writes broadcast a `notes:comments-changed-event` so an open Notes
  window refreshes its comment list without reloading the Markdown
- the default AI prompt names the read / add / update / remove workflow

## Files

- `src/shared/notes-comments.ts` — types, limits, sanitizers and input / patch
  validation
- `src/main/tools/notes-comments.ts` — sidecar path helper
- `src/main/tools/notes-store.ts` — read / add / update / remove, remap / clear,
  atomic writes and change notification
- `src/main/tools/notes-archive.ts` — archive export / import of sidecars
- `src/main/tools/workspace-archive.ts` — `.ditto` Notes sidecar validation
- `src/main/tools/git-sync/remote.ts` — Git cloud sidecar path validation
- `src/renderer/src/views/notes/extensions/Comments.ts` — text index, anchor
  resolution and decorations
- `src/renderer/src/views/notes/NotesCommentsRail.vue` — rail, cards, draft and
  edit states
- `src/renderer/src/views/notes/NotesEditor.vue` — selection capture, toolbar
  button, highlight click, rail integration
- `src/renderer/src/views/notes/NotesDocumentPane.vue` — title-bar toggle and
  comment mutations
- `src/renderer/src/features/notes/store.ts` — per-document comments, visibility
  preference and IPC calls
- `src/main/tools/ai/tools/modules/notes.ts` — read enrichment and comment tools
