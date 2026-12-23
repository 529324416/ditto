# ditto CLI

`ditto` is a local command-line client for the *currently open* Ditto
Workspace. It lets another AI agent create and inspect Tasks and read Notes
without writing the Workspace files directly. The CLI is a dependency-free Node
script that calls the [LocalServer](local-server.md) `cli` route.

## Transport

```text
POST http://127.0.0.1:<port>/api/v1/cli
Authorization: Bearer <local-server token>
Content-Type: application/json

{ "command": "project.list", "params": { "state": "active" } }
```

- Route id `cli`, path `/api/v1/cli`, `POST` only.
- The route is enabled by default in new and existing `local-server.json`
  configurations. It can be toggled on the Local Server page
  (`#/tools/local-server`); a disabled route returns `404` with
  `ROUTE_DISABLED`.
- Authentication, the loopback `Host` / `Origin` guards, the 1 MB body cap, the
  shared 30-burst / 2-per-second rate limit and the in-memory request log are
  owned by the LocalServer, not this route.
- Success is `{ "ok": true, "data": ... }`; failure is
  `{ "ok": false, "error": { "code", "message", "details?" } }`.
- The CLI reads the port and bearer token from
  `<profile>/local-server.json`. It never prints the token.

## Running

The CLI is currently distributed with the source checkout:

```bash
npm link          # run once from the repository root
ditto --help
ditto status --json
ditto project list --state active --json
```

`npm link` creates the global `ditto` shim from `package.json`'s `bin` entry.
It requires Node.js 20.19+ and does not add the CLI to the Windows installer
yet.

Profile discovery, in order:

1. `--profile <dir>`
2. `DITTO_USER_DATA=<dir>`
3. `<cwd>/.ditto-data` (the development profile)
4. `<cli script dir>/../.ditto-data`
5. the packaged app profile: `%APPDATA%\Ditto` on Windows,
   `~/Library/Application Support/Ditto` on macOS, or `~/.config/Ditto` on Linux

`DITTO_URL` or `--url` overrides the endpoint; `DITTO_TOKEN` or `--token`
overrides the bearer token. Both are optional.

`--version` prints the CLI version. Version entity ids always use
`--version-id`.

## Commands

### `ditto status`

Checks the `cli` route and returns the Ditto version, the open Workspace and the
implemented command list.

### `ditto project list`

Lists Projects in the open Workspace, including task / group / version counts.
Each Project also carries its tag template id / single-tag mode and the tag
items (`id` + `title`) used by tag filters and Task creation.

| Filter | Values | Default |
| --- | --- | --- |
| `--state` | `active`, `idle`, `archived`, `all` | `all` |
| `--query` | case-insensitive match on title and description | none |

### `ditto group list --project <projectId>`

Lists TaskGroups in the tree order, with their flattened path and Task progress.

| Filter | Values | Default |
| --- | --- | --- |
| `--query` | case-insensitive match on title and notes | none |
| `--parent` | a Group id, or `root` for root-level Groups | all Groups |
| `--complete` | `true` / `false` (derived Group completion) | none |

### `ditto version list --project <projectId>`

Lists the Project's Versions and their derived completion state.

| Filter | Values | Default |
| --- | --- | --- |
| `--query` | case-insensitive match on title and description | none |
| `--state` | `empty`, `in_progress`, `complete`, `all` | `all` |
| `--due-from` / `--due-to` | inclusive `YYYY-MM-DD` bounds on the Version due date | none |

### `ditto group tasks --project <projectId> --group <groupId|root>`

Returns Tasks in the Group and all of its nested Groups, or root-level ungrouped
Tasks when `--group root` is used. `--version-id <versionId>` narrows the result
to one Version.

### `ditto version tasks --project <projectId> --version-id <versionId>`

Returns every Task carrying the Version. `--group <groupId|root>` optionally
narrows the result to one Group (or root-level Tasks).

### Task filters

`group tasks` and `version tasks` share these filters:

