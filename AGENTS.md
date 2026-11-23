# Agent Instructions

This file is the entry contract for any AI coding agent working on Ditto.

## Read before changing code

1. `README.md` — current product surface and feature status.
2. `docs/ARCHITECTURE.md` — the index only. It routes into one folder per layer
   (`docs/desktop/`, `docs/tools/`, `docs/modules/`, `docs/workers/`); open only
   the layer documents the task actually needs, not the whole tree.
3. `docs/THEME-DESIGN.md` — **mandatory for every UI change**.
4. `devlog/` — the three most recent session logs, for current conventions.

Do not start from a single file guess. Read the relevant section first, then the
code it names.

## UI / theme gate (mandatory)

Ditto has six active theme experiences: Business, Sci-Fi, Hangar,
Retro-Futurism, Techwear and Studio. A surface that looks right in Business is not
finished.

For any new or changed UI:

1. Identify the surface type (content panel, control, row, card, popover,
   empty / error state) and the theme materials it needs.
2. Build the base surface from the shared primitives in `src/renderer/src/ui/`
   when one fits; otherwise use semantic tokens. Verify Business and Sci-Fi,
   including Sci-Fi Light.
3. Check Hangar, Retro-Futurism, Techwear and Studio explicitly. Primitive
   material goes in `src/renderer/src/themes/ui/<theme>.css` and targets `ui-*`
   classes only; do not add a module-specific theme rule for a surface built
   from primitives. If token styling is not enough for a non-primitive surface,
   add overrides to `src/renderer/src/themes/hangar-ui.css` /
   `retro-futurism-ui.css` / `techwear-ui.css` / `studio-ui.css` (or the
   `*-pages.css` files for Library / Settings) **in the same change**. “Only
   tokens” is acceptable only when the design really is unchanged; record that
   decision in the coverage matrix.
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
   `docs/THEME-DESIGN.md`. Record only final, meaningful work in the session
   devlog.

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
  owns 15 test files, and the theme matrix renders Dashboard + seven Tasks
  modes + Files four surfaces + Settings for each theme).
- The full gate is required only when the change touches shared layers or the
  data contracts, or when the user asks for it. A full UI run still needs the
  user's explicit permission and must run on display index `1`.
- `scripts/qa/capture.mjs` registers module groups in `MODULE_GROUPS`
  (`dashboard`, `tasks`, `settings`, `files`). A new module adds its capture block under
  `if (include('<module>')) { ... }`, lists the group there, and documents the
  command in `README.md`. An unknown group is a hard error, never a silent
  no-op.
- **Notes is the exception**: it has its own `scripts/qa/notes.mjs` +
  `notes-matrix.mjs` and a notes-only fixture that does not seed TODO data.
  Keep Notes out of the shared TODO fixture; use `npm run qa:notes` for its
  theme gate and document any new Notes surface in `README.md` /
  `docs/THEME-DESIGN.md`. The Notes fixture also seeds a minimal Files library
  (including a tiny WebM) for the `file-picker` and `multimedia` surfaces; do
  not add Files data to the shared TODO fixture just for Notes.
- A module without a capture group can still run unit tests with
  `npm run test:module -- <module>` (files are matched by name); add the capture
  group when its UI lands.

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
