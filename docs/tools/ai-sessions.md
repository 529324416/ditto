# AI sessions

Ditto stores wireclaw `Session` data inside the Workspace, in a small native tree
that behaves like a filesystem: folders are real directories, one JSON file per
session, and a hidden sidecar keeps empty folders and the last opened session.

The store is a tool-layer data service, not a module: it has no route or page.
The chat surface and Workers consume it; Worker config / logs stay machine-local
and are not part of this tree.

## Layer map

- shared contract: `src/shared/ai-session.ts` (paths, envelope, index, summaries)
- main store: `src/main/tools/ai/sessions/store.ts`
- IPC: `ditto:ai:sessions-*`, exposed as `window.ditto.aiSessions`
- workspace integration: `src/main/tools/workspace-archive.ts`,
  `src/main/tools/folder-snapshot.ts`, `src/main/tools/git-sync/*`
- runtime / UI: `AiSessionRuntime` and the chat panel consume the store

## On-disk layout

```text
<workspace>/ai/
  sessions/
    .ditto/
      sessions.json          # schema 1: folders + lastSessionId
    <group>/<sessionId>.json # session envelope + wireclaw SessionData
```

- path: relative POSIX path under the sessions root; no `..`, absolute paths,
  backslashes, control characters, Windows reserved names or `.ditto` folders
- depth limit 16, 2000 sessions, 500 folders, 10 MB per session file
- file names are `<sessionId>.json`; the title is stored in the envelope, so
  renaming a session does not rename the file
- `favorite` is stored in the envelope too; old files without it default to `false`
- session ids are `[A-Za-z0-9_-]{8,64}`; `randomUUID()` is used for new sessions
- deletes go to the OS recycle bin when `trashItem` is injected
- writes are temp-file + rename; failed JSON never replaces the previous file.
  Windows can reject replacing a file another reader holds open (`EPERM` /
  `EBUSY`), so the store retries briefly and then falls back to a copy, the same
  guard the Notes store uses.

## Envelope

```json
{
  "format": "ditto.ai-session",
  "schemaVersion": 1,
  "id": "…",
  "title": "Session title",
  "createdAt": "ISO",
  "updatedAt": "ISO",
  "providerId": "ollama | deepseek | minimax | qwen | null",
  "model": "…",
  "configureId": null,
  "configureSnapshot": null,
  "favorite": false,
  "usage": { "promptTokens": 0, "completionTokens": 0, "totalTokens": 0 },
  "session": { "id": "…", "messages": [], "isArchived": false, "version": 2 }
}
```

`session` is wireclaw `SessionData`. The main store round-trips it through
`SessionSerializer` before writing, so a corrupt message cannot be persisted.
`configureSnapshot` holds the applied [DittoAIConfigure](ai-configure.md) values
(name, prompt, provider / model, thinking, tool scope, permission); editing or
deleting the configure later never rewrites an existing session. Provider API
keys never enter this file; they stay in `<userData>/ai/config.json`.

## Operations

- `list()` returns folders + session summaries + `lastSessionId`; invalid session
  files are skipped so one bad file cannot break the tree
- `read(path)` returns the envelope + mtime
- `create(folder, title)` creates an empty wireclaw `SessionHistory`
- `save(path, envelope, expectedMtimeMs?)` returns `saved` / `conflict` / `missing`
- `rename`, `setFavorite(path, favorite)`, `move(path, folder)`, `remove`
- `createFolder`, `moveFolder`, `removeFolder`
- `setLastSession(id | null)`
- every successful mutation touches `workspace.json.updatedAt` through
  `WorkspaceManager.touchCurrent()` so Folder cloud notices native changes

A move or rename never changes the session id, so attachments under
`.wireclaw/<sessionId>/` remain valid.

## Workspace integration

| Surface | Behaviour |
| --- | --- |
| `.ditto` ZIP v2 | `ai/sessions/**` is included; each session is validated with `sanitizeAiSessionEnvelope` + `SessionSerializer` before import |
| Folder cloud | snapshot pushes / pulls `ai/` with the rest of the workspace; `ai` is in the snapshot manifest |
| Git cloud | `ai/sessions/**` is staged, cleaned and validated as text; remote paths must match `ai/sessions/<folder>/<id>.json` or the sidecar |
| Backups | `backups/sync-<stamp>/ai/` is copied / restored with modules and notes |
| `.wireclaw` | deliberately excluded from ZIP v2, Folder cloud and Git cloud in the first version |

Git cannot track empty folders; the `.ditto/sessions.json` sidecar records empty
groups so they can be recreated by the UI even after a pull.

## Runtime and UI

The live wireclaw `Session` runtime and the floating chat panel are documented
in [AI chat](ai-chat.md); this page defines the persistence contract.

The General Toolbar Explain window uses `aiChat.openEphemeral`: that session is
in-memory only and never writes a file under `ai/sessions/`, so it is not part
of this tree, `.ditto`, cloud sync or backups. Closing the window or starting
another explanation discards it.

Still not implemented here:

- session move / drag and drop / archive UI
- attachment GC when a session is deleted
- `.wireclaw` export / LFS sync