| Filter | Values | Default |
| --- | --- | --- |
| `--status` | `open`, `done`, `all` | `all` |
| `--in-progress` | `true` / `false` (`softDone`) | none |
| `--priority` | `low`, `normal`, `high`, `all` | `all` |
| `--tag` | tag id, repeatable | none |
| `--tag-match` | `any` / `all` | `any` |
| `--query` | case-insensitive match on title and notes | none |
| `--due-from` / `--due-to` | inclusive `YYYY-MM-DD` bounds on the Task due date | none |
| `--milestone` | `true` / `false` | none |
| `--calendar` | `true` / `false` (`markCalendar`) | none |
| `--ai-pending` | `true` / `false` (`aiPending`) | none |

Task results include ids, notes, status / in-progress / `aiPending`, priority,
resolved tags, Group path, Version title, dates, dependencies and `blockedBy`
(direct open prerequisites), so a caller can order completion without a second
lookup.

### Create commands

```bash
ditto project create --title <text>
  [--description <text> | --description-file <path|->] --json

ditto group create --project <projectId> --title <text>
  [--parent <groupId>] [--notes <text> | --notes-file <path|->] --json

ditto version create --project <projectId> --title <versionCode>
  [--description <text> | --description-file <path|->]
  [--due <YYYY-MM-DD>] --json

ditto task create --project <projectId> --title <text>
  [--notes <text> | --notes-file <path|->]
  [--group <groupId|root>] [--version-id <versionId>]
  [--priority low|normal|high] [--tag <tagId>]...
  [--depends-on <taskId>]... [--due-start <date>] [--due <date>]
  [--link <url>] [--milestone true|false] [--calendar true|false] --json

ditto task create-batch --project <projectId> --file <jsonPath|-> --json
```

Behavior:

- Titles, descriptions and notes are validated against the Tasks limits
  (Project title 120, description 2000; Task / TaskGroup title 200, notes 4000;
  Version code 40, description 2000). Over-limit input is rejected instead of
  being silently truncated.
- Project creation accepts only a title and description; it uses the default
  Task tag template and does not archive/delete Projects.
- Version codes are unique inside the Project (case-insensitive). `description`
  and `dueDate` are optional.
- Task creation mirrors the existing Task fields: Group (`root` or omitted),
  Version, priority, tags, dependencies, expected start / due dates, link,
  milestone and calendar mark. Tag ids and dependency / Group / Version ids are
  validated before the write. Omitted priority / tags / group / due date keep
  the Project task template defaults; `--group root` explicitly selects the
  Project root.
- `task create-batch` accepts a JSON array of Task inputs or
  `{ "tasks": [ ... ] }`; each item uses the same fields as `task create`
  except `projectId`. All items are validated before anything is created; if
  any item fails, none are created. `dependsOn` may reference existing Task ids
  (cross-item temporary references are not supported).
- Create commands return the created Project / TaskGroup / Version / Task
  summary (or the Task summaries for a batch), including the new ids and the
  same derived fields as the read commands.
- Writes go through the same TodoStore actions, have their undo recording
  suppressed so they do not replace the user's Tasks undo history, and wait for
  the standard document save before returning. Creating a Project does not
  change the active Project / filter / browse mode shown in the UI.

### Updating a Version description

```bash
ditto version update --version-id <versionId> \
  --description <text> | --description-file <path|-> --json
```

Replaces the existing Version description (up to 2000 characters, empty string
allowed to clear it). Title and due date are unchanged. Archived Projects are
read-only (`PROJECT_ARCHIVED`).

### Complete and remove commands

```bash
ditto task complete <taskId> --json
ditto task remove <taskId> --json
ditto group remove <groupId> --json
ditto version remove <versionId> --json
```

Behavior:

- `task complete` only completes an open Task; an already-done Task returns
  `changed: false` instead of reopening it. If any direct prerequisite is still
  open, the command fails with `DEPENDENCY_BLOCKED` and its `details.blockers`
  lists the blocking Tasks. A completed LOOP instance is retired from the live
  list, so the result has `retired: true` and `task: null`.
- `task remove` moves the Task to the Tasks recycle bin. Other Tasks' dependency
  references to it are cleared by the store.
- `group remove` moves the TaskGroup and its entire subtree (descendant Groups
  and Tasks) to the recycle bin and returns the removed `taskCount` /
  `groupCount`.
