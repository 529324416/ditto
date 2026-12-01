# QA harness

The QA harness drives the real app through Electron and the DevTools protocol with no Playwright
dependency. It has a screenshot/theme gate and a behavioural flow suite, both launched from a
disposable `.qa/runtime` fixture; [testing.md](testing.md) covers the unit-test build.

## Fixture and launch

```text
npm run qa:shots    scripts/qa/fixture.mjs   ->  .qa/runtime (isolated profile + workspace)
                    scripts/qa/capture.mjs   ->  Electron + CDP -> devlog/screenshots/
```

- `scripts/qa/fixture.mjs` rewrites `.qa/runtime/` from scratch: a profile (`settings.json`
  theme/mode + one-entry workspace registry), a valid `workspace.json` manifest, and a schema 30
  `todos.json` with three user projects (two active, one archived), groups, every due-date bucket
  and a year of completion history. Dates are relative to "today".
- the app derives `userData` from `process.cwd()` while unpackaged, so the harness launches
  Electron with `.qa/runtime` as the working directory and never touches `.ditto-data` or a real
  workspace.

## Module scoping

- `scripts/qa/capture.mjs` registers capture groups in `MODULE_GROUPS` (`dashboard`, `tasks`,
  `settings`, `files`) and accepts `--module=<group>[,<group>]`; `scripts/qa/theme-matrix.mjs`
  forwards it, so `npm run qa:module -- tasks` renders only that module across the seven themes.
  An unknown group exits with code 2 instead of silently capturing nothing.
- `--module=files` only walks the Files block, and the full `qa:themes` walk includes Files by
  default. Notes is the exception: it has a dedicated `notes` fixture and gate (below), because
  the shared fixture seeds TODO data and a Notes session must not read another module's documents.

## Capture walk

- `scripts/qa/cdp.mjs` is a small DevTools-protocol client built on Node's global `fetch` and
  `WebSocket`.
- `scripts/qa/capture.mjs` walks Dashboard, the seven Tasks modes, the Project Repository
  Modal (opened from the rail), Task Settings, batch
  selection, global search, the FLOW inspector, the project / new-task / collection /
  tag-template / trash / task settings / dependency Modals, the Settings center pages
  (Appearance / Commands / Configure / Data & Storage with its lower backups / portable section / System &
  About with its lower About / Developer section), the
  NETWORK / PROXY panel, the HTTPS and SSH authentication modals, the generated-SSH-key view and
  the Files library / details / media viewer / search / trash surfaces.
- it pins the viewport to 1440x920, captures PNGs and fails on any renderer console error,
  uncaught exception, or surface that never appears.

## Themes and viewport

- capture accepts `business`, `scifi`, `hangar`, `retro-futurism`, `techwear`, `studio` and `echo`.
  Hangar and Retro-Futurism default to `light`; Techwear, Studio and Echo default to `dark`; they use
  `.hg-dashboard` / `.rtf-dashboard` / `.tw-dashboard` / `.studio-dashboard` / `.echo-dashboard` plus
  `.todo-biz` as surface selectors. See the [theme system](theme-system.md) and
  [theme design](../THEME-DESIGN.md).
- `--width` / `--height` override the default 1440×920 viewport for minimum-window captures.
- `scripts/qa/studio.mjs` (`npm run qa:studio`) is the scoped Studio gate: full surfaces at
  1440 in dark and light, Dashboard + Tasks at 1120, then the Notes fixture at 1440 in both
  modes. It does not launch the other themes.
- `scripts/qa/echo.mjs` (`npm run qa:echo`) is the scoped Echo gate: dark-only, full surfaces at
  1440, Dashboard + Tasks at 1120, then the Notes fixture at 1440. It never launches the other
  themes.
- `scripts/qa/studio-palette.mjs` (`npm run qa:studio:palette`) drives the Appearance palette:
  sets a custom primary, checks the derived `--st-primary` / readable ink, verifies
  `ditto:studio:colors`, then clicks reset and checks the built-in colour returns.
