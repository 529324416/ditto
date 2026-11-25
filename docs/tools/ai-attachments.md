# AI attachment storage

Wireclaw keeps attachments in a host-defined `IFileHost`. Ditto provides a
workspace-local root, one manager per AI Session, and a migration path when the
root moves. This page covers the on-disk contract, root configuration, migration
and the AI Console surface; Session data itself is documented separately.

## Layer map

- shared contracts: `src/shared/ai.ts` (`AiAttachmentStorageInfo`,
  `AiAttachmentStorageResult`, `AiTool` methods)
- main root config: `src/main/tools/ai/attachments/root-store.ts` →
  `<userData>/ai/attachments.json`
- main migration/stats: `src/main/tools/ai/attachments/migration.ts`
- main host binding: `src/main/tools/ai/attachments/host.ts`
- main service: `src/main/tools/ai/attachments/service.ts`
- IPC: `ditto:ai:attachments-*`, exposed as `window.ditto.ai`; the chat panel
  reads one verified attachment as base64 for inline images
  (`readAttachment(sessionId, contentHash)`)
- tool page: `src/renderer/src/views/AiToolView.vue` → `ATTACHMENT STORAGE`
  panel at `#/tools/ai`
- chat rendering: `AiChatPanel.vue` shows image data URLs and filename chips;
  missing / >20 MB attachments stay as chips instead of failing the message

## On-disk layout

```text
<root>/<sessionId>/<sha256>        # wireclaw attachment bytes
<root>/<sessionId>/<sha256>.json   # name / mimeType / size / sourcePaths
```

- default root: `<workspace>/.wireclaw`; the root follows the Workspace
- per-session directory: the wireclaw `LocalFileHost` is created with
  `<root>/<sessionId>` as its root, so `AttachmentFileManager` sees a normal
  content-addressed store
- `<sha256>` is wireclaw's content hash; a human file name lives only in the
  metadata sidecar
- Ditto never passes `sourcePaths` when putting an attachment, so Workspace data
  does not contain absolute host paths
- `AttachmentFileManager` is created with `verify: true`; attachment reads still
  validate the stored bytes against the content hash
- managers are cached per workspace + session and closed on Workspace switch

## Root override

- `<userData>/ai/attachments.json` stores
  `{ schemaVersion: 1, workspaces: { <workspaceId>: { root } } }`
- only absolute paths are accepted; invalid entries are dropped on load
- the override is machine-local on purpose: an absolute host path must never
  travel inside a `.ditto` export or cloud snapshot
- the renderer only receives a label plus counts; absolute paths stay in main
- an override outside the workspace is allowed, but AI Console warns that
  `.ditto` export / workspace cloud sync cannot include those attachments

## Changing the root

1. pick a new folder (native picker);
2. confirm a summary of sessions / files / bytes;
3. close all attachment managers;
4. copy the tree; hash-named blobs are verified by SHA-256 during the copy;
5. write the new root into `<userData>/ai/attachments.json`;
6. remove the old root.

- nested roots (new inside old or old inside new) are rejected
- an existing target may contain identical files (a previous partial migration
  resumes); any different file aborts the whole copy and leaves the source intact
- if the old root cannot be removed after a successful switch, the UI reports a
  warning instead of losing the new setting
- the Workspace root itself and `notes/`, `files/`, `modules/`, `backups/` are
  rejected as target folders
- `RESET` moves everything back to `<workspace>/.wireclaw`

## Sync boundary

- Git cloud deliberately does **not** track `.wireclaw` in the first version
  (binary payloads need a separate LFS plan); Session documents still sync
- `.ditto` ZIP v2 and Folder cloud inclusion is part of the Workspace data
  integration step; until then the folder is local-only
- missing attachment bytes are non-fatal: wireclaw degrades historical messages
  to `[attachment unavailable: <hash>]`; a missing current-turn attachment still
  fails the run

## AI Console surface

The `ATTACHMENT STORAGE` panel shows:

- location label (`.wireclaw` or the custom folder name) and override state
- session / file / byte counts
- `CHANGE FOLDER`, `OPEN`, and `RESET` (only when overridden)
- warnings when the root is outside the workspace

The panel uses the existing AI Console tokens and primitives; it adds no
module-specific theme material.
