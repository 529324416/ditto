# Notes AI tools

The Notes tool module restores the core Lucy Markdown workflow inside Ditto and
adds JSON Canvas read / diff / edit support:

| Tool | Purpose |
| --- | --- |
| `ditto__notes_open` | active Markdown note / Canvas / Timeline file, external draft window and open PDF readers |
| `ditto__notes_read` | read Markdown text, a parsed JSON Canvas document or a parsed Timeline document and return a revision id |
| `ditto__notes_diff` | Markdown line hunks, Canvas node-grouped hunks + structural changes, or Timeline structural record changes |
| `ditto__notes_read_section` | read one Markdown section by heading, including all nested sub-headings |
| `ditto__notes_replace` | replace literal Markdown text; `maxReplacements` 0 = all, 1 = first (default), N = first N |
| `ditto__notes_append` | append text to the end of a Markdown note |
| `ditto__notes_insert_section_end` | insert text at the end of a Markdown section selected by heading |
| `ditto__notes_canvas_add_node` | add a text / list / file / group / link node to a Canvas |
| `ditto__notes_canvas_update_node` | update a node's content, geometry or color by id |
| `ditto__notes_canvas_replace_node_text` | replace a text node's text, or a list node's rows |
| `ditto__notes_canvas_append_node_text` | append text to a text node, or append list rows |
| `ditto__notes_canvas_remove_node` | remove a node and every edge touching it |
| `ditto__notes_canvas_add_edge` | connect two existing nodes, optionally from a list row |
| `ditto__notes_canvas_update_edge` | update edge endpoints / sides / row anchor / label / color |
| `ditto__notes_canvas_remove_edge` | remove one edge |
| `ditto__notes_timeline_add_milestone` | add a milestone (date / title / optional description / importance) to a Timeline |
| `ditto__notes_timeline_add_region` | add a date-range region (start / end / title / optional description) to a Timeline |
| `ditto__notes_timeline_add_timepin` | add a time pin (date / title) to a Timeline |
| `ditto__notes_timeline_update_milestone` | overwrite fields of an existing milestone by id |
| `ditto__notes_timeline_update_region` | overwrite fields of an existing region by id |
| `ditto__notes_timeline_update_timepin` | overwrite fields of an existing time pin by id |
| `ditto__notes_timeline_remove_milestone` | remove a milestone by id |
| `ditto__notes_timeline_remove_region` | remove a region by id |
| `ditto__notes_timeline_remove_timepin` | remove a time pin by id |
| `ditto__notes_comment_add` | attach a plain-text comment to a Markdown quote |
| `ditto__notes_comment_update` | edit a comment body and / or resolved flag |
| `ditto__notes_comment_remove` | remove a comment by id |
| `ditto__notes_view_image` | read a `files/ref/<id>` image as a tool attachment |

`notes_read_section` resolves an ATX heading (optionally by level when the text
is duplicated), ignores headings inside fenced code / block math, and returns the
section from that heading through the next same-or-higher heading (or EOF), with
a `revisionId` for `notes_diff`. It is read-only and is exposed through MCP.
Leading YAML frontmatter is part of the Markdown file for `notes_read` /
`notes_diff` / replacements, but heading resolution, section reads and outline
helpers skip that block; document tags therefore never become content headings.
PDF excerpts are ordinary `ditto-pdf-excerpt` fences in the Markdown body;
`notes_read` / `notes_diff` see their metadata line and selected text without a
sidecar.

Markdown edits use `notes_replace` (with `maxReplacements`: 0 = replace all,
1 = first match, N = first N; default 1), `notes_append` and
`notes_insert_section_end`. The insert tool uses the same heading resolver as
`notes_read_section`, inserts before the next same-or-higher heading (or at EOF)
and keeps one blank line around the inserted block. Edits are applied through the
active editor (undoable) or an mtime-guarded disk write.

Canvas is handled as a JSON document: `notes_read` returns the complete parsed
JSON Canvas document (all node types and edges, including layout fields), and
edits go through the node / edge tools. `notes_canvas_replace_node_text` and
`notes_canvas_append_node_text` support text nodes and list node rows; replacing
rows preserves ids by position and drops edges anchored to removed rows. Images
referenced by a note as `files/ref/<fileId>.<ext>` can be read with
`notes_view_image` when the model supports image input. PDFs are read with the
separate `pdf` tool module ([ai-pdf-tools](ai-pdf-tools.md)); `notes_open` only
lists them.

