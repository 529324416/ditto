# Architecture / Stages 1–10

Stage 1 established the theme/page contract, module data split and minimal tool
layer. Stage 2 added the first real feature module: Tasks / TODO. Stage 3 added
the Workspace data layer, module migration/backups and full workspace
export/import. Stage 4 added module import/export, workspace relocation and the
Folder cloud-sync adapter; the test and QA harness came in afterwards. Stage 5
added a stateless AI provider tool layer and its console. Stage 6 adds the first
AI consumer: a TODO-owned today brief. Stage 7 turns that consumer into the first
Worker and adds WorkerHub: a main-process scheduler plus an app-level renderer
runtime for implicit background services. Stage 7 also completes the base Notice
util/MessageBox and its four-theme presentation. Stage 8 adds the generation-5
Techwear experience: a user-replaceable backdrop, frosted SVG panels, and a
dark tactical/glass material system across every active page. Stage 9 adds
`LOCAL` / `GIT CLOUD` workspace modes: a Git CLI engine, a deterministic
cloud-wins sync state machine, pre-pull remote validation, backups and crash
journals, plus the Settings center (Appearance / Data & Storage / System &
About), its Git cloud panel and connect modal. Stage 10 adds Notes: a native
`<workspace>/notes/` Markdown tree, a Tiptap WYSIWYG editor with a CodeMirror
SOURCE mode, autosave with mtime conflict handling, a Visual Studio classic
code-block palette, KaTeX math, icon-pool overrides for files / folders, and a
Notes-only QA gate.

## Active surface

Five theme experiences are exposed:

- Business — default; shared Library / Settings / Module Shell, plus its TODO, Notes and Files pages.
- Sci-Fi — dedicated Dashboard, Library, Settings, Module Shell and TODO page;
  Notes and Files use their shared pages under Sci-Fi tokens.
- Hangar — experimental light-only Dashboard, Library / Settings surfaces,
  Module Shell fallback, and the Business TODO page under Hangar tokens; Notes
  and Files use the shared pages with `hangar-ui.css` overrides.
- Retro-Futurism — light-only engineering-paper Dashboard, shared Library /
  Settings / WorkerHub / AI Console restyled by `retro-futurism-pages.css`, and
  the Business TODO page under Retro-Futurism tokens; Notes and Files use the
  shared pages with `retro-futurism-ui.css` overrides.
- Techwear — dark-only tactical-glass Dashboard with a replaceable backdrop;
  shared Library / Settings / Module Shell / WorkerHub / AI Console / Icon Pool
  restyled by `techwear-pages.css`, and the Business TODO page under Techwear
  tokens; Notes and Files use the shared pages with `techwear-ui.css` overrides.

The five checkpoint themes remain in the repository, but their CSS, fonts and
Dashboard components are no longer imported by the active renderer entry. They
are not part of the active bundle and cannot be selected at runtime.

Techwear also owns a machine-local wallpaper preference (`<userData>/wallpaper.json`),
resolved by the main process and exposed through the typed preload. The renderer
receives only a data URL / null, never an arbitrary path.

The Dashboard separately supports a user-chosen backdrop through Settings.
`stores/techwear-backdrop.ts` reads and writes `ditto:techwear:backdrop` in
localStorage (PNG / JPEG / WEBP input, max 30 MB, downscaled to 1920px and
re-encoded as WebP/JPEG before storage) and never writes a Workspace document.
The image is read by the renderer through `FileReader`; no arbitrary filesystem
path is handed to Vue or CSS. `clearBackdrop` removes the key and falls back to
the generated/default wallpaper under `--tw-wallpaper`.

## Desktop shell lifecycle

- The main process owns one `BrowserWindow` and one `Tray` icon.
- Closing the window hides it to the tray instead of quitting; `window-all-closed`
  is intentionally a no-op so the process keeps running in the background.
- Left-clicking the tray icon restores and focuses the window.
- Right-clicking the tray icon opens the native menu: `Show Ditto` restores the
  window and `Quit Ditto` is the only UI path that sets `isQuitting` and exits.
- macOS `activate` and the `second-instance` handler both restore a hidden window.
- The tray icon is `build/tray.png`, imported with electron-vite's `?asset` and
  emitted into `out/main/chunks/` so it is packaged with the main-process bundle.
- `before-quit` and the window's Windows `session-end` event both set
  `isQuitting`, so system quit/shutdown is not blocked by the hide-to-tray handler.

Window state:

- `src/shared/window-state.ts` owns the pure `WindowState` shape and sanitizer
  (`width`, `height`, `maximized`, defaults `1440×920`, minimum `1120×720`)
- `src/main/window-state.ts` persists it to `<userData>/window-state.json`; the file is
  application-global and is not part of a Workspace or a `.ditto` export
- `resize`, `maximize`, `unmaximize`, close-to-tray and `before-quit` update the record; writes are
  debounced and flushed on close/quit
- startup restores the last normal size (clamped to the primary display work area) and calls
  `maximize()` before showing when the last session was maximized
- only size and maximized state are stored, not window position; the QA-only
  `DITTO_QA_DISPLAY_INDEX` placement still controls where the automated window opens

## Global notice / MessageBox

- contract: `src/shared/notices.ts` (`NoticeLevel`, `NoticeMessage`, `NoticeInput`, `NoticeBridge`)
- main bus: `src/main/notices.ts`; `WorkerService` publishes after repeated Worker failures.
  The bus keeps a 50-entry in-memory recent list, but the renderer queue is ephemeral
- renderer util: `src/renderer/src/stores/notices.ts`
  - `notify(string | NotifyOptions)` is importable from any renderer module
  - one active message at a time; further messages queue (bounded to six)
  - each active message is dismissed after `NOTICE_DURATION_MS = 2000`; the close button
    dismisses early
  - `startNoticeBridge()` subscribes to `window.ditto.notices` at bootstrap, so main-process Worker
    warnings use exactly the same UI/queue without the Worker knowing the renderer
- host: `src/renderer/src/components/NoticeMessageBox.vue`, mounted once in `App.vue` and teleported
  to `body`; fixed top-right below the header, `z-index: 300`, `role="status"` (`alert` for errors),
  `aria-live="polite"`, and a 2-second progress line
- theme contract: the box uses semantic tokens only — `surface-raised`, `line-strong`, `text`,
  `accent` / `success` / `warm` / `danger`, `radius-card`, `shadow-popover`, and the display / body /
  mono font stack. Business gets sharp corners, SciFi gets its square HUD surface, Hangar gets its
  white plate + hairline, Retro-Futurism gets paper + 1px ink rules; there are only tiny per-theme border /
  letter-spacing corrections. The Notice is never persisted or exported

## Layers

```text
Renderer shell + Theme Experience
        ↓
Feature layer
  Tasks / TODO (implemented)
    ├─ todos.json
    ├─ completion history → todo-health.json
    │    └─ project health calculation → in-memory snapshots
    └─ today brief (AI) → todo-brief.json
  Notes (implemented)
    └─ <workspace>/notes/ native Markdown tree (no JSON module document)
  Files (page + data layer + Folder cloud / Git sync implemented)
    ├─ files/.ditto/files.json (schema 2 manifest)
    └─ files/blobs + files/lfs (content-addressed binaries)
  reminders / focus (next)
        ↓ uses narrow contracts
Worker layer (implicit background services)
  WorkerScheduler (main; clock / power / quota / logs / notices)
  WorkerRuntime (renderer; executes registered Workers against feature data)
        ↓ uses narrow contracts
Cloud layer (Git cloud workspaces)
  GitSyncManager / GitEngine / GitSyncService (main; CLI, validation, journal)
  gitSync store (renderer; flush -> sync -> reload, notices)
        ↓ uses narrow contracts
Tool layer
  WorkspaceManager (implemented)
  JsonDocumentStore (implemented; todos + todo-health + todo-brief)
  NotesStore (implemented; native notes folder, atomic writes, mtime conflicts)
  IconLibrary (implemented)
  Media viewer (implemented; renderer tool surface for image / video / audio)
  AI provider (implemented; stateless chat + streaming + provider queue)
  File / Notifier / Timer (later)
        ↓ implemented by
Main process adapters + typed preload IPC
```

Health flow:

```text
Task open → done / done → open
        ↓
completion history (local date + Project)
        ↓
absolute six-dimension calculation (weights + coverage)
        ↓
EDIT PROJECT HEALTH / STATS Health Ranking
```

AI provider flow (stateless):

```text
Future consumer (Hot / TODO reminder / chat)
        ↓ window.ditto.ai.chat({ requestId, messages, options })
main AiService → provider config → adapter (Ollama native / OpenAI-compatible)
        ↓ stream events keyed by requestId
renderer tool page today; future feature surfaces
```

Worker flow (today brief is the first Worker):

```text
app bootstrap → renderer WorkerRuntime attach
        ↓
main WorkerScheduler ticks (eco/realtime, visibility, resume)
        ↓ workers:tick
renderer WorkerRuntime reads TODO store + health → bounded snapshot
        ↓ fingerprint / interval / manual
window.ditto.ai.chat (consumerId, JSON mode, Ollama think=false)
        ↓
renderer writes todo-brief.json → main logs mechanical report
        ↓
DashboardTodoBriefWidget reads Worker output
```

Rules:

- Themes own composition and tokens, never domain state.
- Features own schemas, commands, validation and feature state.
- Features use tools through interfaces; they do not call `fs` or Electron APIs
  directly.
- Main-process tools own filesystem access, path validation and atomic writes.
- Modules are always workspace-scoped; app settings and appearance stay application-global.
- UI never receives arbitrary filesystem paths from a feature.
- Shared theme stores are single instances; Business/Sci-Fi/Hangar/Retro-Futurism render the same data.

## Workspace data layer

Files:

- contracts: `src/shared/workspace.ts`, `src/shared/app.ts`
- local repository: `src/main/tools/workspace-manager.ts`
- renderer state: `src/renderer/src/stores/workspace.ts`
- module data client: `src/renderer/src/stores/moduleData.ts`
- module migration registry: `src/renderer/src/features/data/module-migrations.ts`
- Notes storage contract: `src/shared/notes.ts`; main-process store:
  `src/main/tools/notes-store.ts`; renderer state: `src/renderer/src/features/notes/`
  (store / model / repository); page: `src/renderer/src/views/notes/`
- titlebar switcher: `src/renderer/src/components/WorkspaceSwitcher.vue`
- Settings center: `src/renderer/src/views/settings/sections.ts` (section / tool registry),
  `SettingsNav.vue`, `SettingsSectionOutlet.vue`, `AppearanceSettings.vue`, `DataSettings.vue`,
  `SystemSettings.vue`; shell files `views/SettingsView.vue` and `views/scifi/SciFiSettings.vue`;
  shared type scale / panel styles `src/renderer/src/styles/settings.css`
- Git cloud contracts: `src/shared/git-sync.ts`; engine / manager / validation / service:
  `src/main/tools/git-sync/{git-engine,manager,remote,files-remote,backup,journal,config-store,service}.ts`;
  Folder cloud incremental directory helper: `src/main/tools/folder-snapshot.ts`;
  `.ditto` ZIP v2 writer / validator: `src/main/tools/workspace-archive.ts`;
  renderer state / runtime: `src/renderer/src/stores/gitSync.ts`;
  UI: `src/renderer/src/components/GitSyncPanel.vue`, `GitSyncModal.vue`

Workspace is a user-owned folder plus a logical data boundary; it is not a
specific database engine. A future cloud adapter can implement the same
repository shape without changing feature modules.

Local layout:

```text
<userData>/
  settings.json            # theme / mode
  window-state.json        # size + maximized
  wallpaper.json           # optional backdrop path for backdrop themes (machine-local)
  ai/
    config.json            # AI base URLs / keys / models (plain text)
  workers/
    workers.json           # Worker config: enabled / interval / power / binding / quota
    state.json             # daily AI-call counters + last run / failures / next run
    logs.json              # bounded mechanical Worker logs (no AI output)
  icons/                   # user icon pool (index.json + SVGs)
  files-thumbnails/
    <workspace-id>/<file-id>/<hash>.png  # derived previews; machine-local
  workspaces/
    registry.json
    sync.json
    git.json               # Git cloud bindings + encrypted PATs (machine-local)
    git/
      <workspace-id-hash>/ # external git dir; the workspace folder stays clean
      <workspace-id-hash>.journal.json
    Local Workspace/       # automatic default only
  documents/               # legacy pre-workspace documents, imported once

<any user-selected folder>/
  workspace.json
  modules/
    todos.json             # TODO domain document (schema 25)
    todo-health.json       # completion history + 7-day overall scores + weights / last date
    todo-brief.json        # Worker output for todo-ai-helper (schema 2)
  notes/                   # native Notes tree; not a module document and not in workspace.json
    Welcome.md
    Inbox/
      Capture.md
    .ditto/
      notes.json           # Notes metadata (schema 1: per-path icon-pool ids)
  files/                   # Files module asset store (page + data layer; not yet exported)
    .ditto/
      files.json           # logical tree (schema 2; includes uploadedAt)
    blobs/
      <2 hex>/<sha256>     # immutable blobs <= 5 MB
    lfs/
      <2 hex>/<sha256>     # immutable blobs > 5 MB (Git LFS target)
  backups/
    todos-18-<timestamp>.json
    sync-<timestamp>/      # pre-pull / pre-reconnect snapshot
```

Notes is deliberately outside `modules/`: the folder is the data contract and
the file name is the title. The hidden metadata sidecar
`notes/.ditto/notes.json` (schema 1) stores per-path `iconId` values. Workspace
`.ditto` bundles include a `notes` section with every Markdown file, explicit
folders (so empty folders survive), file mtimes and the icon metadata; folder
cloud sync and Git cloud also include the native tree. Notes still has no
`workspace.json` manifest entry and no JSON module document.

Lifecycle:

- the registry stores id, absolute rootPath, `mode` (`local` / `cloud`) and
  lastOpenedAt; workspace names are derived from the folder basename, never
  stored separately
- a cloud workspace is still a normal folder; Git metadata lives under
  `<userData>/workspaces/git/`, so the user folder never contains `.git` or
  `.gitignore`
- the registry schema is 3; entries written by older versions load as `local`
- on first launch, create `Local Workspace` if the registry has no workspace
- import legacy `<userData>/documents/*.json` into that default workspace once
- expose the current workspace through `window.ditto.workspace`
- `window.ditto.documents` operates on the current workspace's `modules/`
- switching flushes pending module writes first, then reloads module stores
- `OPEN / NEW FOLDER` validates the selected folder:
  - empty folder → initialize `workspace.json`, `modules/`, `backups/`
  - folder with a valid `workspace.json` → open and register it
  - non-empty folder without a valid manifest → reject with a reason
- importing a `.ditto` bundle also asks for an empty destination folder; the
  folder name becomes the imported workspace name, and a bundle `notes` section
  is restored into `<root>/notes/` after the module documents
- moving or renaming a workspace folder is the user's responsibility; selecting
  the moved folder again relocates its registry entry by workspace id
- a workspace whose folder is missing stays in the registry with
  `available: false`; selecting its row opens a folder picker and only accepts a
  `workspace.json` whose id matches the missing entry
- a non-current workspace can be removed from the registry without deleting its
  folder or data; the active workspace must be switched first
- Workspace data is never copied into userData; userData only owns the registry,
  the sync config and the automatic fallback workspace
- an existing registered path that no longer resolves is not silently recreated

Persistence and migration:

- registry and workspace manifest each carry a schema version
- module documents keep their own schema version
- module migrations run before hydration and on import
- a module write that increases schemaVersion first copies the previous module
  document into the workspace `backups/` directory
- migration failure does not overwrite the original document
- invalid JSON or invalid workspace manifests are treated as errors; manual
  editing is not a supported data path
- TODO still normalizes internal references during migration, but this is not a
  promise to repair hand-edited files

Workspace bundle (legacy JSON v1 import only):

```json
{
  "format": "ditto.workspace",
  "formatVersion": 1,
  "appId": "dev.ditto.desktop",
  "appVersion": "0.1.0",
  "exportedAt": "...",
  "workspace": { "name": "...", "createdAt": "...", "updatedAt": "..." },
  "modules": [
    { "id": "todos", "schemaVersion": 25, "updatedAt": "...", "data": {} }
  ],
  "notes": {
    "version": 1,
    "folders": ["Inbox", "Empty"],
    "files": [
      { "path": "Welcome.md", "content": "# Welcome", "mtimeMs": 1700000000000 }
    ],
    "icons": { "Welcome.md": "star" }
  }
}
```

- current export is a `.ditto` **ZIP v2**:
  - `bundle.json`: `format: 'ditto.workspace'`, `formatVersion: 2`,
    app id / version, export time, workspace name / timestamps, module
    metadata, Notes count and Files stats. It does not duplicate module data.
  - `workspace.json`; `modules/<id>.json`; `notes/...` including empty
    directory entries and `notes/.ditto/notes.json`; `files/.ditto/files.json`,
    `files/blobs/<2>/<sha256>`, `files/lfs/<2>/<sha256>`.
  - `yazl`/`yauzl` provide ZIP (and ZIP64) streaming; no file is buffered whole.
- imports create a workspace in the selected empty folder; the current workspace
  is never overwritten. ZIP v2 is extracted to a temporary directory, then
  validated before the destination is initialized:
  - safe paths only (`bundle.json`, `workspace.json`, `modules/`, `notes/`,
    `files/`), no traversal / symlink / duplicate path / oversized entry /
    too many entries
  - `workspace.json`, module envelopes and manifest schema; module files must
    match `bundle.json`
  - Notes paths / Markdown extensions / `.ditto/notes.json` icon metadata and
    empty folders
  - Files manifest sanitizer; every blob / LFS object must exist with the
    manifest size and matching SHA-256; tier must match the 5 MB threshold
  - only after validation are modules written through `JsonDocumentStore`,
    Notes / Files copied, and the destination registered
- legacy `.ditto` JSON v1 files remain importable: they contain module data and
  an optional `notes` archive; the renderer migrates old module schemas before
  calling the main process. The v1 Notes archive helper lives in
  `src/main/tools/notes-archive.ts`.
- known older module schemas migrate before the main process writes anything
- unknown modules, future schema versions, malformed envelopes and non-empty
  destination folders fail the import and leave no partial workspace
- workspace IDs are UUIDs and exports contain no machine-specific paths, keeping
  the format suitable for a future cloud backend
- module storage layout inside `modules/` is module-owned; the shared JSON
  document adapter currently uses flat `<module>.json` files, and a future
  module may introduce its own layout behind a module adapter
- ZIP v2 preserves empty Notes folders explicitly through directory entries;
  Git cannot track empty directories, so Git cloud still loses them by design

Files (asset module, page + data layer implemented):

- Files is an independent workspace module, not a Notes attachment area. Notes /
  Tasks are consumers: they store a stable workspace-relative reference
  `files/ref/<fileId>.<ext>` and resolve it through the Files module.
- contract: `src/shared/files.ts` (schema 2, Windows name rules, manifest
  sanitizer, tree / search, reference paths, MIME, storage tier, LFS pointers)
- main store: `src/main/tools/files-store.ts`
  - logical tree: `<workspace>/files/.ditto/files.json` (`schemaVersion: 2`,
    16 MB cap); folders use stable ids + `parentId`, files carry `fileId`,
    `folderId`, name / ext / mime / size / sha256 / tier, `uploadedAt` (Unix
    seconds) and timestamps
  - `uploadedAt` is persisted in the manifest so it travels with Git sync; a
    schema 1 document is migrated on load by deriving it from `createdAt`
  - content-addressed blobs: `files/blobs/<2 hex>/<sha256>` for `<= 5 MB` and
    `files/lfs/<2 hex>/<sha256>` for larger files. The manifest is the source of
    truth; blobs are immutable and extensionless
  - import streams the source into a temp file while hashing, then atomically
    renames it to the blob path; an existing blob is reused (dedupe). The
    manifest is written after the blob, so a crash leaves at most an orphan blob
  - delete first writes a trash snapshot (30 days, 200 entries); blobs are
    collected only after a permanent delete, with a 24 hour grace period.
    Trash entries keep the deletion-time `parentId` so restore returns a file /
    folder to its original location when it still exists
  - limits: 2 GB per file, 50 GB per workspace, 50,000 entries, depth 32
  - `refs(fileId)` scans `notes/**/*.md` and `modules/*.json` on demand for
    `files/ref/<id>` references; no cross-module index is persisted
- typed bridge: `window.ditto.files` via `src/shared/ipc.ts` /
  `src/preload/index.ts`; `src/main/index.ts` validates every argument and
  registers the handlers. `pathForFile(File)` uses Electron `webUtils` and
  `importPaths(paths, folderId)` imports OS-dropped files; both are main-process
  validated, and drag-drop never hands an unvalidated path to the renderer.
- rendering protocol: `ditto-file://asset/<fileId>` is registered as a
  privileged scheme. The main process parses the id, resolves the current
  workspace manifest, validates the blob path and streams the file with the
  manifest MIME. It advertises `Accept-Ranges: bytes` and answers a valid
  `Range` header with `206 Partial Content` + `Content-Range`, which lets
  Notes' native video element stream and seek. The protocol URL is never stored
  in user data; Markdown / Task data keeps the workspace-relative path
- thumbnails: image / video / PDF files get a derived preview in
  `<userData>/files-thumbnails/<workspaceId>/<fileId>/<hash>.png`, capped at
  320px on the long edge. It is machine-local and never part of the workspace,
  `.ditto`, Folder cloud or Git. `FilesStore.scanThumbnails()` is serialized and
  runs after import, page reload, workspace switch, Folder cloud pull and Git
  sync; it reuses existing previews, generates missing ones, writes a
  `<hash>.failed` marker when the OS thumbnail provider has nothing, removes
  stale hashes, and drops cache directories for permanently deleted files.
  `permanent delete` and `empty trash` remove the corresponding cache entries.
  The manifest/tree never stores thumbnail bytes; `FilesEntry.thumbnail` is a
  derived availability flag used by the page to avoid 404 image requests.
  `ditto-thumb://asset/<fileId>?v=<hash>` serves the cache; images use
  `nativeImage` directly, videos / PDFs use the Windows/macOS shell thumbnail
  provider, and unsupported files fall back to their type icon. When a preview
  is missing, `ditto-thumb` returns a transparent PNG (200) so optimistic file
  cards do not trigger broken-image / 404 noise; the Files page and FilePicker
  still use the derived flag and normally do not request it.
- page: `src/renderer/src/views/files/FilesView.vue` is the shared five-theme
  page. It has a folder rail (`ALL FILES` + nested folders), a grid / list main
  area with 96px preview tiles, a details panel with a preview block, breadcrumbs,
  debounced search, trash modal, prompt / confirm modals, upload / new folder /
  rename / move / open / save-as / reveal / copy-link / reference-scan actions,
  and `F2` / `Delete` / `Esc` keyboard handling. OS drops upload to the target
  folder; internal drag uses `application/x-ditto-files` and moves the node to a
  rail folder, folder card, or back to root. `files.css` owns the semantic-token
  base; Hangar, Retro-Futurism and Techwear add their Files sections in the
  existing `*-ui.css` files. The renderer state is
  `features/files/{store,model,repository}.ts`; the page is loaded on demand
  through `features/index.ts`
- open behavior: double-click and the details `OPEN` action both go through
  `features/files/store.ts#openEntry`. Image / video / audio entries call the
  tool-layer `openMediaViewer` instead of materializing a temporary file; folders
  navigate; every other type keeps `window.ditto.files.open` (system
  application). The details button shows `Maximize2` for media and `ExternalLink`
  for the rest; the viewer keeps an explicit `OPEN EXTERNALLY` action
