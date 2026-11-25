# Folder cloud sync

Folder cloud is the implemented cloud mode: the workspace is snapshotted into a
directory inside a folder the user already syncs (OneDrive, Dropbox). It is a
manual push / pull model with no background daemon.

Git cloud is a separate mode with its own repository, bindings and history; see
[Git cloud workspaces](git-cloud-workspaces.md).

## Adapter

- `CloudSyncAdapter` is implemented by the current workspace manager
- the implemented adapter is a **folder adapter**, so a OneDrive/Dropbox synced
  folder works without a vendor SDK

## Sync config and snapshot layout

- sync config lives in `<userData>/workspaces/sync.json`
- the current cloud snapshot is a directory `ditto-workspace-<workspace-id>/` in
  the linked folder, with `snapshot.json`, `workspace.json`, `modules/`, `notes/`,
  `ai/` and `files/` (`files/.ditto/files.json` + immutable `blobs/` / `lfs/`
  content)

```text
<linked folder>/
  ditto-workspace-<workspace-id>/
    snapshot.json
    workspace.json
    modules/
    notes/
    ai/
      sessions/
    files/
      .ditto/files.json
      blobs/
      lfs/
```

- legacy single-file `ditto-workspace-<id>.ditto` snapshots remain readable and
  are removed on the next push
- modes are manual Push / Pull; no background daemon

## Status

Status is derived from local manifest timestamp, remote `snapshot.json`
`workspace.updatedAt` and the last common sync baseline:

- `local-only`, `clean`, `local-ahead`, `remote-ahead`, `conflict`, `error`

## Push

Push updates the directory incrementally: modules / notes / AI sessions are
copied only when content changes, Files blobs are skipped when the existing path
already has the same size, and `snapshot.json` is written last as the commit
marker. Stale modules / notes / sessions are removed from the snapshot; Files
blobs are retained because they are immutable and may still be referenced by
trash / backups. `.wireclaw` attachments are not part of the snapshot.

## Pull

Pull applies the snapshot directory after native confirmation: modules / notes /
AI sessions are replaced, Files content is copied additively, and
`workspace.json.modules` / `updatedAt` are rewritten locally. The previous
modules / notes / sessions and Files manifest are copied to
`backups/sync-<timestamp>/`; a failure restores them.

Pull returns module ids and reloads registered modules, Notes and the Files page.
`beforeSnapshot` flushes TODO / Notes / Files and refuses an unresolved Notes
conflict.

## Future provider

A hosted provider (WebDAV/S3/custom API) can implement `CloudSyncAdapter` without
changing the UI or module contracts.

The workspace folder and its backups are defined in the
[workspace data layer](workspace.md); workspace-level import and export is
[import / export](import-export.md).