- `scripts/qa/studio-notes-dashboard.mjs` (`npm run qa:studio:notes-dashboard`) launches the
  Notes fixture, asserts the Dashboard recent-document list is populated, captures it, and
  clicks the first recent note to verify the Notes route opens.

## Captured surfaces

- the shared Settings surfaces are captured as `settings-appearance`, `settings-commands`,
  `settings-configure`, `settings-data`, `settings-data-proxy`, `settings-data-lower`,
  `settings-system`, `settings-system-lower`, `git-sync-modal`, `git-sync-modal-ssh` and
  `git-sync-modal-ssh-key`.
- the Files module adds `files-library`, `files-details`, `files-media-viewer`, `files-search`
  and `files-trash`.
- the theme gate therefore covers 37 surfaces per theme.

## Focused panel checks

- `scripts/qa/panel-smoke.mjs` (`npm run qa:panel`) is a single-feature check,
  not part of the project theme matrix: it launches business/dark, opens
  `notes-draft` through the bridge, toggles pin, types into the Tiptap editor,
  verifies the Markdown file through Notes IPC, hides/reopens the panel, checks
  that the editor regains focus, runs the `notes.draft.new` main command and the
  `OPEN IN NOTES` handoff, then captures the Notes Settings DRAFT PANEL section.
- `scripts/qa/panel-matrix.mjs` (`npm run qa:panel:themes`) is the panel-only
  seven-theme check: one app per active theme, opens only the draft panel and
  captures `panel-<theme>-<mode>.png`. It does not capture main-window surfaces
  and is not a replacement for `qa:themes`.
- Outputs live in `devlog/screenshots/`: `panel-smoke-business.png`,
  `notes-settings-draft-panel.png` and the seven `panel-<theme>-<mode>.png`
  images.

## Focused repository smoke

- `scripts/qa/repository-smoke.mjs` (`npm run qa:repository`) launches one
  business/dark app and drives the real REPOSITORY surface: verifies fixture
  folder/Project counts and active-idle-archived metrics, creates and deletes a
  root folder through the modal, and toggles an idle Project to active and back.
- It is separate from `qa:module -- tasks`; the module gate captures
  `tasks-repository` and `tasks-repository-project` for every theme, while this
  smoke checks the mutations, collapses a folder, closes/reopens the modal and
  reloads the app to prove the persisted fold state, and fails on renderer
  errors.

## Focused Notes mode smoke

- `scripts/qa/notes-mode-smoke.mjs` (`npm run qa:notes:mode`) launches the
  notes-only fixture, opens the Welcome note and exercises `Ctrl+/` twice:
  WYSIWYG → SOURCE → WYSIWYG, asserting the active element lands inside the new
  editor both times and that no renderer error occurs.
- It is separate from `npm run qa:notes`; the latter remains the seven-theme
  screenshot gate.

## AI chat gate

- `scripts/qa/ai-chat-smoke.mjs` (`npm run qa:ai`) launches the AI fixture
  (`scripts/qa/ai-fixture.mjs`) and drives the floating chat panel: session tree
  create / rename / favorite / search / move / delete, a real streaming
  round-trip, `notes_read` + `notes_replace` behind the approval pause,
  `notes_view_image`, provider / model switch (plus outside-click / Escape
  dismissal), workspace switch, folder-cloud link / push / pull, `.ditto` export,
  workspace import and the open-folder transition. Each workspace change must
  release the live session.
- The fixture profile copies provider config from `.ditto-data/ai/config.json`
  into the ignored `.qa/` tree, so a real key is never written into the repo. It
  pins a test provider (DeepSeek → Qwen → MiniMax with a key, otherwise Ollama)
  via `DITTO_QA_AI_PROVIDER`; without a usable provider the network sections are
  skipped and reported.
