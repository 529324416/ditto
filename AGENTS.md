# Agent Instructions

This file is the entry contract for any AI coding agent working on Ditto. It is
the engineering contract; `README.md` is the human-facing project overview.

## What Ditto is

Ditto is a local-first personal desktop app built with Electron, Vue 3 and
TypeScript. It puts the tools one person uses every day into a single window:

- **Tasks / TODO** — projects, collections, tags, dependencies, milestones,
  project release versions, recurring tasks, a recycle bin and nine browse
  modes: EDIT, KANBAN, VERSION, REPORT, STATS, GANTT, CALENDAR, LOOP and FLOW.
- **Notes** — a native Markdown tree with WYSIWYG and source editors, KaTeX,
  syntax-highlighted code blocks, media attachments and `.canvas` boards.
- **Files** — a content-addressed asset library with thumbnails, a shared file
  picker, stable `files/ref` links and a recycle bin.
- **Scripts** — Python scripts stored in the Workspace, trusted per content
  fingerprint and deployable as global commands. While the LocalServer runs,
  approved scripts receive `DITTO_LOCAL_SERVER_URL` /
  `DITTO_LOCAL_SERVER_TOKEN` / `DITTO_MESSAGE_BOX_URL`.
- **Tools** — AI chat and providers, Web Search, a loopback Local Server (MCP
  route plus `/api/v1/message-box`), the Message Box popup tool, General Toolbar
  (cross-application text-selection actions), Translate (Baidu API with the
  user's own credentials), Media Viewer, the Python environment, the command
  palette and external panels.
- **Eight themes** — Business, Sci-Fi, Hangar, Retro-Futurism, Techwear, Studio, Echo and Paper.

There is no account and no hosted service. User content lives in a Workspace
folder the user chooses; machine-level state lives under Electron's `userData`.

## Read before changing code

1. `docs/ARCHITECTURE.md` — the index only. It routes into one folder per layer
   (`docs/desktop/`, `docs/tools/`, `docs/modules/`, `docs/workers/`); open only
   the layer documents the task actually needs, not the whole tree.
2. The owning module / tool document — behaviour, data contract and known limits
   for the surface you are about to touch.
3. `docs/THEME-DESIGN.md` — **mandatory for every UI change**.
4. `devlog/` — the three most recent session logs, for current conventions.
5. `README.md` — project overview, setup and build commands.

`TODO.md` is a backlog; do not implement an item without confirming the request.
Do not start from a single file guess. Read the relevant section first, then the
code it names. The code wins if a document disagrees; fix the document in the
same change.

## Repository map

```text
src/main/          Electron main process: windows, IPC, services, Workspace,
                   cloud, filesystem and packaging hooks
src/preload/       Typed `window.ditto` bridge (contextBridge)
src/renderer/      Vue 3 app: views/, features/, ui/, themes/, stores/
src/shared/        Types and pure logic shared across processes
scripts/qa/        Screenshot and behaviour QA harness (git-ignored)
tests/             Pure-logic unit tests and fixtures (git-ignored)
docs/              Architecture by layer, theme and QA documents
devlog/            One session log per session (git-ignored)
build/             Packaging assets and the Python base fetch script
vendor/python-env  Bundled Python base, fetched by `npm run python:fetch`
```

## Setup and commands

```bash
npm install
npm run dev        # electron-vite dev server; dev profile in .ditto-data/
```

If the Electron binary is missing after install:
`node node_modules/electron/install.js`.

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Type-check main + renderer |
| `npm test` | Full pure-logic unit suite |
| `npm run test:module -- tasks` | One module's unit tests (`tasks` / `notes` / `files`) |
| `npm run test:studio` | Studio theme unit tests |
| `npm run qa:module -- tasks` | Eight themes × one module (`dashboard` / `tasks` / `settings` / `files`) |
| `npm run qa:notes` | Notes-only theme gate |
| `npm run qa:echo` | Echo-only theme gate (dark-only; no other themes) |
| `npm run qa:themes` | Full seven-theme matrix (shared layers / release only) |
| `npm run qa:flows` | Real-UI behaviour regression |
| `npm run build` | Production bundle |
| `npm run start` | Preview the production bundle |
| `npm run python:fetch` | Download / verify the bundled Python base |
| `npm run dist:win` | Windows NSIS installer (`build.bat` is equivalent) |

`scripts/` and `tests/` are intentionally git-ignored. A fresh clone can install,
build and run the app, but the local QA and unit-test harness ships with the
development checkout only.

## ditto CLI for agents

Use `ditto` (after `npm link`; otherwise `node cli/ditto.mjs`) to inspect and
edit the currently open Workspace instead of touching its files directly. Ditto
must be running with the Local Server and its `Ditto CLI` route enabled (both
are defaults). Verify with `ditto status --json`; run `ditto --help` for the
complete command and flag reference. Always use `--json` and read the
`{ ok, data }` / `{ ok, error }` envelope.

- Tasks: discover ids with `project list`, `group list --project <id>` and
  `version list --project <id>`; read with `group tasks` / `version tasks`.
  Write with `project create`, `group create`, `version create`, `task create` /
  `task create-batch`, `task complete`, and the matching `remove` commands.
- Notes: paths are relative to the Workspace `notes/` folder. Read with
  `note md read`, `note canvas read` and `note timeline read` (keep the returned
  `revisionId`); compare with `... diff --revision-id`. Read a Markdown heading
  with `note md section`; edit Markdown with `note md replace` / `append` /
  `insert`, Canvas node text with `note canvas add-node` /
  `replace-node-text` / `append-node-text`, and Timeline records with
  `note timeline add-*` / `update-*` / `remove-*`.
- Reads prefer the active editor draft, then an open Notes panel, then disk.
  Edits use the app's normal save path and wait for it; a concurrent change
  returns `CONFLICT`. The CLI sees only the open Workspace and never changes the
  active project, filters, browse mode or selection. Task / Group removal goes
  to the recycle bin; Version removal deletes the Version while Tasks remain.
  Files and Scripts are not exposed.

## UI / theme gate (mandatory)

Ditto has eight active theme experiences: Business, Sci-Fi, Hangar,
Retro-Futurism, Techwear, Studio, Echo and Paper. Paper carries its own
Dashboard, shared primitive material and workflow / page layers. A surface that looks right in Business is not
finished.

For any new or changed UI:

1. Identify the surface type (content panel, control, row, card, popover,
   empty / error state) and the theme materials it needs.
2. Build the base surface from the shared primitives in `src/renderer/src/ui/`
   when one fits; otherwise use semantic tokens. Verify Business and Sci-Fi,
   including Sci-Fi Light.
3. Check Hangar, Retro-Futurism, Techwear, Studio and Echo explicitly. Primitive
   material goes in `src/renderer/src/themes/ui/<theme>.css` and targets `ui-*`
   classes only; do not add a module-specific theme rule for a surface built
   from primitives. If token styling is not enough for a non-primitive surface,
   add overrides to `src/renderer/src/themes/hangar-ui.css` /
   `retro-futurism-ui.css` / `techwear-ui.css` / `studio-ui.css` / `echo-ui.css`
   (or the `*-pages.css` files for Library / Settings) **in the same change**.
   Paper material lives in `themes/paper.css`, `themes/ui/paper.css`,
   `paper-ui.css` and `paper-pages.css`.
   “Only tokens” is acceptable only when the design really is unchanged; record
   that decision in the coverage matrix.
4. Check default / hover / active / focus / disabled / empty / long-content and
   1440×920 plus 1120×720.
5. Run `npm run typecheck`. For verification prefer the module-scoped commands
   below (`npm run test:module -- <module>`, `npm run qa:module -- <module>`,
   and `npm run qa:notes` for Notes); run the full `npm test` / `npm run qa:themes`
   only when the change touches shared layers (`src/shared/*`,
   `src/main/tools/*`, `src/preload`, `src/renderer/src/stores`) or the user asks
   for the full gate. Inspect the relevant theme screenshots in
   `devlog/screenshots/`; do not report a theme as handled without seeing it.
6. If a new surface was added, update the coverage matrix in
   `docs/THEME-DESIGN.md` and the owning module document. Record only final,
   meaningful work in the session devlog.

## Module-scoped verification (preferred)

Keep a module session inside its own surface and test files:

| Goal | Command |
| --- | --- |
| Unit tests for one module | `npm run test:module -- tasks` / `-- notes` / `-- files` |
| One-theme screenshots for one module | `npm run qa:shots -- --theme=business --module=tasks` |
| Every active theme, one module | `npm run qa:module -- tasks` |
| Files, every active theme | `npm run qa:module -- files` |
| Notes, every active theme | `npm run qa:notes` |
| Notes, one theme / mode / size | `npm run qa:notes:shots -- --theme=scifi --mode=light` |

Rules:

- Do not run `npm test` or `npm run qa:themes` just because you changed one
  module. They execute and capture every other module (the TODO feature alone
  owns 15 test files, and the theme matrix renders Dashboard + seven captured
  Tasks modes + Files four surfaces + Settings for each theme; VERSION is not in
  the capture matrix yet).
- The full gate is required only when the change touches shared layers or the
  data contracts, or when the user asks for it. A full UI run still needs the
  user's explicit permission and must run on display index `1`.
- `scripts/qa/capture.mjs` registers module groups in `MODULE_GROUPS`
  (`dashboard`, `tasks`, `settings`, `files`). A new module adds its capture
  block under `if (include('<module>')) { ... }`, lists the group there, and adds
  the command to the table in this file. An unknown group is a hard error, never
  a silent no-op.
- **Notes is the exception**: it has its own `scripts/qa/notes.mjs` +
  `notes-matrix.mjs` and a notes-only fixture that does not seed TODO data.
  Keep Notes out of the shared TODO fixture; use `npm run qa:notes` for its
  theme gate and document any new Notes surface in `docs/THEME-DESIGN.md` and
  `docs/modules/notes/`. The Notes fixture also seeds a minimal Files library
  (including a tiny WebM) for the `file-picker` and `multimedia` surfaces; do
  not add Files data to the shared TODO fixture just for Notes.
- A module without a capture group can still run unit tests with
  `npm run test:module -- <module>` (files are matched by name); add the capture
  group when its UI lands.
- Scripts and Python Environment are not part of the automated screenshot matrix
  yet; cover them with `npm run typecheck`, `npm run build` and manual
  verification until a capture group exists.

## Workspace data and compatibility

```text
<Workspace>/
  workspace.json
  modules/           todos.json, todo-health.json, todo-brief.json
  notes/             native Markdown tree + .ditto/notes.json
  ai/sessions/       wireclaw session tree + .ditto/sessions.json
  scripts/           script definitions + .ditto/scripts.json
  files/             .ditto/files.json + blobs/ + lfs/
  .wireclaw/         AI attachments (not synced or exported)
  backups/
```

- Workspace documents are versioned. Migrations, backups, sanitize and merge
  paths must move together; never change a schema without them.
- Compatibility is forward-only. Never open one Workspace with builds whose
  module schema support differs: the older build rejects the newer document, and
  a save after that failed load can rewrite the document at the older schema
  without an upgrade backup, destroying data. One build per Workspace; upgrade
  the installed build before opening an upgraded Workspace.
- `.ditto` export is ZIP v2; module import supports Merge / Replace and backs up
  before writing. Folder cloud is an incremental directory snapshot; Git cloud
  is cloud-wins with a local backup and uses Git LFS for large file blobs.
- Machine-level state lives in `<userData>/`: AI provider keys, Web Search
  config, `local-server.json`, `message-box.json`, the Python environment,
  window state, interface fonts, panel bounds, the script trust ledger and
  similar. Secrets must not enter the Workspace, `.ditto` or `ditto-config`
  exports except where the export explicitly says otherwise.
- AI attachments default to `<workspace>/.wireclaw/`; they are intentionally
  excluded from Git cloud, Folder cloud and `.ditto` exports.

## Security invariants

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`; the
  renderer reaches the main process only through the typed preload bridge.
- Validate paths and names segment by segment, write through a temporary file +
  rename, delete through the OS recycle bin; never expose host absolute paths
  to the renderer.
- External URLs are http(s) only and go through `shell.openExternal`.
- The Local Server binds `127.0.0.1`, requires a bearer token for every route
  and exposes the MCP route only while it is enabled; MCP exposes only
  `readOnlyHint` tools until an in-app approval flow exists.
- Message Box windows are separate sandboxed BrowserWindows; navigation and
  `window.open` are denied, copy values stay in the main process, and `open-url`
  actions use the shared external-link allow-list.
- Approved scripts are trusted code and receive the LocalServer token while the
  listener runs; per-script scopes are not implemented yet.
- Git credentials and generated SSH keys use `safeStorage`.

## Packaging

- Windows x64, per-machine NSIS (`nsis.perMachine: true`), `appId =
  dev.ditto.desktop`; the installer installs for all users and always requires
  administrator approval (UAC). It is unsigned, so SmartScreen warns on first
  launch. `build.bat` fails the build if `perMachine` is not `true`.
- `build.bat` / `npm run dist:win` run `python:fetch` → `typecheck` → build →
  `electron-builder`. Output: `release/Ditto-<version>-Setup.exe`.
  `build.bat -v <version>` (or `--version`) first validates the semver and
  writes it to `package.json` / `package-lock.json`; without the flag the
  current `package.json` version is used.
- The Python base is shipped through `extraResources`; runtime does not download
  it.

## Project conventions

- Devlog: one file per session, `devlog/YYYYMMDDHHmm.md`, with `# 任务列表`,
  `# 总结`, `# 值得注意的点`, `# 后续`. Record only final meaningful changes
  (feature / fix / optimization); do not log reading, setup or self-referential
  chores. Bugs inside a new feature belong to that feature and are not separate
  “fix” entries.
- Do not implement TODO.md backlog items without confirming the actual request.
- Run Electron QA on display index `1` (the user's 2nd monitor), never index
  `2` (the 3rd monitor).
- Keep data compatible: workspace documents are versioned; migrations, backups,
  sanitize and merge paths must move together.
- Prefer targeted QA for small non-theme tasks; a UI / theme change requires the
  theme matrix for the module you touched (`npm run qa:module -- <module>`) and
  the full `qa:themes` only under the conditions above.
- Keep `README.md` and `README.zh-CN.md` in sync. README is the public overview;
  engineering rules belong in this file or the owning document under `docs/`.
- Update the document that owns a surface in the same change. Keep
  `docs/ARCHITECTURE.md` free of contracts and behaviour detail.
