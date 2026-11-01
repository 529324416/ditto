# Agent Instructions

This file is the entry contract for any AI coding agent working on Ditto.

## Read before changing code

1. `README.md` — current product surface and feature status.
2. `docs/ARCHITECTURE.md` — layers, data contracts and feature behavior.
3. `docs/THEME-DESIGN.md` — **mandatory for every UI change**.
4. `devlog/` — the three most recent session logs, for current conventions.

Do not start from a single file guess. Read the relevant section first, then the
code it names.

## UI / theme gate (mandatory)

Ditto has five active theme experiences: Business, Sci-Fi, Hangar,
Retro-Futurism and Techwear. A surface that looks right in Business is not
finished.

For any new or changed UI:

1. Identify the surface type (content panel, control, row, card, popover,
   empty / error state) and the theme materials it needs.
2. Build the base surface with semantic tokens only; verify Business and
   Sci-Fi, including Sci-Fi Light.
3. Check Hangar, Retro-Futurism and Techwear explicitly. If the built-in token
   styling is not enough, add overrides to `src/renderer/src/themes/hangar-ui.css` /
   `retro-futurism-ui.css` / `techwear-ui.css` (or `hangar-pages.css` /
   `retro-futurism-pages.css` / `techwear-pages.css` for Library / Settings)
   **in the same change**. “Only tokens” is acceptable only when the design
   really is unchanged; record that decision in the coverage matrix.
4. Check default / hover / active / focus / disabled / empty / long-content and
   1440×920 plus 1120×720.
5. Run `npm run typecheck`, `npm test` and `npm run qa:themes`. Inspect the five
   theme screenshots in `devlog/screenshots/`; do not report a theme as handled
   without seeing it.
6. If a new surface was added, update the coverage matrix in
   `docs/THEME-DESIGN.md`. Record only final, meaningful work in the session
   devlog.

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
- Prefer targeted QA for small non-theme tasks; a UI / theme change always
  requires the theme matrix.
