# Files storage

The Files data layer is a shared contract plus a main-process store: a logical
tree in `.ditto/files.json`, immutable content-addressed blobs, a trash model,
two rendering protocols and a machine-local thumbnail cache. Page behaviour is
described in [overview](overview.md); the selection modal reads the same bridge
through [file picker](file-picker.md).

## Contract

- `src/shared/files.ts` holds the shared contract: schema 2, Windows name rules,
  the manifest sanitizer, tree / search helpers, reference paths, MIME
  resolution, the storage tier classifier and LFS pointer helpers
- main, preload and renderer all validate with this one module

## Workspace layout

```text
<workspace>/files/
  .ditto/
    files.json            # logical tree, schemaVersion 2
  blobs/
    <2 hex>/<sha256>      # immutable blobs <= 5 MB
  lfs/
    <2 hex>/<sha256>      # immutable blobs > 5 MB (Git LFS target)
```

- the manifest is the source of truth; blobs are immutable and extensionless

## Logical tree

- main store: `src/main/tools/files-store.ts`
- the tree is `<workspace>/files/.ditto/files.json` with `schemaVersion: 2` and
  a 16 MB cap
- folders use stable ids and a `parentId`
- files carry `fileId`, `folderId`, name / ext / mime / size / sha256 / tier,
  `uploadedAt` in Unix seconds, and timestamps
- `uploadedAt` is persisted in the manifest so it travels with Git sync; a
  schema 1 document is migrated on load by deriving it from `createdAt`

## Blobs and import

- content-addressed blobs: `files/blobs/<2 hex>/<sha256>` for `<= 5 MB` and
  `files/lfs/<2 hex>/<sha256>` for larger files
- import streams the source into a temp file while hashing, then atomically
  renames it to the blob path; an existing blob is reused (dedupe)
- the manifest is written after the blob, so a crash leaves at most an orphan
  blob
- limits: 2 GB per file, 50 GB per workspace, 50,000 entries, depth 32
- `importBytes(buffer, name, mime)` imports an in-memory bitmap (Notes clipboard
  image paste): it hashes the buffer, reuses / writes the blob and creates a
  normal manifest entry with `origin: 'paste'`; no source path is involved

## Trash

- delete first writes a trash snapshot (30 days, 200 entries)
- blobs are collected only after a permanent delete, with a 24 hour grace period
- trash entries keep the deletion-time `parentId`, so restore returns a file or
  folder to its original location when it still exists

## Reference resolution

- `refs(fileId)` scans `notes/**/*.md` and `modules/*.json` on demand for
  `files/ref/<id>` references; no cross-module index is persisted
- consumers keep the stable workspace-relative `files/ref/<fileId>.<ext>` form
  ([notes multimedia](../notes/multimedia.md))

## Typed bridge

- `window.ditto.files` is exposed through `src/shared/ipc.ts` /
  `src/preload/index.ts`; `src/main/index.ts` validates every argument and
  registers the handlers
- `pathForFile(File)` uses Electron `webUtils` and
  `importPaths(paths, folderId)` imports OS-dropped files; both are
  main-process validated, and drag-drop never hands an unvalidated path to the
  renderer
- `importClipboardImage()` reads the system clipboard's first image
  `ClipboardItem`, calls `importBytes`, and returns the normal `FilesImportResult`
  used by Notes paste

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