- FilePicker: `components/FilePicker.vue` is a low-coupling shared modal that
  reads through `window.ditto.files` only. `features/files/picker.ts` owns the
  pure filter / ranking:
  - filters: title search, type (`all` / images / videos / PDF / documents /
    sheets / archives / audio / code / other)
  - ranking: title match quality first (exact > prefix > contains; title weight
    above type), then `uploadedAt` descending, then name
  - list: thumbnail + name + type + upload date; `mode="image"` locks the type
    to images, removes the type control and switches to a larger image grid
  - image keyboard flow: the search input starts focused; ArrowDown selects the
    current / first image and focuses its grid button; ArrowLeft / ArrowRight
    move the selection, ArrowUp / ArrowDown move by grid row, ArrowUp on the top
    row returns focus to the search input, and Enter confirms the focused image.
    While the search input is focused, Left / Right keep their native caret
    behavior
  - `styles/file-picker.css` provides the base modal; Hangar / Retro-Futurism /
    Techwear add their FilePicker overrides in the existing `*-ui.css` files
  - first consumer: Notes `INSERT FILE` opens file mode and inserts a
    `files/ref/<fileId>.<ext>` link; Notes allows that path in the link mark.
    Clicking the card opens image / video / audio in the tool-layer media viewer
    and keeps `window.ditto.files.open` for other types. Image mode is
    wired to the Notes `IMAGE` toolbar button; video mode locks VIDEOS.
- status: page, thumbnails, drag-drop, FilePicker, Notes multimedia integration,
  tool-layer media viewer, data layer, IPC and the rendering protocols are
  implemented and tested (`tests/files.test.ts`, `tests/files-ui.test.ts`,
  `tests/files-picker.test.ts`). Folder cloud uses an incremental directory
  snapshot, Git cloud uses normal blobs / LFS for `files/`, and `.ditto` ZIP v2
  includes Files manifest / blobs / lfs with SHA-256 validation. Tasks picker and
  cloud quota UI remain open.

Module data bundle:

```json
{
  "format": "ditto.module",
  "formatVersion": 1,
  "appId": "dev.ditto.desktop",
  "appVersion": "0.1.0",
  "exportedAt": "...",
  "workspaceName": "Client Work",
  "module": { "id": "todos", "schemaVersion": 25, "updatedAt": "...", "data": {} }
}
```

- exported from Settings → `MODULE DATA`; file extension `.ditto-module`
- import validates the file and migrates the module to the current schema
- import asks `Merge` or `Replace`:
  - merge keeps current data and appends the incoming task tree, assigning new
    ids and remapping incoming parentId references; custom tag templates are
    imported with fresh template/item ids, project bindings follow them, and
    imported task `tagIds` are remapped (built-in ids stay stable); imported `dependsOn` ids follow the
    same node id table and are re-validated after merge
  - replace overwrites that module in the current workspace
- both modes create a versioned backup of the previous module first
- after import, the registered renderer module reload hook runs (`todos` reloads
  the TODO store)
- `BACKUPS` in Settings lists current-workspace backup documents; restore
  validates the envelope, backs up the current module again, then writes the
  selected backup
- restore and module import use native confirmation dialogs
- module IPC is exposed as `window.ditto.moduleData`

Cloud sync:

- `CloudSyncAdapter` is implemented by the current workspace manager
- the implemented adapter is a **folder adapter**, so a OneDrive/Dropbox synced
  folder works without a vendor SDK
- sync config lives in `<userData>/workspaces/sync.json`; the current cloud
  snapshot is a directory `ditto-workspace-<workspace-id>/` in the linked
  folder, with `snapshot.json`, `workspace.json`, `modules/`, `notes/` and
  `files/` (`files/.ditto/files.json` + immutable `blobs/` / `lfs/` content).
  Legacy single-file `ditto-workspace-<id>.ditto` snapshots remain readable and
  are removed on the next push.
- modes are manual Push / Pull; no background daemon
- status is derived from local manifest timestamp, remote `snapshot.json`
  `workspace.updatedAt` and the last common sync baseline:
  - `local-only`, `clean`, `local-ahead`, `remote-ahead`, `conflict`, `error`
- Push updates the directory incrementally: modules / notes are copied only
  when content changes, Files blobs are skipped when the existing path already
  has the same size, and `snapshot.json` is written last as the commit marker.
  Stale modules / notes are removed from the snapshot; Files blobs are retained
  because they are immutable and may still be referenced by trash / backups.
- Pull applies the snapshot directory after native confirmation: modules /
  notes are replaced, Files content is copied additively, and
  `workspace.json.modules` / `updatedAt` are rewritten locally. The previous
  modules / notes and Files manifest are copied to
  `backups/sync-<timestamp>/`; a failure restores them.
- Pull returns module ids and reloads registered modules, Notes and the Files
  page. `beforeSnapshot` flushes TODO / Notes / Files and refuses an unresolved
  Notes conflict
- a hosted provider (WebDAV/S3/custom API) can implement `CloudSyncAdapter`
  without changing the UI or module contracts

Git cloud workspaces (Stage 9):

- model: the user folder is always the working copy. The Git metadata directory
  is `<userData>/workspaces/git/<sha256(workspaceId).slice(0,32)>`; no `.git` or
  `.gitignore` is created inside the workspace. `registry.json` entry `mode` is
  `local` or `cloud`, and `WorkspaceSummary.mode` carries it to the renderer
- `WorkspaceRepository.openFolder(rootPath, mode?)` lets the cloud adopt flow
  register a checked-out folder directly as `cloud`; ordinary open/import calls
  stay `local`
- binding config: `<userData>/workspaces/git.json`, schema 2. One entry per
  workspace: provider id, auth option id, auth scope, repo URL / key, branch,
  username (HTTPS only), SSH key source / public key / fingerprint, auto-sync,
  interval, last sync / commit, last error. HTTPS tokens and generated SSH
  private keys are encrypted with `safeStorage`; generated keys live in
  `<userData>/workspaces/git/keys/`, imported keys are referenced by path and
  never copied. Secrets are only decrypted in the main process for a Git command
- auth layering:
  - `src/shared/git-providers.ts`: static Provider + AuthOption metadata
    (GitHub / Gitee, HTTPS token / SSH key, repository / account scope,
    availability and instructions). This is the single source for the UI method
    cards and the manager's option validation.
  - `tools/git-sync/auth.ts`: `https-token` and `ssh-key` strategies. It validates
    the option input, stores/reads the secret, prepares a `GitAuth`, creates a
    short-lived private-key file for generated keys and cleans it up. Deploy Key
    and Account SSH Key share the SSH strategy; only their scope/instructions
    differ.
  - `git-engine.ts`: transport only. HTTPS uses the credential helper; SSH uses
    `GIT_SSH_COMMAND`, a private known_hosts file, `BatchMode=yes`,
    `IdentitiesOnly=yes` and `StrictHostKeyChecking=yes`. The engine contains no
    provider-specific branches.
  - provider resolution: URL → transport + provider + repo; the manager resolves
    the selected option, verifies it is available for the provider and its
    transport matches the URL, then calls the strategy.
  - the UI consumes the same metadata: method cards show repository/account
    scope and unavailable reasons. The app cannot verify that a PAT is
    fine-grained or that an SSH public key was added as a deploy key instead of
    an account key; the UI must say so rather than claim enforcement.
  - Gitee deploy keys are read-only and are marked unavailable for synchronized
    push; GitHub deploy keys can be write-enabled per repository.
- network proxy: a machine-local optional proxy in
  `<userData>/workspaces/git-proxy.json`, applied to every Git operation.
  `shared/git-proxy.ts` validates `http` / `https` / `socks5` / `socks5h` URLs
  without userinfo. HTTPS adds `http.proxy` / `https.proxy` to Git commands.
  SSH resolves Git for Windows `connect.exe` and adds a `ProxyCommand`; the
  actual ssh process is still the only SSH executor. Host-key probing with a
  proxy cannot use `ssh-keyscan` (it has no ProxyCommand), so the app runs a
  one-shot `ssh` probe with a temporary known_hosts + `accept-new`, reads the
  host key, shows its SHA256 fingerprint and only then writes the real
  known_hosts. Proxy settings are not workspace data and are not exported.
- temporary SSH key handling: a generated private key is decrypted only for a
  Git operation, written to a short-lived file, and preflighted with
  `ssh-keygen -y` before Git sees it. On Windows the file ACL is restricted with
  `icacls /inheritance:r /grant:r <current-user>:F`; `mode 0600` alone does not
  produce the ACL OpenSSH requires and results in `UNPROTECTED PRIVATE KEY FILE`.
  The temp file is removed in a `finally` block after the Git command.
- contracts and modules:
  - `src/shared/git-sync.ts`: URL / branch / username / token / interval and
    binding sanitizers, status and result types, IPC bridge types
  - `src/shared/git-providers.ts`: provider / auth-option metadata
  - `src/shared/git-proxy.ts`: proxy URL parsing / validation
  - `tools/git-sync/auth.ts`: credential strategies, generated/imported SSH keys
  - `tools/git-sync/key-store.ts`: safeStorage-encrypted generated SSH keys
  - `tools/git-sync/proxy-store.ts`: machine-local proxy setting
  - `tools/git-sync/ssh-tools.ts`: ssh / ssh-keygen / ssh-keyscan discovery,
    connect.exe proxy command and proxy-aware host-key probe
  - `tools/git-sync/host-key.ts`: known_hosts and first-use fingerprint checks
  - `tools/git-sync/git-engine.ts`: Git CLI wrapper. It uses a temp-file
    stdout/stderr runner instead of pipes, resolves the Git executable, passes
    HTTPS credentials through `DITTO_GIT_USERNAME` / `DITTO_GIT_TOKEN` and an
    inline credential helper, and never puts secrets on the command line
  - `tools/git-sync/manager.ts`: setup flows and the sync state machine; pure
    Node, no Electron
  - `tools/git-sync/remote.ts`: preflight validation of the fetched remote tree
  - `tools/git-sync/backup.ts`, `journal.ts`, `paths.ts`: pre-pull snapshots,
    crash journal and hashed app-managed paths
  - `tools/git-sync/config-store.ts`: atomic read/write of `git.json` plus the
    injected token cipher
  - `tools/git-sync/service.ts`: Electron scheduler / webContents tick bridge
  - `stores/gitSync.ts`: renderer runtime; flush, call `sync`, reload modules,
    refresh workspace state, emit Notices; it serialises user actions and syncs
  - `components/GitSyncModal.vue` / `GitSyncPanel.vue`: provider-driven auth
    cards, HTTPS / SSH forms, generated-key public-key display, host-key
    confirmation and method status
- setup flows:
  - **publish**: local workspace + empty remote. `git ls-remote` must return no
    refs; the local files are staged and committed as a baseline, pushed to the
    selected branch, then the registry mode and binding are written. On failure
    the app-managed Git directory is removed and the workspace stays local
  - **adopt**: existing remote + empty local folder. The remote default branch
    is detected, fetched into a temp git dir, validated, checked out into a
    staging dir, copied into the empty folder, registered as a cloud workspace
    and bound. A failure removes only the files Ditto created
  - **reconnect**: a local workspace (including one whose binding was lost) plus
    the same repository. The remote tree must validate and its workspace id must
    match; local data is backed up before a cloud-wins reset
  - **disconnect**: the registry mode becomes `local`, the binding and app-managed
    Git directory are removed. The workspace folder and remote repository are kept
- data scope: `workspace.json`, `modules/*.json`, the native `notes/` tree and
  `files/` (Files manifest + content-addressed `blobs/` / `lfs/`).
  Excluded: `todo-brief.json` (regenerable Worker output), `backups/`, `*.bak`,
  `*.tmp`, `files/tmp/`, including `notes/**/*.tmp`. A pull deletes the local
  `todo-brief.json` so it regenerates from the new data; `notes/` follows
  cloud-wins like modules. Files blobs are immutable and additive on pull, so a
  local-only blob is not removed by `git clean`.
- Git LFS: Files objects larger than 5 MB live in `files/lfs/<2>/<sha256>` and
  are staged through the LFS clean filter. `GitEngine.ensureLfs()` probes
  `git lfs version` (`GIT_LFS_MISSING` when unavailable);
  `installLfs()` writes `$GIT_DIR/info/attributes`
  (`files/lfs/** filter=lfs diff=lfs merge=lfs -text`) and the standard
  `filter.lfs.*` config. `lfsPushAll()` uploads all local LFS objects before the
  Git ref push; `lfsFetch()` downloads objects for the selected branch before a
  pull / adopt / reconnect. LFS is only required when the local or remote tree
  actually contains LFS pointers.
- remote preflight (`validateRemoteWorkspace`):
  - refs / tree: only regular `100644` blobs at `workspace.json`,
    `modules/<valid-key>.json`, `notes/**/*.md` / `.markdown` or
    `notes/.ditto/notes.json`, `files/.ditto/files.json`,
    `files/blobs/<2>/<sha256>` or `files/lfs/<2>/<sha256>`; symlinks,
    submodules, executables, unknown root files, hidden non-metadata Notes
    paths, `todo-brief`, duplicate case-insensitive paths and oversized files
    are rejected
  - manifest: schema ≤ `WORKSPACE_MANIFEST_SCHEMA_VERSION`, valid id and
    timestamps, module table present; the id must match the bound workspace
  - modules: valid document envelopes; the renderer supplies its current schema
    versions, so a module from a newer Ditto is rejected with `SCHEMA_TOO_NEW`
  - Notes: paths pass `normalizeNotesPath`, files use Markdown extensions, icon
    metadata has schema 1, valid paths / icon ids; limits are 5000 Notes files,
    5 MB per file and 60 MB total
  - Files: schema 1/2 manifest sanitizes without dropping entries; every active
    / trash record has a valid hash, size, tier and folder; blob paths match
    the manifest hash and size (≤5 MB), LFS paths are ≤1 KB pointers whose
    `oid sha256` / `size` match the manifest and are >5 MB; orphan / unknown
    blobs are rejected. Limits: 50k entries, 50 GB workspace, 2 GB normal blobs
  - nothing is applied until the whole tree validates
- sync state machine (`GitSyncManager.sync`):
  - compare the fetched remote ref (`R`) with the local `HEAD` (`L`), and check
    whether the synced paths are dirty
  - `R == L` and clean → none; dirty → commit + push (LFS push first when the
    local tree has LFS objects)
  - `R` is an ancestor of `L` → local ahead; commit any dirty files and push
  - `L` is an ancestor of `R` and clean → preflight, journal, hard reset to `R`,
    clean untracked module / Notes files, reload; notes are backed up first and
    LFS objects are fetched before the reset
  - `L` is an ancestor of `R` but dirty, or histories diverge → **cloud wins**:
    preflight, snapshot to `backups/sync-<stamp>/` (modules + notes + Files
    manifest, plus restore entries in `backups/`), journal, hard reset, clean,
    reload. Local changes are not pushed in this case
  - push rejected because the remote moved → fetch again and handle the new
    remote as a cloud-wins pull
  - an empty or missing remote branch is an error; the app never silently
    re-publishes a baseline
  - a successful check / push / pull updates `lastSyncedAt` and clears the
    persisted error
- crash consistency: before a destructive reset the journal stores workspace id,
  root, remote oid, branch and backup dir. Startup and every sync first finish
  an interrupted journal: reset to the local remote object when available,
  otherwise restore the sync backup and drop the broken git dir. Journals are
  removed only after the worktree and manifest are consistent
- renderer / main split: the main scheduler only sends `git-sync:tick`. The
  renderer flushes the TODO and health stores, calls the main sync, then reloads
  TODO + brief when a pull happened. Workspace switches wait for an active sync;
  the main manager is single-flight and verifies the workspace id
- scheduler triggers: startup, switching to a cloud workspace, window focus,
  system resume, manual `SYNC NOW`, and the configured interval (default 5,
  range 1–60 minutes). Only the current workspace syncs; a non-current cloud
  workspace syncs when it is selected. Failures back off from the interval up to
  15 minutes
- security: HTTPS and SSH URLs are allowed for GitHub / Gitee only; userinfo,
  HTTP, custom ports, non-`git` SSH users and self-hosted hosts are rejected.
  The URL is normalised and the same repo key cannot be bound to two workspaces.
  HTTPS tokens and generated SSH private keys never reach the renderer, logs, the
  workspace or a `.ditto` export; imported SSH keys are referenced by path and
  not copied. Only the main process spawns Git / OpenSSH; the renderer can only
  call the typed `window.ditto.gitSync` bridge
- HTTPS auth: GitHub requires the GitHub account username + a personal access
  token (PAT); `x-access-token` is documented for GitHub App installation tokens,
  not PATs. Gitee uses `oauth2` / the Gitee username + a private token. Account
  passwords and 6-digit 2FA codes are never valid Git credentials. A blank or
  invalid GitHub username is rejected before any Git command, so the UI cannot
  silently fall back to `x-access-token` for a PAT.
- SSH auth: GitHub deploy key (repository scope, write-enabled by the user) and
  account key (account scope) are separate auth options sharing one SSH
  strategy. Gitee account keys are writable; Gitee deploy keys are read-only and
  rejected for synchronized workspaces. Generated Ed25519 keys have no
  passphrase, are encrypted with `safeStorage`, are written to a temporary
  0600 file only for a Git operation and removed afterwards. Imported keys can
  be passphrase-protected only when already loaded in the OpenSSH agent. The
  first SSH connection requires an explicitly confirmed SHA256 host-key
  fingerprint; the dedicated `known_hosts` file is then enforced with
  `StrictHostKeyChecking=yes`. A changed host key blocks the operation instead
  of being silently accepted.
- network proxy security: the optional proxy URL is stored machine-locally, not
  in a workspace or export. It must be an unauthenticated URL (no userinfo), so
  the app does not persist a proxy password. SSH always runs through the main
  process; `connect.exe` is resolved from the installed Git for Windows. The
  proxy-aware host-key probe still requires the normal explicit fingerprint
  confirmation; it does not switch the real known_hosts to `accept-new`.
- folder cloud sync is mutually exclusive: connecting Git requires the folder
  adapter to be unlinked, and the Folder panel is hidden for a cloud workspace
- config / token storage is machine-local and is not part of a Workspace or a
  `.ditto` export; forgetting a cloud workspace removes its binding and git dir
  but never deletes the remote repository
- limitations: system Git CLI is required for HTTPS and system Git /
  OpenSSH for SSH; no self-hosted providers, remote deletion, task-level JSON
  merge or background sync of non-current workspaces. SSH proxying needs Git for
  Windows `connect.exe`; authenticated proxy URLs are not supported. Gitee deploy
  public keys are read-only, so Gitee SSH push remains account-scoped. The
  conflict policy is whole-workspace cloud-wins, not a git merge commit.

Windows identity:

- `appId`: `dev.ditto.desktop`
- `productName` / app name: `Ditto`
- package `build` config mirrors the same identity
- packaged userData stays under the Ditto application data directory

## Theme contract

`src/renderer/src/themes/experiences.ts` exports:

```ts
interface ThemeExperience {
  dashboard: Component
  homeLabel: string
  library?: Component
  settings?: Component
  moduleShell?: Component
}
```

Hosts use `themePage(themeId, page)`. There are no host-level `if (themeId ===
'scifi')` branches. A page with no override falls back to the shared Business
implementation.

The per-theme material rules, the surface coverage matrix and the mandatory new
surface checklist live in `docs/THEME-DESIGN.md`. Any UI change must read it and
run the five-theme gate (`npm run qa:themes`); token correctness alone does not
mean a Hangar / Retro-Futurism / Techwear surface is finished.

### Settings center

Settings is now a persistent-left-navigation configuration center, not one dense
page. `/settings` renders the default Appearance section; `/settings/:section?`
accepts `appearance`, `data` and `system`, with any unknown value falling back to
Appearance. There is no separate overview page: the left navigation is the
configuration list.

- registry: `views/settings/sections.ts` owns the three sections plus tool
  shortcuts (Worker Hub, AI Console, Icon Pool, Module Library). The hub, nav,
  section outlet and docs derive from this registry; adding a configuration
  domain is one entry.
- shells: `SettingsView.vue` is the shared Business/Hangar/Retro-Futurism/Techwear
  shell; `SciFiSettings.vue` keeps the Sci-Fi HUD header/footer but renders the
  same `SettingsNav` + `SettingsSectionOutlet`. `themePage(themeId, 'settings')`
  remains the host contract, so no host-level theme branches are added.
- readability: `styles/settings.css` defines the Settings type scale — functional
  labels at least 10px, body 13–14px, controls 34–36px, panel headings 18–24px,
  page titles 28–42px. The theme still provides fonts, materials and accent
  colour; configuration text is not allowed to fall back to the 6–8px HUD
  micro-labels. 1440×920 and 1120×720 are both supported; the nav narrows at
  1180 and the section grids collapse before any font-size reduction.
- Appearance: theme cards, Dark/Light and Techwear backdrop. The semantic token
  specimen, font sample and theme QA information live under System → Developer.
- Data & Storage: all workspaces are visible with LOCAL/CLOUD badges. Selecting
  a workspace switches the active workspace (flush, switch, reload); the right
  detail then manages that workspace: Git cloud publish / reconnect / sync now /
  token / disconnect, Folder Sync (local only), module backups and restore,
  workspace / module data export/import, and FORGET. This deliberately reuses
  the current-workspace tool APIs; non-current cloud binding without activation
  is not a v1 feature.
- System & About: runtime, shortcuts, three-layer architecture, About and
  Developer theme tokens.
- the old narrow `WorkspaceDataPanel` is removed; data configuration is
  consolidated in `DataSettings.vue`. The workspace switcher keeps quick
  switching and export/import shortcuts, but the Settings center is the complete
  configuration entry.
- Command Palette entries are intentionally unchanged; the Settings entry still
  opens `/settings` (Appearance), and tool shortcuts remain a second entry point.
- The QA capture now covers `settings-appearance`, `settings-data`,
  `settings-data-proxy`, `settings-data-lower`, `settings-system`,
  `settings-system-lower`, `git-sync-modal`, `git-sync-modal-ssh` and
  `git-sync-modal-ssh-key`, plus the Files `files-library`, `files-details`,
  `files-media-viewer`, `files-search` and `files-trash` surfaces; the theme
  gate covers 25 surfaces per theme.

Adding a theme now means:

1. Register `available` metadata, modes and a generation in `src/shared/theme.ts`
   (`ThemeGeneration` is currently `1 | 2 | 3 | 4 | 5`).
2. Add token CSS and import it in `main.ts`; add an optional `<id>-ui.css` for a
   themed Tasks workflow.
3. Add a `ThemeExperience`; provide a dashboard and optionally page overrides.
4. Add visual preview styles if the theme switcher needs a custom thumbnail.
5. For a single-mode theme, keep the switcher/settings/status-bar copy honest
   (`LIGHT ONLY` / `DARK ONLY`) and let `sanitizeSettings` resolve the mode.
6. Add the main-process window background and the QA capture allow-list.
   If the theme owns a backdrop, route it through the shared wallpaper store and
   the root CSS custom property rather than reading filesystem paths in the
   renderer.

### Hangar (experimental)

- `src/shared/theme.ts` exposes `hangar` behind `HANGAR_THEME_ENABLED`. Setting
  the flag to `false` removes it from `AVAILABLE_THEMES`; a stored Hangar
  selection is then sanitized back to Business. Full removal also deletes
  `themes/hangar.css`, `themes/hangar-ui.css`, `themes/hangar-pages.css`,
  `HangarDashboard.vue`, `HangarPlate.vue`, `HangarSchematic.vue` and the
  registration lines in `main.ts`, `experiences.ts` and `features/index.ts`.
- Modes are `['light']`. The switcher disables the dark card with a lock and
  reports `LIGHT ONLY`; `AppStatusBar` does the same instead of pretending the
  theme is dark-only.
- `themes/hangar.css` owns the semantic token block and base shared-surface
  overrides. `themes/hangar-ui.css` extends the material language to HeaderBar
  buttons/popovers, the full Business Tasks workflow (EDIT / KANBAN / STATS /
  GANTT / CALENDAR / LOOP / FLOW), project rail, detail panels, every Task / Project /
  Tag / Collection / Trash modal, the Command Palette, WorkerHub, Worker config,
  AI Console and Notice boxes. Form inputs, selects, textareas, segmented
  controls and secondary buttons are borderless white controls with 6px radii
  and `--hg-shadow-control`; keyboard focus uses a 3px soft-blue ring and
  scrollbars are light. It is not a third Tasks implementation; workflow and
  state stay in the shared views.
- `themes/hangar-pages.css` moves the shared Module Library and Settings pages
  onto the same material language: black page-stat chips, black module-card
  headers and icon blocks, white 6px plates with soft shadows, black Settings
  panel headers, black token specimen / About card, responsive theme slots and
  Hangar-styled Workspace Data / Cloud Sync controls. Panels, cards, inputs and
  buttons in this scope are also borderless; structure is carried by black title
  bars, hairline separators and shadows. It keeps the shared DOM and state; no
  Library / Settings page component is forked.