- `version remove` deletes the Version while keeping its Tasks; the result
  reports how many Tasks lost their `versionId`. Version removal is not
  undoable.
- All of these are refused for an archived Project (`PROJECT_ARCHIVED`). They
  execute through the existing TodoStore actions, suppress undo-stack recording,
  and wait for the document save before returning.

### Notes commands

```bash
ditto note md read <path> [--json]
ditto note canvas read <path> [--json]
ditto note timeline read <path> [--json]
ditto note md diff <path> --revision-id <id> [--context true|false]
  [--context-length <n>] [--json]
ditto note canvas diff <path> --revision-id <id> [--context true|false]
  [--context-length <n>] [--json]
ditto note timeline diff <path> --revision-id <id> [--json]
ditto note timeline add-milestone <path> --date <YYYY-MM-DD> --title <text>
  [--description <text> | --description-file <path|->]
  [--importance important|secondary] [--json]
ditto note timeline add-region <path> --start <date> --end <date> --title <text>
  [--description <text> | --description-file <path|->] [--json]
ditto note timeline add-timepin <path> --date <date> --title <text> [--json]
ditto note timeline update-milestone <path> --id <id>
  [--date <date>] [--title <text>]
  [--description <text> | --description-file <path|->]
  [--importance important|secondary|none] [--json]
ditto note timeline update-region <path> --id <id>
  [--start <date>] [--end <date>] [--title <text>]
  [--description <text> | --description-file <path|->] [--json]
ditto note timeline update-timepin <path> --id <id>
  [--date <date>] [--title <text>] [--json]
ditto note timeline remove-milestone <path> --id <id> [--json]
ditto note timeline remove-region <path> --id <id> [--json]
ditto note timeline remove-timepin <path> --id <id> [--json]
ditto note md section <path> --heading <text> [--level 1-6] [--json]
ditto note md replace <path> --old <text> | --old-file <path|->
  --new <text> | --new-file <path|-> [--max-replacements <n>] [--json]
ditto note md append <path> --text <text> | --text-file <path|-> [--json]
ditto note md insert <path> --heading <text> [--level 1-6]
  --text <text> | --text-file <path|-> [--json]
ditto note canvas add-node <path> --text <text> | --text-file <path|->
  [--type text|list] [--id <id>] [--x <n>] [--y <n>]
  [--width <n>] [--height <n>] [--color <value>] [--json]
ditto note canvas replace-node-text <path> --node-id <id>
  --text <text> | --text-file <path|-> [--json]
ditto note canvas append-node-text <path> --node-id <id>
  --text <text> | --text-file <path|-> [--json]
```

Behavior:

- Paths are relative to the notes folder. `md` commands accept `.md` /
  `.markdown`; `canvas` commands accept `.canvas`; `timeline` commands accept
  `.timeline`.
- Reads prefer, in order: the active editor draft in any Ditto window, the
  current draft of any open Notes panel, then the file on disk. The response
  carries `source: "open" | "disk"` so a caller can tell which path was used.
- Markdown reads return the text; Canvas reads return the parsed JSON Canvas
  document (all node types, edges and layout fields); Timeline reads return the
  parsed Timeline document (`nodes` / `regions` / `pins`). All return a
  `revisionId` from the machine-local CLI revision cache
  (`<userData>/ai/cache/diffs/<workspaceId>/cli.json`). Diff commands take that
  id and return the same Markdown line hunks / Canvas node-grouped hunks and
  structural changes / Timeline structural record changes as the Notes AI
  tools. `--context true` includes unchanged lines; `--context-length` is
  clamped to 32–128 with a default of 48.
- Markdown text includes its leading YAML frontmatter; heading / section
  resolution skips the frontmatter block. Document tags are metadata (see
  `docs/modules/notes/collections.md`) and currently have no dedicated CLI
  command; edit them in the Notes tag UI.
- `note md section` resolves ATX headings (ignoring fenced code and block math),
  optionally disambiguated by `--level`. The returned section starts at the
  heading line and includes every nested sub-heading until the next heading of
  the same or a higher level (or EOF). Duplicate matching headings without a
  level return `INVALID_PARAMS` with `details.candidates`.
