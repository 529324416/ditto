# Architecture

This page is the entry point only. It routes to the four layer folders under
`docs/` and holds no implementation detail.

Ditto is one Electron application with four layers:

```text
底层桌面载体  desktop carrier   docs/desktop/
工具层        tools             docs/tools/
模块层        modules           docs/modules/
Worker 层     workers           docs/workers/
```

Each layer is a folder of small documents, one concern per file. Read this page,
then open **only** the documents the task needs.

## How to read

- Do not load every architecture file "for context". Pick the layer, then the
  surface, then the one or two files that name the code you are about to touch.
- Every document ends in concrete file paths. Read the code those paths name
  before changing behaviour; the code wins if they disagree, and the document is
  fixed in the same change.
- Cross-layer work reads one document per layer touched: for example a new
  Notes surface reads `docs/modules/notes/overview.md`,
  `docs/modules/notes/editor.md`, `docs/desktop/theme-system.md` and
  `docs/THEME-DESIGN.md`.
- Adjacent references: `README.md` for the project overview, setup and build;
  `TODO.md` for the backlog (do not implement without confirming the request),
  `docs/THEME-DESIGN.md` for material rules and the surface coverage matrix,
  `docs/THEME-GENERATIONS.md` for theme generations and rollback,
  `docs/THEME-MIGRATION-COST.md` for the TODO modularization cost review,
  `devlog/` for session history.

## Quick routing

| Task | Read |
| --- | --- |
| Change or add a UI surface | `docs/THEME-DESIGN.md`, `docs/desktop/theme-system.md`, the owning module doc |
| Shared UI primitives and theme material | `src/renderer/src/ui/`, `src/renderer/src/styles/ui.css`, `src/renderer/src/themes/ui/` |
| Command palette, keybindings, global shortcuts | `docs/tools/commands.md`, `src/renderer/src/tools/commands/` |
| External frameless panel windows | `docs/tools/panels.md`, `src/main/tools/panels.ts` |
| Window, tray, notice, settings center | `docs/desktop/shell.md`, `docs/desktop/notices.md`, `docs/desktop/settings-center.md` |
| Workspace layout, registry, migration | `docs/desktop/workspace.md`, `docs/desktop/module-documents.md` |
| `.ditto` / module import and export | `docs/desktop/import-export.md` |
| Folder cloud or Git cloud sync | `docs/desktop/cloud-folder-sync.md`, `docs/desktop/git-cloud-*.md` |
| Renderer / main boundary, IPC, security | `docs/desktop/boundaries.md` |
| Unit tests, screenshots, behaviour flows | `docs/desktop/testing.md`, `docs/desktop/qa-harness.md` |
| AI provider, Icon Pool, Media Viewer | `docs/tools/` |
| Local Server, local HTTP API, MCP route | `docs/tools/local-server.md`, `docs/tools/mcp-server.md` |
| Message Box windows and appearance profiles | `docs/tools/message-box.md` |
| Text selection toolbar across applications | `docs/tools/general-toolbar.md` |
| Translation provider and credentials | `docs/tools/translate.md` |
| Python interpreter, venv, pip, script execution | `docs/tools/python-env.md` |
| User scripts, trust approval, script shortcuts | `docs/modules/scripts/` |
| Tasks / Notes / Files behaviour | `docs/modules/` |
| WorkerHub or the TODO AI Helper | `docs/workers/` |

## Layer dependency rules

- The desktop carrier owns the window, the theme experience, the Workspace data
  layer, cloud adapters and the typed preload IPC. It owns no feature schema.
- Tool layer surfaces (AI Console, Icon Pool, Media Viewer, LocalServer,
  Message Box, external links) know nothing about a module's domain state.
  Modules call them through narrow contracts and never reach into their
  internals.
- Modules own their schemas, commands, validation and view state. They use tools
  through interfaces and never call `fs` or Electron APIs directly.
- The Worker layer schedules and executes background services. Main owns time,
  quota and logs; the renderer executes the work against module snapshots.
- Detailed boundary rules: `docs/desktop/boundaries.md`.

## 底层桌面载体 — `docs/desktop/`

