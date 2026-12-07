# Files storage

The Files data layer is a shared contract plus a main-process store: a logical
tree in `.ditto/files.json`, immutable content-addressed blobs, a trash model,
two rendering protocols and a machine-local thumbnail cache. Page behaviour is
described in [overview](overview.md); the selection modal reads the same bridge
through [file picker](file-picker.md).

## Contract

- `src/shared/files.ts` holds the shared contract: schema 3, Windows name rules,
  the manifest sanitizer, tree / search helpers, reference paths, content scope,
  MIME resolution, the storage tier classifier and LFS pointer helpers
- main, preload and renderer all validate with this one module

## Workspace layout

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

## Logical tree

- main store: `src/main/tools/files-store.ts`
- the tree is `<workspace>/files/.ditto/files.json` with `schemaVersion: 3` and
  a 16 MB cap
- folders use stable ids and a `parentId`
- files carry `fileId`, `folderId`, name / ext / mime / size / sha256 / tier,
  `scope` (`library` / `hidden`), optional `orphanedAt`, `uploadedAt` in Unix
  seconds, and timestamps
- `uploadedAt` is persisted in the manifest so it travels with Git sync; a
  schema 1 document is migrated on load by deriving it from `createdAt`
- schema 1 / 2 documents migrate to 3 with `scope: 'library'`; a document from a
  newer build is rejected

## Content dedupe and scopes

- one live entry per `(sha256, ext)`: importing the same bytes with the same
  extension returns the existing entry (and its `files/ref` id) instead of
  creating a second manifest row
- the content key deliberately keeps `hash = sha256(content)` (no extension
  mixed in) because the same hash is the Git LFS `oid`
- `scope: 'library'` entries appear in the page, search and FilePicker;
  `scope: 'hidden'` entries are Notes attachments and never appear there, but
  `ditto-file`, `ditto-thumb`, `refs()` and `files/ref` still resolve them
- Notes-origin imports (OS drop, clipboard bitmap, PDF drop) create / reuse a
  hidden entry; picking an existing library file through the Notes toolbar adds
  no copy and keeps it library
- explicitly uploading content that is hidden promotes the same entry back to
  `library` and applies the uploaded folder / name; a Notes insertion never
  demotes a library entry
- hidden entries are workspace data: they stay in the manifest, `.ditto`,
  Folder cloud and Git sync

## Blobs and import

- content-addressed blobs: `files/blobs/<2 hex>/<sha256>` for `<= 5 MB` and
  `files/lfs/<2 hex>/<sha256>` for larger files
- import streams the source into a temp file while hashing, then atomically
  renames it to the blob path; an existing blob is reused (dedupe)
- the manifest is written after the blob, so a crash leaves at most an orphan
  blob
- limits: 2 GB per file, 50 GB per workspace, 50,000 entries, depth 32
- `importBytes(buffer, name, mime, folderId, scope)` imports an in-memory bitmap
  (Notes clipboard image paste): it hashes the buffer, reuses / writes the blob
  and creates a manifest entry in the requested scope (`scope: 'hidden'` for the
  Notes clipboard path); no source path is involved

## Trash

- delete first writes a trash snapshot (30 days, 200 entries)
- a library file that is still referenced by Notes / Tasks / Canvas (including
  `pdfRefs` rows) is not trashed: it is detached into the hidden scope, leaves
  the library and keeps its id, so existing `files/ref` links keep resolving
- an unreferenced library file follows the normal trash path
- blobs are collected only after a permanent delete, with a 24 hour grace period
- hidden entries start an orphan clock the first time a reconcile observes them
  with no consumer reference (`orphanedAt`); the clock is cleared when a
  reference appears again. A later reconcile past the 24 hour window drops the
  entry so its blob can be collected
- `reconcileHiddenAttachments()` runs after Notes mutations (debounced) and from
  `collectGarbage()`; the read-only `listHidden()` projection reconciles first,
  then returns only hidden entries that still have a reference