- Native dialogs and the OS recycle bin are replaced only for the run through
  `DITTO_QA_*` hooks read by `src/main/tools/qa-hooks.ts`:
  `DITTO_QA_EXPORT_PATH`, `DITTO_QA_IMPORT_FOLDER`, `DITTO_QA_OPEN_FOLDER`,
  `DITTO_QA_CLOUD_FOLDER`, `DITTO_QA_CONFIRM=1` and `DITTO_QA_TRASH=permanent`.
  Unset hooks leave the shipped dialogs, confirmations and trash behaviour intact.
- Screenshots are `devlog/screenshots/ai-chat-*.png`; any renderer error fails the
  run.
- `scripts/qa/ai-panel-themes.mjs` (`npm run qa:ai:themes`) is the panel material
  sweep: one launch per theme, then `ai-panel-<theme>-<mode>.png` (focused
  composer) and `ai-panel-<theme>-<mode>-menu.png` (Provider popover). It makes no
  provider calls.
- the AI chat panel is now an acrylic BrowserWindow. CDP screenshots capture the
  page content, not the desktop bleed-through, so check the glass background
  alpha and native rounded corners / shadow manually on Windows 11.
- the independent `ai-chat-settings` appearance panel has no dedicated capture
  script yet; check it manually in all active themes (display 1) until one is added.
- `scripts/qa/ai-configure-smoke.mjs` (`npm run qa:ai:configure`) drives the
  Step 8 data path: seeded default configure, remembered provider / model,
  thinking visibility + persistence, drawer apply, CRUD with the last-one guard,
  and a new session inheriting the remembered default.
- `scripts/qa/ai-configure-themes.mjs` (`npm run qa:ai:configure:themes`) captures
  the AI Console `CONFIGURES` panel and the chat drawer `CONFIGURE` row in every
  theme (`ai-configure-<theme>-<mode>-*.png`).

## Output and gate

- output names are deterministic (`<theme>-<mode>-<surface>.png` plus
  `<theme>-<mode>-report.json`); a non-default `--width` / `--height` adds a
  `-<width>x<height>` suffix so minimum-window captures do not overwrite the 1440×920 baseline.
  Re-running and diffing the images is a usable local visual-regression check; they live under
  `devlog/screenshots/`, which is git-ignored because the title-bar clock changes on every capture.
- `npm run qa:themes` (`scripts/qa/theme-matrix.mjs`) is the theme gate: it runs the same capture
  for Business / Sci-Fi / Hangar / Retro-Futurism / Techwear sequentially and fails if any theme
  reports a renderer error. UI changes must pair it with `docs/THEME-DESIGN.md`.

## Notes gate

Notes has its own gate, summarised here and detailed in [the notes gate](../modules/notes/qa.md).

- `scripts/qa/notes-fixture.mjs` writes `.qa/notes-runtime/` with a profile, a valid workspace, a
  `notes/` tree and a minimal Files manifest / blobs (PNG / WebM / PDF / TXT) for the picker and
  multimedia surfaces, but **no TODO module document**.
- `scripts/qa/notes.mjs` launches against that cwd and captures
  `notes-<theme>-<mode>-<surface>.png` for WYSIWYG, SOURCE, Settings, context menu, collapsed
  tree, New Note, the conflict modal, FilePicker, the multimedia note, the multimedia context
  menu, the slash insert menu, the table-editing view, the empty-note caret and the canvas board
  / collapsed canvas / canvas settings.
- end-to-end autosave: insert text in SOURCE, poll the real `Welcome.md` until it contains the
  marker, switch to WYSIWYG and assert the marker is rendered. It then writes the file
  externally, types again, waits for the mtime conflict modal and reloads from disk.
- multimedia pass: open a note with a real PNG, VP9 WebM, an empty `ditto-video` fence and file
  links; assert image load, card render, video metadata / seek, that the empty fence produces no
  second video, then return to `Welcome`.
