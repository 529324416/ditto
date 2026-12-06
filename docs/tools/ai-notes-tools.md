# Notes AI tools

Four tool modules restore the core Lucy workflow inside Ditto:

| Tool | Purpose |
| --- | --- |
| `ditto__notes_open` | current active Markdown note, external draft window (if open) and the open PDF readers |
| `ditto__notes_read` | read a Markdown note and return a revision id |
| `ditto__notes_diff` | line hunks between a revision and the current note |
| `ditto__notes_replace` | first exact `old` → `new` replacement |
| `ditto__notes_view_image` | read a `files/ref/<id>` image as a tool attachment |

Only Markdown is supported in this step; Canvas tools are deliberately not
ported. Images referenced by a note as `files/ref/<fileId>.<ext>` can be read
with `notes_view_image` when the model supports image input. PDFs are read with
the separate `pdf` tool module ([ai-pdf-tools](ai-pdf-tools.md)); `notes_open`
only lists them.

## Layers

- tools: `src/main/tools/ai/tools/modules/notes.ts`
- diff core: `src/main/tools/ai/diff/hunk.ts`, `record.ts`
- editor context: `src/main/tools/ai/context/broker.ts`
- main → renderer edit bridge: `src/main/tools/ai/context/edit-broker.ts`
- renderer publishers: `NotesView.vue`, `draft-panel/DraftPanel.vue`
- editor implementations: `NotesEditor.vue` (Tiptap), `NotesSourceEditor.vue` (CodeMirror)

## Revision workflow

1. `notes_read(path)` returns `content` + `revisionId`.
2. The user edits.
3. `notes_diff(path, revisionId)` returns hunks and a new `to` revision id.
4. `notes_replace(path, old, new)` edits the current note.

`notes_read` uses the active editor draft when the note is open, so a just-typed
paragraph is visible before the 800 ms autosave lands. A closed note is read from
`NotesStore`.

The diff cache is machine-local:
`<userData>/ai/cache/diffs/<workspaceId>/<sessionId>.json`. It is a derived cache:
it is not part of the Workspace, `.ditto`, Folder cloud or Git cloud. If the cache
is lost, `notes_read` checkpoints a new revision.

## Diff semantics

Ported from Lucy's `hunk.ts` / `diff.ts`:

- `diffLines` with a virtual trailing newline, so an appended line is not
  reported as a replaced last line
- adjacent remove+add becomes one `replace` hunk
- blank lines in `content` are rendered as a bare `-` / `+`
- optional context is taken from the new version; total budget 32–128 lines,
  default 48; surplus goes before the change
- only Markdown files are accepted by the Ditto module

## Editing and undo

`notes_replace` has two paths:

- **active note**: main asks the renderer editor to apply the replacement. Tiptap
  uses a `setContent` transaction and CodeMirror uses a `dispatch` change; both
  are recorded in the editor's undo history. The main process never writes the
  file directly in this case.
- **closed note**: `NotesStore.write(path, content, mtime)` is used with an mtime
  guard; a conflict returns a tool error instead of overwriting.

The editor result includes the updated Markdown, and the context broker patches
the active draft immediately so a following `notes_read` / `notes_diff` sees the
new text.

## Image viewing

`notes_view_image` accepts either the exact `files/ref/...` path returned by
`notes_read` or a bare Files id. It loads the blob through `FilesStore`,
allows PNG / JPEG / WebP / GIF up to 20 MB, and returns the bytes as a tool
attachment (`origin: 'tool'`). wireclaw writes the bytes into the Session
attachment store and, for image-capable models, adds the image to the current
turn. Text-only models receive the standard media placeholder instead.

The chat panel renders the resulting attachment using the same attachment IPC
as historical images. A model must support image input for its answer to be
grounded in the pixels; `deepseek-chat` is text-only.

## Context bridge

`AI_CONTEXT_MAX_DRAFT_BYTES` is 5 MB and the open list is capped at 20 notes.
The renderer publishes `{ workspaceId, active, openNotes, pdfs }`; the main broker
keeps the latest context per `webContents` and clears everything on a Workspace
switch. Absolute paths never enter the payload: note paths are relative to the
notes folder. `pdfs` carries the reader pointer and the highlighted text (see
[ai-pdf-tools](ai-pdf-tools.md)).

## Not implemented yet

- Canvas tools (`get_links`, `read_node`, node mutation, etc.)
- `get_latest_revision_ids` as a convenience tool
- search / web / file-creation tools from Lucy
- persistent per-session cleanup of the diff cache after a Session is deleted
- real Electron acceptance for the undo stack and draft synchronization
