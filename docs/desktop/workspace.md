# Workspace data layer

The workspace is the unit of user data: a folder the user owns, opened through the
application registry and shared by every feature module. The layer below it is a
contract and a local repository, so a different backend can replace the storage
without touching the modules.

Workspace is a user-owned folder plus a logical data boundary; it is not a
specific database engine. A future cloud adapter can implement the same
repository shape without changing feature modules.

## Files

- contracts: `src/shared/workspace.ts`, `src/shared/app.ts`
- local repository: `src/main/tools/workspace-manager.ts`
- renderer state: `src/renderer/src/stores/workspace.ts`
- module data client: `src/renderer/src/stores/moduleData.ts`
- module migration registry: `src/renderer/src/features/data/module-migrations.ts`
- Notes storage contract: `src/shared/notes.ts`; main-process store:
  `src/main/tools/notes-store.ts`; renderer state: `src/renderer/src/features/notes/`
  (store / model / repository); page: `src/renderer/src/views/notes/`
- titlebar switcher: `src/renderer/src/components/WorkspaceSwitcher.vue`

The JSON document adapter behind `modules/` is described in
[module documents](module-documents.md); the `.ditto` archive format and the
module data bundle are described in [import / export](import-export.md). Settings
sections live in [settings center](settings-center.md), and the Git-specific
paths under `<userData>/workspaces/` are owned by the
[Git cloud](git-cloud-workspaces.md) documentation.

## Local layout

```text
<userData>/
  settings.json            # theme / mode / interface font overrides
  window-state.json        # size + maximized
  wallpaper.json           # optional backdrop path for backdrop themes (machine-local)
  panels.json              # external panel bounds / always-on-top
  ai/
    config.json            # AI base URLs / keys / models (plain text)
    configures.json        # DittoAIConfigure presets (machine-level)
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
    todos.json             # TODO domain document (schema 33)
    todo-health.json       # completion history + 7-day overall scores + weights / last date
    todo-brief.json        # Worker output for todo-ai-helper (schema 2)
  notes/                   # native Notes tree; not a module document and not in workspace.json
    Welcome.md
    Inbox/
      Capture.md
    .ditto/
      notes.json           # Notes metadata (schema 1: per-path icon-pool ids)
  ai/
    sessions/              # wireclaw Session tree (not a module document)
      .ditto/
        sessions.json      # folders / lastSessionId
      <group>/<sessionId>.json
  scripts/                 # Scripts module tree (not a module document)
    .ditto/
      scripts.json         # script definitions (schema 1)
    <scriptId>/
      main.py              # managed entry + helper files
  files/                   # Files module asset store (page + data layer; not yet exported)
    .ditto/
      files.json           # logical tree (schema 3; includes uploadedAt / scope / orphanedAt)
    blobs/
      <2 hex>/<sha256>     # immutable blobs <= 5 MB
    lfs/
      <2 hex>/<sha256>     # immutable blobs > 5 MB (Git LFS target)
  .wireclaw/               # wireclaw attachment bytes (default root; Git cloud excluded in v1)
    <sessionId>/
      <sha256>
      <sha256>.json        # name / mime / size; no absolute source paths
  backups/
    todos-18-<timestamp>.json
    sync-<timestamp>/      # pre-pull / pre-reconnect snapshot
```

## Notes outside `modules/`

Notes is deliberately outside `modules/`: the folder is the data contract and
the file name is the title. The hidden metadata sidecar
`notes/.ditto/notes.json` (schema 1) stores per-path `iconId` values. Workspace
`.ditto` bundles include a `notes` section with every Markdown file, explicit
folders (so empty folders survive), file mtimes and the icon metadata; folder
cloud sync and Git cloud also include the native tree. Notes still has no
`workspace.json` manifest entry and no JSON module document.

## AI sessions outside `modules/`

`ai/sessions/` is a workspace-scoped tool-layer tree owned by the AI store:
real folders, one `<sessionId>.json` per session and a hidden
`.ditto/sessions.json` sidecar for empty folders / the last opened session.
Session files carry the Ditto envelope plus wireclaw `SessionData`; any mutation
touches `workspace.json.updatedAt`. The tree is included in `.ditto` ZIP v2,
Folder cloud and Git cloud as text (see [AI sessions](../tools/ai-sessions.md)).
It is intentionally outside `modules/` because it is not a user-facing module
document and has no schema entry in `workspace.json`.

## AI attachments outside `modules/`

Wireclaw attachments use `IFileHost` per AI Session. The default root is
`<workspace>/.wireclaw`, with one directory per session and content-hash file
names. A machine-local override lives in `<userData>/ai/attachments.json` keyed by
workspace id, so absolute host paths never enter the workspace; changing the root
copies and verifies existing files before removing the old folder. The renderer
only receives a label and counts.

Git cloud excludes `.wireclaw` in the first version (binary payloads need a
separate LFS plan). `.ditto` ZIP v2 and Folder cloud inclusion lands with the
Session data integration. See [AI attachments](../tools/ai-attachments.md).

## Scripts outside `modules/`

`scripts/` is a workspace-scoped module tree like Notes: the code files are the
payload and the hidden sidecar `scripts/.ditto/scripts.json` holds the definitions.
It is included in `.ditto` ZIP v2, Folder cloud and Git cloud so scripts travel
with the Workspace. Trust is deliberately **not** workspace data: the approval
ledger, linked paths and run history live under `<userData>/scripts/`, so content
that arrives from sync or import is `unknown` until the user approves it on that
machine. Linked scripts store their absolute path machine-locally, which also
means a foreign Workspace cannot point one at a file on the receiving machine.
See [Scripts storage](../modules/scripts/storage.md) and
[Scripts security](../modules/scripts/security.md).

## Lifecycle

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

## Persistence and migration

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

Module migrations are registered in the renderer
(`src/renderer/src/features/data/module-migrations.ts`) and run before the main
process writes, as described in [import / export](import-export.md).

## Build compatibility

- documents are forward-migrated only: a newer build reads an older document, but
  a build whose module schema support is lower rejects the newer document with
  `... was created by a newer version of Ditto`
- never open one Workspace with two builds that support different module schemas.
  The older build cannot adopt the newer document; if it saves after the failed
  load, it rewrites the document at its own schema (empty when the module never
  hydrated). That write does **not** create an upgrade backup because the version
  decreases, so it can destroy data
- keep one build per Workspace: upgrade the installed build before opening the
  Workspace, or keep separate Workspace copies for old and new builds
- the 2026-12-01 data-loss incident followed exactly this path: the installed
  0.1.1 build (TODO schema 30) and the development build (schema 33) pointed at
  the same Workspace; the older build saved an empty schema-30 document after
  failing to load, and the next new-build load migrated that empty file before
  the user noticed

## Module storage layout

Module storage layout inside `modules/` is module-owned; the shared JSON document
adapter currently uses flat `<module>.json` files, and a future module may
introduce its own layout behind a module adapter. ZIP v2 preserves empty Notes
folders explicitly through directory entries; Git cannot track empty directories,
so Git cloud still loses them by design.

Consumers of this layer are the modules: see
[Tasks](../modules/tasks/overview.md), [Notes](../modules/notes/overview.md) and
[Files](../modules/files/overview.md). Folder cloud is documented in
[folder cloud](cloud-folder-sync.md).