- The vivid accent is a single variable layer:
  `--hg-accent: #0066ec`, `--hg-accent-hover`, `--hg-accent-soft` and
  `--hg-accent-soft-strong`. The semantic `--accent`, `--accent-fill`,
  `--accent-soft` and `--accent-focus` map to it, so controls inherit the
  accent without hardcoding blue. It is reserved for selection, focus rings,
  primary actions, active filters/modes and key data. Selected task/group rows
  use a light accent tint + 3px accent left bar + normal dark text; a black
  selected row was rejected because nested labels, notes and badges stayed
  low-contrast.
- The alert signal is a separate, local variable layer:
  `--hg-alert: #b13c45` plus `--hg-alert-hover`, `--hg-alert-soft`,
  `--hg-alert-soft-strong` and `--hg-alert-ink`. It is reserved for abnormal
  states and must not be mapped into `--danger` (Hangar maps danger to ink so
  destructive controls stay structural). The KANBAN `OVERDUE` column is the
  first and currently only consumer: `hangar-ui.css` swaps its black title bar
  for the alert red while the column well stays white like the other five, so
  the red signal is limited to the bar. Blue stays the single general accent;
  red is not a second theme colour.
- `views/dashboards/HangarDashboard.vue` is the bespoke experience: bay rail,
  spec sheet, real TODO focus/stat data, module telemetry and a `SORTIE` action.
  `components/HangarSchematic.vue` is a low-contrast technical field built only
  from circles, an empty dimension frame, rings, ticks, barcode, dot matrix,
  diagonal hatching and orthogonal leader lines. It has no object, no central
  module stack, no data and is `aria-hidden`. Random multi-sided plates and the
  earlier eye-catching stack were explicitly removed in review.
- The Dashboard has a CSS-only entry sequence: backdrop fades, Header drops in,
  rail enters from the left, Stage enters from below with a slight scale, then
  spec bar / content / stage footer / stats / focus / signal / menu rows follow
  with staggered delays. It uses `transform` and `opacity` only, leaves the final
  layout unchanged and is disabled by `prefers-reduced-motion`.
- The same quiet-detail language appears outside the schematic: the Dashboard
  has small barcode strips, dot matrices, 45° hatch blocks, chevrons, segmented
  bars, QR-like blocks, crosshair ticks and a vertical ruler in the stage, focus
  card, signal card and stat cards. They sit below content in the stacking order
  and are kept small or low-opacity so they never compete with the data.
- Dashboard also has a heavy-mass layer: `--hg-gray-85: #d9d9d9` flat backdrop
  blocks behind the rail / focus columns, two outer flat panels and coarse 45°
  arrays at the outer edges. The arrays use 11/22px stripe spacing and appear as
  gray-on-white, black-on-gray and white-on-black. The stage-level black/white
  square was removed; the bold stripe band now sits at the bottom of the left
  Project rail, widened with a short inset on both sides. It uses a 50% gray
  ground (`#808080`) with white stripes. The large gray stage surface and the
  focus flat pad were also removed.
- Stripe arrays are flat: one ink colour and the panel colour it sits on. A
  black/white strip that happened to sit under a panel's ambient shadow was
  removed because the shadow introduced a third gray. The left edge band is
  kept away from the rail shadow; the rail stripe band sits inside the rail
  padding; no external stripe is placed in a panel's shadow path.
- The same language is extended into Tasks: a white stripe block on the black
  Project header, a flat gray side pad with a black stripe square (hidden below
  760px height), and 5px white stripe bands inside the black Kanban column,
  Stats board and Calendar detail headers. All are flat, one ink + panel colour,
  and sit inside existing surfaces rather than changing layout.
- Dot matrices are anchored, never free-floating: they live at a panel top
  (stage top line, focus and signal tops) or are partially covered by content.
  Background-level dot matrices and the rail graph were removed for this reason.
  The stage top also carries a measurement line, tick group and compact barcode;
  the three white stats carry dot / hatch / barcode details respectively.
- `components/HangarPlate.vue` owns the panel silhouette. It measures its own
  box with `ResizeObserver`, builds a clockwise SVG path, and renders it behind
  the slot content. The four corners use 45° chamfers; each edge can additionally
  carry an inward trapezoid notch or an outward trapezoid, both with 120° side
  walls. Vertical rectangular tabs were explicitly removed in review. Events are
  positioned and sized in fixed pixels, then clamped so they cannot overlap
  corners or each other. Every vertex uses a true 6px fillet radius; a large
  rounded corner flowing into a sharp diagonal was also rejected.
- A 1px stroke follows the same path, and an SVG filter combines a tight contact
  shadow with a wide ambient shadow. This is the reason `border-image` was not
  used: nine-slice geometry does not adapt cleanly to responsive panels, while
  the generated path follows the real measured box. It also beats `clip-path`,
  which would clip shadows away and prevent a stroke along the chamfer.
- The SVG is deliberately expanded by 84px on each side inside the component so
  the filter region and soft shadow are not clipped by the SVG viewport; the
  visible path remains aligned to the plate's real box.
- The Dashboard is composed as layers: background field, white armor plates,
  floating black specification/action bars, and detached stat/signal modules.
  The spec bar overlaps the stage's top edge, but the stage footer now sits
  inside the stage and the four stat chips form a strict equal-width,
  equal-height row below it. The stage uses a 45px/58px content inset so the
  floating bars never cover copy.
- Tasks still uses its previous hard-edge treatment; it currently inherits only
  the two-tone tokens. Migrating it to soft shadows and generated plate
  silhouettes is the next pass. Containers with anchored menus must continue to
  avoid ancestor clipping.
- Chakra Petch is already an installed `@fontsource` package and is the closest
  available substitute for the reference's angular stencil display face;
  Michroma remains the technical label face.

### Retro-Futurism (light-only)