| Document | Covers |
| --- | --- |
| [shell.md](desktop/shell.md) | Main window, tray, hide-to-tray, quit paths, window-state persistence, Zen / immersive layout, QA display placement |
| [navigation.md](desktop/navigation.md) | In-app jump stack: recorded locations, coalescing, restore semantics, back / forward entry points |
| [notices.md](desktop/notices.md) | Global notice bus and the in-app 5-second notice surface; the tool-layer MessageBox is a separate system |
| [theme-system.md](desktop/theme-system.md) | `ThemeExperience` contract, page ownership, shared UI primitives, wallpapers / backdrops, interface font overrides, per-theme engineering notes, adding a theme |
| [settings-center.md](desktop/settings-center.md) | `/settings` sections, nav registry, shells, type scale |
| [config-export.md](desktop/config-export.md) | Machine-level App / WorkerHub / module configuration export and import |
| [module-framework.md](desktop/module-framework.md) | Module registry, presentation metadata, feature-view mapping |
| [workspace.md](desktop/workspace.md) | Workspace model, on-disk layout, registry, lifecycle, persistence and migration |
| [module-documents.md](desktop/module-documents.md) | `JsonDocumentStore` contract and guarantees |
| [import-export.md](desktop/import-export.md) | `.ditto` ZIP v2, legacy v1, module data bundles, merge / replace / restore |
| [cloud-folder-sync.md](desktop/cloud-folder-sync.md) | Folder cloud adapter, status states, push / pull |
| [git-cloud-workspaces.md](desktop/git-cloud-workspaces.md) | Git cloud model, binding config, publish / adopt / reconnect / disconnect, data scope |
| [git-cloud-auth.md](desktop/git-cloud-auth.md) | Provider metadata, HTTPS / SSH strategies, keys, host keys, proxy |
| [git-cloud-sync.md](desktop/git-cloud-sync.md) | LFS, remote preflight, sync state machine, journal, scheduler |
| [boundaries.md](desktop/boundaries.md) | Layer diagram, cross-layer rules, security baseline |
| [testing.md](desktop/testing.md) | Unit-test harness and coverage |
| [qa-harness.md](desktop/qa-harness.md) | Screenshot matrix, theme gate, behaviour flows |
| [distribution.md](desktop/distribution.md) | App identity, packaging and installer |

## 工具层 — `docs/tools/`

| Document | Covers |
| --- | --- |
| [ai-console.md](tools/ai-console.md) | Wireclaw-backed AI provider layer: four providers, streaming, queue, health, quota hook |
| [ai-attachments.md](tools/ai-attachments.md) | Wireclaw `IFileHost` storage, `.wireclaw` root override and migration |
| [ai-sessions.md](tools/ai-sessions.md) | Workspace `ai/sessions/` tree, envelope, store and sync |
| [ai-tools.md](tools/ai-tools.md) | Local wireclaw `ToolProvider`, tool modules, results and Configure scope |
| [web-search.md](tools/web-search.md) | Tool-layer Web Search object (`#/tools/web-search`): local hidden Chromium + optional DeepSeek Search / Fetch, own config / credentials / proxy, shared by AI sessions, MCP and future Hot news |
| [translate.md](tools/translate.md) | Tool-layer Translate object (`#/tools/translate`): Baidu standard API with the user's own APPID / key, direction detection, chunking at 1 QPS, cache and the General Toolbar `翻译` action |
| [local-server.md](tools/local-server.md) | One loopback HTTP listener: bearer token, port, route toggles, MCP and the `/api/v1` surface |
| [ditto-cli.md](tools/ditto-cli.md) | ditto CLI: local command client, `cli` route, Tasks bridge and Notes / Canvas / Timeline commands, output and limits |
| [mcp-server.md](tools/mcp-server.md) | MCP route on the LocalServer: token, read-only tool surface, workspace scope and client config |
| [message-box.md](tools/message-box.md) | Multi-window message boxes, appearance profiles, position / behaviour and the `/api/v1/message-box` route |
| [general-toolbar.md](tools/general-toolbar.md) | Cross-application selection toolbar: native `selection-hook` capture, in-app DOM selections, compact action bar, topmost pinned result / explain / search windows (Explain uses an ephemeral AI session), trigger modes and the action contract |
| [ai-notes-tools.md](tools/ai-notes-tools.md) | Notes open/read/diff/replace, Canvas JSON read/diff/node-level edit, Timeline read/diff/add/update/remove, `notes_view_image`, revision cache and editor undo bridge |
| [ai-pdf-tools.md](tools/ai-pdf-tools.md) | PDF page text and page images for AI sessions: reader pointer + selection context, `pdf_read` / `pdf_view_page`, renderer extraction bridge, text layer |
| [ai-chat.md](tools/ai-chat.md) | Live wireclaw Session runtime, multi-host mirror / controller, events, thinking stream, approval, persistence, attachments and chat IPC |
| [ai-chat-settings.md](tools/ai-chat-settings.md) | AI chat preferences panel: message fonts / sizes, frosted-glass switch, acrylic background alpha, web search tool switch, live cross-window updates |
| [ai-configure.md](tools/ai-configure.md) | DittoAIConfigure: saved provider / prompt / tool scope / permission / thinking, session snapshots, chat memory |
| [wireclaw-gaps.md](tools/wireclaw-gaps.md) | Known wireclaw limits that force Ditto-side workarounds |
| [icon-pool.md](tools/icon-pool.md) | Icon library storage, SVG sanitizer, `AppIcon`, `IconPicker` |
| [media-viewer.md](tools/media-viewer.md) | Tool-layer image / video / audio viewer, per-window one-video playback and its entry points |
| [external-links.md](tools/external-links.md) | URL allow-list and the `openExternal` bridge |
| [ditto-links.md](tools/ditto-links.md) | Internal `ditto://` addresses: grammar, module providers, target index, Notes card rendering and reordering, asset-protocol split |
| [undo.md](tools/undo.md) | Shared bounded undo / redo stacks, shortcut rules, per-surface ownership |
| [python-env.md](tools/python-env.md) | Owned Python base + explicitly initialized venv, pip package management, tool page and IPC; spawn / timeout / kill-tree run contract used by Scripts |
| [commands.md](tools/commands.md) | Builtin command catalog, binding overrides, global shortcuts, palette feed, dynamic Scripts provider |
| [panels.md](tools/panels.md) | External frameless panel windows: registry, bounds, locked / optional always-on-top, actions, theme sync |