- trash entries keep the deletion-time `parentId`, so restore returns a file or
  folder to its original location when it still exists

## Reference resolution

- `refs(fileId)` scans `notes/**/*.md`, `notes/**/*.canvas`, `modules/*.json` and
  the `pdfRefs` rows in `notes/.ditto/notes.json` on demand for
  `files/ref/<id>` references; no cross-module index is persisted
- the same scan powers the read-only attachments viewer and the orphan reconcile
- consumers keep the stable workspace-relative `files/ref/<fileId>.<ext>` form
  ([notes multimedia](../notes/multimedia.md))

## Typed bridge

- `window.ditto.files` is exposed through `src/shared/ipc.ts` /
  `src/preload/index.ts`; `src/main/index.ts` validates every argument and
  registers the handlers
- `pathForFile(File)` uses Electron `webUtils` and
  `importPaths(paths, folderId, scope)` imports OS-dropped files; both are
  main-process validated, and drag-drop never hands an unvalidated path to the
  renderer
- `importClipboardImage(scope)` reads the system clipboard's first image
  `ClipboardItem`, calls `importBytes`, and returns the normal `FilesImportResult`
  used by Notes paste
- `listHidden()` returns the read-only `{ file, thumbnail, references }` rows for
  the attachments modal; it reconciles orphan clocks before projecting
- `names()` is a lightweight id → display-name index over every live file
  (library + hidden, any folder); Notes uses it to restore PDF panels and saved
  views by `fileId` without walking the tree

## Rendering protocol

- `ditto-file://asset/<fileId>` is registered as a privileged scheme
- the main process parses the id, resolves the current workspace manifest,
  validates the blob path and streams the file with the manifest MIME
- it advertises `Accept-Ranges: bytes` and answers a valid `Range` header with
  `206 Partial Content` + `Content-Range`, which lets Notes' native video
  element stream and seek ([notes multimedia](../notes/multimedia.md))
- the protocol URL is never stored in user data; Markdown / Task data keeps the
  workspace-relative path

## Thumbnails

- image / video / PDF files get a derived preview in
  `<userData>/files-thumbnails/<workspaceId>/<fileId>/<hash>.png`, capped at
  320px on the long edge
- the cache is machine-local and never part of the workspace, `.ditto`, Folder
  cloud or Git
- `FilesStore.scanThumbnails()` is serialized and runs after import, page
  reload, workspace switch, Folder cloud pull and Git sync
- it reuses existing previews, generates missing ones, writes a `<hash>.failed`
  marker when generation has nothing, removes stale hashes, and drops cache
  directories for permanently deleted files
- failure markers are scoped by `FILES_THUMBNAIL_GENERATOR_VERSION`: on a
  version bump every `.failed` marker is cleared and previously previewless files
  are retried once, while successful PNGs are kept
- `permanent delete` and `empty trash` remove the corresponding cache entries
- the manifest / tree never stores thumbnail bytes; `FilesEntry.thumbnail` is a
  derived availability flag used by the page to avoid 404 image requests
- `ditto-thumb://asset/<fileId>?v=<hash>` serves the cache. PNG / JPEG go through
  `nativeImage` first; WebP / GIF / AVIF and the first frame of a video are
  decoded by Chromium in one hidden, sandboxed, app-owned `BrowserWindow` (media
  is read back through `ditto-file://`, never through a raw filesystem path);
  PDFs use the Windows/macOS shell thumbnail provider
- `ditto-file` answers with `Access-Control-Allow-Origin: *` and the preview
  script requests media with `crossOrigin = 'anonymous'`, so the preview canvas
  stays origin-clean and `toDataURL()` works (both the 200 and 206 responses
  carry the header)
- unsupported files fall back to their type icon
- when a preview is missing, `ditto-thumb` returns a transparent PNG (200) so
  optimistic file cards do not trigger broken-image / 404 noise; the Files page
  and FilePicker still use the derived flag and normally do not request it