- `src/shared/theme.ts` registers `retro-futurism` with `modes: ['light']` and
  `generation: 4` (the switcher's `LATEST` group). A dark request is sanitized to
  light. There is no feature flag: removing the registry entry plus its files is
  the rollback.
- The palette is three values: paper `#e7dfcc` (`--rtf-paper`), ink `#111111`
  (`--rtf-ink`) and signal red `#d9341b` (`--rtf-red`). `retro-futurism.css`
  defines the semantic token block, the hard offset popover shadow, the rule
  grid body background, HeaderBar / StatusBar, theme popovers, Command Palette,
  Notice and the shared Tasks shell. Radius tokens are 0; there are no soft
  shadows and no gradients.
- `themes/retro-futurism-ui.css` restyles the shared Business Tasks workflow:
  solid ink section bars, paper content plates with 1px ink rules, square
  controls with red inset focus, selected rows as ink fill + red left bar,
  bracket-mono tags (suppressing tag data colours), red primary actions with a
  2px ink offset, paper FLOW canvas with red ports / milestone ink fill, and the
  full Modal / Global Search / Batch / Task Settings / LOOP / GANTT / CALENDAR
  surface set. It does not fork workflow or state.
- `themes/retro-futurism-pages.css` covers the shared Module Library, Settings,
  Workspace Data, Cloud Sync, Module Shell, WorkerHub, Worker cards and AI
  Console. Layout and state remain shared; only surfaces change.
- `views/dashboards/RetroFuturismDashboard.vue` is the bespoke Dashboard:
  - top spec bar with coordinates, local status and clock
  - stacked Anton hero (`BUILD THE NEXT SYSTEM.`) with a live readiness number
  - an original SVG technical field (crosshair, rings, hatch, dimension marks)
    instead of the reference's CRT device
  - a repeated `INTELLIGENCE/` typographic marquee (alternating solid / outline)
  - `SYSTEM SERVICES`: the six real modules as `01 / TASKS / SVC.01 / +` rows,
    each routing to its module
  - `TODAY BRIEF`: `DashboardTodoBriefWidget variant="retro-futurism"` as an
    engineering log with mono rows and a red index
  - a black statement band with a radar field and real open / done / due values
  - `PROJECT INDEX`: up to three real active Projects with completion data
  - a red CTA footer with `START A PROJECT` routing to Tasks EDIT
- Responsive guards: `@media (max-width: 1260px)` compresses type and grid;
  `@media (max-height: 780px)` hides PROJECT INDEX, radar, CTA list and long
  copy so the 1120×720 Dashboard stays single-screen. The 1440×920 layout keeps
  the full index.
- Anton is imported once in `renderer/src/main.ts` (`@fontsource/anton/400.css`);
  `--font-display` points at it, with Space Grotesk / system sans as fallback.
  Chinese headings fall back to the system CJK face because Anton has no CJK
  glyphs.
- The theme switcher preview, Settings mode canvas / slot swatch and SciFi
  Settings theme card all include static Retro-Futurism previews; the
  main-process window background is `#e7dfcc`.

### Techwear (dark-only)

- `src/shared/theme.ts` registers `techwear` with `modes: ['dark']` and
  `generation: 5` (the switcher's `LATEST` group). A light request is sanitized
  to dark. There is no feature flag: removing the registry entry plus its files
  is the rollback.
- Palette: near-black field `#050505` / ink strips `#0a0a0a`, flat glass
  `rgba(15,15,15,.58)` (Dashboard hero `.52`), text `#f5f5f2`. `--accent` is
  deliberately neutral `#d2d2cc`; ordinary data bars, links, checks, status
  dots and progress use white/grey. The chartreuse signal `#ccff00` exists only
  behind explicit `--tw-neon` rules: solid primary buttons, active indicator
  lines, the focus ring, EDIT / STATS completion heatmaps, Kanban high-priority
  tags, the selected Calendar date number, WorkerHub worker titles and the FLOW
  milestone top edge. It is not allowed on panel fills, ordinary borders,
  linework, backgrounds, progress meters or ordinary icons. A local `#ff7455`
  alert layer remains for overdue/error states. Shared structural plates use
  `corner-shape: bevel` with asymmetric `18px 2px 18px 2px` radii; Dashboard
  uses the SVG plate path.
- `themes/techwear.css` owns tokens, the backdrop body layers, HeaderBar /
  StatusBar, theme/workspace popovers, Command Palette, Notice and shared
  surfaces. `themes/techwear-ui.css` covers the shared Business Tasks workflow
  (EDIT / KANBAN / STATS / GANTT / CALENDAR / LOOP / FLOW, every modal, Global
  Search, Batch, Task Settings, dependencies and Undo). `themes/techwear-pages.css`
  covers Module Library, Settings, Workspace Data, Cloud Sync, Module Shell,
  WorkerHub, Worker config, AI Console and Icon Pool. No page or workflow is
  forked.
- Backdrop: `ThemeAtmosphere.vue` writes the shared wallpaper store's resolved
  image into the root `--tw-wallpaper` custom property only while Techwear is
  active. When the localStorage custom backdrop exists, it also adds the
  `tw-custom-backdrop` root class and `--tw-custom-backdrop`; `techwear.css`
  paints it full-opacity with no overlay and no grid, so every Techwear page
  sees the original image outside its plates. The Dashboard has its own
  `::before` for the same rule. The generated default is
  `renderer/src/assets/wallpapers/techwear-default.svg`; the machine-local
  wallpaper store can still supply `--tw-wallpaper`. A user-chosen backdrop is
  set in Settings → Appearance → Theme Slots → `TECHWEAR BACKDROP`:
  `stores/techwear-backdrop.ts` reads the file with `FileReader`, stores the
  data URL plus filename under `ditto:techwear:backdrop` in localStorage after
  downscaling to a max 1920px side and re-encoding as WebP/JPEG (three fallback
  attempts at 1920 / 1440 / 1280 down to quality 0.72); it applies the compressed
  URL as `--tw-custom-backdrop`. That preference is not part of
  a Workspace or `.ditto` export; `RESET` clears the key and returns to the
  default. `wallpaper.json` lives under `<userData>/` and remains the shared
  machine-local wallpaper path.
- Dashboard surfaces use `components/TechwearPanel.vue`. It measures itself with
  `ResizeObserver` and uses one of two hand-written SVG paths:
  - `detail="signature"`: the approved 1080×600 armored plate, scaled to the
    measured box. Left-top / right-bottom large chamfers, right-top / left-bottom
    3px micro fillets, a low wide top trapezoid tab, a long shallow right tab
    and a shallow bottom notch.
  - `detail="plain"`: the same left-top / right-bottom chamfer language without
    tabs/notch, used for smaller Dashboard plates and the module dock.

  The outer plate is a 1px translucent white stroke. A separate SVG path with a
  thick black stroke and `feDropShadow` casts the soft shadow, so the glass
  interior is not covered by a filled shadow plate. The glass body is flat
  `rgba(15,15,15,.52)` with `backdrop-filter: blur(18px)`; there is no gradient
  or green line inside the plate. Custom backdrops are painted with no overlay
  and no grid, so the area outside the plates is the original image.
- `views/dashboards/TechwearDashboard.vue` is the bespoke Dashboard: a neutral
  context bar and a compact left hero card (660×200 at 1440, `100% × 200` at
  1120) containing only the kicker, a single-line reduced title, one-line
  description, four inline telemetry values and the two actions on one shared
  row. The rest of the left grid cell is intentionally background, not plate.
  The right column is deliberately **not** wrapped in
  `TechwearPanel`: `Operator Log` and `Project Index` are bare white text over
  the background, with no glass plate, border or shadow. The six-module bay dock
  remains an armored plate. The only chartreuse element is the `ENTER TASKS`
  primary button; the overdue number remains red. The Dashboard is a single
  KANBAN entry path rather than a second editor.
- `DashboardTodoBriefWidget` adds `techwear` as a fifth variant: compact mono
  log rows, neutral indices, one-line reasons and a pinned footer; the shared
  `brief-flow` height measurement still decides how many complete rows fit.
  The old green index/status styles were replaced with neutral grey; its host
  on the Dashboard is now a bare text section, not a panel.
- Scope: all Techwear surfaces now share the neutral armour rules. HeaderBar /
  StatusBar, Settings, Module Library, Workspace Data, Cloud Sync, Module Shell,
  WorkerHub, Worker config, AI Console, Icon Pool and every TODO mode/modal use
  the same flat glass, `corner-shape: bevel` plates and neutral `--accent`.
  Green remains limited to explicit primary buttons, focus and active lines.
- Responsive: 1440×920 keeps the compact hero, bare text side column and module
  dock; 1120×720 compresses the hero type further, hides secondary coordinates
  and module Chinese names, and keeps the Dashboard single-screen. The theme gate adds a
  fifth Techwear pass.

### Ledger (removed)

Ledger was a dark-only, type-led theme. It was removed in favour of the next
theme generation; `ledger` is no longer a registered theme id, and its CSS,
Dashboard and Tasks overrides are no longer part of the repository. A stored
`ledger` selection falls back to Business through `sanitizeSettings`, and the
`tests/theme.test.ts` registry test pins that removal.

## Module registry

`src/shared/modules.ts` is the domain registry. It contains only IDs, names,
descriptions, tags and route helpers. It has no Vue, icons or demo numbers.

`src/renderer/src/data/modules.ts` merges domain definitions with presentation
metadata:

- icon
- display index
- demo metric / unit / metric label

Those demo metrics are still presentation fixtures. A real feature must source
its metrics from a feature store; they are not domain state.

A future module registration will be:

1. Add a `ModuleDefinition` to the shared domain registry.
2. Add presentation metadata for Library / Dashboards.
3. Add a feature store and route/view.
4. Register its theme-specific feature views in `features/index.ts`.

## Module feature views

`src/renderer/src/features/index.ts` maps a module + theme to a full page:

```ts
moduleFeaturePage(moduleId, themeId): Component | undefined
```

If a view exists, `ModuleView` renders it directly. Otherwise it falls back to
the theme's Module Shell or the shared placeholder. Tasks currently provides:

- business → `views/todo/TodoBusinessView.vue`
- scifi → `views/todo/TodoSciFiView.vue`
- hangar → the Business view again, restyled by `themes/hangar.css` +
  `themes/hangar-ui.css`; Module Library / Settings use
  `themes/hangar-pages.css` over the shared pages; no third
  copy of the task workflow exists
- retro-futurism → the Business view again, restyled by
  `themes/retro-futurism.css` + `themes/retro-futurism-ui.css`; Module Library /
  Settings / WorkerHub / AI Console use `retro-futurism-pages.css`
- techwear → the Business view again, restyled by
  `themes/techwear.css` + `themes/techwear-ui.css`; Library / Settings /
  WorkerHub / AI Console / Icon Pool use `techwear-pages.css`

All consume `useTodoView()`, which exposes the same shared store and actions.

Notes provides one shared page for every theme:

- business / scifi / hangar / retro-futurism / techwear → async
  `views/notes/NotesView.vue` (loaded on demand so Tiptap + CodeMirror stay out
  of the initial renderer chunk); `themes/hangar-ui.css`,
  `retro-futurism-ui.css` and `techwear-ui.css` only restyle it

Files provides one shared page for every theme:

- business / scifi / hangar / retro-futurism / techwear → async
  `views/files/FilesView.vue` (loaded on demand through `features/index.ts`).
  `views/files/files.css` owns the semantic-token surface; the three material
  themes add a Files section to `hangar-ui.css`, `retro-futurism-ui.css` and
  `techwear-ui.css`. State / pure model / bridge live in
  `features/files/{store,model,repository}.ts`; there is no per-theme fork.

## Feature: Tasks / TODO

Files:

- model and sanitizers: `renderer/src/features/todo/model.ts`
- dependency graph rules / validation: `renderer/src/features/todo/dependencies.ts`
- FLOW layout / edge paths: `renderer/src/features/todo/flow.ts`
- FLOW milestone timeline builder: `renderer/src/features/todo/flow-timeline.ts`
- FLOW per-Project session viewport: `renderer/src/features/todo/flow-session.ts`
- FLOW canvas / nodes: `views/todo/TodoFlowView.vue`, `TodoFlowNode.vue`, `TodoFlowNodeBody.vue`
- FLOW timeline / inspector: `views/todo/TodoFlowTimeline.vue`, `TodoFlowInspector.vue`
- repository: `renderer/src/features/todo/repository.ts`
- headless store: `renderer/src/features/todo/store.ts`
- view state: `renderer/src/features/todo/useTodoView.ts`
- active metrics: `renderer/src/features/todo/metrics.ts`
- browse mode: `renderer/src/features/todo/browse-mode.ts`
- stats builder / adapter: `stats.ts`, `useTodoStats.ts`
- Gantt builder / adapter: `gantt.ts`, `useTodoGantt.ts`
- Calendar builder / adapter: `calendar.ts`, `useTodoCalendar.ts`
- Focus / Kanban builders: `focus.ts`, `kanban.ts`; adapters: `useTodoFocus.ts`, `useTodoKanban.ts`
- completion history + project health: `health/model.ts`, `health/repository.ts`, `health/store.ts`
- health presentation: `TodoProjectHealthPanel.vue`, `TodoProjectHealthRanking.vue`
- recurring tasks: `loop.ts`, `views/todo/TodoLoopView.vue`, store actions `createLoop` /
  `updateLoop` / `deleteLoop` / `refreshTodoLoops`
- today brief: `brief/model.ts`, `brief/snapshot.ts`, `brief/fingerprint.ts`, `brief/prompt.ts`,
  `workers/runtime.ts`, `workers/definitions/todo-ai-helper.ts`
- today brief presentation: `DashboardTodoBriefWidget.vue`
- global search: `features/todo/search.ts`, `views/todo/TodoGlobalSearch.vue`
- batch selection / editing: `features/todo/batch.ts`, `views/todo/TodoBatchPanel.vue`
- pages: `renderer/src/views/todo/`
- shared project rail and editor: `TodoProjectRail.vue`, `TodoProjectModal.vue`
- project collection manager: `TodoCollectionModal.vue`
- shared filter menu: `TodoFilterSelect.vue`
- multi-select tag filter: `TodoTagFilter.vue`
- shared browse switch: `TodoModeSwitch.vue`
- shared themed controls: `TodoSelect.vue`, `TodoDatePicker.vue`
- recycle bin: `TodoTrashModal.vue`, `TodoUndoToast.vue`
- date focus: `TodoDateFocusBanner.vue`
- external links: `TodoLinkChip.vue`, `shared/links.ts`, `tools/external.ts`
- completed-task read-only card: `TodoCompletedTaskCard.vue`
- full task property editor: `TodoTaskSettingsModal.vue`
- stats presentation: `TodoStatsView.vue`, `TodoProjectActivityChart.vue`,
  `TodoProjectRanking.vue`
- Gantt presentation: `TodoGanttView.vue`
- Calendar presentation: `TodoCalendarView.vue`
- Kanban presentation: `TodoKanbanView.vue`
- Dashboard widget host: `views/dashboards/widgets/DashboardSummaryWidget.vue`
- shared heatmap: `components/CompletionHeatmap.vue`

Data model:

- outer unit: `TodoProject` with `id`, `title`, `description`, `collectionId`, `tagTemplateId`, `tagSingle`, `archivedAt`, `lastActivityAt`, timestamps
- `TodoCollection` is a flat, user-created Project label: `{ id, title }`; the document stores
  `collections` in display order and each Project has an optional `collectionId`
- Collection is a classification, not a container: it has no tasks, no nesting, no completion state
  and no independent archive state
- projects are user-owned: there is no built-in or protected project, and the stored array order is the rail order
- a workspace may legitimately have zero projects; nodes always require an existing project and are dropped otherwise
- `TodoTagTemplate` groups `TodoTag` items (`id`, `title`, `iconId`, `color`) and carries `singleTag`; built-in templates live in code, custom templates persist in the document
- the document carries `tagTemplates` (custom templates only) and `lastTagTemplateId`, the default for the next new project
- the document carries `trash`: a bounded list of soft-deleted subtree snapshots (added in schema 14)
- the document carries `loops`: recurring-task templates (added in schema 18); see below
- a `TodoTrashEntry` stores `id`, `projectId`, the `projectTitle` at deletion time, `kind`
  (`node` / `clear-completed`), `title`, the deleted subtree `rootId`, `deletedAt` and a flat
  `nodes` snapshot with the original ids and parent links
- conceptual hierarchy: `Project → TaskBase → Task | TaskGroup`; implemented as a discriminated union, not serialized classes
- every node: `id`, `projectId`, `type`, `title`, `notes`, `parentId`, `createdAt`, `updatedAt`
- `Task` adds `status`, `priority`, `tagIds`, `dueStartDate`, `dueDate`, `createdDate`,
  `completedDate`, `completedAt` and `loopTemplateId`
- `tagIds` references tag items from the workspace's templates; sanitize drops ids that are not defined
- tag ids are resolved at render time (title/icon/colour live in the template), so editing a template
  updates every task that carries one of its tags without a data migration
- `dueStartDate`, `dueDate`, `createdDate` and `completedDate` are calendar dates in `YYYY-MM-DD`; `completedAt` remains an ISO timestamp for activity metrics
- calendar dates are validated by round-tripping through `Date`, so impossible
  values such as `2026-02-31` are rejected and sanitize to `null` instead of
  silently rolling into the next month
- `createdDate` is assigned when the Task is created; completing writes `completedDate`, reopening clears both `completedDate` and `completedAt`
- `dueStartDate` is optional and edited manually; Gantt falls back to `createdDate` when absent
- `dueDate` is optional; Gantt falls back to `completedDate` when absent and excludes open tasks with neither end date
- `link` is an optional absolute http(s) URL; it is Task-only and renders as a host chip in the row
- `dependsOn` is a bounded list of same-project prerequisite Task ids (schema 21); TaskGroups never carry it
- `isMilestone` is a boolean Task flag (schema 22); TaskGroups never carry it. The flag has no completion
  semantics: the compact property panel renders a star `MILESTONE` badge only when it is true, and the
  full task settings modal toggles it. The star comes from the icon pool (`AppIcon id="star"`)
- `markCalendar` is a Task-only boolean (schema 25, default `false`). It has no completion or
  dependency semantics; `TASK SETTINGS` toggles it, and the Calendar uses `dueDate ?? dueStartDate`
  to show a tinted cell with up to three marked titles. TaskGroups never carry it
- `flowX` / `flowY` are optional FLOW canvas coordinates (schema 23). `null` means the view auto-lays
  the node out from dependency depth; dragging a node writes both values without touching `updatedAt`
  or project activity. TaskGroups never carry positions
- `fixed` is a Task-only FLOW lock (schema 24, default `false`). Fixed nodes can still be selected and
  edited, but `startNodeDrag` refuses to move them. The flag is only exposed in the FLOW inspector;
  it never changes completion, dependencies or Project health
- dependency presentation: `TodoDependencySummary.vue` (property-panel entry), `TodoDependencyModal.vue`
  (manager), `TodoDependencyPicker.vue` (shared checklist in the manager and NEW TASK modal)
- `TaskGroup` adds no task fields; it is a container and derives progress from leaf tasks
- nodes stay in one flat list; `parentId` points at a parent TaskGroup (or `null` for a project root)
- `TASK SETTINGS` exposes an editable `TASK GROUP` selector for Tasks; applying it calls `moveNode`
  so the group / project / cycle guards are reused. The selector is Task-only; TaskGroup rows do not
  open this editor and keep their structural expand / collapse behaviour
- the renderer builds `childrenByParent` and group progress maps from that list
- the current project scopes the visible roots, stats and task mutations

Batch selection and operations (schema-free):

- selection state lives in `useTodoView`: `selectedIds` (first id is the single
  editor's primary Task) plus an `selectionAnchorId`. Group rows stay
  single-selection and keep their expand / collapse click behaviour.
- click rules: plain click selects one Task; `Ctrl` / `Cmd` adds or removes;
  `Shift` selects the contiguous visible Task range between the anchor and the
  target, regardless of direction. The range includes DONE Tasks because they are
  still Tasks; the batch panel only appears with two or more selected Tasks.
- the side panel switches to `TodoBatchPanel.vue` when more than one Task is
  selected, so the normal `DETAILS` button is absent by construction. It edits:
  - `PRIORITY` and `DUE`: common values or `MIXED`, applied to every selected
    OPEN Task
  - `TAGS`: starts from the common tag intersection and applies an add/remove
    delta, so tags that are not shared are preserved; SINGLE projects stay
    single-tag through `setTaskTags`
  - `DEPENDENCIES`: add one prerequisite to all selected OPEN Tasks, remove a
    common prerequisite from all, or clear all dependencies. Every write goes
    through `setTaskDependencies`, so project / cycle / 50-link validation still
    applies; partial failures raise a global Notice
  - DONE Tasks can be selected and deleted but their properties remain read-only;
    an all-DONE selection shows a read-only note
- `store.removeTasks(ids)` moves the whole selection to the recycle bin as one
  undoable operation, grouped by Project, with dependency references cleaned up.
  A multi-Task entry uses the existing `clear-completed` / `BATCH` trash kind.
- selection shrinks when filters hide rows; a single selected DONE Task hidden by
  an OPEN filter keeps the old read-only-card behaviour. Project switches clear
  the selection. The batch operation itself never changes `todos.json` schema 25.

Global search (schema-free):

- the trigger is `views/todo/TodoGlobalSearch.vue`, mounted immediately right of
  `TodoModeSwitch` in the Business / Sci-Fi Tasks page; Hangar and Retro-Futurism reuse
  the Business page. The modal closes with `Escape`, the overlay, or the close
  button. It is rendered through `Teleport` and uses the `todo-gsearch__*`
  class prefix so it cannot collide with the existing EDIT filter input
  (`.todo-search`)
- `features/todo/search.ts` owns the pure filter:
  - `scope: 'all'` includes archived Projects; `scope: 'open'` excludes them
  - `query` is a case-insensitive title contains-match; notes are not indexed
  - `status` (`all` / `open` / `done`), `priority` (`all` / `high` / `normal` /
    `low`) and `tags` / `tagMatch` (`any` / `all`) combine with AND
  - only Tasks are indexed; TaskGroups never appear as results
  - results carry the project, archived flag, flattened TaskGroup path and
    resolved tags, sorted open-first, non-archived-first, then priority, due
    date and title
- filters are session state; search never writes `todos.json` and does not
  change schema 25
- the right pane is a read-only summary (status, priority, Project / group,
  dates, tags, notes, link, direct prerequisites). `FOCUS TASK` emits the task
  id; the page handler calls `focusTask(id)` and switches to EDIT
- `focusTask` expands collapsed TaskGroups before selecting, switches the rail
  into the archived view for archived Projects, and calls `resetView()` only
  when the target would be hidden by the persisted EDIT filter. A DONE task
  under an OPEN filter (or an OPEN task under DONE) therefore lands on an ALL
  view; a compatible filter is preserved

LOOP / recurring tasks (schema 18–20):

- a `TodoLoop` stores `id`, `title`, `notes`, `priority`, `tagIds`, target `projectId` /
  `parentId`, `enabled`, `frequency` (`daily` / `weekly` / `monthly`), `interval`, ISO `weekdays`
  (1 = Monday), `monthDay`, `startDate`, `lastGeneratedOn`, `lastCheckedOn`, `completedCount` and
  timestamps
- recurrence is anchored to `startDate`:
  - daily: every `interval` days from the start date
  - weekly: within active weeks counted from the Monday of the start week; `weekdays` may contain
    several days and defaults to the start weekday
  - monthly: in active months counted from the start month, on `monthDay` (defaults to the start
    day); a month shorter than `monthDay` is skipped
- `loop.ts` owns the pure date math: `latestTodoLoopOccurrence`, `nextTodoLoopOccurrence`,
  `matchesTodoLoopDate`, `describeTodoLoop` and `planTodoLoopRefresh`
- refresh: `hydrateTodoStore` evaluates templates on launch; a one-minute renderer clock calls
  `refreshTodoLoops()` so an app left open across midnight catches up. Each enabled template is
  evaluated at most once per local day and stores `lastCheckedOn`; disabled templates are skipped
  entirely and keep their existing history
- generation: a Task is created only when the template is enabled, the latest due occurrence is
  newer than `lastGeneratedOn`, the target Project is live and not archived, and the template has no
  open generated Task (`loopTemplateId`). The generated Task inherits title / notes / priority /
  tags, gets `dueDate` = occurrence date, and is created at the target TaskGroup or Project root
- missed periods are not backfilled: a multi-day gap creates at most the latest occurrence. A
  template with an open instance stays blocked until that instance is completed; the next launch /
  midnight then creates the next occurrence
- completing a generated Task is a **retirement**, not a normal DONE state: `toggleTask` records the
  completion in `todo-health`, increments the template's `completedCount`, removes the Task from
  `items` and never sends it to the recycle bin. `lastGeneratedOn` stays so the same occurrence is
  not recreated. The v19 → v20 migration performs the same retirement for existing done Tasks with a
  `loopTemplateId`, counting them into their template
- enabling / disabling is a template-level switch, not a delete: `updateLoop` persists
  `enabled: false` and stops generation; re-enabling clears `lastCheckedOn` so the template is
  evaluated immediately, but `lastGeneratedOn` is preserved. A completed occurrence that was already
  generated is therefore not generated again when the template is paused and resumed on the same day
- deleting a template only removes the template: generated Tasks keep their `loopTemplateId` and are
  never deleted. A stale TaskGroup reference falls back to the Project root on sanitize; deleting a
  Project removes its templates (their generated Tasks are removed with the Project)
- `TodoLoopView.vue` is the sixth browse surface (`LOOP`): template list plus editor. It configures
  content, status (enabled / paused), target Project / TaskGroup, priority, tags, frequency /
  interval / weekdays / month day and start date. It also shows the template's `completedCount` in
  the list and editor. The view calls `createLoop` / `updateLoop` / `deleteLoop`; the store owns
  generation so the view never creates Tasks directly. Disabled templates show `OFF` in the list; a
  disabled target Project additionally shows the archived state
- merge remaps template ids, target Project / TaskGroup ids, tag ids and each imported Task's
  `loopTemplateId`; Replace keeps the incoming document as-is

Today brief (Worker output):

- output document `modules/todo-brief.json`, key `todo-brief`, schema 2. It is TODO-owned data, not
  part of `todos.json` and does not change TODO schema 25
- shape: `schemaVersion`, `content`, `lastGeneratedAt`, `lastFingerprint`; old schema-1 settings /
  documents are intentionally discarded and regenerated
- `content` carries `headline`, `summary`, bounded `recommendations` / `reminders` (task ids validated
  against the exact input), `generatedAt`, `briefDate`, provider / model, prompt version, included /
  omitted task counts, `parseFailed` and source (`ai` / `local`)
- configuration (enabled / interval / power mode / daily quota / provider + model) lives in the Worker
  config, not in this output document. Credentials and base URLs stay in the application-global AI
  tool config. Notes are never sent
- `brief/snapshot.ts` builds a bounded, deterministic view: active Projects only, global metrics,
  per-project stats + health, up to 40 open leaf tasks sorted by urgency, up to 10 recent completions,
  resolved tag titles and group paths. Notes, links, archived tasks, filters and UI selection are excluded
- `brief/fingerprint.ts` hashes exactly what the model sees plus `promptVersion`, local date and
  resolved provider/model. UI-only state cannot trigger a regeneration
- `brief/prompt.ts` owns the Chinese system prompt, JSON schema and data rendering; task ids are the
  only way recommendations reference tasks
- `brief/model.ts` sanitizes content, parses model output (tolerates code fences), filters
  hallucinated task ids and due dates, and owns the pure refresh rule
  `shouldGenerateTodoBrief` (force, no brief, day rollover, or interval + changed fingerprint)
- `workers/definitions/todo-ai-helper.ts` is the executable Worker definition: it reads the TODO
  store / health snapshots, builds the snapshot, calls `window.ditto.ai.chat` with
  `consumerId: 'todo-ai-helper'`, validates the result and writes the output document. Manual runs
  force a refresh; interval / data-change / startup runs respect the fingerprint rule
- generation is app-level, independent of whether Dashboard is open. The main-process
  `WorkerScheduler` sends `workers:tick`; the renderer `WorkerRuntime` executes and reports
  mechanics back. Dashboard only renders the persisted output and falls back to local focus data
- `DashboardTodoBriefWidget.vue` is shared by Business / Sci-Fi / Hangar / Retro-Futurism / Techwear. Business and
  Sci-Fi keep the original top region (masthead, date, headline, summary) and replace the
  editorial story section with one borderless vertical list: index + title + reason, one item
  after another with 70% text opacity. The list width is 50% of the panel, so longer text wraps
  into taller rows. A `ResizeObserver` + `measureFlow()` renders all rows once, measures their
  heights and keeps only complete title + description groups; when the next group would not fit,
  it is not rendered and a single `…` label is shown instead. The OVERDUE / DUE TODAY / OPEN
  metrics are removed entirely from this branch and are not compensated elsewhere. No
  `ON THE DESK` heading, columns or card outlines are rendered. Up to five recommendations are
  emitted; the footer stays pinned. A `ResizeObserver`
  still chooses `full` / `compact` / `narrow` / `tiny`; compact hides task reasons, and every size
  uses the same complete-group measurement plus ellipsis.
- Retro-Futurism reuses the sequential list but adds its own `is-retro-futurism`
  surface: mono masthead / dateline, Anton headline, hidden deck, 100%-width
  bordered log rows with red indexes and a paper footer.
- Hangar has a dedicated monochrome poster branch (`is-hangar-poster`): `WORKLOG` masthead, black
  bars, `ALPHA` / `BETA` blocks, black `NEXT_ACTION` block with chevrons, task matrix, barcode,
  scanlines, corner marks and watermark. It collapses the deck and secondary block on compact
  surfaces. The host tile remains the KANBAN entry (RouterLink in Business / Sci-Fi, focusable
  section in Hangar)
- Techwear uses the same measured flow with the `is-techwear` branch: mono section header, compact
  log rows, one-line reason/hint, neutral indices and a pinned footer; the masthead wordmark is
  suppressed because the host panel already provides the `OPERATOR LOG` title
- workspace switch aborts the active Worker AI call and reloads the output document from the new
  workspace; `tasks-focus` remains registered as a widget but is no longer mounted

Worker Hub (implicit background services):

- contracts: `src/shared/workers.ts` (definitions, config, report, status, log, bridge)
- main: `src/main/workers/config-store.ts`, `state-store.ts`, `log-store.ts`, `service.ts`;
  `src/main/notices.ts`
- renderer: `src/renderer/src/workers/runtime.ts`, `definitions/todo-ai-helper.ts`,
  `views/WorkersView.vue`, `views/workers/WorkerConfigModal.vue`
- page/route: `#/workers`, same level as Settings; it has no HeaderBar button and is reached from
  the command palette, directly below Settings instead of inside the `TOOLS` group
- config is application-global `<userData>/workers/workers.json`: `enabled`, `intervalMinutes`,
  `powerMode` (`eco` / `realtime`), `maxCallsPerDay`, `ai.providerId` / `ai.model`, `options`.
  Provider connections and keys remain in AI Console's `ai/config.json`
- runtime split:
  - main `WorkerScheduler` owns reliable time, window visibility / power policy, daily quota,
    mechanical logs, retry backoff and NoticeBus. It never reads TODO data
  - renderer `WorkerRuntime` is started once at app bootstrap (not inside Dashboard), listens for
    ticks, performs the actual work, reports status, and reacts to TODO `lastSavedAt` for
    data-change triggers
  - `attach` after bootstrap; renderer reload/destroy clears the main attachment; startup ticks run
    once per attach
- `eco` pauses scheduled wake-ups while the window is hidden or minimized and catches up on show;
  `realtime` keeps ticking in the tray. `powerMonitor.resume` sends catch-up ticks. If a realtime
  Worker is ever throttled by Chromium, the fallback is to disable background throttling only for
  windows with realtime Workers
- quota: every AI call from a Worker carries `consumerId`; main's AI service reserves a daily call
  against the Worker config before queueing. Exhausted quota is reported as
  `quota-exceeded` and schedules the next attempt after local midnight
- provider queue: AI service has per-adapter FIFO queues (Ollama 1, OpenAI-compatible 2). Worker and
  AI Console requests share these queues, so a local model cannot be overloaded
- failure policy: consecutive errors never auto-pause a Worker. The scheduler doubles the retry
  delay (cap 12 h), records a mechanical log and publishes a NoticeBus warning after repeated
  failures; the user can change config, run manually or disable the Worker
- logs: `<userData>/workers/logs.json`, bounded to 500 entries / 30 days. Entries carry trigger,
  status, AI call count, provider / model, duration, prompt / completion tokens, HTTP status and
  error summary. AI output text is never stored
- state: `<userData>/workers/state.json` carries daily call counters (reset at local midnight),
  last run / status / error, consecutive failures and next run time
- config and logs are machine-local and are not part of a `.ditto` Workspace export; a future
  Worker-config export is a separate feature
- first Worker is `todo-ai-helper`; a future Worker with its own module view must keep config in
  WorkerHub and use the module page only as a read-only presentation surface

Completion history and project health:

- completion history is a separate document: `<workspace>/modules/todo-health.json`,
  key `todo-health`, not part of `todos.json` and not governed by its schema
- data (schema 2): `seeded`, `completionDays` (local `YYYY-MM-DD` + per-Project counts),
  `healthDays` (one overall score per active Project per local day, trailing 7 days), `weights`,
  `lastCalculatedOn`; completion history is retained for 400 days. Schema 1 documents load with an
  empty `healthDays` array
- today's `healthDays` entry is rebuilt from the current snapshots on hydrate, date rollover and
  every TODO mutation: it is overwritten, never appended twice, and Projects with an
  `insufficient` score are omitted. A one-minute renderer clock records a new day when the app stays
  open across midnight
- when the document is first created, history is seeded from the currently retained Tasks whose
  `status` is `done` (using `completedDate`, then `completedAt`). Later “clear completed” actions
  intentionally do not remove history
- open → done records +1 on the local completion date; done → open records -1 on the original
  completion date. Counts never go below zero and empty days are removed
- the two document writes are independent: workspace switch / module reload / cloud pull flush and
  reload `todos.json` and `todo-health.json` together
- pure calculation lives in `features/todo/health/model.ts`. The primary API is
  `calculateProjectHealth(project, nodes, completionDays, today, weights)`; the batch helper
  `calculateWorkspaceHealth` maps active projects only
- all dimensions are absolute, so adding or improving another Project never changes this Project's
  score:
  - **activity**: latest of Project `lastActivityAt/createdAt/updatedAt` and all node
    `createdAt/updatedAt/completedAt`; 14 days = 1, 30 days = .5, 60 days = 0, linear between
  - **stale open**: average age score of open Tasks since `createdAt` using the same 14/30/60 decay
  - **overdue**: `1 - overdueOpen / open`
  - **due week**: `1 - dueThisWeek / open`, with the week running from today through local Sunday
  - **scheduling**: `scheduledOpen / open`; an open Task is scheduled only when `dueDate` is set. A
    project with no open Tasks is 100 (nothing left to schedule)
  - **completion trend**: `(recent7 + 1) / (recent7 + previous7 + 2)`; no completion history → N/A
- default weights: activity .22, staleOpen .18, overdue .23, dueWeek .14, scheduling .1,
  completionTrend .13. Overall = weighted average over available dimensions only, rounded once to
  0–100; `coverage` reports the available weight share. An empty Project with no history returns
  `insufficient` and `overall: null` instead of a misleading 100
- `features/todo/health/store.ts` hydrates after the TODO store, recalculates snapshots on launch,
  stores `lastCalculatedOn`, and refreshes in-memory snapshots on every TODO mutation. Snapshots are
  derived memory state; the persisted source is completion history and daily overall scores
- `calculateProjectHealthTrend(days, projectId, today)` returns today's overall score minus a
  recency-weighted average of the recorded week: yesterday weighs 6, six days ago 1, and missing
  days drop out. Both today and at least one earlier day are required
- `healthTrendLevel` maps the change to five levels: `> 10` → 5, `> 5` → 4, `> -5` → 3,
  `> -10` → 2, otherwise 1. The panel renders two green up arrows / one green up arrow / nothing /
  one red down arrow / two red down arrows. Arrow colours use `--health-high` / `--health-low`
  because some themes (Hangar / Retro-Futurism) intentionally map `--success` to ink
- workspace export/import already includes every document under `modules/`, so `todo-health.json`
  travels with the workspace bundle
- presentation: `TodoProjectHealthPanel.vue` sits directly below `LOCAL PROGRESS` in the EDIT right
  rail (no selected Task); the old empty `TASK DETAIL / NO SELECTION` placeholder was removed, while
  a selected Task or Group still opens its editor. The panel leads with the large overall score and
  bar, then the six dimension rows and coverage. The score row's right side holds `OVERALL` and the
  7-day trend arrows; the tooltip reports the point change and sample count
- color is a per-theme interpolation from `--health-low` to `--health-high` by the 0–100 score;
  `color-mix(in srgb, ...)` is applied per overall score and per dimension row so low scores read red
  and high scores read green
- STATS renders completion ranking and `TodoProjectHealthRanking.vue` in a two-column
  `.project-rankings` grid (stacked under 980px). The health ranking defaults to descending and
  exposes a `HIGH → LOW` / `LOW → HIGH` toggle; both lists emit `openProject`

Project lifecycle:

- the vertical project rail selects, creates, edits, deletes, archives and restores projects
- the rail header has a session-only Collection filter: `ALL COLLECTIONS` plus one entry per
  collection with a count. `ALL` includes unfiled Projects; filtering affects only the rail list
- the Project editor selects a Collection, can create one inline, and opens `TodoCollectionModal`
  for rename/delete. New Projects default to the active Collection filter
- deleting a Collection clears `collectionId` on its Projects (they become unfiled) and the rail
  filter falls back to `ALL`; the Projects themselves are never deleted
- project cards are draggable: dropping one before/after another reorders the rail and persists the order in `todos.json`
- project name and description are edited through `TodoProjectModal`; deletion asks for confirmation
- archive moves a project out of the active list into the archived view; its tasks become read-only
- restore clears `archivedAt`, selects the project again and re-enables task mutations
- deleting a project cascades to its nodes; every project can be deleted, including the last one
- with no active project the rail keeps the archived toggle and the main panel asks for a project; creating one activates it
- dashboard/ticker metrics count only non-archived projects

Tag system (schema 11–16):

- built-in templates live in `features/todo/tag-templates.ts` with stable ids: `builtin-dev`
  ("程序开发": 新增/修复/移除/优化/调整), `builtin-writing`, `builtin-design`, `builtin-meeting`,
  `builtin-personal`, `builtin-qa`; every tag pairs an icon-pool id with a palette colour
- custom templates live in `todos.json.tagTemplates`; a project binds one template through
  `project.tagTemplateId`, and `lastTagTemplateId` is preselected when the next project is created
- the tag item is a flat tuple (`title`, `iconId`, `color`); icons are references only, so replacing
  an icon in the pool updates every tag that uses it
- sanitize validates template/name/tag ids, colours (hex), titles and icon ids, drops empty titles
  and duplicate ids, and refuses to store a built-in id as a custom template
- deleting a custom template falls back every bound project to the built-in template and clears the
  "last used" pointer when it referenced the deleted one; switching templates keeps existing task tags
- tag mode: `singleTag` on a template is only a reference default for new projects; the project's
  `tagSingle` is the final rule. Creating a project inherits the template value, and the project
  modal can override it (`SINGLE` / `MULTIPLE`)
- `SINGLE` projects render the same pickers, but choosing another tag replaces the current one and
  clicking the active tag clears it; saving a project as `SINGLE` trims existing tasks to their first
  tag, so the invariant holds for old data
- row chips render before the task title as 19px chips with 9px labels and cap at three with a `+n`
  overflow marker; the detail panel and completed card show the full set
- the project modal owns the `TAG TEMPLATE` selector and the `TAG MODE` toggle;
  `TodoTagTemplateModal` is a separate modal (template list + editor) opened from `MANAGE`, with
  duplicate-to-custom, add/remove tags, the `IconPicker`, the fixed palette and the template's
  reference `SINGLE` / `MULTIPLE` setting
- task tagging: `TodoTaskModal` offers the project template's tags when creating a task, the task
  detail panel toggles them (`TodoTagEditor` → `setTaskTags`), and rows show a compact strip
  (`TodoTagStrip`, max three + overflow count). Completed tasks keep their tags read-only
- selection is bound to the project template for new tags, but `setTaskTags` validates against every
  known tag, so older tags survive a template switch; the editor also shows task tags that are not
  part of the current template so they can still be removed
- removing a tag item (or deleting its template) shows the task usage count, then strips the tag id
  from every task that references it, and also removes it from the active tag filter
- the filter bar has a multi-select `TAGS` popover: it lists every built-in and custom template's
  tags, supports `ANY` (at least one) / `ALL` (every selected tag), and persists `filter.tags` +
  `filter.tagMatch`. TaskGroups are kept only when a descendant Task matches; deleting a tag also
  drops it from the saved filter so the list cannot become permanently empty
- merge remaps custom template ids, item ids and the tasks' `tagIds` together with the imported
  projects' bindings; built-in ids are stable across workspaces
- merge reuses an existing Collection with the same title (case-insensitive); otherwise the incoming
  Collection gets a fresh id and imported Projects are rebound to it

TaskGroup behavior:

- any TaskGroup can contain Tasks and other TaskGroups; nesting is unbounded
- clicking a group row selects it and toggles expansion; the chevron toggles without changing selection
- a group property panel exposes `ADD SUBTASK`, which opens the shared modal with `parentId`
- the shared modal also exposes a `TASK GROUP` picker; `buildTodoGroupOptions` flattens one project's
  tree into `A/A1/A1a` paths, keeps sibling insertion order and treats cross-project/orphan parent
  links as roots so the picker never loses a group
- group rows carry no folder icon: they use a stronger accent tint across the whole row, an
  accent-tinted title and the `GROUP` badge right after the title; the chevron still collapses them
- groups are structure only: they have no independent completion state or completion checkbox
- a group whose leaf tasks are all completed shows a solid accent dot with a check next to its task
  count (`groupComplete`); empty groups show no marker, and the row stays visible either way
- groups have no priority or due date; editing is limited to title and notes
- deleting a group cascades to all descendants

Task dependencies (schema 21):

- a `TodoTask` carries `dependsOn: string[]`, the Task ids it needs first. Direction is
  `Task → prerequisite`; TaskGroups never carry dependencies
- scope is one Project: a dependency may only point at another live Task in the same Project.
  Self-references, TaskGroup targets, missing ids, cross-project ids and duplicates are dropped by
  sanitize; each Task keeps at most `TODO_DEPENDENCY_LIMIT = 50` prerequisites
- the graph stays acyclic. A new edge is rejected when the candidate is a descendant of the owner or
  when the candidate can already reach the owner through dependency edges, so no selection order can
  create a cycle
- completion gate: `toggleTask` checks every direct prerequisite before marking a Task done (including
  the LOOP retirement path). If any prerequisite is still `open`, the status is not written and a
  global `TASK BLOCKED` warning Notice lists the open prerequisite titles. Reopening a done Task is
  never blocked; instead it cascades: every completed Task downstream of the reopened node is also
  reopened (including completed nodes reached through open intermediates) so the invariant
  “done ⇒ every direct prerequisite is done” is restored. A `DEPENDENTS REOPENED` Notice reports the
  count. The check lives in the store, so the row checkbox, FLOW `COMPLETE TASK` and any future
  completion surface share the same rule; missing ids cannot block because sanitize removes them first
- `dependencies.ts` owns the pure rules: `todoDependencyBlocker` (UI-facing reason: self / group /
  project / descendant / cycle), `sanitizeTodoDependencySelection` (per-owner filtering),
  `sanitizeTodoDependencies` (document-wide stable validation), `dropTodoDependencyReferences`
  (deletion cleanup), `todoCompletedDependents` (reopen cascade) and the limit constant
- `sanitizeTodoDocument` validates the graph after the parent tree and parent-cycle repair, so a
  hand-edited or imported document cannot contain an illegal edge
- creation: `TodoTaskModal` mounts `TodoDependencyPicker` for `TASK` nodes. Candidates follow the
  selected Project; changing Project clears the draft selection. `createNode` validates again
- management: the EDIT property panel shows `TodoDependencySummary` (prerequisite count and how many
  are still open). `MANAGE` opens `TodoDependencyModal`, which shows selected prerequisite chips,
  supports add / remove / clear all, and applies through `setTaskDependencies`. Completed Tasks and
  archived Projects are read-only
- deletion: removing a Task / TaskGroup / Clear Completed strips deleted ids from other Tasks.
  Restore re-validates the graph after inserting the snapshot. Moving a node inside a Project
  re-validates descendant edges; moving between Projects drops every edge that now crosses the
  boundary
- merge remaps incoming `dependsOn` ids through the same id table as the task tree, then sanitize
  re-checks project scope and cycles
- v20 → v21 adds an empty `dependsOn` list to every existing Task; no user-visible migration
- v21 → v22 adds `isMilestone: false` to every existing Task; no user-visible migration
- v22 → v23 adds `flowX: null` / `flowY: null` to every existing Task; FLOW auto-lays out nodes that
  have no saved position
- v23 → v24 adds `fixed: false` to every existing Task; no user-visible migration
- v24 → v25 adds `markCalendar: false` to every existing Task; TaskGroups are left untouched
- the data layer only persists prerequisites. Gantt dependency lines and FLOW read this graph without
  changing it

Moving and ordering:

- rows are HTML5 draggable
- dropping on the upper/lower edge of a row orders before/after it within that row's parent
- dropping on the middle band of a Group moves the node inside that Group
- the root drop zone detaches a node back to root; it is an absolutely positioned overlay that only
  appears while a nested node is dragged, so starting a drag never shrinks or reflows the list
- dragging near the list's top or bottom edge scrolls it (`onListDragOver`), which is what makes a
  long list reorderable in one gesture; Chromium's own auto-scroll stops working once the pointer
  leaves the scroll container, so the list handles it explicitly
- `moveNode` changes only `parentId` plus the flat sibling position; the subtree follows automatically
- `canMoveNode` rejects self/descendant targets, so a Group can never be moved into its own subtree
- only Groups can be parents; the moved node follows its new branch
- dropping into a collapsed Group expands that Group
- dragging a Task or TaskGroup onto another active Project in the rail calls `moveNodeToProject`
- the moved node becomes a root of the target Project and its whole subtree receives the target `projectId`
- source/target Project `updatedAt` values are refreshed; archived Projects reject the move

Task recycle bin:

- deleting a Task or TaskGroup snapshots the whole subtree (flat nodes with their original ids and
  parent links) into `todos.json.trash`; nothing is dropped immediately
- the delete also sets an ephemeral `lastUndo` state. `TodoUndoToast.vue` renders it as a fixed
  `UNDO` toast for nine seconds; the toast is never persisted and auto-dismisses without touching
  the trash
- `CLEAR COMPLETED` becomes one `clear-completed` trash entry containing every removed completed
  Task, so the batch is restored together
- `TodoTrashModal.vue` lists trash entries across the workspace, shows the current Project title,
  the node/batch kind, node count and deletion time, and offers `RESTORE`, `DELETE` (two-step
  confirmation) and `EMPTY TRASH` (two-step confirmation)
- restore reinserts the snapshot after validating the parent: a parent inside the snapshot or a
  live Group in the same Project is kept, otherwise the node becomes a root. Live ids win, so a
  hand-edited duplicate id is skipped rather than overwriting an active node
- entries older than 30 days are pruned on hydrate and the pruned document is saved back; the list
  is also capped at 200 entries, dropping the oldest
- deleting a Project purges its trash entries: their project no longer exists, so they could never
  be restored
- merge keeps the current workspace's trash and never imports another workspace's deleted snapshots;
  Replace imports the incoming document as-is
- the trash is left out of every derived view: stats, heatmap, Kanban, Focus, Gantt and Calendar all
  read `items` only

Task editing:

- the compact property panel has no explicit Save button and keeps only title, priority, due date,
  tags and dependencies
- notes and link render as read-only summaries under the title: notes clamp to three lines, the link
  is a host chip that opens the browser, and both sections disappear when empty
- a milestone Task shows a star `MILESTONE` badge under the title; the badge is absent otherwise. The
  flag is edited through the `MILESTONE` toggle in the settings modal and also rendered on the
  completed read-only card when true
- `DETAILS` opens `TodoTaskSettingsModal.vue`, the full property surface:
  - CONTENT: title, milestone toggle, notes, link
  - SCHEDULE: priority, expected start, expected end
  - RELATIONS: tags, dependencies
  - METADATA: Project, TaskGroup path, created / completed dates
- both surfaces autosave. Title saves on Enter or blur; notes on Ctrl/Cmd+Enter or blur; link on
  Enter or blur; priority and dates on change. Closing the settings modal commits pending text
  fields and calls `reloadDraft()`, so the compact title / priority / dates never show stale values
- an empty title is rejected, the stored title is kept and the draft reverts; an invalid link is
  rejected, the draft reverts and the modal shows an error
- `EXPECTED START` is edited in the settings modal; empty means "use created date" in the Gantt
- task expected start / due date use the themed `TodoDatePicker.vue`. Its popover is teleported to
  `body` and positioned `fixed`, because the side column and the settings modal body can both scroll
  and an absolutely positioned popover would be clipped
- the old CREATED / COMPLETED board and bottom COMPLETE button were removed. Completion uses the
  row checkbox; reopening a completed Task uses the read-only card's `REOPEN TO EDIT`
- a completed Task renders a read-only detail card instead of the edit form; the card shows title,
  notes, priority, Project and all four dates, plus its prerequisites
- editing a completed Task requires `REOPEN TO EDIT`; `updateNode` also rejects patches while the
  Task is done so the rule cannot be bypassed by the UI
- completed TaskGroups are not covered by this rule; they remain editable and continue to derive
  completion from descendants
- archived Projects keep the panel read-only and expose only the restore action
- the right column is a bounded scroll area (`min-height: 0` + `overflow-y: auto`). It can no longer
  push the whole Tasks page taller, so the page does not gain a second scrollbar next to the task
  list; the main list keeps its own internal scroll

External links:

- validation/normalization lives in `src/shared/links.ts`: absolute http(s) only, max 2048 chars,
  no URL credentials; `normalizeExternalUrl` adds `https://` when a pasted value has no scheme
- the Task row renders `TodoLinkChip.vue` after the title when `link` is set. The chip shows the
  hostname without `www.` and keeps the full URL in `title`; clicking it opens the system browser
  without selecting the row (`@click.stop`)
- the compact property panel renders the link as a read-only chip; full edit and clear live in the
  `TASK SETTINGS` modal
- `TodoTaskModal.vue` also exposes an optional `LINK` input for new Tasks; it normalizes the pasted
  value, validates on submit and keeps the modal open with an error when the value is invalid
- the renderer calls `window.ditto.shell.openExternal`, a typed preload bridge; the main process
  validates the URL again before `shell.openExternal`
- the existing `setWindowOpenHandler` also uses the same sanitizer, so any future target=_blank
  link goes through one rule set
- links are plain data: Gantt, Calendar, stats, Kanban and Focus ignore them, and deleting a Task
  keeps its link in the trash snapshot

Task list rows:

- an EDIT row renders at most two lines: the title line carries the priority tag and the due date on
  the right, the second line is the notes preview
- rows without notes stay single-line; group rows use the same shape with the `GROUP` tag and the
  leaf-task count in place of the priority tag
- priority and due keep their right-aligned column so the eye can scan dates without reading the
  whole row; the list no longer stacks title / notes / meta as three separate lines
- a linked Task shows a compact host chip after its title, ahead of the priority column; the chip is
  the only one-click action in the list besides completion and selection

Completion heatmap:

- data builder: `features/todo/heatmap.ts` (pure, no Vue/store imports)
- store adapter: `features/todo/useTodoHeatmap.ts`
- presentational component: `components/CompletionHeatmap.vue`
- window: trailing 12 calendar months ending today; the oldest month drops after a month rollover
- scope: all Tasks in the Workspace, regardless of Project or archive state
- counts use `completedDate`; reopened tasks have no completion count
- `maxDaily` is the largest single-day count in the window; `count > 0` maps to levels 1-4 with
  `ceil(sqrt(count / maxDaily) * 4)`, while `count = 0` stays level 0
- each month is a 7-row grid filled sequentially from day 1: each column is one consecutive
  7-day block, with no weekday alignment and no leading blanks; only the final column can have
  transparent tail cells
- square day cells: 8x8 px at wide widths, 6x6 px below 1280 px, with a 1.5 px radius; the stats
  page opts into a 14x14 px large mode (10x10 below 1280 px, 8x8 below 1000 px)
- the Task pages render the bare heatmap inside the header's middle column; the Dashboard or
  future surfaces can use the framed default mode
- Business uses the theme accent for levels; Sci-Fi uses the red accent with a restrained
  `box-shadow` bloom on level 2-4 cells
- month labels use short month + two-digit year (`NOV '25`) so twelve blocks fit in the header
  without wrapping at the default window width
- the composable refreshes the window once a minute so midnight / month rollover is picked up
  without a reload
- clicking a day with completions emits `selectDay(date)`. The Task page and Stats page both open
  EDIT and set an ephemeral `completedOn` date filter; the filter prefers the active Project when
  it has completions that day, otherwise jumps to the first Project that does. A `COMPLETED ON`
  banner shows the date, Project and visible Task count, with an explicit clear action. Future days
  and days with no completions are disabled.
- the completed-day filter is session-only; it is not written to `todos.json`. Clearing the date
  (banner, `CLEAR` or resetting the view) restores the normal filter state.
- the component only consumes data; Dashboard or future surfaces can reuse the builder + component

Browse modes:

- `features/todo/browse-mode.ts` owns the shared mode ref and localStorage key
  `ditto:tasks:browse-mode`
- modes are currently `edit`, `kanban`, `stats`, `gantt`, `calendar`, `loop` and `flow`
- the mode switch sits in each Task page top bar; shared `TodoModeSwitch.vue` avoids a new row
- each theme view keeps the top bar and branches its body: `edit` renders the existing editor,
  `stats` renders `TodoStatsView`, `gantt` renders `TodoGanttView`, `calendar` renders
  `TodoCalendarView`, `kanban` renders `TodoKanbanView` with the active theme variant, and `loop`
  renders `TodoLoopView`
- FLOW is the one exception: `flow` replaces the whole Tasks surface and deliberately does not render
  the Tasks top bar, header, Project rail or side panel. It uses `TodoFlowView`, whose floating panel
  owns Project selection and `BACK TO EDIT`; the global app HeaderBar and StatusBar remain
- switching modes resets the Task page scroll container to the top
- `TodoTaskModal` is mounted once outside the mode branches so EDIT and KANBAN share the same modal;
  the caller supplies `initialProjectId` / `initialGroupId` / `initialDueDate` and optional
  `lockProject` / `lockGroup` / `taskOnly` flags:
  - EDIT root add: Project locked, TaskGroup editable
  - EDIT `ADD SUBTASK`: both Project and TaskGroup locked to the selected group
  - KANBAN column add: Project and TaskGroup editable, task-only, due date prefilled by column
  - FLOW right-click create: FLOW mounts its own `TodoTaskModal` with Project locked to the FLOW
    Project and `taskOnly` enabled
- mode is a UI preference and never enters the Workspace document
- cross-mode jumps use three shared helpers in `useTodoView`:
  - `focusTask(id)` sets the owning Project (archived view included), selects the Task and resets
    filters only when they would hide it
  - `focusProject(id)` activates a Project for the ranking jump
  - `focusCompletedDay(date)` applies the ephemeral completed-date filter and picks a Project with
    completions that day
  Both theme pages pass these helpers to Stats / Gantt / Calendar through events, then switch to
  EDIT; the read-only modes never mutate Task data themselves.

Global stats:

- data builder: `features/todo/stats.ts` (pure, no Vue/store imports)
- store adapter: `features/todo/useTodoStats.ts`; refreshes the date window once a minute
- page: `views/todo/TodoStatsView.vue`; section components:
  `TodoProjectActivityChart.vue`, `TodoProjectRanking.vue`
- scope: all Tasks in the current Workspace; the heatmap and totals include archived Projects
- totals: DONE / TOTAL, completion %, OPEN, DUE TODAY / OVERDUE, active and archived Project counts
- peaks: maximum single-day completions, maximum consecutive-7-day completions, the active-day
  count and current / longest completion streak, all inside the trailing 12-month window
- momentum: `recent7` = completions in the last seven days; `max7` = maximum completion count in
  any seven consecutive days in the window; `activityRate = round(recent7 / max7 * 100)`
- other momentum values: previous seven days, delta, and 30-day average completions per day
- 7-day windows are true sliding windows, not calendar-week buckets
- project activity: each Project carries `lastActivityAt`; it is touched by Task completion /
  reopen, Task or group creation, Task or group deletion and clear-completed
- `lastActivityAt` intentionally ignores title, notes, priority, due-date and project
  metadata edits; task moves are not counted as activity in this version
- legacy / imported Projects without the field fall back to the latest task `createdAt` or
  `completedAt`; otherwise editing metadata cannot reorder the activity chart
- the activity bar chart shows the 10 most recently active Projects with at least one Task, sorted by
  `lastActivityAt`; bars show total Tasks with DONE / OPEN segments and mark archived Projects
- completion ranking covers active Projects with at least one Task, sorted by completion percentage;
  the list shows the first 10 and expands to all active Projects
- Project completion is `round(done / total * 100)`; archived Projects are excluded from ranking
- ranking rows are clickable: the row emits `openProject(id)`, the Task page switches the active
  Project (including the archived view when needed), clears any completed-day focus, and opens EDIT

Gantt:

- data builder: `features/todo/gantt.ts` (pure, no Vue/store imports)
- session adapter: `features/todo/useTodoGantt.ts`; range, scope and length mode are kept for the
  current app session and are not written to `todos.json`
- page: `views/todo/TodoGanttView.vue`
- themed toolbar controls: `TodoSelect.vue` for Project scope and `TodoDatePicker.vue` for
  FROM / TO; the Gantt does not use native `<select>` or date-picker popups
- scope: `ALL PROJECTS` grouped by Project, or one Project selected from the Gantt toolbar;
  archived Projects are included and tagged `ARCHIVED`
- length modes:
  - `PLANNED`: `dueStartDate ?? createdDate → dueDate ?? completedDate`; includes open Tasks when
    they have an expected end, and completed Tasks; Tasks with neither expected nor actual end are
    excluded
  - `ACTUAL`: `createdDate → completedDate`; only completed Tasks are included
  - if the computed end is before the start, the bar is clamped to one day
- time range:
  - inclusive `FROM` / `TO` themed date pickers with month/year navigation
  - presets: `THIS MONTH`, `LAST 3M`, `THIS YEAR`, `ALL`
  - default range is the current calendar month
  - `ALL` uses the builder's pre-range bounds for the active scope and length mode
  - bars crossing the range are clipped to the range edges; tasks outside are omitted
- rows: leaf Tasks only, grouped by Project in global mode; sorted by effective start date
- timeline: day-accurate, month headers, horizontal scrolling, sticky left label column and sticky
  header; day width is bucketed from the range length
- layout: the Gantt view is a flex column that fills the remaining Tasks-page height; the page header
  and toolbar stay fixed, the card is `flex: 1` with `min-height: 0`, and only `.gantt-chart` scrolls.
  The page itself must not gain a vertical scrollbar when there are many rows; the legend stays
  visible below the chart
- read-only: no drag, resize, dependency editing or date mutation
- dependency lines:
  - `GanttBar` carries `dependsOn`; `buildTodoGantt` reports `dependencyCount` for edges whose
    source and target bars are both visible under the current range / mode / Project scope
  - `TodoGanttView.vue` measures rendered bars (`data-gantt-bar-id`) and draws an absolutely
    positioned SVG layer inside `.gantt-chart`. Coordinates are content coordinates (chart scroll
    offsets are removed), so scrolling moves lines and bars together without a remeasure. Bars,
    group headers, sticky labels and the sticky header are all layered above the line layer
  - `ganttDependencyPath` routes each line orthogonally: source bar end → vertical corridor → target
    bar start. The final segment always runs left-to-right into the target so the arrowhead points at
    the dependent bar. Overlapping / backward dependencies use a corridor just left of the target
  - only direct dependencies are drawn; a line is skipped when either endpoint is omitted by the
    current range, ACTUAL mode or Project scope. The data model is project-scoped, so lines never
    cross Projects. The layer is `pointer-events: none`; there is no drag, edit or hit target
  - line colour is the theme accent (`business` blue-grey, Sci-Fi red, Hangar blue, Retro-Futurism red); the
    footer shows the visible dependency link count
- bars are buttons: clicking one emits `openTask(id)`; the Task page selects that Task, switches to
  its Project (archived included) and opens EDIT. Existing filters are kept unless they would hide
  the Task, in which case the view resets.
- theme variants share the page; Business uses the accent fill, Sci-Fi uses the red fill with a
  restrained bloom
- range/scope/length state survives switching EDIT / STATS / GANTT but resets when the app restarts

FLOW / dependency canvas:

- entry: the seventh Tasks browse mode `flow`; `TodoFlowView.vue` replaces the entire Tasks surface.
  The Tasks top bar, page header, Project rail and side panel are intentionally not rendered; only the
  global app HeaderBar / StatusBar remain. The floating panel owns Project selection and `BACK TO EDIT`
- data: leaf Tasks of exactly one active Project. TaskGroups are structure only and are not nodes;
  a Task's group path is rendered as metadata. Archived Projects cannot be selected
- coordinates: `flowX` / `flowY` live on `TodoTask` (schema 23) and may be negative. Explicit
  coordinates win; Tasks with both values `null` are auto-laid out by dependency depth
  (`buildTodoFlowLayout`), one column per depth and one row per task. Node drags do not clamp at the
  origin, so a node can be moved in any direction past `{ x: 0, y: 0 }`; the world and link layers use
  overflow-visible rendering. The live drag override map is view-local until pointer-up. World size is
  at least 1600×1000 and grows with positive nodes (`todoFlowWorldSize`)
- canvas: FLOW is a transform canvas, not a native scroll surface. `.flow-canvas` is the viewport
  (`overflow: hidden`) and owns the infinite grid background; `.flow-world` is translated with
  `translate3d(viewport.x, viewport.y, 0)`. Pointer-drag on empty canvas updates the viewport in both
  axes without scrollbars or clamping, including negative offsets. The wheel is intentionally inert
  until zoom is designed; no zoom / minimap is implemented yet
- viewport memory: `flow-session.ts` keeps one viewport per Project in localStorage
  (`ditto:tasks:flow-viewports`), so switching Project, leaving/re-entering FLOW and restarting the
  app restore the last pan. The last FLOW Project id is stored separately
  (`ditto:tasks:flow-project`); on mount FLOW restores it when it still resolves to an active Project,
  and pending viewport writes are flushed on unmount / `beforeunload`. Both are UI state only and
  never enter `todos.json`. On first entry, or
  when the saved viewport contains no visible node (for example after `HIDE FREE`), the view recenters
  the first visible node near the upper-left canvas area (x≈360, y≈120) and saves that viewport;
  this prevents opening onto a blank canvas. `hasVisibleNodeInViewport` checks the filtered node set,
  so hidden nodes do not count as visible
- right-click on empty canvas opens the create menu; the shared `TodoTaskModal` opens with Project
  locked and `taskOnly`, so the new Task is equivalent to an EDIT-created Task. Its position is
  written to the right-click world point (snapped when `SNAP GRID` is on)
- panel settings:
  - `LINE` toggles `CURVED` / `STRAIGHT` / `ELBOW`; `todoFlowEdgePath` renders cubic, direct
    `M … L …`, or right-angle `M … H … V … H …` links for both persisted edges and the temporary
    connection line
  - `SNAP GRID` snaps every rendered node to the 32px grid (`snapFlowPoint`), and snaps node drags
    and right-click creation before writing. It is a display/edit preference, not a bulk Task write
  - `HIDE FREE` removes nodes whose input and output degree are both zero. Other nodes keep their
    existing positions, so hiding does not reflow the graph. The panel shows visible / total nodes
  - line style / snap / hide-free preferences persist in localStorage under
    `ditto:tasks:flow-prefs`; unlike the viewport they survive a reload, but they are not Workspace data
- nodes: `TodoFlowNode.vue` + `TodoFlowNodeBody.vue` render status, title, two-line notes, priority,
  due date, group path, link marker, input/output counts and `FREE NODE`. Token nodes are fixed
  280×200; ports sit on the left input and right output edges. A milestone node renders the star
  `MILESTONE` badge and gets a theme-specific highlight (Business accent wash, Sci-Fi accent glow,
  Hangar ink plate, Retro-Futurism ink fill + red rule)
- Hangar node exception: `FLOW_HANGAR_NODE_HEIGHT = 150`; the Path plate is 25% flatter, has no CSS
  outer border, 38×9 concave input notch / outward output tab, 6px body gap, and omits notes,
  input/output counts and the footer. The link marker moves into the metadata row. Its fixed height
  is passed through layout / edge / world-size helpers so ports and links stay centred. Normal nodes
  add low-opacity dot matrices, grey diagonal cuts and corner geometry lines; milestone nodes replace
  those with a thick white warning-stripe band in the title area. Hatch / dots are `pointer-events: none`
  and sit below content and ports
- selection: `selectedTaskId` drives `TodoFlowNode` `is-selected`. Token themes render an accent ring;
  Hangar cannot use a border, so it tints the Path fill and shows a `SELECTED` chip in the header
- milestone timeline: the left panel `TIMELINE` toggle opens `TodoFlowTimeline` at the top-right. It
  lists every milestone in the active Project, ordered by completion time for completed entries and
  due/created date for open entries. Completed entries use the accent dot + tinted card and show a
  `COMPLETED yyyy-mm-dd hh:mm` label; open entries use a hollow dot and `OPEN / DUE` text. The title is
  the Task title, the body is its notes plus a capped, de-duplicated list of its own group and the
  groups of directly connected prerequisite / dependent Tasks (`…` after 4). `flow-timeline.ts` is the
  pure builder. While open, the inspector is shifted left so the panels never overlap; the timeline's
  top-right × closes it
- property inspector: clicking a node opens `TodoFlowInspector.vue` on the right. It reuses the EDIT
  compact-panel components (`TodoDatePicker`, `TodoTagEditor`, `TodoDependencySummary`,
  `TodoMilestoneBadge`, `TodoLinkChip`, `TodoCompletedTaskCard`) for title / priority / due / tags /
  dependencies / notes-link summary. `DETAILS` opens the shared `TodoTaskSettingsModal`; `MANAGE`
  opens the shared dependency modal. `COMPLETE TASK` calls the same `toggleTask` gate, so FLOW cannot
  bypass prerequisites; completed Tasks show the read-only completed card and `REOPEN`
- fixed: the inspector has a FLOW-only `FIXED IN FLOW` toggle backed by `setTaskFixed`. Fixed nodes
  remain selectable/editable but `startNodeDrag` refuses to move them. Schema 24 defaults every Task to
  `fixed: false`; the flag is layout state and does not touch `updatedAt`
- node dragging: pointer-down on the node body moves a view-local override; pointer-up writes
  `setTaskFlowPosition` (without changing `updatedAt` / Project activity). Positions survive reload
  and are part of module export / merge
- connecting: drag from either port. Output → input makes the target depend on the source;
  input → output makes the source depend on the target. Dropping an output on blank canvas opens the
  create menu with the source attached; choosing `NEW TASK + LINK` creates the Task at that point and
  then calls the same dependency path so the new Task depends on the source. The final write always
  goes through `setTaskDependencies`, so same-project scope, duplicate handling, completed-task
  read-only rules and the cycle guard are reused. A rejected link produces a `CANNOT LINK` Notice;
  invalid drops are ignored
- node menu: right-clicking a node opens `DELETE TASK` (a themed fixed menu). It calls `removeNode`,
  which moves the Task (and any structural descendants, though FLOW only displays Tasks) to Trash and
  runs `dropTodoDependencyReferences` over the remaining nodes. The node disappears, every incoming
  and outgoing edge is removed, and the shared `TodoUndoToast` inside FLOW can restore the node. The
  restore path does not recreate dependency edges that were already dropped, matching EDIT/Trash
  behavior
- edges: cubic / straight / elbow paths from source output to target input with an arrow marker
  (`todoFlowEdgePath`); only visible dependencies get a path. The visible path is inert and a wider
  transparent hit path opens a small `REMOVE LINK` menu. Removing a link calls
  `setTaskDependencies(target, deps without source)`; completed targets stay read-only
- theming:
  - Business / SciFi use a CSS card with token borders, radius, type and ports
  - Hangar uses `HangarPlate` with a Path outline: top-left and bottom-right chamfers, top-right and
    bottom-left 6px fillets, a concave rounded input notch on the left and an outward rounded output
    tab on the right. The plate has no CSS card border; the path/shadow is the surface. The plate uses
    `tone="ink"` for milestone nodes; Cut 0 is supported by `HangarPlate` for the normal rounded corners
  - the canvas grid, floating panel, inspector and controls have explicit Hangar / Retro-Futurism
    overrides in `hangar-ui.css` / `retro-futurism-ui.css`
- FLOW never mutates Task data except creating a Task, writing node coordinates / fixed, or
  linking/removing a dependency; all mutations reuse the existing store actions

Calendar:

- data builder: `features/todo/calendar.ts` (pure, no Vue/store imports)
- session adapter: `features/todo/useTodoCalendar.ts`; current month and selected day are kept for
  the current app session and are not written to `todos.json`
- page: `views/todo/TodoCalendarView.vue`
- layout: Header, then a two-column body — roughly 80% month calendar and the remaining column for
  the selected-day status and cards
- calendar: Monday-first week, 7 columns, dynamic 4/5/6 week rows; adjacent-month days are displayed
  muted and disabled and never contribute counts
- month controls: previous month, next month and `TODAY`; default month/day is the current month and
  today
- scope: all Projects in the current Workspace, including archived Projects
- three daily metrics:
  - `START`: `dueStartDate ?? createdDate`
  - `END`: `dueDate` only
  - `DONE`: `completedDate`
  - a Task can match several metrics on the same day; it still produces one card with multiple tags,
    while each metric count is incremented independently
- day cell: date number plus START / END / DONE counts; today and selected day have distinct states.
  Cells with `markCalendar` Tasks also get an accent tint and a vertical list of up to three Task
  titles. The mark date is `dueDate ?? dueStartDate`; titles are sorted by priority then title and
  capped at three. A Task without either date has no Calendar mark
- `markCalendar` is a Task-only boolean (schema 25, default `false`), toggled in `TASK SETTINGS`; it
  has no completion or dependency semantics and does not appear on TaskGroups
- right column: fixed selected-day header and three-metric status, followed by an internally scrolling
  card list. The page itself must not scroll because of card volume.
- cards: title, notes, Project title, archived marker and metric tags
- cards are keyboard-focusable buttons: clicking/Enter/Space emits `openTask(id)` and jumps to the
  Task in EDIT, switching Project when necessary
- ephemeral state: month and selected day survive browse-mode switches but reset when the app restarts

Kanban / Focus:

- data builder: `features/todo/focus.ts` (pure) and `features/todo/kanban.ts`
- store adapters: `useTodoFocus.ts`, `useTodoKanban.ts`
- scope: leaf Tasks from non-archived Projects; completed Tasks are excluded from the board and only
  counted in `DONE TODAY`
- due buckets: `OVERDUE`, `TODAY`, `NEXT 3 DAYS`, `NEXT 7 DAYS`, `LATER`, `NO DATE`
- `focusScore = priorityWeight * 2 + urgencyWeight`:
  - priority: high 3, normal 2, low 1
  - urgency: overdue 10, today 7, next3 4, next7 2, later 1, none 0
- columns are ordered by due bucket; cards within a column are sorted by score, due date, priority,
  created date and title
- cards are draggable between columns. Dropping a card calls `updateNode(id, { dueDate })` with
  `kanban.ts` → `todoKanbanDropDueDate`: `today` → today, `next3` / `next7` / `later` → today +3 /
  +7 / +14 days, `none` → `null`. `canTodoKanbanDrop` rejects `overdue`, so an overdue card can be
  dragged out but nothing can be dropped into OVERDUE; same-column drops are a no-op. The dragged
  card is dimmed and valid columns highlight through `is-drop-ready` / `is-drop-target`; click
  handlers ignore the click that follows a drag
- `TodoKanbanView.vue` card clicks are read-only: clicking a card opens the Task in EDIT and switches
  to its Project; the saved EDIT filters are kept unless they would hide that Task, in which case they
  are reset so the clicked Task is selected and visible
- TODAY / NEXT 3 DAYS / NEXT 7 DAYS / LATER also render a `+` add tile after their cards (or at the
  start of an empty column). It opens the shared task modal with both Project and TaskGroup
  editable; `dueDate` is prefilled with `localDateOffset(0 | 3 | 7 | 15)`. OVERDUE and NO DATE stay
  add-free because they have no meaningful default due date
- `NewTodoInput.projectId` lets the KANBAN modal create into a Project other than the active one;
  `createNode` resolves that Project, validates the parent Group against it and updates its activity
  timestamp without switching the active Project
- Dashboard `TODAY BRIEF` renders the Worker output and falls back to the focus builder while the
  output is missing or unavailable. Business / Sci-Fi use the sequential borderless list, Hangar
  uses its own technical-poster branch and Retro-Futurism uses the paper engineering-log branch. The whole surface is a single
  link to Tasks → KANBAN, with no
  nested action. Business keeps the existing blue focus tile (`--accent-fill` / `--on-accent` /
  OrbitArt), while Sci-Fi, Hangar and Retro-Futurism reuse their existing focus slots. The widget's
  tokens are overridden from the host tile via `:deep()`
- the board and Dashboard Today Brief intentionally exclude archived Projects

Dashboard summary widgets:

- contract / registry: `features/dashboard/summary.ts`
- host: `views/dashboards/widgets/DashboardSummaryWidget.vue`
- a module owns its widget component and receives only `variant`; Dashboard owns placement
- current default widget: `DashboardTodoBriefWidget.vue` (`tasks-brief`); the older
  `DashboardTaskFocusWidget.vue` (`tasks-focus`) remains registered but is no longer mounted
- Hot is intentionally not registered yet; adding it later should only add a registry entry and a
  Dashboard slot, not import Hot internals into the Dashboard
- Dashboard remains a coarse overview; detailed task work stays in Tasks

TODO module contract:

- theme pages (`TodoBusinessView.vue`, `TodoSciFiView.vue`) own the top bar and mount one browse
  surface at a time; shared mode state is the only switch between them
- EDIT reads/writes through `useTodoView` + the store; STATS, GANTT, CALENDAR and KANBAN are
  read-only consumers (KANBAN can navigate into EDIT but does not mutate Task data). LOOP edits
  templates through store actions and never creates Tasks from the view
- Dashboard Today Brief is a dashboard summary consumer; it never becomes a second task editor
- completed Tasks are read-only at both the view and store layer; `toggleTask` is the only way back
  to an editable state
- new data aggregation belongs in a pure `features/todo/*.ts` builder plus a thin composable;
  presentational Vue files should not mutate the document
- persisted data: schema 25 Tasks with `tagIds`, `link`, `dependsOn`, `isMilestone`, `markCalendar`, `flowX`, `flowY`, `fixed`, `dueStartDate`, `dueDate`, `createdDate`,
  `completedDate` and `loopTemplateId`; `filter` at document root (`status`, `priority`, `query`,
  `tags`, `tagMatch`); Project `collectionId`, `lastActivityAt`, `tagTemplateId` and `tagSingle`;
  `collections`; custom `tagTemplates` (with `singleTag`) and `lastTagTemplateId`; `trash`
  snapshots; recurring `loops` (with `enabled` and `completedCount`)
- ephemeral UI: browse mode in localStorage; Gantt range/scope/length in a session composable;
  Calendar month/selected day in a session composable; the Undo toast in the store session
- archived Projects: editable views are read-only; stats totals include them but ranking omits them;
  Gantt and Calendar include them with an `ARCHIVED` marker
- adding a new browse mode requires: extend `TODO_BROWSE_MODES`, add the switch option, add a branch
  in both theme pages, and add the new surface; do not duplicate the top bar
- further detail for any surface should be documented here first; the large theme views remain a
  layout shell rather than the source of truth for data behavior

Task collection (removed in schema 9; unrelated to Project Collection):

- schemas 2–8 stored a root-only `collection` string on nodes and filtered on it
- `Project` + `TaskGroup` already express the same grouping, so schema 9 drops the field from
  nodes and from the document filter; there is no replacement field
- the v8 → v9 migration deletes the key, and `sanitizeTodoFilter` / `sanitizeTodoNode` ignore it,
  so a hand-edited schema 8 document cannot reintroduce it
- schema 17's `collections` / `Project.collectionId` is a different, Project-level classification
  added much later; it is not the old Task `collection` field

Persistence:

- document key `todos` via `window.ditto.documents`, scoped to the current Workspace
- schema version `20`: `{ projects, collections, items, filter, tagTemplates, lastTagTemplateId,
  trash, loops }`; items carry `projectId`, Tasks carry `tagIds`, `link`, `dueStartDate`,
  `createdDate`, `completedDate` and `loopTemplateId`, Projects carry `collectionId`,
  `lastActivityAt`, `tagTemplateId` and `tagSingle`, `trash` carries soft-deleted subtree snapshots,
  and `loops` carries recurring-task templates (`enabled`, `completedCount`). Completed Tasks with
  a `loopTemplateId` are retired, never kept as DONE rows
- Today brief uses a separate key `todo-brief`, schema 2. Its own sanitizer validates timestamps,
  arrays, task refs, due dates and lengths. It is a regenerable Worker output and is intentionally
  outside the TODO migration chain; a corrupt or schema-1 document falls back to empty output and
  never affects `todos.json`. Refresh settings and provider binding live in the app-level Worker
  config, not here
- Workspace export/import includes `todo-brief.json` because it lives under `modules/`; module import
  of `todos` does not touch it, and the next Worker fingerprint check regenerates a now-stale brief
- v19 data receives `completedCount: 0` on every template and retires completed Tasks carrying a
  `loopTemplateId` into that counter; v16 data receives `collections: []` and `collectionId: null`
  on every Project; v15 data receives
  `filter.tags: []` / `filter.tagMatch: 'any'`; v14 data receives `link: null` on every Task; v13
  data receives `trash: []`; the older chain follows the migration list below
- v12 data keeps every existing task tag (projects and custom templates default to `MULTIPLE`) and
  gains `tagSingle: false` / `singleTag: false`; v11 data receives `tagIds: []` on every Task; v10
  data receives an empty `tagTemplates` list,
  `lastTagTemplateId: builtin-dev` and binds every existing Project to the built-in development
  template; v9 data retires the legacy
  `project-default`: an empty one is dropped, and one that still holds tasks is renamed to a fresh
  id so every task keeps its project; v8 data loses `collection`; v7 data receives
  `dueStartDate: null`; v6 data receives `lastActivityAt` seeded from each Project's latest
  task `createdAt` / `completedAt`; v5 data receives the default document filter; v4 data receives
  derived calendar dates; v3 data (flat items without projects) migrates into the legacy project,
  which v9 → v10 then converts; v2/v1 data follow the earlier chain first
- migration chain: v1 → v2 adds collection, v2 → v3 adds node type/parentId, v3 → v4 adds Projects,
  v4 → v5 adds Task date fields, v5 → v6 adds the document filter, v6 → v7 adds Project activity
  timestamps, v7 → v8 adds the optional Task expected start date, v8 → v9 drops collection,
  v9 → v10 removes the automatic default project, v10 → v11 adds tag templates,
  v11 → v12 adds Task tag ids, v12 → v13 adds the template reference default and per-project
  tag mode, v13 → v14 adds the empty task recycle bin, v14 → v15 adds the optional Task link,
  v15 → v16 adds the persisted tag filter (`tags: []`, `tagMatch: any`), v16 → v17 adds Project
  collections (`collections: []`, `collectionId: null`), v17 → v18 adds recurring templates
  (`loops: []`) and `loopTemplateId: null` on every Task, v18 → v19 adds `enabled: true` to every
  template, v19 → v20 adds `completedCount: 0` to every template and retires completed generated
  Tasks into that counter
- writes serialize the whole document to plain JSON before crossing IPC: nested Vue reactive
  proxies (such as `tagIds`) are not structured-cloneable, and an unnormalized payload makes the
  debounced save fail silently in the status bar
- filter mutations use the same debounced persist path as task changes, so closing the app preserves the current TODO view
- migration writes create a versioned backup in the Workspace `backups/` directory
- sanitize on load; 120 character project title, 2000 character description, 200 character node title, 4000 character notes
- sanitize keeps the stored project order, creates no project, and drops nodes whose project is missing
- collections are sanitized to unique ids and case-insensitive unique titles (80 chars); a Project
  `collectionId` that does not resolve is cleared to `null`
- trash sanitize drops entries whose Project is gone, entries without their subtree root, duplicate
  entry ids, and snapshot nodes that collide with live ids; `pruneTodoTrash` applies the 30-day
  window on hydrate
- sanitize validates Task `link` through `sanitizeExternalUrl`; a value that is not absolute
  http(s), contains credentials, or exceeds 2048 characters becomes `null`
- filter tag ids are deduplicated, capped and validated against the workspace's known tags;
  `tagMatch` falls back to `any` for unknown values
- custom tag templates are sanitized (80-character names, 60-character tag titles, hex colours,
  icon ids) and project bindings to unknown templates are cleared; task `tagIds` are deduplicated
  and filtered against the workspace's known tag ids (max 12 per task); template `singleTag` and
  project `tagSingle` are booleans that default to `false` when absent
- invalid parents, cross-project parents, non-group parents and cycles are repaired to root nodes on load
- mutations trigger a short debounced write; UI stays optimistic
- switching Workspace flushes pending writes before the main process changes scope

Filtering:

- all filters operate inside the active Project
- string search across title and notes
- status: ALL / OPEN / DONE
- priority: ALL / HIGH / NORMAL / LOW
- tags: multi-select across all templates; `ANY` matches at least one selected tag and `ALL` requires
  every selected tag. The selected ids and match mode live in the persisted document filter. Groups
  are pruned when no descendant Task matches, exactly like the priority filter.
- TaskGroups are not pruned by task status, but empty groups and groups whose leaf Tasks are all
  done are hidden by default (`features/todo/group-visibility.ts`). `SHOW FINISHED` / `HIDE FINISHED`
  in the toolbar toggles them back in; the state is session-only.
- the DONE filter and the completed-day view explicitly ask for completed work, so fully completed
  groups stay visible there; empty groups still require the toggle in every view
- task-level filters (priority, tags, text search) still prune a group when neither the group title
  nor a descendant matches
- a group whose leaf tasks are all done keeps its row and shows the solid check marker when visible
- changing a filter expands every Group once (`expandAllGroups`), so matches are visible immediately;
  after that a Group can still be collapsed manually while the filter stays active
- filter state lives at the document root as `filter: { status, priority, query, tags, tagMatch }`
- the store is the single source of truth for filters; `useTodoView` exposes computed bindings and writes changes back through `updateFilter`
- the document filter is restored on app start and when switching Workspace
- the right-side `FILTER STATE` panel displays the current filters and a `REFRESH` button resets them
- selecting a Task or TaskGroup hides `FILTER STATE` and `LOCAL PROGRESS` so the right column stays focused on the editor
- the priority filter uses `TodoFilterSelect`, a theme-aware custom menu (no native white popup)
- selection clears when the selected node leaves the visible set or the active Project changes;
  the exception is a Task that was just completed while a filter hides it — the selection stays so
  the read-only completed card remains visible until the user picks something else

Creation:

- `NEW TASK` / `NEW NODE` opens a root modal for the active Project
- the modal can switch between `TASK` and `TASK GROUP`
- `ADD SUBTASK` opens the same modal with the selected group as parent
- Enter submits; Esc closes; title is required
- a new empty TaskGroup turns `SHOW FINISHED` on so it appears without touching the current filter;
  a new Task that a priority / text filter would hide clears the filter and both kinds scroll
  themselves into view, so creation never looks like a failure
- archived Projects hide the creation actions and reject node mutations in the store

## Feature: Notes / Markdown

Files:

- contract / path rules: `src/shared/notes.ts`
- main-process store: `src/main/tools/notes-store.ts`; portable archive:
  `src/main/tools/notes-archive.ts`
- IPC / preload: `src/shared/ipc.ts`, `src/main/index.ts`, `src/preload/index.ts`
  (`notes:*` and `fonts:list`)
- renderer model / repository / store: `src/renderer/src/features/notes/`
  (`model.ts`, `store.ts`, `repository.ts`, `editor-fonts.ts`)
- page and components: `src/renderer/src/views/notes/` (`NotesView.vue`,
  `NotesTree.vue`, `NotesTreeIcon.vue`, `NotesEditor.vue`,
  `NotesSourceEditor.vue`, `NotesOutlinePanel.vue`, `NotesIconModal.vue`,
  prompt / confirm / conflict / settings modals, `notes.css`, `notes-code.css`)
- QA: `scripts/qa/notes-fixture.mjs`, `notes.mjs`, `notes-matrix.mjs`; tests:
  `tests/notes.test.ts`, `tests/notes-store.test.ts`,
  `tests/notes-archive.test.ts`, `tests/workspace-notes.test.ts`

Data model:

- root: `<workspace-folder>/notes/`; it is created lazily on the first list or
  mutation and is intentionally outside `modules/`
- tree entry: `{ path, name, kind: 'file' | 'folder', updatedAt, mtimeMs, size,
  iconId, children? }`; `path` is a POSIX-style path relative to the notes root,
  `iconId` is a pool id or `null`, and the renderer never receives an absolute
  path
- file contract: `{ path, name, content, updatedAt, mtimeMs, size }`; only
  `.md` / `.markdown` files are listed and editable
- notes files still have no schema version, JSON envelope or merge path: the
  folder and file names are the data. The hidden metadata sidecar
  `notes/.ditto/notes.json` is the exception (`schemaVersion: 1`, `icons` map)
  and is read/written only by `NotesStore`
- portable archive (`NotesArchive` in `src/shared/notes.ts`): version 1 with
  `folders`, `files` (`path`, `content`, optional `mtimeMs`) and `icons`. Embedded
  optionally in `WorkspaceBundle.notes`; validated by `isNotesArchive` before any
  write. Empty folders are explicit; hidden / symlink / non-Markdown entries are
  skipped; icon ids use the icon-pool pattern
- hidden names (leading `.`), symlinks, non-Markdown files, reserved Windows
  names (`CON`, `NUL`, `COM1`, ...), trailing dots / spaces, invalid path
  characters and names over 120 characters are rejected or skipped
- limits: 5 MB per file, 2 MB metadata, 25 MB Notes archive, 32 levels, 5000
  entries; max 120 chars per name

Path and file rules:

- `normalizeNotesPath` accepts only relative POSIX segments; it rejects
  `..`, empty segments, backslashes, absolute paths, drive letters, control
  characters, hidden segments and invalid Windows names
- `normalizeNotesName` trims create/rename input and applies the same segment
  rules; files without an extension get `.md`, folders may not end in `.md`
- every operation resolves the target under the notes root and walks each path
  component with `lstat`; a symlink anywhere in the chain is rejected
- reads strip a UTF-8 BOM and reject NUL bytes; writes are temp-file + rename
  (copy fallback for Windows) and check the previous `mtimeMs`
- `write` returns `saved`, `conflict` (external modification) or `missing`
  (file removed); the renderer pauses autosave on conflict/missing until the
  user resolves it
- deletes are delegated to `shell.trashItem` when available; the store falls
  back to `rm` only when no trash callback was injected (tests)
- `resolvePath` validates a relative entry and returns its absolute path to the
  main-process `notes:reveal` handler, which calls `shell.showItemInFolder`; the
  renderer never receives the absolute path
- icon ids must match the icon-pool `ICON_ID_PATTERN`; `null` / empty removes
  the override. `setIcon` validates the target exists and writes the metadata
  atomically; `rename` / `move` remap every exact path and descendant key, and
  `remove` clears the target and its descendants from the map

Main `NotesStore`:

- constructed once with `getWorkspaceRoot: () => workspace.getCurrentRootPath()`
  so a workspace switch is picked up without re-instantiating the store
- methods: `list`, `read`, `write`, `createFile`, `createFolder`, `rename`,
  `move`, `setIcon`, `remove`
- every successful mutation calls `onNotesChanged`, wired in `index.ts` to
  `WorkspaceManager.touchCurrent()`. Notes live outside the module store, so
  bumping `workspace.json.updatedAt` is what lets folder-cloud status detect a
  native note edit; a manifest-write failure only logs and never fails the note
  operation
- metadata helpers: `readMeta` / `writeMeta` (atomic, schema 1, `.ditto` must
  not be a symlink), `remapIcons`, `clearIcons`; corrupt or unsupported metadata
  falls back to an empty map instead of breaking the tree
- `list` reads metadata once and attaches `iconId` to each entry; the metadata
  folder itself is hidden from the tree
- `move` reuses `canMoveNotesEntry`; it refuses the same folder, a folder into
  itself and a folder into a descendant. Renaming a folder keeps its subtree
- create uses `flag: 'wx'` so duplicate names cannot race; rename/move check
  the destination first
- listing sorts folders before files and uses numeric-aware, case-insensitive
  ordering; folder expansion and selection are renderer state, not disk state
- no arbitrary filesystem browsing: the renderer can only address a validated
  relative path through `window.ditto.notes`

IPC / renderer state:

- channels: `notes:list`, `notes:read`, `notes:write`, `notes:create-file`,
  `notes:create-folder`, `notes:rename`, `notes:move`, `notes:set-icon`,
  `notes:reveal`, `notes:remove`, `fonts:list`
- `features/notes/repository.ts` wraps `window.ditto.notes`;
  `features/notes/store.ts` owns the reactive state and autosave
- localStorage keys are UI-only: `ditto:notes:last-file:<workspace-id>`,
  `ditto:notes:mode`, `ditto:notes:tree-width`, `ditto:notes:tree-collapsed`,
  `ditto:notes:wide-mode`, `ditto:notes:outline-side`,
  `ditto:notes:outline-enabled` (per-note map),
  `ditto:notes:expanded`, and
  `ditto:notes:editor` (body family, code family, font size, tab size, toolbar
  and slash-menu switches). They never enter the Workspace or the Markdown files
- opening a note flushes the previous draft; switching files/workspaces and
  hiding the window flush pending edits. The store serialises saves through one
  promise chain, debounces edits by 800 ms and keeps `saved / dirty / saving /
  error / conflict / missing` states
- `reloadNotesStore` reads the tree and the active file; it does not run for an
  unused Notes module, so switching workspaces never creates `notes/` unless
  Notes has been opened
- `hydrate` is idempotent and flushes before reloading on a remount; an
  unresolved conflict/missing draft is preserved rather than overwritten
- `WorkspaceLifecycle.beforeSwitch` / `beforeSnapshot` flush Notes;
  `afterSwitch` reloads only when the Notes store was already hydrated.
  `beforeSnapshot` / Git `beforeSync` / folder-cloud `beforeSnapshot` also refuse
  an unresolved Notes conflict. Cloud pull and Git after-sync reload Notes when
  hydrated. An unresolved conflict/missing draft makes `beforeSwitch` throw, so
  the workspace switch aborts instead of writing the draft against another
  workspace's path
- conflicts offer `RELOAD FROM DISK` / `OVERWRITE DISK`; missing files offer
  `RECREATE FILE` / `DISCARD DRAFT`. External changes are detected by mtime, not
  by a file watcher

Editor:

- WYSIWYG: Tiptap 3 `StarterKit` + `@tiptap/markdown` + `TaskList` /
  `TaskItem` + `Table` / `TableRow` / `TableHeader` / `TableCell` +
  `Placeholder`. Headings 1–6, bold/italic/strike, inline code, code blocks,
  blockquote, ordered/bullet/task lists, links, tables, horizontal rules
- code blocks: `StarterKit.codeBlock` is disabled and `CodeBlockLowlight` with
  `lowlight.createLowlight(common)` supplies highlighting. `notes-code.css` is
  imported **after** every theme stylesheet and implements the Visual Studio
  classic Light / Dark palettes (`#ffffff` / `#1e1e1e` backgrounds, VS keyword /
  string / comment / number / function / type / variable colours). This is a
  deliberate theme exception: the code block is an editor surface, while border
  radius and outer shape still come from the active Ditto theme
- code-block editing: `enableTabIndentation: true` and the user-selected
  `tabSize` (2 / 4 / 6) make Tab and Shift+Tab indent / dedent inside a code
  block instead of moving focus; changing the setting updates the live extension
  options. `editorProps.handleKeyDown` intercepts plain Enter in a code block and
  inserts the current line's leading whitespace after the newline. The toolbar
  shows a language select only while the cursor is in a code block; it uses
  `lowlight.listLanguages()` plus the current attribute and writes
  `codeBlock.language`, which also updates the Markdown fence
- math: `@tiptap/extension-mathematics` + KaTeX. It parses `$...$` inline and
  `$$...$$` block math from Markdown, serializes back to the same syntax, and
  renders through KaTeX node views. The toolbar has inline/block math buttons
  that insert an empty formula node and enter the in-place editor; editing an
  existing formula is also in place. Inline math uses
  `extensions/EditableInlineMath.ts`: clicking swaps the
  rendered KaTeX for a small inline input; Enter or blur commits, Esc cancels.
  Block math uses `extensions/EditableBlockMath.ts`: clicking keeps the block in
  place and reveals a textarea under the live KaTeX preview; Enter or blur
  commits, Shift+Enter inserts a newline, Esc cancels, and the inline REMOVE
  action deletes the node. Slash-menu math items insert an empty node and enter
  these editors directly instead of opening a popover.
  `katexOptions` uses `throwOnError: false`, `strict: 'ignore'`, `trust: false`.
  The block wrapper is a transparent, borderless centered
  `width: 100%; max-width: 780px` surface with `margin: auto`;
  `.block-math-inner` and the KaTeX node use `text-align: center`, while
  `overflow-x: auto` handles formulas wider than the column. QA measures both
  the wrapper and the rendered formula center against the prose center, and
  asserts that the wrapper keeps a transparent background and zero border.
  `katex/dist/katex.min.css` and its fonts are bundled with the Notes chunk
- typography: `editor-fonts.ts` stores arbitrary family names (empty = theme
  default), resolves them to a quoted CSS stack with a theme fallback, and
  clamps font size to 12–24px. The renderer obtains installed families through
  `window.ditto.fonts.list()` (main-process `font-list`; 190 fonts on the QA
  machine) and feeds them to native `<datalist>` suggestions; users can also type
  any family. The store persists
  `{ bodyFont, codeFont, fontSize, tabSize, showToolbar, slashMenu }` under
  `ditto:notes:editor`; `NotesView` maps typography to `--notes-editor-font`,
  `--notes-code-font` and `--notes-editor-size`, and passes `showToolbar` /
  `slashMenu` to `NotesEditor`. Body font applies to prose, code font applies to
  inline code / code blocks / SOURCE, and the single size scales every Markdown
  text size (headings and code use `em`, SOURCE uses a `calc`). Headings keep the
  theme display face on purpose.
- `/` insert menu: typing `/` in a non-code paragraph inserts the slash and opens
  a floating command menu anchored to the caret. The query is the text between
  the slash and the cursor, and filtering is English-only: stable ids such as
  `text`, `header1`–`header4`, `table`, `image`, `video`, `file`, `math-block`
  plus English keywords match; Chinese labels are display-only. Arrow Up/Down
  wraps the active row, Enter applies it, Esc or a click outside closes the menu
  and removes the `/query` trigger. Applying an item deletes the trigger and runs
  the same Tiptap command as the toolbar (headings, lists, quote, code, table,
  divider, media picker); `math-inline` / `math-block` instead insert an empty
  `inlineMath` / `blockMath` node and immediately enter its in-place editor, with
  no floating math panel. `NotesSlashMenu.vue` owns presentation and
  `slash-menu.ts` owns the pure list / filter / navigation helpers; the menu and
  the formatting toolbar are independent, so users can enable either or both.
- Markdown text is the single persisted form. The editor serializes on every
  transaction (`editor.getMarkdown()`), then the store debounces the disk write;
  loading a file parses Markdown into Tiptap. Markdown syntax that Tiptap does
  not model can be normalized when switching from SOURCE to WYSIWYG; SOURCE
  edits themselves are saved verbatim
- draft echo guard: the `watch` compares the raw `modelValue` with the last
  emitted Markdown before running `stripEmptyVideoBlocks`. That helper also
  collapses 3+ newlines, which is legitimate inside table Markdown; applying it
  to every echoed prop called `setContent` on each keystroke and moved the caret
  to the end of the document. Empty drafts initialize from an explicit paragraph
  document instead of `''`, because the Markdown extension leaves an empty
  string as empty HTML and the editor could keep a stale media atom
- editor layout: horizontal padding lives on `.notes-editor__scroll`, while
  `.notes-prose` is the centered 780px (wide mode 1180px) content column. Padding
  inside the contenteditable surface let clicks in the wide margin put a caret
  at document start; keeping it outside means those clicks no longer focus a
  caret in the text column
- table cell clicks: the Markdown table is a ProseMirror NodeView, and its default
  mouseup path does not update the selection when the click lands in another cell.
  `NotesEditor` resolves table-cell mousedown with `view.posAtCoords` and
  dispatches `TextSelection.near` before the regular mouse flow. QA clicks the
  first, third and second cells, adds a row and asserts the caret follows each
  cell
- Techwear focus ring: the theme's global `:focus-visible` uses `--tw-neon`; the
  Notes contenteditable host is a text surface, so `techwear-ui.css` explicitly
  clears `.notes-prose:focus` / `.notes-prose:focus-visible` outlines. QA asserts
  the computed outline style is `none` while editing a table
- block media / formula Enter: when a `fileImage`, `fileVideo` or `blockMath`
  atom is selected as a NodeSelection, Enter creates or reuses an empty
  paragraph at the selection's `to` position and places the caret inside it.
  This prevents ProseMirror's default split from inserting the paragraph above
  the atom; typed text always starts below the selected block
- SOURCE: CodeMirror 6 `basicSetup` + `markdown()` + line wrapping. A custom
  `HighlightStyle` uses only theme tokens (`--text`, `--text-soft`, `--text-faint`,
  `--accent`, `--danger`) so Retro-Futurism stays within its three colours and
  Techwear stays neutral
- multimedia: three Tiptap extensions in `views/notes/extensions/`:
  - `FileImage` is a block atom stored as standard Markdown
    `![alt](files/ref/<id>.<ext>)`. It renders through `ditto-file`; missing or
    external images are not loaded. `renderHTML` wraps the `<img>` in
    `.notes-media.notes-media--image` and appends the shared `.notes-media__expand`
    button (inline Lucide SVG). The wrapper is presentation only: Markdown
    serialization still uses `renderMarkdown`, and `parseHTML` still matches
    `img[data-file-ref]`.
  - `FileVideo` is a block atom stored as a `ditto-video` fenced block:
    ````text
    ```ditto-video
    files/ref/<id>.<ext>
    ```
    ````
    It renders a native `<video controls preload="metadata">` through
    `ditto-file`; no media library is added. `ditto-file` now answers Range
    requests with 206 so Chromium can seek / stream video. It uses the same
    `.notes-media.notes-media--video` wrapper + `EXPAND` button. The fenced form is
    used because Markdown has no standard video syntax; SOURCE mode shows the
    path and WYSIWYG / SOURCE round-trip through `parseMarkdown` /
    `renderMarkdown`. Only known video extensions (`mp4` / `webm` / `mov` /
    `m4v` / `ogv` / `mkv`) create this node; an invalid / empty `src` renders a
    hidden span instead of a zero-length `<video>`. `stripEmptyVideoBlocks`
    removes empty `ditto-video` fences on load, so old notes with the
    zero-length video bug self-heal and autosave without the empty fence.
  - `FilesLink` extends Link. Links whose destination parses as
    `files/ref/<id>.<ext>` render as `a.notes-file-link` cards with a 42px
    `ditto-thumb` thumbnail, type badge, border and background; ordinary
    http(s) links keep the Link mark appearance. `renderHTML` sets
    `--notes-file-thumb`; CSS uses `ditto-thumb` plus a document-icon fallback
    layer. `ditto-thumb` returns a transparent PNG when a preview is missing,
    so the card/fallback never produces a broken image or 404 console error.
- media viewer entry: `.notes-editor` also handles `click`. A click on
  `.notes-media__expand` reads `data-file-ref` from the wrapper, parses the
  stable id and calls `openMediaViewer({ fileId, ext })`; the tool-layer viewer
  then resolves the real name / MIME / size from the Files manifest. ProseMirror
  would otherwise move the caret or start a node drag on the button, so
  `editorProps.handleDOMEvents.mousedown` prevents the default for that button.
  The image / video `EXPAND` label appears on hover and on keyboard focus.
- multimedia context menu: `.notes-editor` handles `contextmenu`; a right-click
  on `.notes-media`, `.notes-file-image`, `video.notes-file-video` or
  `a.notes-file-link` opens the shared `.notes-menu` popover with a `DELETE`
  item. Because the image / video node's DOM root is now the `.notes-media`
  wrapper, the handler calls `posAtDOM` on that wrapper (with the old `pos - 1`
  fallback) before deleting the atom. A file link is removed by deleting its
  text range; the expand button itself does not open the menu. The scrim closes
  on outside click and the menu reuses the Notes tree context-menu theme surface.
- links allow absolute `http(s)` and workspace-relative `files/ref/...`;
  clicking a normal link opens the system browser through
  `window.ditto.shell.openExternal`. A `files/ref` link is intercepted by
  `handleClick`: image / video / audio open in the tool-layer media viewer,
  other types keep `window.ditto.files.open`. Relative links other than
  `files/ref`, remote images and Mermaid are not part of this stage
- toolbar actions go through Tiptap commands; the toolbar has `IMAGE`, `VIDEO`
  and `FILE` buttons that open the shared FilePicker (`mode="image"` for
  images, locked `video` type for video, file mode for attachments). The link
  popover inserts a link or applies it to a selection; math buttons insert an
  empty inline / block formula and edit it in place. Ctrl+B/I and other standard
  ProseMirror/CodeMirror bindings remain available
- editor font family / size are controlled by `state.editor` and the Notes
  settings modal. File/folder icons are provided by `NotesTreeIcon`, which
  renders `AppIcon` for an `iconId` and falls back to Lucide file/folder icons

Surface:

- `NotesView` is a full module page: top bar, resizable/collapsible file tree,
  document header (breadcrumb, save state, Wide mode toggle, per-note outline
  toggle, WYSIWYG/SOURCE switch), editor body, word/character/line footer.
  Functional chrome labels are roughly 9–9.5px and tree row names 13.5px; the
  editor body is independently controlled by the user's Markdown font size
  (15px default) so UI readability and document density can be tuned separately.
- Wide mode toggles `.notes-view.is-wide`: WYSIWYG content max width 780 → 1180px
  and horizontal padding 54 → 34px; SOURCE max width 920 → 1400px and padding
  40 → 28px. The flag is persisted in localStorage.
- tree actions: create note/folder, rename, reveal in the OS file manager
  (`SHOW IN FOLDER`), delete, drag into a folder or the root drop bar, context
  menu, and `SET ICON`; the selected row is an accent surface, not a black
  inversion
- `NotesIconModal` hosts the shared `IconPicker` and writes the chosen
  `iconId` through `NotesStore.setIcon`; `body.notes-icon-picker-open` raises the
  shared picker panel above the Notes modal. `REMOVE ICON` saves `null` and
  restores the default Lucide icon
- `NotesOutlinePanel` is a hover-revealed floating overlay in `.notes-doc-body`:
  fixed 300px width, 13.5px heading labels, auto height up to
  `min(60vh, 520px)` (the body scrolls past that), vertically centered,
  `surface-raised` / border / popover shadow, and ATX heading items with H1–H6
  indentation. The document-header outline button is a per-note enable switch
  (default on, persisted in a localStorage map); when off both the handle and
  panel are removed. When on, a narrow dashed edge handle (left or right,
  configured in Settings) reveals it on `mouseenter`; `mouseleave` hides it
  after 160ms. There is no persistent panel-open button or close button.
  `notesOutline(markdown)` skips fenced code and block math, strips inline
  Markdown, and reports one-based source lines plus a rendered-heading index.
  A click scrolls the WYSIWYG heading (text match, index fallback) or calls the
  exposed `NotesSourceEditor.scrollToLine`; the side and per-note enable map are
  persisted in localStorage. Hangar overrides the panel with its panel material:
  no border, 6px radius, soft panel shadow and a black header bar.
- the Notes settings modal has a typography group: free-text body / code font
  inputs with installed-system-font datalists and `THEME` clear buttons, code tab
  size 2 / 4 / 6, an outline side (left / right), 12–24px Markdown size, a live
  preview, and a compact RESET action in the group head. An INSERTION group
  exposes independent FORMATTING TOOLBAR and SLASH MENU OFF / ON controls. It
  writes family names, size, tab size and both insertion switches to
  `localStorage`; changing a control applies immediately behind the modal.
  File/folder icons live in the tree context menu. A compact scope line explains
  `<workspace>/notes/` and Workspace export / cloud inclusion; the old
  empty-state contract card was removed so the modal fits 1120×720
- theme material: Business/Sci-Fi use semantic tokens; Hangar gets white plates,
  black header bars, 6px radii and soft shadows; Retro-Futurism gets paper, 1px
  ink rules, square controls and red signals; Techwear gets glass, bevel
  corners and neutral selection, with neon reserved for the primary action.
  These live in `hangar-ui.css` / `retro-futurism-ui.css` / `techwear-ui.css`;
  no page or workflow is forked. The slash menu follows the same materials:
  Hangar white plate + black search bar, Retro paper + ink rules, Techwear glass
  + clipped corners; Business / Sci-Fi use the token popover. The VS code block
  palette is the one explicit independent surface; math nodes and the icon modal
  use theme tokens

Tests / QA:

- `tests/notes.test.ts` covers path/name validation, extensions, icon ids,
  sorting, flattening, move guards, breadcrumbs, unique names, word stats,
  typography family / size / tab normalization, the Markdown outline parser and
  the Notes archive validator;
  `tests/notes-store.test.ts` covers the real fs store (create, list, read,
  write, conflict, missing, BOM, hidden/non-Markdown filtering, rename/move,
  icon persistence / remapping / cleanup, trash deletion and symlink rejection);
  `tests/notes-archive.test.ts` covers export/import, empty folders, icon
  metadata and traversal rejection; `tests/workspace-notes.test.ts` verifies
  `.ditto` export/import round-trips the Notes tree. `tests/git-sync.test.ts`
  covers Git staging, remote validation and pull of `notes/`.
  `tests/notes-multimedia.test.ts` covers the FileImage / FileVideo / FilesLink
  Markdown round-trip; `tests/notes-table.test.ts` covers table Markdown
  round-trip and the empty-Markdown document shape; `tests/notes-slash.test.ts`
  covers English id / keyword filtering, Chinese-label non-matching, wrapping
  arrow navigation and group order.
- `npm run qa:notes` uses `scripts/qa/notes-fixture.mjs` to write a workspace
  containing only `notes/` (no `todos.json`) and renders eighteen surfaces per
  theme: WYSIWYG, hovered outline, icon pool picker, applied custom icon, SOURCE,
  Settings, context menu, collapsed tree, New Note, the conflict modal, the
  FilePicker, the multimedia note, the image Media Viewer, the video Media Viewer,
  the multimedia context menu, the empty-note caret, the table-editing view and
  the slash insert menu. The fixture
  contains a fenced JS block and inline / block KaTeX expressions so the code
  palette and math rendering are visible in the standard editor shot. It also
  inserts text in SOURCE, waits for the on-disk file to contain it, checks that
  WYSIWYG renders it, writes the file externally, types again and waits for the
  conflict modal; the icon flow selects a pool icon and verifies the
  `notes/.ditto/notes.json` entry, the math flow clicks an existing formula,
  checks the inline editor value, closes it with Esc, then inserts another inline
  formula through the toolbar and checks the KaTeX node count, the Settings flow
  types an arbitrary
  `Arial` body font / `Cascadia Code` code font, sets tab size 4 and 20px,
  switches the outline side left then right, toggles the formatting toolbar and
  slash menu off / on and checks both DOM state and localStorage, verifies
  computed styles and the persisted localStorage value and panel side class, then
  resets, and the code / outline flow toggles the per-note outline off (handle
  removed) and on again, hovers the edge to show the outline, leaves to hide it,
  checks Wide mode's 1180px / 780px max width, switches the fence language,
  checks Tab indentation and Enter auto-indent. The multimedia flow clicks the
  image / video `.notes-media__expand` buttons, double-clicks the inline video,
  clicks the native fullscreen hotspot, waits for the decoded image or video
  metadata and captures `media-viewer` / `media-viewer-video`. The table flow
  inserts a table, types into the first, third and second header/cell positions,
  adds a row, asserts the caret never leaves the table, asserts the editor host
  has no focus outline, and captures `table-editing`; the slash flow types `/`,
  checks the menu, filters `header`, moves with ArrowDown, closes with Esc,
  closes with an outside click, then filters `table` and inserts a table, and
  captures `slash-menu`; the empty-note flow creates a note and asserts the first
  block is a centered paragraph and the first typed character stays in that
  column. The fixture is disposable and never touches another module's data.
- Notes is not registered in `capture.mjs`'s `MODULE_GROUPS`: it has its own
  gate because the shared Tasks fixture seeds TODO data. `npm run qa:notes`
  remains the module gate; shared-layer changes still require the full
  `npm test` / `npm run qa:themes`.

## Tool layer

### JsonDocumentStore

- Root: `<current-workspace-folder>/modules`
- Contract: `src/shared/documents.ts`
- Main adapter: `src/main/tools/json-document-store.ts`
- Workspace facade: `src/main/tools/workspace-manager.ts`
- Renderer client: `src/renderer/src/tools/documents.ts`
- IPC bridge: `window.ditto.documents`
- Scope: the active workspace only; switching reloads module stores

API:

```ts
read<T>(key): Promise<JsonDocument<T> | null>
write<T>(key, data, options?): Promise<JsonDocument<T>>
delete(key): Promise<void>
list(): Promise<string[]>
```

Constraints and guarantees:

- flat key pattern `^[a-z0-9][a-z0-9._-]{0,63}$`
- no absolute or traversal paths
- 2 MB serialized limit
- schema version and ISO `updatedAt`
- previous document copied to `.bak` on overwrite
- schema upgrades also create a versioned workspace backup before writing
- temp-file write followed by rename; copy fallback on Windows
- storage stays inside the active workspace folder

This is intentionally not a general file editor. It is a small persistence tool
for feature state. File-editing tools will be added only when a feature needs
them; the AI provider is a separate, stateless tool contract.

### External links

- Contract/validator: `src/shared/links.ts`; renderer client: `src/renderer/src/tools/external.ts`
- IPC bridge: `window.ditto.shell.openExternal(url)` → `ditto:shell:open-external`
- Main adapter validates again with `sanitizeExternalUrl` before calling Electron `shell.openExternal`
- This is intentionally narrow: the renderer cannot launch arbitrary protocols, executables or
  files; a feature that needs a new URL kind must extend the shared allow-list explicitly

### AI provider

- contracts: `src/shared/ai.ts` (`AiConfig`, `AiMessage`, `AiChatOptions`, `AiChatResult`,
  `AiStreamEvent`, sanitizers, URL / endpoint helpers, model-list parsers)
- pure stream parsers: `src/shared/ai-stream.ts` (OpenAI SSE and Ollama NDJSON)
- main config store: `src/main/tools/ai/config-store.ts` → `<userData>/ai/config.json`
- main adapters: `src/main/tools/ai/adapters.ts`; provider selection / timeout / abort registry:
  `src/main/tools/ai/service.ts`
- IPC bridge: `window.ditto.ai` (`ditto:ai:*`); stream events use `ditto:ai:stream-event`
- renderer client: `src/renderer/src/tools/ai.ts`; tool page:
  `src/renderer/src/views/AiToolView.vue` at `#/tools/ai`, also reachable from the command palette
  (`Ctrl K` → `AI Console`)

Design:

- this is a stateless provider layer, not a session: callers pass
  `AiMessage[]` and receive one `AiChatResult`. Conversation persistence, context compression and
  tool-call loops are deliberately out of scope
- three providers share two adapters:
  - `ollama`: native `GET /api/tags` and `POST /api/chat` (NDJSON stream)
  - `openai`: `GET /v1/models` and `POST /v1/chat/completions` (SSE stream); used by DeepSeek and
    Custom Relay
- a configured base URL may be a service root or a pasted endpoint; normalisation strips
  `/api/tags`, `/api`, `/v1/models` and `/chat/completions`. A bare host gets `/v1` before the
  OpenAI path; any other non-empty base path (for example `/v1` or `/api/openai`) is used as-is
- `AiConfig` contains `activeProvider` plus one `{ baseUrl, apiKey, model }` per known provider;
  unknown provider ids are ignored rather than persisted
- config is application-global, never workspace data, and therefore never travels in a `.ditto`
  workspace or module export
- API keys are stored as plain text by explicit product decision; the file lives under userData
- all provider network traffic happens in the main process. The renderer cannot fetch a provider
  directly, which also avoids CORS for a local Ollama server
- chat always streams internally: the main process parses the wire format, forwards `thinking` /
  `token` events keyed by `requestId`, and returns the final result through the invoke response.
  `usage` and `finishReason` are included when the provider supplies them
- abort is a `requestId → AbortController` registry; an aborted request resolves as an `aborted`
  error that UI code can ignore
- provider requests pass through `AiRequestQueue`: a per-adapter FIFO (Ollama 1 concurrent,
  OpenAI-compatible 2). Worker and AI Console calls share capacity; an aborted queued request is
  removed immediately
- `AiChatRequest.consumerId` is optional; Worker calls provide their Worker id. A usage guard
  installed by the main process reserves a daily AI call against the Worker config and returns a
  `quota` error when the limit is reached. Console test calls have no consumer id and are not counted
- `AiService` caches a per-provider health snapshot (`ok`, `checkedAt`, `latency`, error) from the
  last model listing / test / chat and exposes it through `ai:status`; AI Console and WorkerHub read
  this cache instead of polling providers
- timeouts: 15 s for model listing, 5 min for chat. Network, HTTP, parse, config and missing-model
  failures are normalised into `AiErrorInfo`
- Ollama model listing is capability-aware: embedding and non-chat models remain visible but are
  disabled, so a model that cannot complete is never sent to `/api/chat`
- `AiChatOptions` supports temperature, max tokens, JSON mode, an Ollama `think` toggle and a
  per-request model override. The today brief uses JSON mode with `think: false` to keep structured
  output short and deterministic
- no session history, summarisation, session store or tool execution exists in this layer. A future
  chat / desktop-pet feature should add a session state machine and persistence on top of the same
  provider contract
- boundaries: no provider SDK, arbitrary proxy or custom headers yet; no automatic retries

### IconLibrary

- Contract: `src/shared/icons.ts` (`IconMeta`, `IconImportResult`, sanitizer)
- Main adapter: `src/main/tools/icon-library.ts`
- Renderer client/cache: `src/renderer/src/stores/icons.ts`
- Renderer component: `src/renderer/src/components/AppIcon.vue`; management UI:
  `src/renderer/src/components/IconLibraryPanel.vue`, hosted by `IconPoolView` at `/tools/icons`
  and opened from the command palette (`Ctrl K` → `Icon Pool`)
- Picker: `src/renderer/src/components/IconPicker.vue` is the reusable "icon dropdown" for forms
  (tag templates next). It is an anchored popup, not a modal: user icons first, search across
  id/name/keywords, 120 results per page, arrow keys + Enter, Esc / outside click close, and a
  `MANAGE ICONS` link to the tool page. `z-index: 160` keeps it above modal overlays (130) so it can
  be used inside the tag-template editor later.
- Tool surfaces are one route per tool (`/tools/icons`, `/tools/ai`); `/tools` redirects to the icon
  pool. WorkerHub is `/workers`, at the same level as Settings, not under `/tools` `AppIcon` stays the shared renderer for every tool.
- IPC bridge: `window.ditto.icons`
- Scope: application assets, not workspace data, so every module and workspace shares them

Storage:

- built-in: bundled `icons.json` (Lucide, 1,856 ids), read-only, imported into the main bundle
- user: `<userData>/icons/<id>.svg` plus `index.json` (`id`, `name`, `keywords`, timestamps, bytes)
- ids: built-in ids stay `lucide-id`; user icons use `user-<uuid>`; `index.json` is rebuilt from
  valid `user-*.svg` files when it is missing or corrupt
- single-colour normalization: when every `fill`/`stroke`/`stop-color` resolves to one colour, it is
  rewritten to `currentColor` so the icon follows the tag/theme colour; multi-colour icons and icons
  with `url(#…)` paint servers keep their palette. Applied on import and again on read, so icons
  imported before this rule also start following colours
- writes are temp-file + rename; the previous index is kept as `index.json.bak`
- limits: 128 KB per SVG, 80-character names, root `<svg>` and a `viewBox` required

Sanitizer rules (`sanitizeIconSvg`):

- allow-list of tags only: `svg/g/path/circle/ellipse/rect/line/polyline/polygon/defs/
  linearGradient/radialGradient/stop/use`
- allow-list of attributes (geometry, paint, gradients, `viewBox`, local `href`); no `style`,
  `class`, event handlers, `script`, `style`, `foreignObject`, `image` or `a`
- values may not contain markup, control characters, `javascript:`, `expression(`, `@import` or
  `data:` URLs; `url(...)` must be a local `url(#id)` and `href` must be `#id`
- numeric `width`/`height` synthesize a `viewBox` when it is missing
- applied on import *and* on read, so a hand-edited file cannot bypass validation

Rendering:

- `AppIcon` injects the sanitized SVG inline and scopes its ids by icon id before injection, so
  two icons cannot collide on `id` / `url(#…)`
- size and color are presentation only: the wrapper sets width/height and `color`, and CSS sizes
  the inner `<svg>` (`width/height` attributes are never rewritten)
- a missing icon falls back to a neutral tag glyph, so module data can reference an icon that was
  deleted without breaking
- `v-html` is limited to sanitized output; the page CSP remains the second line of defense
- `AppIcon` tracks the pool version explicitly: the SVG cache is a plain `Map`, so without that
  dependency a late-arriving icon would keep rendering the fallback forever
- user icon deletion asks for an explicit confirmation strip and the panel re-reads the pool from
  disk after every mutation, so the UI and `userData/icons` cannot drift apart
- page scrolling: `.app-main` is `overflow: hidden`, so every routed view owns its own scroll
  container; the icon pool page uses `height: 100%` + `overflow-y: auto` and keeps the built-in
  catalog in normal flow (no nested scroll) so `SHOW MORE` stays reachable

Notes:

- user icons are app-global and are not part of a `.ditto` workspace export; a module that
  references a missing icon keeps the id and renders the fallback until the user re-adds it
- the tool deliberately exposes no "resize SVG string" API; callers pass a size to `AppIcon`

### Media viewer

- contract: `src/shared/media.ts` (`MediaViewerKind`, `MediaViewerRequest`, `MediaViewerItem`,
  `mediaViewerKind`, `mediaViewerItem`, `mediaViewerSource`, `mediaViewerRef`,
  `mediaViewerSizeLabel`)
- renderer state: `src/renderer/src/stores/media-viewer.ts` (`openMediaViewer`,
  `closeMediaViewer`, one app-global `state`); host: `src/renderer/src/components/MediaViewer.vue`
  mounted once in `App.vue`; base surface: `src/renderer/src/styles/media-viewer.css`
- ownership: this is a **tool-layer** surface, a sibling of the FilePicker / Icon Pool / AI
  Console. Files and Notes only pass a stable id; neither module owns viewer state and the viewer
  does not import a module store
- supported kinds: image (`image/*` plus common image extensions), video (`video/*` plus
  `mp4` / `webm` / `mov` / `m4v` / `ogv` / `mkv` / ...), audio (`audio/*` plus
  `mp3` / `wav` / `ogg` / `flac` / `m4a` / ...). PDF / Office / archives / unknown types are not
  claimed by the viewer and keep the existing "open with the system application" path
- source: the renderer only receives `ditto-file://asset/<fileId>` via
  `mediaViewerSource`; the main process resolves the active workspace manifest and streams the
  blob, including HTTP Range for video seeking. No host path enters the viewer
- metadata: Files passes `{ fileId, name, mime, ext, size }` directly. Notes stores only
  `files/ref/<fileId>.<ext>`, so it passes `{ fileId, ext }` and the store asynchronously fills the
  real name / MIME / size from `window.ditto.files.list()`. A stale async result is ignored by a
  request sequence counter, so opening another file never applies the previous lookup
- entry points: Files double-click / details `OPEN`; Notes media `EXPAND`; Notes image / video
  double-click; and the native video fullscreen button. Chromium's media controls live in a
  closed shadow root, so `.notes-media__fullscreen-hotspot` is a transparent sibling button
  positioned over that icon; it shares `data-media-viewer` with the visible `EXPAND` button.
  Double-clicking media opens the viewer in `NotesEditor`'s `dblclick` handler; the second
  mousedown is prevented so ProseMirror's leaf-selection path cannot throw
- presentation: one full-window modal with `role="dialog"` and `aria-modal="true"`; header shows
  kind / size / extension and `OPEN EXTERNALLY`, footer shows the `files/ref` path and the
  Esc / outside-click hint. Images render FIT inside the stage with 1–4× zoom (the stage switches
  to a scroll container when zoomed); video uses a native `<video controls autoplay>`; audio uses
  a native `<audio controls autoplay>` with a centered glyph card
- accessibility / lifecycle: opening focuses the close button and remembers the previous active
  element; `Esc` and the scrim close the viewer; unmounting the conditional content releases the
  video / audio element. Closing bumps the request sequence so an in-flight metadata lookup cannot
  reopen content
- theming: the base uses semantic `surface*` / `line*` / `text*` / `accent` / `radius*` /
  `shadow-popover` tokens. Hangar, Retro-Futurism and Techwear add their material blocks in
  `*-ui.css`; Sci-Fi overrides the filename to the mono face because Michroma is too wide at the
  shared 20px display size
- screenshots / tests: Notes QA captures `media-viewer` (image), `media-viewer-video` and the
  empty-note caret; it also double-clicks the inline video and clicks the native fullscreen
  hotspot. Files QA captures `files-media-viewer` and double-clicks a file card.
  `tests/media-viewer.test.ts` covers kind resolution, request normalization, invalid ids, ref /
  size labels; `scripts/test-module.mjs` runs that file for both `notes` and `files` modules


## Windows distribution

- `build.bat` is a thin entry point for `npm run dist:win`: it checks Node / npm, runs
  `typecheck`, runs `electron-vite build`, then calls
  `electron-builder --win nsis --x64 --publish never`. It also rewrites
  `release/Ditto-0.1.0-Setup.exe.sha256` from the finished installer.
- `package.json` owns the packaging contract: `appId: dev.ditto.desktop`,
  `productName: Ditto`, `directories.output: release`, `files: ["out/**/*", "package.json"]`,
  `asar: true`, a custom unpacked Electron distribution and a per-user NSIS target.
- The packaged main process is `out/main/index.js` inside `app.asar`; the custom
  `ditto://app/` protocol resolves `../renderer` relative to `__dirname`, so the same renderer
  path works from `out/` and from `resources/app.asar/out/`.
- NSIS is per-user (`perMachine: false`), allows choosing the install directory and creates
  desktop / start-menu shortcuts. Uninstalling keeps `%APPDATA%/Ditto`; workspace folders are
  external and are never touched by the installer.
- Builds are unsigned. Windows SmartScreen may warn about an unknown publisher.
- Distribution is the NSIS installer only; the build does not produce a portable directory.

## Test and QA harness

Two layers, both dependency-free (no Vitest, no Playwright):

```text
npm run test        tsc -p tsconfig.test.json  ->  .test-build/
                    node --test --test-isolation=none ".test-build/tests/*.test.js"

npm run qa:shots    scripts/qa/fixture.mjs   ->  .qa/runtime (isolated profile + workspace)
                    scripts/qa/capture.mjs   ->  Electron + CDP -> devlog/screenshots/
```

Unit tests:

- config: `tsconfig.test.json` (CommonJS, `rootDir: "."`, `outDir: .test-build`)
- tests: `tests/*.test.ts`, fixtures in `tests/helpers/fixtures.ts`; `tests/links.test.ts` and
  `tests/window-state.test.ts` cover the two non-TODO pure modules
- alias resolution: `tests/helpers/setup.ts` patches `Module._resolveFilename` for
  `@shared/*` and `@renderer/*`, because `tsc` keeps those specifiers verbatim
- covered today: `model` sanitizers and date helpers, external link sanitization/normalization,
  window-state sanitization/clamping, Collection sanitization/bindings, tag filter validation, tag
  template/tag sanitization, task tag sanitization, trash entry sanitization and retention pruning,
  completion heatmap, global stats, focus/kanban scoring, Gantt planned/actual/clipping, calendar
  month grids and counts, TaskGroup empty / finished visibility, the v1→v25 migration chain,
  LOOP recurrence / refresh / enabled /
  completion retirement / sanitize rules, the
  SVG icon sanitizer (scripts, event
  handlers, external refs, malformed markup, size limits), TODO module merge, and Git cloud
  (repository URL / branch / binding sanitizers, encrypted token store, sync manager
  publish / adopt / reconnect / conflict / journal recovery against an in-memory fake Git
  engine, remote tree / manifest / schema validation), and Notes (path / file name
  validation, tree ordering, move guards, word stats, the real fs store's mtime
  conflict / missing-file / BOM / hidden-entry / rename / move / trash behaviour)
- `tests/media-viewer.test.ts` is the shared tool-layer test: MIME-first image / video / audio
  detection with extension fallback, request normalization, invalid id / unsupported type
  rejection, and `files/ref` / size labels. `scripts/test-module.mjs` runs it for both `notes`
  and `files`, so a module session verifies the contract it consumes.
- `tests/git-sync.test.ts` uses `tests/helpers/fake-git-engine.ts` for the manager flows. The
  real Git CLI engine is verified in app-level QA because this repo's test runner cannot rely on
  the local Git transport in a confined Windows session; the fake keeps the state machine,
  backups, journal and validation deterministic
- `tests/git-lfs.test.ts` validates remote Files manifests / normal blobs / LFS pointers,
  `GIT_LFS_MISSING`, the generated `$GIT_DIR/info/attributes`, and a real local Git repo where a
  >5 MB `files/lfs` object is committed as an LFS pointer. It skips the real-git case when
  `git lfs` is unavailable; `tests/folder-cloud.test.ts` covers incremental directory push /
  pull without rewriting immutable blobs, and `tests/workspace-archive.test.ts` covers ZIP v2
  export / import, empty Notes folders and Files SHA-256 rejection.
- `--test-isolation=none` keeps the run in one process: the default per-file
  child process needs piped stdio, which restricted Windows sandboxes reject. The Git process
  runner also redirects stdout/stderr to temporary files instead of pipes for the same reason
- invariants this protects: pure builders stay free of Vue and the store, and
  migration/sanitize behavior is pinned before schema changes

Screenshot harness:

- module scoping: `scripts/qa/capture.mjs` registers capture groups in
  `MODULE_GROUPS` (`dashboard`, `tasks`, `settings`, `files`) and accepts
  `--module=<group>[,<group>]`; `scripts/qa/theme-matrix.mjs` forwards it, so
  `npm run qa:module -- tasks` renders only that module across the five themes.
  An unknown group exits with code 2 instead of silently capturing nothing.
  Notes is the exception: it has a dedicated `notes` fixture and gate (below),
  because the shared fixture seeds TODO data and a Notes session must not read
  another module's documents
- `scripts/test-module.mjs` (`npm run test:module -- tasks`) runs one module's
  test files; the TODO feature keeps an explicit file map because its test names
  are not prefixed. `notes` and `files` additionally run the shared
  `media-viewer` test. The full `npm test` remains the release gate
- `scripts/qa/fixture.mjs` rewrites `.qa/runtime/` from scratch: a profile
  (`settings.json` theme/mode + one-entry workspace registry), a valid
  `workspace.json` manifest, and a schema 25 `todos.json` with three user projects
  (two active, one archived), groups, every due-date bucket and a year of
  completion history. Dates are relative to "today".
- the app derives `userData` from `process.cwd()` while unpackaged, so the harness
  launches Electron with `.qa/runtime` as the working directory and never touches
  `.ditto-data` or a real workspace
- `scripts/qa/cdp.mjs` is a small DevTools-protocol client built on Node's global
  `fetch` and `WebSocket`; `scripts/qa/capture.mjs` walks Dashboard, the seven
  Tasks modes, Task Settings, batch selection, global search, the Settings
  center pages (Appearance / Data & Storage with its lower backups / portable
  section / System & About with its lower About / Developer section), the
  NETWORK / PROXY panel, the HTTPS and SSH authentication modals, the
  generated-SSH-key view and the Files library / details / media viewer / search /
  trash surfaces, pins the viewport to 1440x920, captures PNGs and fails on any
  renderer console error, uncaught exception, or surface that never appears. It
  accepts `business`, `scifi`, `hangar`, `retro-futurism` and `techwear`; Hangar
  and Retro-Futurism default to `light`, Techwear to `dark`, and they use
  `.hg-dashboard` / `.rtf-dashboard` / `.tw-dashboard` plus `.todo-biz` as surface
  selectors. `--width` / `--height` override the default 1440×920 viewport for
  minimum-window captures.
- the shared Settings surfaces are captured as `settings-appearance`,
  `settings-data`, `settings-data-proxy`, `settings-data-lower`,
  `settings-system`, `settings-system-lower`, `git-sync-modal`,
  `git-sync-modal-ssh` and `git-sync-modal-ssh-key`; the Files module adds
  `files-library`, `files-details`, `files-media-viewer`, `files-search` and
  `files-trash`. The theme gate therefore covers 25 surfaces per theme.
- `capture.mjs` registers `dashboard`, `tasks`, `settings` and `files` in
  `MODULE_GROUPS`; `--module=files` only walks the Files block. The full
  `qa:themes` walk includes Files by default. Notes stays on its own fixture /
  gate.
- output names are deterministic (`<theme>-<mode>-<surface>.png` plus
  `<theme>-<mode>-report.json`); a non-default `--width` / `--height` adds a
  `-<width>x<height>` suffix so minimum-window captures do not overwrite the
  1440×920 baseline. Re-running and diffing the images is a usable local
  visual-regression check; they live under `devlog/screenshots/`, which is
  git-ignored because the title-bar clock changes on every capture
- `npm run qa:themes` (`scripts/qa/theme-matrix.mjs`) is the theme gate: it runs
  the same capture for Business / Sci-Fi / Hangar / Retro-Futurism / Techwear
  sequentially and fails if any theme reports a renderer error. UI changes must
  use it together with the checklist in `docs/THEME-DESIGN.md`
- Notes has its own gate: `scripts/qa/notes-fixture.mjs` writes
  `.qa/notes-runtime/` with a profile, a valid workspace, a `notes/` tree and a
  minimal Files manifest / blobs (PNG / WebM / PDF / TXT) for the picker and
  multimedia surfaces, but **no TODO module document**. `scripts/qa/notes.mjs`
  launches against that cwd, captures
  `notes-<theme>-<mode>-<surface>.png` for WYSIWYG, SOURCE, Settings, context
  menu, collapsed tree, New Note, the conflict modal, FilePicker, the
  multimedia note and the multimedia context menu, and then performs an
  end-to-end autosave check: insert text in SOURCE, poll the real `Welcome.md`
  until it contains the marker, switch to WYSIWYG and assert the marker is
  rendered. It then writes the file externally, types again, waits for the
  mtime conflict modal and reloads from disk. The multimedia pass opens a note
  with a real PNG, VP9 WebM, an empty `ditto-video` fence and file links,
  asserts image load, card render, video metadata / seek, that the empty fence
  produces no second video, then returns to `Welcome`. The context-menu pass
  right-clicks the image, video and file card and asserts each `DELETE`.
  `scripts/qa/notes-matrix.mjs` (`npm run qa:notes`) runs the five themes × 13
  surfaces and forwards
  `--width` / `--height`; `npm run qa:notes:shots -- --theme=...` runs one case
  (for example Sci-Fi Light). Any renderer error fails the run.
- Notes screenshots and reports live under `devlog/screenshots/` with the
  `notes-` prefix so they never collide with the Tasks/Settings matrix
- Chromium's IPC needs named pipes; the launcher adds `--no-sandbox` and must run
  in a normal user session
- `DITTO_QA_DISPLAY_INDEX=<n>` is a QA-only window placement hook: the main process centers the
  window on `screen.getAllDisplays()[n]` and shows it with `showInactive`, so automated runs can
  live on a secondary monitor without covering or focusing the user's primary workspace. Unset in
  normal launches

Behavioural flows:

- `scripts/qa/flows.mjs` (`npm run qa:flows`) drives the real UI over the same
  launcher; it covers what unit tests cannot reach:
  - project modal: Escape cancels the delete confirmation before it closes the modal
  - completing a Task under an `OPEN` filter keeps the read-only completed card
    selected, with the filter untouched
  - Kanban → EDIT keeps a filter that does not hide the clicked Task and resets
    only filters that would hide it
  - a group collapses while a filter is active, and creating a group under a
    filter reveals it (and clears the filter)
  - dragging near the list edges scrolls a long list, the last row still starts a
    drag, and dropping a row reorders the list
  - dragging a project card reorders the rail
  - every project can be deleted, the resulting empty workspace asks for a
    project, and creating one activates it
  - the recycle bin: deleting a task and a group shows the Undo toast and restores
    both subtrees; clearing completed is one undoable batch; the bin restores a
    task, permanently deletes one behind a confirmation, empties itself behind a
    confirmation, and both the deleted tasks and the empty bin survive a reload
  - task links: the fixture already has one; the property panel saves a normalized
    URL, rejects `javascript:` and reverts the draft, renders the host chip, and the
    main-process openExternal boundary rejects the same unsafe value; the link
    survives a reload; the NEW TASK modal also creates a task with a link
  - Gantt height: with the fixture's task count the Tasks page has no vertical
    overflow, while `.gantt-chart` itself has a scrollable overflow and stays inside
    the viewport
  - cross-mode jumps: a heatmap day opens the completed-date filter, a ranking row
    opens that Project, a Gantt bar and a Calendar card each select their Task in EDIT
  - tag filter: selecting 修复 narrows the list, adding 新增 switches to ANY with
    two matches, ALL becomes empty, the filter survives a reload and CLEAR restores
    the full list
  - project collections: ALL / Work filtering, inline Collection creation with a new
    Project, rename/delete in the manager, and Projects surviving deletion as unfiled
  - the icon pool opens from the command palette, accepts a pasted SVG, renders
    it at CSS-driven sizes (not the fallback), rejects a script-bearing SVG,
    survives a reload, renders the built-in catalog and keeps real icons after
    expanding it, then deletes the user icon again
  - tag templates: duplicate the built-in one, edit tags, bind it to a project,
    persist the binding, default a new project to the last template, inherit its
    tag mode and fall back to the built-in template when the custom one is deleted
  - task tags: create a task with tags, toggle them in the detail panel, keep them
    across a reload, verify that switching a project to `SINGLE` trims to one tag
    and that choosing another tag replaces it, and strip a tag from tasks after
    removing it from a template (with the usage confirmation)
- each section runs independently; a failure prints the label plus a page/error
  snapshot, saves `devlog/screenshots/qa-flows-failure.png` and exits non-zero
- the launcher disables Chromium's occlusion throttling
  (`--disable-backgrounding-occluded-windows` and friends): an automated window is
  often covered, which pauses `requestAnimationFrame` and leaves the
  `mode="out-in"` route transition stuck, so navigation would never finish

Neither layer is part of the app bundle: `.qa/`, `.test-build/` and the captured
screenshots are ignored.

## Not in this stage

- hosted cloud provider APIs (WebDAV/S3/custom) and background automatic sync for the Folder
  adapter
- automatic conflict merge for the Folder adapter
- Git cloud: self-hosted Git hosts, remote repository deletion, task-level JSON
  merge, and background sync of non-current workspaces (HTTPS and SSH for
  GitHub / Gitee are implemented)
- automatic missing-path repair (manual locate is implemented)
- AI session / conversation persistence and tool calls (the stateless provider layer, WorkerHub
  scheduler and TODO today brief are implemented)
- notification / alarm scheduler (the Worker scheduler and NoticeMessageBox are a foundation, not the
  final reminder UI)
- arbitrary filesystem browsing or editing
- functional Reminders / Focus / System modules
- Notes advanced editor features: Mermaid, remote URL images, image / video
  paste into Files, search / index, background file watching, and richer
  conflict resolution for concurrent note trees
- deletion of checkpoint themes

## Next stage

Worker stage 2:

1. Notice actions / deep-link from a Worker warning to the Worker config modal
2. Worker config export / import (config and logs are currently machine-local)
3. a second Worker to validate the registry/runtime contracts, likely Hot digest
4. optional Worker with a read-only module view; config stays in WorkerHub
5. finer per-provider scheduling / queue limits if real usage demands them

AI stage 2:

1. dynamic provider profiles and an Anthropic / Claude adapter; Worker bindings then reference any
   profile instead of the current three fixed providers
2. Hot digest: search sources, reading-interest profile and explicit feedback; reuse the snapshot /
   fingerprint / refresh rule but keep Hot data out of the TODO feature
3. Session store / state machine / context compression if and when a chat or desktop-pet surface
   is approved
4. provider options such as retries, proxies or custom headers, driven by real failures
5. richer brief options: include-notes toggle, notification delivery, output history

Data stage 2:

1. hosted cloud provider adapter and background sync
2. automatic conflict merge policy

Git cloud stage 2:

1. self-hosted Git providers (GitHub / Gitee HTTPS + SSH are implemented)
2. optional three-way merge followed by JSON validation and a cloud-wins fallback; the current
   policy is whole-workspace cloud-wins
3. manual-only mode and background sync for non-current cloud workspaces
4. remote repository rename / delete flows behind explicit confirmation (currently the app never
   deletes a remote)
5. a documented repository contract for other clients (mobile / web), including the excluded
   `todo-brief.json` rule
3. optional workspace clone/delete flows

Then continue the feature layer one module at a time:

1. Notes stage 2 — Mermaid / local links, image attachments, search, and
   richer note-level cloud conflict handling
2. Reminders — scheduler/notification tool contract first
3. Focus — timer state and session history
4. Files — scoped file tool, not generic filesystem access
5. System — real runtime metrics