## 模块层 — `docs/modules/`

### Tasks / TODO — `docs/modules/tasks/`

| Document | Covers |
| --- | --- |
| [overview.md](modules/tasks/overview.md) | File map, module contract, dashboard widget contract, ephemeral state |
| [data-model.md](modules/tasks/data-model.md) | Projects, collections, tags, tasks, groups, Project lifecycle, persisted fields |
| [persistence.md](modules/tasks/persistence.md) | Document envelope, migration chain, sanitize, filtering |
| [editing.md](modules/tasks/editing.md) | Property panel, settings modal, row anatomy, batch edits, global search |
| [task-template.md](modules/tasks/task-template.md) | Project-scoped task creation presets, precedence and validation |
| [repository.md](modules/tasks/repository.md) | Project Repository Modal: folder tree, Project active / idle / archived states, fold persistence |
| [lists.md](modules/tasks/lists.md) | Drag ordering, cross-Project moves, recycle bin, group rows and visibility |
| [dependencies.md](modules/tasks/dependencies.md) | Dependency graph, completion gate, reopen cascade |
| [loop.md](modules/tasks/loop.md) | Recurring task templates and generation rules |
| [versions.md](modules/tasks/versions.md) | Project release versions: unique title code, description, optional due date, Task reference, derived completion, the VERSION roadmap, detail-drawer task actions and AI changelog generation |
| [health.md](modules/tasks/health.md) | Completion history, project health dimensions, completion heatmap |
| [views.md](modules/tasks/views.md) | Browse modes, stats, Gantt, Calendar, Kanban / Focus and the VERSION roadmap |
| [report.md](modules/tasks/report.md) | Daily work report (REPORT): a session-frozen report day, fixed 168-hour heat panel, 7-day scrollable timeline, newspaper paper, optional manual AI review and its limits |
| [flow.md](modules/tasks/flow.md) | FLOW dependency canvas |
| [undo.md](modules/tasks/undo.md) | Per-browse-mode undo stacks, recorded commands and exclusions |

### Notes / Markdown — `docs/modules/notes/`