- context-menu pass: right-click the image, video and file card and assert each `DELETE`.
- `scripts/qa/notes-matrix.mjs` (`npm run qa:notes`) runs the seven themes × 27 surfaces and
  forwards `--width` / `--height`; `npm run qa:notes:shots -- --theme=...` runs one case (for
  example Sci-Fi Light). Any renderer error fails the run. Notes screenshots and reports live
  under `devlog/screenshots/` with the `notes-` prefix so they never collide with the
  Tasks/Settings matrix. The editor pass includes the global `search` surface; the canvas
  surfaces are `canvas`, `canvas-collapsed`, `canvas-selection`, `canvas-snap`, `canvas-list`
  and `canvas-settings`; see [notes canvas](../modules/notes/canvas.md).

## Process constraints

- Chromium's IPC needs named pipes; the launcher adds `--no-sandbox` and must run in a normal user session.
- `DITTO_QA_DISPLAY_INDEX=<n>` is a QA-only window placement hook: the main process centers the
  window on `screen.getAllDisplays()[n]` and shows it with `showInactive`, so automated runs can
  live on a secondary monitor without covering or focusing the user's primary workspace. Unset in
  normal launches.

## Behavioural flows

`scripts/qa/flows.mjs` (`npm run qa:flows`) drives the real UI over the same launcher; it covers
what unit tests cannot reach:

- project modal: Escape cancels the delete confirmation before it closes the modal
- completing a Task under an `OPEN` filter keeps the read-only completed card selected, with the
  filter untouched
- Kanban → EDIT keeps a filter that does not hide the clicked Task and resets only filters that
  would hide it
- a group collapses while a filter is active, and creating a group under a filter reveals it (and
  clears the filter)
- dragging near the list edges scrolls a long list, the last row still starts a drag, and
  dropping a row reorders the list
- dragging a project card reorders the rail
- every project can be deleted, the resulting empty workspace asks for a project, and creating
  one activates it
- the recycle bin: deleting a task and a group shows the Undo toast and restores both subtrees;
  clearing completed is one undoable batch; the bin restores a task, permanently deletes one
  behind a confirmation, empties itself behind a confirmation, and both the deleted tasks and the
  empty bin survive a reload
- task links: the fixture already has one; the property panel saves a normalized URL, rejects
  `javascript:` and reverts the draft, renders the host chip, and the main-process openExternal
  boundary rejects the same unsafe value; the link survives a reload; the NEW TASK modal also
  creates a task with a link
- Gantt height: with the fixture's task count the Tasks page has no vertical overflow, while
  `.gantt-chart` itself has a scrollable overflow and stays inside the viewport
- cross-mode jumps: a heatmap day opens the completed-date filter, a ranking row opens that
  Project, a Gantt bar and a Calendar card each select their Task in EDIT
- tag filter: selecting 修复 narrows the list, adding 新增 switches to ANY with two matches, ALL
  becomes empty, the filter survives a reload and CLEAR restores the full list
- project collections: ALL / Work filtering, inline Collection creation with a new Project,
  rename/delete in the manager, and Projects surviving deletion as unfiled
- the icon pool opens from the command palette, accepts a pasted SVG, renders it at CSS-driven
  sizes (not the fallback), rejects a script-bearing SVG, survives a reload, renders the built-in
  catalog and keeps real icons after expanding it, then deletes the user icon again
- tag templates: duplicate the built-in one, edit tags, bind it to a project, persist the
  binding, default a new project to the last template, inherit its tag mode and fall back to the
  built-in template when the custom one is deleted
- task tags: create a task with tags, toggle them in the detail panel, keep them across a reload,
  verify that switching a project to `SINGLE` trims to one tag and that choosing another tag
  replaces it, and strip a tag from tasks after removing it from a template (with the usage
  confirmation)

## Failure handling and throttling

- each section runs independently; a failure prints the label plus a page/error snapshot, saves
  `devlog/screenshots/qa-flows-failure.png` and exits non-zero.
- the launcher disables Chromium's occlusion throttling
  (`--disable-backgrounding-occluded-windows` and friends): an automated window is often covered,
  which pauses `requestAnimationFrame` and leaves the `mode="out-in"` route transition stuck, so
  navigation would never finish.

## Outside the app bundle

Neither layer is part of the app bundle: `.qa/`, `.test-build/` and the captured screenshots are
ignored.