- Read/diff/section errors are explicit: invalid extension (`INVALID_PARAMS`),
  missing note or heading (`NOT_FOUND`), invalid/stale revision id
  (`INVALID_PARAMS`).
- `note md replace` replaces literal, non-overlapping occurrences. `--max-replacements`
  defaults to `1` (first match); `0` replaces every occurrence and a positive N
  replaces the first N. Header-only / missing text fails with `NOT_FOUND`.
  Timeline files support read / diff / add / update / remove commands.
- `note md append` adds text at EOF (a line break is inserted when the current
  content does not already end with one). `note md insert` inserts at the end of
  the section selected by `--heading`, before the next same-or-higher heading
  (or at EOF), with one blank line around the inserted block. Leading / trailing
  blank lines of the inserted text are normalized; `--text-file -` reads stdin.
- `note canvas add-node` defaults to a `text` node; `--type list` turns the
  newline-separated text into list rows. `replace-node-text` replaces the whole
  text of a text node or the rows of a list node (preserving row ids by position
  and dropping edges anchored to removed rows); `append-node-text` appends text
  or new list rows. Other node types are rejected.
- Edits use the active editor when the note is active (one undo step), otherwise
  an open Notes panel document with an expected-content check, otherwise an
  mtime-guarded disk write. A concurrent change returns `CONFLICT`; every edit
  returns the new `revisionId`.
- `note timeline add-milestone` requires `--date` and `--title`;
  `--description` is optional and `--importance` accepts `important` /
  `secondary`. `add-region` requires `--start`, `--end` and `--title`;
  `add-timepin` requires `--date` and `--title`. They return the new record id
  and revision id; Timeline additions use the active Timeline view when open,
  otherwise an open panel draft, otherwise a disk write.
- `note timeline update-*` takes `--id` and any fields to overwrite for that
  record type; omitted fields stay unchanged. Milestone importance accepts
  `none` to clear it, and region updates reject a resulting start after end.
  Updates use the same active view / open panel / disk write path and return
  the record id and revision id.
- `note timeline remove-milestone / remove-region / remove-timepin` take the
  Timeline path and `--id`, remove the matching record and return the removed
  id and revision id.

All commands support `--json`. With `--json` the CLI prints the server's
`{ ok, data }` / `{ ok, error }` envelope; without it, the output is a compact
human table.

Exit codes: `0` success, `1` command or connection failure, `2` usage error.
A `429` is retried with `Retry-After` (up to five attempts).

## Tasks bridge

Tasks data is owned by the renderer's reactive TodoStore, not by the main
process. The CLI therefore never edits `todos.json` directly:

```text
CLI → LocalServer cli route → DittoCliService (main)
    → CliTasksBroker (main → renderer IPC request)
    → renderer Tasks store / model
    → standard document save path
```

- Commands are serialized; one command finishes before the next starts.
- The request carries the current Workspace id; the renderer rejects it with
  `WORKSPACE_CHANGED` if the Workspace has switched. Workspace switches also
  cancel pending request/response waits.
- The main window must exist. If it is destroyed or does not answer within 30
  seconds, the CLI receives `RENDERER_UNAVAILABLE` or `TIMEOUT`.
- Reading Tasks hydrates the store if necessary and refuses a blocked
  (`STORE_BLOCKED`) document rather than reading stale data.
- Commands run against the current in-memory Tasks state, so unsaved edits and
  the same model / sanitize / store rules are used as in the UI.
- The CLI does not change the active Project, filters, browse mode or selection.
- Only the currently open Workspace is visible; there is no cross-workspace
  access.

## Notes bridge

Notes files are owned by `NotesStore` in main, but open documents (including
unsaved editor drafts) live in the renderer. Notes CLI reads use:

```text
CLI → cli route → NotesCliService (main)
    → active AI context draft (any window, if the note is active)
    → CliNotesBroker (main → renderer: open Notes panel draft)
    → NotesStore.read (closed note)
```

- The CLI revision cache is serialized per command and is machine-local; it is
  not part of the Workspace, `.ditto` or cloud sync.