| Document | Covers |
| --- | --- |
| [overview.md](modules/notes/overview.md) | Module position, page surface, Zen, PDF export, tree, outline, settings |
| [storage.md](modules/notes/storage.md) | Path rules, `NotesStore`, metadata sidecar, IPC, renderer state |
| [editor.md](modules/notes/editor.md) | Tiptap / CodeMirror editors, find / replace, code blocks, math, slash menu, typography (font / opacity / colour brightness) |
| [comments.md](modules/notes/comments.md) | Markdown comments: hidden per-note JSON sidecars, quote / context anchoring, WYSIWYG rail and AI read / add / edit |
| [references.md](modules/notes/references.md) | Markdown reference structure: superscript citations, generated `参考` list, first-occurrence numbering, edit / delete dialog |
| [multimedia.md](modules/notes/multimedia.md) | Image / video / file nodes, media viewer entry, context menu |
| [canvas.md](modules/notes/canvas.md) | JSON Canvas `.canvas` files: schema, view, document-reference and image nodes, links, collapse, settings and AI read / diff / edit |
| [timeline.md](modules/notes/timeline.md) | Ditto Timeline `.timeline` files: milestones, regions and TIMEPIN pins, derived 110% main axis, direction / render modes, view layout and editors, vertical A4 PDF export, AI read / diff / add / update / remove |
| [collections.md](modules/notes/collections.md) | Folder collection mode and panel-local card rail, tag index, per-document tags (Markdown frontmatter / Canvas & Timeline JSON / PDF references), Favorites and Status system tags, collection management |
| [search.md](modules/notes/search.md) | Global note search: entry points, async progressive scan, matching and result shape |
| [sidebar.md](modules/notes/sidebar.md) | Right sidebar frame: width persistence, Zen / Canvas, embedded AI chat and dual-host mirror |
| [draft-panel.md](modules/notes/draft-panel.md) | Quick-capture draft window: commands, storage, autosave, follow-ups |
| [panel-window.md](modules/notes/panel-window.md) | Detached Notes browser window: browse-only tree, full document view, store isolation, entry points |
| [panels.md](modules/notes/panels.md) | Notes side-by-side panels (implemented: one document per panel, draggable dividers, right-click `OPEN IN NEW PANEL`, 4-panel limit, collapsed trailing strips, per-panel close / editor mode, v4 persistence) |
| [view-templates.md](modules/notes/view-templates.md) | Saved Notes views: named panel sets, widths, editor modes, Zen / sidebar, overwrite from the save dialog, atomic restore rules, storage and limits |
| [pdf.md](modules/notes/pdf.md) | Read-only PDF document kind plus its virtual file-tree references: entry points, tree drop import, pdfjs viewer, CMaps / fonts, read state and limits |
| [pdf-excerpts.md](modules/notes/pdf-excerpts.md) | PDF text excerpts: selection action, image rejection, fenced Markdown node, target Markdown append and locate highlight |
| [qa.md](modules/notes/qa.md) | Notes-only fixture and theme gate |

### Files — `docs/modules/files/`

| Document | Covers |
| --- | --- |
| [overview.md](modules/files/overview.md) | Module position, page, open behaviour, status |
| [storage.md](modules/files/storage.md) | Manifest, content-addressed blobs, trash, protocols, thumbnails |
| [file-picker.md](modules/files/file-picker.md) | Shared FilePicker modal and its consumers |

### Scripts — `docs/modules/scripts/`

| Document | Covers |
| --- | --- |
| [overview.md](modules/scripts/overview.md) | Module position, page surfaces, script states, v1 scope and file map |
| [storage.md](modules/scripts/storage.md) | Workspace `scripts/` tree, document schema, machine-level links / runs, sync integration points |
| [security.md](modules/scripts/security.md) | Threat model, approval fingerprint, unknown / trusted states, enforcement points |
| [commands.md](modules/scripts/commands.md) | `script.<id>` command shape, global shortcut path, provider registration order, limits |

## Worker 层 — `docs/workers/`

| Document | Covers |
| --- | --- |
| [worker-hub.md](workers/worker-hub.md) | Worker scheduler / runtime split, config, quota, logs, WorkerHub page |
| [todo-ai-helper.md](workers/todo-ai-helper.md) | The first Worker: today brief snapshot, fingerprint, prompt, output document |

## Not implemented yet

Hosted cloud providers, background sync for the folder adapter, automatic
conflict merge, self-hosted Git hosts, the notification / reminder scheduler,
arbitrary filesystem browsing, the Reminders / Focus / System modules, Mermaid,
remote-URL images, background file watching, and deletion of the checkpoint
themes.

Implemented command extensions are documented in
[tools/commands.md](tools/commands.md) and [python-env.md](tools/python-env.md):
the tool layer owns a bundled Python base plus a user-initialized venv, and the
Scripts module deploys trusted scripts as `script.*` commands through a dynamic
provider with a `script.` prefix handler in main. Scripts and the Python env page
are not yet part of the automated screenshot matrix; the remaining Scripts
backlog (warm worker, HTTP context server, non-Python engines) lives in
[TODO.md](../TODO.md).

Roadmap detail lives in [TODO.md](../TODO.md); known limitations are repeated at
the end of the document that owns the surface.

## Keeping this usable

- Add a new concern as a new document in its layer folder and add one row here.
  Do not grow an existing file past the point where it covers two concerns.
- This index must stay free of contracts, state machines and behaviour detail.