Canvas `file` nodes have two Ditto meanings that the AI reads directly:
document references store a notes-relative Markdown / Canvas / Timeline `file` path and a
display `title` (the path can be passed to `notes_read`), while image cards store
`file: "files/ref/<fileId>.<ext>"` (the reference can be passed to
`notes_view_image`). `notes_canvas_add_node` / `notes_canvas_update_node` accept
`title` for document reference nodes.

Ditto Timeline `.timeline` files support AI read / diff and appending records.
Open timeline files and the active timeline draft are included in the renderer
AI context, `notes_open` lists them, and `notes_read` returns the parsed
Timeline document (`nodes` / `regions` / `pins`) with a revision id.
`notes_diff` compares by record id and returns `structural` entries such as
`milestone_updated` / `region_added` / `timepin_removed` with changed field
names for updates; there are no line hunks. `timeline_add_milestone`,
`timeline_add_region` and `timeline_add_timepin` append new records;
`timeline_update_milestone`, `timeline_update_region` and
`timeline_update_timepin` overwrite the provided fields by id (omitted fields
stay unchanged; milestone `importance: "none"` clears it).
`timeline_remove_milestone`, `timeline_remove_region` and
`timeline_remove_timepin` remove records by id. Markdown / Canvas edit tools
reject Timeline paths.

Markdown reads (`notes_read` and `notes_read_section`) also return the note's
`comments` array loaded from the hidden sidecar. Comments are not part of the
Markdown text, `revisionId` or `notes_diff`. `notes_comment_add` takes a
verbatim `quote` in the note (and optional 1-based `occurrence`) plus a
plain-text `body`; the main process captures the anchor context.
`notes_comment_update` edits `body` and / or `resolved`, and
`notes_comment_remove` deletes by id. All three writes are approval-gated and
hidden from MCP; the read-only MCP `notes_read` still returns comments. Writes
broadcast a `notes:comments-changed-event` to open Notes windows.

## Layers

- tools: `src/main/tools/ai/tools/modules/notes.ts`
- diff core: `src/main/tools/ai/diff/hunk.ts`, `record.ts`, `canvas-diff.ts`
- Timeline diff: `src/main/tools/ai/diff/timeline-diff.ts`
- Timeline record additions (shared with the CLI): `src/shared/notes-timeline-edit.ts`
- Markdown heading helpers (shared with the CLI): `src/shared/notes-markdown.ts`
- Canvas text helpers (shared with the CLI): `src/shared/notes-canvas-text.ts`
- Canvas model (shared by main and renderer): `src/shared/notes-canvas.ts`
  (renderer alias: `src/renderer/src/features/notes/canvas.ts`)
- editor context: `src/main/tools/ai/context/broker.ts`
- main → renderer edit bridge: `src/main/tools/ai/context/edit-broker.ts`
- renderer publishers: `NotesView.vue`, `draft-panel/DraftPanel.vue`
- editor implementations: `NotesEditor.vue` (Tiptap), `NotesSourceEditor.vue` (CodeMirror)
- Markdown comments contract: `src/shared/notes-comments.ts`; sidecar path helper: `src/main/tools/notes-comments.ts`; UI: `views/notes/extensions/Comments.ts`, `NotesCommentsRail.vue`
- Canvas view / edit entry: `NotesCanvasView.vue` (`applyCanvasDocument`)

## Revision workflow

1. `notes_read(path)` returns `content` + `revisionId` (`content` is a string for
   Markdown, the parsed JSON Canvas document for `.canvas`, and the parsed
   Timeline document for `.timeline`).
2. The user edits.
3. `notes_diff(path, revisionId)` returns hunks (Canvas hunks carry `nodeId` and
   Canvas / Timeline also return `structural`) and a new `to` revision id.
4. Markdown edits use `notes_replace(path, old, new, maxReplacements)`,
   `notes_append(path, text)` or `notes_insert_section_end(...)`; Canvas edits
   use the `notes_canvas_*` tools.

