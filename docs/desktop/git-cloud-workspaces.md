# Git cloud workspaces

A cloud workspace binds an ordinary workspace folder to a Git repository, so the same workspace data can move between machines through a supported provider. This page covers the working-copy model, the persisted binding, the setup flows, the synced data scope and the limitations; [authentication](git-cloud-auth.md) and the [sync state machine](git-cloud-sync.md) cover the transport and the update rules.

## Working-copy model

- The user folder is always the working copy. The Git metadata directory is
  `<userData>/workspaces/git/<sha256(workspaceId).slice(0,32)>`; no `.git` or
  `.gitignore` is created inside the workspace.
- `registry.json` entry `mode` is `local` or `cloud`, and `WorkspaceSummary.mode`
  carries it to the renderer.
- `WorkspaceRepository.openFolder(rootPath, mode?)` lets the cloud adopt flow
  register a checked-out folder directly as `cloud`; ordinary open/import calls
  stay `local`.
- The workspace documents involved here are described in
  [workspace data](workspace.md).

## Binding configuration

- The binding lives in `<userData>/workspaces/git.json`, schema 2.
- One entry per workspace records the provider id, auth option id, auth scope,
  repo URL / key, branch, username (HTTPS only), SSH key source / public key /
  fingerprint, auto-sync, interval, last sync / commit and last error.
- HTTPS tokens and generated SSH private keys are encrypted with `safeStorage`;
  generated keys live in `<userData>/workspaces/git/keys/`, imported keys are
  referenced by path and never copied.
- Secrets are only decrypted in the main process for a Git command.

## Setup flows

- **publish**: local workspace plus an empty remote. `git ls-remote` must return
  no refs; the local files are staged and committed as a baseline, pushed to the
  selected branch, then the registry mode and binding are written. On failure
  the app-managed Git directory is removed and the workspace stays `local`.
- **adopt**: existing remote plus an empty local folder. The remote default
  branch is detected, fetched into a temp Git dir, validated, checked out into a
  staging dir, copied into the empty folder, registered as a cloud workspace and
  bound. A failure removes only the files Ditto created.
- **reconnect**: a local workspace (including one whose binding was lost) plus
  the same repository. The remote tree must validate and its workspace id must
  match; local data is backed up before a cloud-wins reset.
- **disconnect**: the registry mode becomes `local`; the binding and app-managed
  Git directory are removed. The workspace folder and the remote repository are
  kept.
- The tree checks used by adopt and reconnect are described under
  [remote preflight](git-cloud-sync.md).

## Data scope

- Included in a sync: `workspace.json`, `modules/*.json`, the native `notes/`
  tree (including hidden `.ditto` metadata and Markdown comment sidecars) and
  `files/` (the Files manifest plus the content-addressed `blobs/` / `lfs/`
  stores).
- Excluded: `todo-brief.json` (regenerable Worker output), `backups/`, `*.bak`,
  `*.tmp` and `files/tmp/`, including `notes/**/*.tmp`.
- A pull deletes the local `todo-brief.json` so it regenerates from the new
  data; `notes/` follows cloud-wins like modules.
- Files blobs are immutable and additive on pull, so a local-only blob is not
  removed by `git clean`.

## Mutual exclusion with folder cloud

- Folder cloud sync and Git cloud workspaces are mutually exclusive: connecting
  Git requires the folder adapter to be unlinked, and the Folder panel is hidden
  for a cloud workspace.
- See [folder cloud sync](cloud-folder-sync.md) for the folder adapter.

## Machine-local state

- Binding config and token storage are machine-local and are not part of a
  Workspace or a `.ditto` export.
- Forgetting a cloud workspace removes its binding and Git dir but never deletes
  the remote repository.

## Contracts and modules

- `src/shared/git-sync.ts`: URL / branch / username / token / interval and
  binding sanitizers, status and result types, IPC bridge types.
- `src/shared/git-providers.ts`: provider / auth-option metadata.
- `src/shared/git-proxy.ts`: proxy URL parsing / validation.
- `src/main/tools/workspace-archive.ts`: `.ditto` ZIP v2 writer / validator; see
  [import / export](import-export.md).
- `src/main/tools/folder-snapshot.ts`: Folder cloud incremental directory helper;
  see [folder cloud sync](cloud-folder-sync.md).
- `src/main/tools/git-sync/auth.ts`: credential strategies, generated/imported SSH keys.
- `src/main/tools/git-sync/key-store.ts`: safeStorage-encrypted generated SSH keys.
- `src/main/tools/git-sync/proxy-store.ts`: machine-local proxy setting.
- `src/main/tools/git-sync/ssh-tools.ts`: ssh / ssh-keygen / ssh-keyscan discovery,
  `connect.exe` proxy command and proxy-aware host-key probe.
- `src/main/tools/git-sync/host-key.ts`: known_hosts and first-use fingerprint checks.
- `src/main/tools/git-sync/git-engine.ts`: Git CLI wrapper. It uses a temp-file
  stdout/stderr runner instead of pipes, resolves the Git executable, passes
  HTTPS credentials through `DITTO_GIT_USERNAME` / `DITTO_GIT_TOKEN` and an
  inline credential helper, and never puts secrets on the command line.
- `src/main/tools/git-sync/manager.ts`: setup flows and the sync state machine; pure
  Node, no Electron.
- `src/main/tools/git-sync/remote.ts`: preflight validation of the fetched remote tree.
- `src/main/tools/git-sync/backup.ts`, `journal.ts`, `paths.ts`: pre-pull snapshots,
  crash journal and hashed app-managed paths.
- `src/main/tools/git-sync/config-store.ts`: atomic read/write of `git.json` plus the
  injected token cipher.
- `src/main/tools/git-sync/service.ts`: Electron scheduler / webContents tick bridge.
- `src/renderer/src/stores/gitSync.ts`: renderer runtime; flush, call `sync`, reload
  modules, refresh workspace state, emit Notices; it serialises user actions and syncs.
- `src/renderer/src/components/GitSyncModal.vue` / `GitSyncPanel.vue`:
  provider-driven auth cards, HTTPS / SSH forms, generated-key public-key display,
  host-key confirmation and method status.

## Limitations

- The system Git CLI is required for HTTPS and system Git / OpenSSH for SSH.
- There are no self-hosted providers, remote deletion, task-level JSON merge or
  background sync of non-current workspaces.
- SSH proxying needs Git for Windows `connect.exe`; authenticated proxy URLs are
  not supported.
- Gitee deploy public keys are read-only, so Gitee SSH push remains
  account-scoped.
- The conflict policy is whole-workspace cloud-wins, not a git merge commit.
