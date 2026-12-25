# Ditto

**A personal desktop workspace for tasks, notes, files and scripts.**

**English** · [简体中文](README.zh-CN.md)

Ditto is a local-first desktop app that puts the small tools I use every day into
one window. It is built for personal use — no account, no hosted service. Tasks,
Markdown notes, a file library, Python scripts and an AI assistant all live in
the same app, dressed in eight switchable themes.

> Ditto is a personal project under active development. Interfaces and data
> formats may change between versions.

![Ditto dashboard in the Business theme](docs/screenshots/main.png)

## What's inside

- **Tasks** — projects, groups, tags, dependencies, milestones, an AI-pending
  work-queue flag for external agents, project release versions and recurring
  tasks (including stackable daily increments), with
  EDIT, Kanban, Version (roadmap), Report (daily work report with a 7-day
  scrollable timeline, 168-hour heat and an optional AI review), Stats, Gantt,
  Calendar, Loop and Flow views.
- **Version roadmap** — project-scoped release codes with release notes and
  optional due dates, a day-snapped timeline with DAY / 3 DAY to YEAR density
  and BRIEF / NORMAL / DETAIL drawing modes, drag scheduling, tasks grouped by
  TaskGroup (ungrouped under ROOT, regrouped by dragging in the drawer), and a
  detail drawer that completes, reopens, edits and copies the version's tasks
  (or deletes the version itself, clearing only the tasks' version link) without
  leaving the roadmap. A `GENERATE CHANGELOG` action in that drawer asks AI to
  merge the version's tasks into tag-grouped release notes, with provider/model
  and Chinese/English language switching; reopening shows the existing notes
  without regenerating.
- **Notes** — a native Markdown file tree with side-by-side document panels (up
  to four, same file in two views, draggable widths, drag a tree row onto a panel
  title bar to open beside it), PDFs referenced from the file library as tree
  rows, selectable read-only PDF viewing with an outline drawer, PDF text
  excerpts that append selected text to the current Markdown and locate the
  source region again, WYSIWYG and source modes with inline code / formula
  shortcuts, KaTeX, syntax-highlighted code blocks (a new block starts with the
  language last used), image / video / file attachments, an in-note find /
  replace bar (Enter steps to a match and focuses it) and Obsidian-compatible
  `.canvas`
  boards with direct image cards and clickable document-reference cards; an
  all-image Canvas selection copies its `files/ref` lines so Markdown WYSIWYG /
  SOURCE pastes the same images without duplicating the Files assets. Markdown
  references add inline superscript citations numbered by first appearance and
  a generated reference block at the end. Named saved
  views restore a panel set, its widths, editor modes, Zen and the AI sidebar in
  one click; saving a view can overwrite an existing one from a dropdown. The
  `FILE TREE` header owns a Menu for saved views, new
  notes / folders, search, refresh, Zen and Notes settings;
  collapsing it leaves a narrow rail with just Menu and expand. Each panel
  title bar has New Panel, a side-panel toggle and a panel Menu for PDF export
  and, on Markdown notes, the per-note outline. Markdown text selections show a
  floating COMMENT button and can receive plain-text comments shown in a
  right-side rail (toggled from the panel title bar, with open / resolved
  states); comments live in hidden JSON
  sidecars, not in the Markdown, and AI reads and can add or edit them. Vertical
  `.timeline` files can export their
  paginated A4 timeline to PDF. Timeline files render dated milestone nodes on a
  derived main axis (first / last milestone, region or time pin span plus 5% on
  each side), with
  horizontal or vertical direction, proportional or fixed-interval scaling,
  date-range regions whose brackets hug the axis while centered titles and
  descriptions sit outside (conflicting milestones stretch away from the axis
  with perpendicular connectors), short-dashed time pins that yield to
  milestones (a new timeline starts with a `现在` pin), important / secondary
  milestone emphasis, toggleable month / quarter / half-year / year divider
  lines, and right-click creation. Milestone cards can compress in width and
  grow in height up to a limit (then the text is clipped with an ellipsis);
  the surface is drawn at 125% and large timelines scroll in the normal
  viewport (horizontal mode disables vertical scrolling and maps the wheel to
  horizontal scroll; fixed mode also offers 2- and 3-week intervals).
- **Collections & tags** — mark any folder as a collection and open it as a
  card rail inside the focused panel, keeping the current document on the
  right while other panels stay ordinary documents. Subfolders appear as
  navigable folder cards and Canvas / Timeline / PDF entries participate as
  type cards. Per-document tags follow the document: Markdown uses leading YAML
  frontmatter (hidden in WYSIWYG, editable in SOURCE), Canvas and Timeline use
  their JSON metadata, and PDF references keep tags on the reference record.
  Favorites, Status and ordinary tags share one tag index and cross-folder tag
  view; the reserved `___systag___` system prefix identifies system tags.
  Cards support filtering, sorting, multi-select, bulk tag / favorite / move /
  delete, drag-to-folder and opening selected documents side by side in the
  existing panels. The root folder rail has an A / B toggle (A is the default):
  B opens a child folder inside the current rail, while A opens nested folder
  rails to its right (up to six levels). Right-clicking a document card toggles
  its selection checkbox without opening the system context menu.
- **Floating windows** — the Draft quick-capture window, the AI chat window and
  the Notes browser are independent always-on-top windows. The Notes browser
  pairs a browse-only Notes file tree with the full Markdown / Canvas / Timeline
  / PDF document view, so a third document can live on another display; open it
  from the FILE TREE window button, the Notes Menu or `Notes panel` in the
  command palette.
- **Files** — a content-addressed asset library with thumbnails, a shared file
  picker, stable `files/ref` links and a recycle bin. Identical content is stored
  and listed once; media inserted from Notes stays in a hidden attachment scope
  with a read-only viewer, so the library does not fill up with note images and
  videos. Removing the note reference deletes the attachment automatically.
- **Scripts** — Python scripts stored in the Workspace and deployable as
  commands with global shortcuts; approved scripts can call the local
  MessageBox API.
- **AI tools** — chat with local or remote providers, sessions named from the
  first round, web search, an MCP route for external clients, a media viewer,
  KaTeX-rendered answers with an auto-following thinking stream, and PDF reading:
  the assistant can read the page and the text selection you are viewing in
  Notes. Canvas files are read as JSON Canvas documents with every node and edge,
  including document references (title + path) and image references that the
  assistant can view, and can be edited node-by-node through the approval-gated
  tools. Timeline `.timeline` files are read, diffed and edited as structured
  documents (milestones, regions and time pins); AI can add, update and remove
  records. Markdown reads also return the note's comments, and AI can add, edit,
  resolve and remove them.
- **Local Server** — one loopback HTTP endpoint with a bearer token; MCP and
  Message Box and the ditto CLI are the first routes.
- **Message Box** — configurable, multi-window popups over the Local Server API;
  translation cards, alarms and other tools can coexist.
- **General Toolbar** — select text in any application (or inside Ditto) and a
  small action bar appears next to it. COPY and TRANSLATE are live (Baidu
  Translate with your own APPID / key, configured under Settings → Translate);
  EXPLAIN opens a standalone compact AI chat for the selection; SEARCH opens a
  Chromium-backed search popup (engine configured under Web Search); SAVE is
  still a labelled placeholder. Pinned result, explain and search windows stay
  above other windows.
  The EXPLAIN chat is temporary — it is never added to the default AI session
  list and is discarded when the window closes.
  Clipboard fallback is opt-in (off by default), so selection capture does not
  rewrite the clipboard unless you enable it.
- **Themes** — Business, Sci-Fi, Hangar, Retro-Futurism, Techwear, Studio, Echo and Paper.
  Paper is a light / dark drafting theme built on borderless paper surfaces, soft
  shadows and a single 24px grid; the dark mode keeps the warm paper metaphor
  with a charcoal sheet and a light contrast block.

## Screenshots

| Dashboard / Sci-Fi | Tasks / Hangar |
| --- | --- |
| ![Dashboard in the Sci-Fi theme](docs/screenshots/dashboard-scifi.png) | ![Tasks in the Hangar theme](docs/screenshots/todo-hangar.png) |
| **Notes / Hangar** | **Files / Business** |
| ![Notes in the Hangar theme](docs/screenshots/notes-hangar.png) | ![Files in the Business theme](docs/screenshots/business-dark-files-library.png) |
| **AI Console / Hangar** | **Task Settings / Hangar** |
| ![AI Console in the Hangar theme](docs/screenshots/ai-console-hangar.png) | ![Task Settings in the Hangar theme](docs/screenshots/tasks-details-hangar.png) |
| **Dashboard / Echo** | **Tasks / Echo** |
| ![Dashboard in the Echo theme](docs/screenshots/dashboard-echo.png) | ![Tasks in the Echo theme](docs/screenshots/todo-echo.png) |

## Getting started

### Requirements

- Node.js `^20.19.0` or `>=22.12.0` with npm
- Windows 10 / 11 is the primary development and packaging target

### Run in development

```bash
npm install
npm run dev
```

The development profile is written to `.ditto-data/` in the repo root. If the
Electron binary was not downloaded during install:

```bash
node node_modules/electron/install.js
```

### Build

```bash
npm run typecheck   # optional type check
npm run build       # production bundle in out/
npm run start       # preview the production build
```

To produce the Windows installer:

```bash
npm run dist:win
# or use the batch entry point:
build.bat            # use the version already in package.json
build.bat -v 0.1.2   # set the version, then build
```

`-v` / `--version` updates `package.json` and `package-lock.json` before
packaging, so the app metadata, installer name and
`release/Ditto-<version>-Setup.exe` all use the requested version. Without the
flag the current `package.json` version is used.

The packaging step downloads and verifies the bundled Python base first, then
runs typecheck, the production build and electron-builder. The output is
`release/Ditto-<version>-Setup.exe` (NSIS, x64, per-machine): the installer
installs for all users and always asks for administrator approval (UAC). It is
not code-signed, so Windows SmartScreen may warn on first launch.

### ditto CLI

The source checkout also ships a dependency-free Node CLI that exposes the
current Workspace to local AI agents:

```bash
npm link        # once, from the repository root
ditto --help
ditto project list --json
```

It requires Ditto to be running with the Local Server enabled; the `Ditto CLI`
route is enabled by default and can be toggled under Settings → Local Server.
It currently exposes the TODO tools plus Notes read / diff / edit commands
(Timeline files support read / diff / add / update / remove).
See [docs/tools/ditto-cli.md](docs/tools/ditto-cli.md) for the current commands
and connection details.

## Tech stack

Electron 45 · Vue 3 · TypeScript · Vite / electron-vite · Tiptap · CodeMirror 6 ·
KaTeX · wireclaw

## Development

Architecture and module documentation live in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The engineering contract for
contributors and coding agents is [AGENTS.md](AGENTS.md).

## Author

**王子饼干 (PrinceBiscuit)**

## License

[MIT](LICENSE)
