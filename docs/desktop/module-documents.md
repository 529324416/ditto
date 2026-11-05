# Module documents

`JsonDocumentStore` is the small persistence tool every feature module uses for
its state. It owns one JSON document per key inside the active workspace and
provides the only file access a feature has.

## Shape

- Root: `<current-workspace-folder>/modules`
- Contract: `src/shared/documents.ts`
- Main adapter: `src/main/tools/json-document-store.ts`
- Workspace facade: `src/main/tools/workspace-manager.ts`
- Renderer client: `src/renderer/src/tools/documents.ts`
- IPC bridge: `window.ditto.documents`
- Scope: the active workspace only; switching reloads module stores

## API

```ts
read<T>(key): Promise<JsonDocument<T> | null>
write<T>(key, data, options?): Promise<JsonDocument<T>>
delete(key): Promise<void>
list(): Promise<string[]>
```

`read` returns `null` when the document does not exist, `write` returns the
stored envelope with its schema version and `updatedAt`, `delete` removes the
document, and `list` returns the module keys present in the active workspace.

## Constraints and guarantees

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

The workspace itself, its registry and its migration rules are described in the
[workspace data layer](workspace.md); imports that write through this store are
described in [import / export](import-export.md).

## Backups

Two kinds of backup accumulate around a write:

- `.bak` — the previous revision of the same document, rewritten on every
  overwrite
- versioned workspace backups — created when a write increases the document
  schema version, and kept in the workspace `backups/` directory alongside the
  `sync-<timestamp>/` snapshots described in [folder cloud](cloud-folder-sync.md)

A migration failure does not overwrite the original document, so the previous
schema stays readable.

## Consumers

The store is the persistence path for workspace module documents — for example
the [Tasks](../modules/tasks/overview.md) domain document and its health / brief
documents under `modules/`. Notes keeps its Markdown tree and the
`.ditto/notes.json` sidecar outside `modules/` by design, and the
[Files](../modules/files/overview.md) manifest has its own store; see the
[workspace data layer](workspace.md) for the full layout.