`notes_read` uses the active editor draft when the note is open, so a just-typed
paragraph is visible before the 800 ms autosave lands. A closed note is read from
`NotesStore`.

The diff cache is machine-local:
`<userData>/ai/cache/diffs/<workspaceId>/<sessionId>.json`. It is a derived cache:
it is not part of the Workspace, `.ditto`, Folder cloud or Git cloud. If the cache
is lost, `notes_read` checkpoints a new revision. Canvas snapshots store the raw
JSON text in the same schema-1 cache, so existing caches need no migration.

## Diff semantics

Ported from Lucy's `hunk.ts` / `diff.ts`:

- `diffLines` with a virtual trailing newline, so an appended line is not
  reported as a replaced last line
- adjacent remove+add becomes one `replace` hunk
- blank lines in `content` are rendered as a bare `-` / `+`
- optional context is taken from the new version; total budget 32–128 lines,
  default 48; surplus goes before the change
- Markdown files, JSON Canvas and Timeline documents are accepted by the Ditto module

### Canvas diff

- Canvas nodes and edges are aligned by their JSON `id`; a node's `text` (or a
  list node's rows, one row per line) produces line hunks tagged with `nodeId`.
  Line numbers are relative to that node's own text.
- `structural` reports `node_added` / `node_removed` / `node_updated` and
  `edge_added` / `edge_removed` / `edge_updated`. Node field updates list the
  changed fields; edge changes list the new endpoints and changed fields.
- All node types are visible. Unlike Lucy's text-only canvas tools,
  `file` / `group` / `link` and Ditto's `list` nodes are part of the AI view.
- Layout / styling fields (`x`, `y`, `width`, `height`, `color`, `background`,
  `backgroundStyle`; edge `color`) do not produce diff changes. A layout-only
  edit still creates a new revision because the raw document changed.
- Context is attached per node from the new version and never spans two nodes.
- A node type change is reported as the old node removed and the new node added.

### Timeline diff

- Milestones, regions and time pins are aligned by their shared id namespace.
- `structural` reports `milestone_*`, `region_*` and `timepin_*` additions,
  removals and field updates; updated entries list the changed field names
  (including date / title / description / importance / start / end and unknown
  fields that survive sanitization).
- Timeline diffs have no line hunks (`changes` is empty). The raw JSON is still
  revisioned, so a formatting-only edit creates a new revision without
  structural entries.
- Timeline AI writes are limited to the add, update and remove tools; the
  `notes_replace` / `notes_append` and Canvas edit tools reject Timeline paths.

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

Canvas edits produce a complete new JSON Canvas document in main and then:

- **active canvas**: `edit.applyCanvas(path, old, new)` sends the old serialized
  document and the new one to the renderer. `NotesCanvasView.applyCanvasDocument`
  verifies the current serialized document still equals `old`, rejects an open
  card / list editor or pointer interaction, parses / sanitizes the new document,
  clears selection and records one `AI canvas edit` entry on the canvas undo
  stack. The normal autosave then updates the draft. A stale `old` returns a
  conflict error instead of clobbering the user's change.
- **closed canvas**: `NotesStore.write(path, new, mtime)` writes with an mtime
  guard; a conflict or missing file returns a tool error.

Timeline add / update / remove tools produce a complete new Timeline document in main and then:

- **active timeline**: `edit.applyTimeline(path, old, new)` sends the old
  serialized document and the new one to the renderer. `NotesTimelineView`
  verifies the current draft still equals `old`, parses / sanitizes the new
  document, updates the shared Notes draft and returns the new text. A stale
  `old` returns a conflict error instead of clobbering the user's change.
- **closed timeline**: `NotesStore.write(path, new, mtime)` writes with an mtime
  guard; a conflict or missing file returns a tool error.

All Canvas edit tools, the Timeline add / update / remove tools and the Markdown write tools
carry `destructiveHint: true` and `requiresApproval: true`; they are hidden from
the read-only MCP surface.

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

- targeted Canvas readers (`canvas_read_node`, `get_links`) — the full canvas
  read and all node / edge mutation tools are available now
- `get_latest_revision_ids` as a convenience tool
- search / web / file-creation tools from Lucy
- persistent per-session cleanup of the diff cache after a Session is deleted
- real Electron acceptance for the undo stack and draft synchronization
