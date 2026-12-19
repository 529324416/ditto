# Layer contracts

Ditto is split into a renderer shell, feature modules, Workers, a cloud layer, a tool layer and main-process adapters. This page is the cross-layer contract: what each layer owns and which boundaries the renderer may not cross.

## Layer diagram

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
    ├─ files/.ditto/files.json (schema 3 manifest)
    └─ files/blobs + files/lfs (content-addressed binaries)
  Scripts (implemented)
    ├─ <workspace>/scripts/ tree (definitions + managed code)
    └─ <userData>/scripts/ trust ledger, links, run history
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
  AI provider (implemented; wireclaw-backed stateless chat + streaming + health)
  AI session store (implemented; workspace `ai/sessions` tree + wireclaw SessionData)
  Command registry (implemented; palette + keybinding + global shortcut dispatch)
  Python env (implemented; bundled base + `<userData>` venv + pip package management)
  External panel manager (implemented; frameless windows + bounds + theme sync)
  LocalServer (implemented; loopback HTTP listener + MCP / MessageBox / CLI routes)
  Message Box (implemented; multi-window transient BrowserWindows + appearance profiles)
  File / Notifier / Timer (later)
        ↓ implemented by
Main process adapters + typed preload IPC
```

The health, AI provider and Worker flow diagrams belong to their owning documents: [task health](../modules/tasks/health.md), [AI Console](../tools/ai-console.md) and [Worker hub](../workers/worker-hub.md).

## Rules

- Themes own composition and tokens, never domain state.
- Features own schemas, commands, validation and feature state.
- Features use tools through interfaces; they do not call `fs` or Electron APIs directly.
- Main-process tools own filesystem access, path validation and atomic writes.
- Modules are always workspace-scoped; app settings and appearance stay application-global.
- UI never receives arbitrary filesystem paths from a feature.
- Shared theme stores are single instances; Business/Sci-Fi/Hangar/Retro-Futurism render the same data.

## Security baseline

- The `BrowserWindow` runs with `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true`; the renderer has no direct Node or Electron access.
- The renderer reaches main only through the typed preload bridge `window.ditto`; channel contracts live in `src/shared/ipc.ts` / `src/preload/index.ts`, and the main process validates arguments before acting (the Files bridge validates every argument in `src/main/index.ts`).
- Clipboard writes stay narrow: the renderer sends PNG bytes (size-capped) or Files ids, never host paths. The main process writes images through Electron `clipboard.write` and resolves ids through the Files manifest before materializing a file list; on Windows that file list is set with `Set-Clipboard -LiteralPath` because Electron has no CF_HDROP writer.
- Command bindings are machine-level: the renderer owns the builtin catalog and conflict rules, main only stores `<userData>/commands.json` and registers the resolved `system` table with `globalShortcut`. Global registration is skipped under `DITTO_QA_DISPLAY_INDEX` so automated runs never take over developer shortcuts.
- A future script command declares `runtime: 'main'` and executes in the main process (Python spawn); the renderer only receives its metadata. Scripts are user data and must never be synced through Workspace / cloud or silently imported by configuration files.
- External panels are separate BrowserWindows with the same preload / isolation as the main window, but no main-window shell. Panel ids and actions are validated in main; bounds are sanitized and clamped; navigation / `window.open` are denied. Panel content only reaches data through the existing typed bridges (`notes`, `files`, `settings`).
- Theme changes are broadcast as `settings:changed` to every window; panels repaint from that event instead of owning theme state.
- External links go through one shared allow-list: `src/shared/links.ts` sanitizes the URL in the renderer, and the main adapter validates again with `sanitizeExternalUrl` before calling Electron `shell.openExternal`. The renderer cannot launch arbitrary protocols, executables or files; a new URL kind must extend the shared allow-list explicitly.
- LocalServer binds `127.0.0.1`, requires a bearer token on every route, rejects non-loopback `Host` / `Origin`, caps request bodies at 1 MB and keeps its token / port / route toggles in `<userData>/local-server.json`. MCP is a route on the same listener, not a second server.
- The `cli` route reaches Tasks through a main → renderer request/response bridge; it never writes the Todos document in main. Tasks commands are serialized and cancelled on Workspace switches. Notes commands prefer the active editor draft, then an open Notes panel document via a second renderer bridge, then `NotesStore`; edits use the same order with expected-content / mtime conflict guards.
- Message Box windows are separate sandboxed `BrowserWindow`s with the same preload / isolation as the main window; navigation and `window.open` are denied. `copy` action values stay in main and `open-url` reuses the shared `http(s)` allow-list. The window content is profile-driven, not raw CSS.
- Deletions go to the OS trash where available: Notes delegates to `shell.trashItem`, falling back to `rm` only when no trash callback was injected (tests). Files writes an in-workspace trash snapshot first (30 days, 200 entries); blobs are collected only after a permanent delete, with a 24 hour grace period.
- User-provided SVG is sanitized on import and on read, `AppIcon` injects only sanitized output, and `v-html` is limited to sanitized output. The page CSP remains the second line of defense.
- The packaged build loads the renderer through the custom `ditto://app/` protocol, which resolves `../renderer` relative to `__dirname`, so the same renderer path works from `out/` and from `resources/app.asar/out/`. The packaged entry point is described in [distribution](distribution.md).

## Related documents

- [Desktop shell](shell.md)
- [Theme system](theme-system.md)
- [Settings center](settings-center.md)
- [Module framework](module-framework.md)