- Workspace switches cancel pending Notes bridge queries; the renderer rejects a
  request whose Workspace id no longer matches with `WORKSPACE_CHANGED`.
- Edits reuse the same bridge with an `apply-open` operation: the renderer checks
  the expected draft, applies the whole document draft and waits for the save. A
  changed draft, conflict or missing file is rejected instead of overwriting the
  user's newer content.

## Setup and route changes

- New and existing installations get `routes.cli.enabled: true` in
  `<userData>/local-server.json`; a user-disabled route stays disabled.
- The route is listed on `#/tools/local-server` with the other routes. No
  separate settings page is needed.
- A CLI command is local trusted input with the same bearer token as Scripts /
  MessageBox / MCP. It is not a defence against malicious local software.

## Not implemented yet

All Tasks tools in the current scope and the Notes read / diff / edit tools are
implemented; Timeline files support read / diff / add / update / remove
commands. Files and Scripts are not part of the CLI surface.

## File map

- shared wire contract: `src/shared/cli.ts`
- CLI script: `cli/ditto.mjs` (`bin` in `package.json`)
- LocalServer route: `src/main/tools/local-server/routes/cli.ts`
- main dispatch / Tasks broker / Notes service: `src/main/tools/cli/service.ts`,
  `src/main/tools/cli/tasks-broker.ts`, `src/main/tools/cli/notes-broker.ts`,
  `src/main/tools/cli/notes-service.ts`
- renderer Tasks bridge / queries: `src/renderer/src/features/todo/cli-bridge.ts`,
  `src/renderer/src/features/todo/cli-query.ts`,
  `src/renderer/src/features/todo/cli-create.ts`,
  `src/renderer/src/features/todo/cli-mutate.ts`,
  `src/renderer/src/features/todo/cli-error.ts`
- renderer Notes bridge: `src/renderer/src/features/notes/cli-bridge.ts`
- shared Markdown helpers: `src/shared/notes-markdown.ts`
- shared Canvas text helpers: `src/shared/notes-canvas-text.ts`
- IPC channels / preload: `src/shared/ipc.ts`, `src/preload/index.ts`,
  `src/main/index.ts`
- route toggles and config defaults: `src/shared/local-server.ts`,
  `src/main/tools/local-server/config-store.ts`

## Verification

- `npm run build`.
- Start Ditto, check `ditto status --json` and `ditto project list --json`.
- Query Project Groups / Versions and then `group tasks` / `version tasks` with
  filters; verify counts, paths, Version state and `blockedBy` match the UI.
- Create a Project, TaskGroup, Version, single Task and a batch of Tasks; verify
  returned ids, template defaults, `--group root`, relative ordering and that
  the UI does not switch away from the current Project.
- Complete an open Task (and retry it to see `changed: false`), block completion
  with an incomplete prerequisite, remove a Task / TaskGroup, and remove a
  Version while its Tasks keep existing with their Version link cleared.
- Mark an open Task as AI pending in the UI, confirm `group tasks` /
  `version tasks` with `--ai-pending true` includes it and `false` excludes it,
  then complete it and confirm the flag clears.
- Read an open and a closed Markdown / Canvas / Timeline, read a Markdown section
  by heading, make an edit (Markdown / Canvas), then diff against the returned
  revision id; verify ambiguous headings require a level and Timeline diffs
  return structural record changes without line hunks.
- Replace with `--max-replacements 0 / 1 / N`, append at EOF, insert at a heading
  section end, and inspect the edited open document plus undo behavior.
- Add a text and a list Canvas node, replace / append node text on both node
  types, and verify row ids, removed-row edge cleanup and UI synchronization.
- Add a Timeline milestone, region and time pin from the CLI, verify the new ids
  and that the open Timeline view updates; invalid dates / reversed regions and
  empty titles are rejected. Update each record type by id and verify omitted
  fields stay unchanged, then remove each record type by id.
- Toggle the `Ditto CLI` route off on the Local Server page: calls return
  `ROUTE_DISABLED`; toggling it back restores access.
- Call CLI with a non-loopback `Host` / `Origin` or no bearer token: `403` /
  `401`.
