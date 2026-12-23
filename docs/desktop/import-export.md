# Import and export

Two artifact formats leave the application: a whole workspace bundle and a single
module data bundle. Both are validated before anything is written, so a failed
import leaves the destination untouched.

## Workspace bundle, legacy JSON v1 import only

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

Legacy `.ditto` JSON v1 files remain importable: they contain module data and an
optional `notes` archive; the renderer migrates old module schemas before calling
the main process. The v1 Notes archive helper lives in
`src/main/tools/notes-archive.ts`. The current export is the ZIP v2 format below.

## Current export, `.ditto` ZIP v2

- `bundle.json`: `format: 'ditto.workspace'`, `formatVersion: 2`, app id /
  version, export time, workspace name / timestamps, module metadata, Notes count
  and Files stats. It does not duplicate module data.
- `workspace.json`; `modules/<id>.json`; `notes/...` including empty directory
  entries, `notes/.ditto/notes.json` and `notes/.ditto/comments/<hash>.json`;
  `files/.ditto/files.json`,
  `files/blobs/<2>/<sha256>`, `files/lfs/<2>/<sha256>`; `ai/sessions/**`
  including `.ditto/sessions.json`.
- `.wireclaw` attachments are deliberately not exported in the first version.
- `yazl`/`yauzl` provide ZIP (and ZIP64) streaming; no file is buffered whole.

## Import rules

- imports create a workspace in the selected empty folder; the current workspace
  is never overwritten
- ZIP v2 is extracted to a temporary directory, then validated before the
  destination is initialized:
  - safe paths only (`bundle.json`, `workspace.json`, `modules/`, `notes/`,
    `ai/sessions/`, `files/`), no traversal / symlink / duplicate path /
    oversized entry / too many entries
  - `workspace.json`, module envelopes and manifest schema; module files must
    match `bundle.json`
  - Notes paths / Markdown extensions / `.ditto/notes.json` icon metadata /
    `.ditto/comments/<hash>.json` Markdown comment sidecars and empty folders
  - Files manifest sanitizer; every blob / LFS object must exist with the
    manifest size and matching SHA-256; tier must match the 5 MB threshold
  - AI sessions: paths match `ai/sessions/...`, each envelope passes the Ditto
    sanitizer, ids match file names and wireclaw `SessionSerializer` accepts the
    embedded `SessionData`; the sidecar `sessions.json` is schema 1
- only after validation are modules written through `JsonDocumentStore`, Notes /
  Files copied, and the destination registered
- known older module schemas migrate before the main process writes anything
- unknown modules, future schema versions, malformed envelopes and non-empty
  destination folders fail the import and leave no partial workspace
- workspace IDs are UUIDs and exports contain no machine-specific paths, keeping
  the format suitable for a future cloud backend

The destination folder itself is initialised by the workspace layer; see the
[workspace data layer](workspace.md) for the `OPEN / NEW FOLDER` contract and
[module documents](module-documents.md) for the store used during the write.

## Storage layout inside `modules/`

Module storage layout inside `modules/` is module-owned; the shared JSON document
adapter currently uses flat `<module>.json` files, and a future module may
introduce its own layout behind a module adapter. ZIP v2 preserves empty Notes
folders explicitly through directory entries; Git cannot track empty directories,
so [Git cloud](git-cloud-workspaces.md) still loses them by design.

## Module data bundle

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
    imported task `tagIds` are remapped (built-in ids stay stable); imported
    `dependsOn` ids follow the same node id table and are re-validated after
    merge
  - replace overwrites that module in the current workspace
- both modes create a versioned backup of the previous module first
- after import, the registered renderer module reload hook runs (`todos` reloads
  the TODO store)
- `BACKUPS` in Settings lists current-workspace backup documents; restore
  validates the envelope, backs up the current module again, then writes the
  selected backup
- restore and module import use native confirmation dialogs
- module IPC is exposed as `window.ditto.moduleData`

The import destinations are workspace-local, so both formats follow the
persistence rules in the [workspace data layer](workspace.md).
