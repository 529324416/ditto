# Git cloud sync

A cloud workspace keeps the local folder aligned with its Git remote through a validate-then-apply cycle, with LFS support and crash recovery. This page covers Git LFS, the remote preflight, the sync state machine, crash consistency and the scheduler; [setup flows](git-cloud-workspaces.md) and [authentication](git-cloud-auth.md) cover how a binding is created.

## Git LFS

- Files objects larger than 5 MB live in `files/lfs/<2>/<sha256>` and are staged
  through the LFS clean filter.
- `GitEngine.ensureLfs()` probes `git lfs version` (`GIT_LFS_MISSING` when
  unavailable).
- `installLfs()` writes `$GIT_DIR/info/attributes`
  (`files/lfs/** filter=lfs diff=lfs merge=lfs -text`) and the standard
  `filter.lfs.*` config.
- `lfsPushAll()` uploads all local LFS objects before the Git ref push;
  `lfsFetch()` downloads objects for the selected branch before a pull / adopt /
  reconnect.
- LFS is only required when the local or remote tree actually contains LFS
  pointers.

## Remote preflight

`validateRemoteWorkspace` inspects the fetched tree before any local mutation.

- Refs / tree: only regular `100644` blobs at `workspace.json`,
  `modules/<valid-key>.json`, `notes/**/*.md` / `.markdown` or
  `notes/.ditto/notes.json` or `notes/.ditto/comments/<sha256>.json`,
  `ai/sessions/**/<session-id>.json` or
  `ai/sessions/.ditto/sessions.json`, `files/.ditto/files.json`,
  `files/blobs/<2>/<sha256>` or `files/lfs/<2>/<sha256>`. Symlinks, submodules,
  executables, unknown root files, hidden non-metadata Notes paths,
  `todo-brief`, `.wireclaw/**`, duplicate case-insensitive paths and oversized
  files are rejected.
- Manifest: schema ≤ `WORKSPACE_MANIFEST_SCHEMA_VERSION`, valid id and
  timestamps, module table present; the id must match the bound workspace.
- Modules: valid document envelopes; the renderer supplies its current schema
  versions, so a module from a newer Ditto is rejected with `SCHEMA_TOO_NEW`.
- Notes: paths pass `normalizeNotesPath`, files use Markdown extensions, icon
  metadata has schema 1, valid paths / icon ids. Limits are 5000 Notes files,
  5 MB per file and 60 MB total.
- Files: schema 1/2 manifest sanitizes without dropping entries; every active /
  trash record has a valid hash, size, tier and folder; blob paths match the
  manifest hash and size (≤5 MB), LFS paths are ≤1 KB pointers whose
  `oid sha256` / `size` match the manifest and are >5 MB; orphan / unknown blobs
  are rejected. Limits: 50k entries, 50 GB workspace, 2 GB normal blobs.
- Nothing is applied until the whole tree validates.

## Sync state machine

`GitSyncManager.sync` compares the fetched remote ref (`R`) with the local
`HEAD` (`L`) and checks whether the synced paths are dirty.

- `R == L` and clean → none; dirty → commit + push (LFS push first when the
  local tree has LFS objects).
- `R` is an ancestor of `L` → local ahead; commit any dirty files and push.
- `L` is an ancestor of `R` and clean → preflight, journal, hard reset to `R`,
  clean untracked module / Notes files, reload; notes are backed up first and
  LFS objects are fetched before the reset.
- `L` is an ancestor of `R` but dirty, or histories diverge → **cloud wins**:
  preflight, snapshot to `backups/sync-<stamp>/` (modules + notes + AI sessions
  + Files manifest, plus restore entries in `backups/`), journal, hard reset,
  clean, reload. Local changes are not pushed in this case.
- Push rejected because the remote moved → fetch again and handle the new remote
  as a cloud-wins pull.
- An empty or missing remote branch is an error; the app never silently
  re-publishes a baseline.
- A successful check / push / pull updates `lastSyncedAt` and clears the
  persisted error.

## Crash consistency

- Before a destructive reset the journal stores workspace id, root, remote oid,
  branch and backup dir.
- Startup and every sync first finish an interrupted journal: reset to the local
  remote object when available, otherwise restore the sync backup and drop the
  broken Git dir.
- Journals are removed only after the worktree and manifest are consistent.

## Renderer / main split

- The main scheduler only sends `git-sync:tick`.
- The renderer flushes the TODO and health stores, calls the main sync, then
  reloads TODO + brief when a pull happened.
- Workspace switches wait for an active sync; the main manager is single-flight
  and verifies the workspace id.

## Scheduler

- Triggers: startup, switching to a cloud workspace, window focus, system
  resume, manual `SYNC NOW`, and the configured interval (default 5, range 1–60
  minutes).
- Only the current workspace syncs; a non-current cloud workspace syncs when it
  is selected.
- Failures back off from the interval up to 15 minutes.
