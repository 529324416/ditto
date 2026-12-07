# Files module overview

Files is the asset module of a workspace: it owns the file library, its page and
its reference contract, and it is an independent workspace module rather than a
Notes attachment area. Notes and Tasks consume it by storing the stable
workspace-relative reference `files/ref/<fileId>.<ext>` and resolving it through
the module. Storage internals live in [storage](storage.md) and the shared
selection modal in [file picker](file-picker.md).

## Position in the workspace

- Files is an independent workspace module, not a Notes attachment area
- Notes / Tasks are consumers: they store a stable workspace-relative reference
  `files/ref/<fileId>.<ext>` and resolve it through the Files module
- one live entry exists per `(sha256, ext)`; importing the same content returns
  the existing entry instead of adding a second library row
- media inserted from Notes (OS drop, clipboard bitmap, PDF drop) lives in a
  hidden attachment scope: it resolves through `files/ref` and `ditto-file` but
  never appears in the Files page, search or FilePicker. Explicit uploads are
  library entries; uploading the same content promotes a hidden entry back
- a library entry that Notes still references is detached into that hidden scope
  on delete instead of being trashed, so note links keep working
- the reference stays valid across renames and moves because it points at a
  `fileId`, not at a path or a blob
  ([workspace data](../../desktop/workspace.md))

## Data layout

```text
<workspace>/files/
  .ditto/
    files.json            # logical tree, schemaVersion 3
  blobs/
    <2 hex>/<sha256>      # immutable blobs <= 5 MB
  lfs/
    <2 hex>/<sha256>      # immutable blobs > 5 MB (Git LFS target)
```

- the manifest is the source of truth; blobs are immutable and extensionless
- the layout, tier boundary, manifest fields and migration path are described in
  [storage](storage.md)

## Page

- `src/renderer/src/views/files/FilesView.vue` is the shared five-theme page
- folder rail (`ALL FILES` + nested folders)
- grid / list main area with 96px preview tiles
- details panel with a preview block, plus breadcrumbs
- debounced search
- trash modal, and prompt / confirm modals
- `NOTES ATTACHMENTS` at the end of the rail opens a read-only modal
  (`FilesAttachmentsModal.vue`): hidden entries with at least one consumer
  reference, their kind / size and the referencing note paths. It has no rename /
  move / delete / upload; removing the reference from the note is the delete
  action, and the entry disappears on the next reconcile
- actions: upload / new folder / rename / move / open / save-as / reveal /
  copy-link / reference-scan
- keyboard: `F2` / `Delete` / `Esc`; `Ctrl+C` on a selected file copies its
  `files/ref` plus media metadata so Notes / Canvas can paste it as media
- multi-select: `Shift` extends the range from the last clicked entry,
  `Ctrl`/`Cmd` toggles one entry, `Ctrl`/`Cmd+A` selects every visible entry and
  `Esc` clears the selection. A batch bar appears above the grid with the count,
  total file size, `MOVE TO` (folders inside a selected folder are disabled),
  `DELETE` and `CLEAR`; the confirmation modal covers the whole batch. Batch
  copies put one `files/ref` per line on the clipboard
- OS drops upload to the target folder; internal drag uses
  `application/x-ditto-files` (plus `application/x-ditto-files-meta` for a file)
  and moves the node to a rail folder, a folder card, or back to root
- the page and its prompt / confirm / trash / attachments modals compose the shared UI primitives
  (`src/renderer/src/ui/`, `styles/ui.css`, `themes/ui/`); `files.css` keeps the
  Files layout and Files-specific parts. FilePicker composes `UiModal` / `UiButton` /
  `UiSearchField` / `UiSelect`; Media Viewer composes `UiModal` ([theme design](../../THEME-DESIGN.md))
- renderer state is `features/files/{store,model,repository}.ts`; the page is
  loaded on demand through `features/index.ts`

## Open behaviour

- double-click and the details `OPEN` action both go through
  `features/files/store.ts#openEntry`
- image / video / audio entries call the tool-layer `openMediaViewer` instead of
  materializing a temporary file ([media viewer](../../tools/media-viewer.md))
- folders navigate
- every other type keeps `window.ditto.files.open` (system application)
- PDF entries additionally show `OPEN IN NOTES` in the details panel:
  `openPdfInMain` routes to Notes and opens a read-only PDF panel
  ([pdf](../notes/pdf.md)). Dragging a PDF onto the Notes page imports it into
  Files first and then opens the same panel
- the details button shows `Maximize2` for media and `ExternalLink` for the
  rest; the viewer keeps an explicit `OPEN EXTERNALLY` action

## Status

- implemented and tested: page, thumbnails, drag-drop, FilePicker, Notes
  multimedia integration, tool-layer media viewer, content dedupe / hidden
  attachment scope, read-only attachments viewer, data layer, IPC and the
  rendering protocols (`tests/files.test.ts`, `tests/files-ui.test.ts`,
  `tests/files-picker.test.ts`)
- Folder cloud uses an incremental directory snapshot
  ([cloud folder sync](../../desktop/cloud-folder-sync.md))
- Git cloud uses normal blobs / LFS for `files/`
  ([Git cloud](../../desktop/git-cloud-sync.md))
- `.ditto` ZIP v2 includes the Files manifest / blobs / lfs with SHA-256
  validation ([import / export](../../desktop/import-export.md))
- still open: the Tasks picker and cloud quota UI
