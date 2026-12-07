# Ditto Theme Contract

Token-level components consume semantic tokens only. Page hosts may choose a
theme-specific composition at the route level; shared data and state stay common.

> 新页面 / 新视图的强制检查表和每个主题的材质规则见
> [docs/THEME-DESIGN.md](../../../../docs/THEME-DESIGN.md)。改完 UI 后运行
> `npm run qa:themes`，不要只凭 Business 一张截图交付。

## Current exposure

| Generation | Theme | Status | Modes | Pages |
| --- | --- | --- | --- | --- |
| 01 | `business` | available / default | dark / light | Dashboard + shared pages |
| 01 | `industrial` | reserved | dark | dashboard only |
| 01 | `terminal` | reserved | dark | dashboard only |
| 02 | `blackline` | reserved | dark | dashboard only |
| 02 | `thermal` | reserved | dark | dashboard only |
| 02 | `glass` | reserved | dark | dashboard only |
| 03 | `scifi` | available / reference | dark / light | Dashboard + Library + Settings + Module Shell |
| 03 | `hangar` | available / experimental | light | Dashboard + themed HeaderBar + full Tasks workflow + Hangar Library / Settings surfaces; Module Shell uses the shared page |
| 04 | `retro-futurism` | available | light | Dashboard + themed HeaderBar + full Tasks workflow + shared Library / Settings / WorkerHub / AI Console via `retro-futurism-pages.css` |
| 05 | `techwear` | available | dark | Neutral armored-plate theme across Dashboard, Header / Footer, all Tasks modes / modals, Library / Settings / WorkerHub / AI Console / Icon Pool; global localStorage backdrop; green limited to primary buttons and active lines |
| 06 | `studio` | available / new | dark / light | Rounded flat business: near-black / pure-white ground, 12px cards / 6px controls / 2px small buttons, primary / accent / secondary palette; dedicated Dashboard; shared Library / Settings pages; Tasks / Notes / Files through `studio-ui.css` |
| 07 | `echo` | available / new | dark | Deep-space print: void `#060607`, print `#e9e4db`, one dusty-magenta signal `#ba466b`, 0px geometry, Anton display / Space Grotesk body / IBM Plex Mono labels; dedicated Dashboard; shared Library / Settings / WorkerHub / AI Console / Icon Pool through `echo-pages.css`; Tasks / Notes / Files / AI chat through `echo-ui.css` |
| 08 | `paper` | available / new | light / dark | Paper / drafting: `#f1f0ea` paper, `#f7f6f1` panel, `#1c1d19` ink, `#a4492f` signal; dark warm charcoal `#161614` / contrast paper `#ece9e0` / signal `#c76a4c`; borderless fill + soft shadow; dedicated Dashboard; shared pages under Paper tokens + `themes/ui/paper.css`; workflow / page layers in `paper-ui.css` / `paper-pages.css`; QA pending |

`AVAILABLE_THEMES` is the UI-facing set. Reserved themes remain implemented as
checkpoints but are not imported into the active renderer entry, so they are not
in the active bundle. They are not exposed in the switcher, Settings slots or
Command Palette.

## Theme binding

`src/renderer/src/themes/experiences.ts` maps a theme to its Dashboard and optional
Library / Settings / Module Shell. Hosts ask `themePage(themeId, page)`; there are
no theme-id branches in the page hosts. Sci-Fi supplies all four page components;
Business uses the shared pages.

Sci-Fi page components:

- `ModuleLibraryView` → `views/scifi/SciFiModuleLibrary.vue`
- `SettingsView` → `views/scifi/SciFiSettings.vue`
- `ModuleView` → `views/scifi/SciFiModuleShell.vue`

Business continues to use the shared Library / Settings / Module Shell layouts.
Sci-Fi Dashboard covers the access menu, boot panel, dither matrix and terrain HUD.

## Tokens and modes

- `src/renderer/src/themes/scifi.css` defines `data-mode="dark"` and
  `data-mode="light"` token blocks.
- Light is a true inversion of the same skeleton: paper background, black
  linework, same `#ad1723` signal.
- Avoid hardcoded black/white in page components. Use `var(--text)` or
  `color-mix(in srgb, var(--text) …)` so both modes work.
- `sanitizeSettings` rejects unsupported modes and reserved IDs.
- `techwear.css` is intentionally dark-only and is the generation-5 slot. It
  owns the background token layer, the `--tw-wallpaper` backdrop paint,
  HeaderBar / StatusBar, popovers, Command Palette, Notice and shared surfaces.
  `techwear-ui.css` covers the Business Tasks workflow and modals;
  `techwear-pages.css` covers Library / Settings / WorkerHub / AI Console / Icon
  Pool. `TechwearPanel.vue` now generates the approved hard-chamfer armored
  Dashboard plates; shared structural panels use `corner-shape: bevel` with
  asymmetric TL/BR cuts. `--accent` is neutral; chartreuse is reserved for
  explicit primary buttons, focus and active indicator lines. The custom
  backdrop is promoted to the root by `ThemeAtmosphere` and applies to every
  Techwear page.
- `studio.css` has true dark / light blocks; it sets a neutral near-black or
  pure-white ground, 12px cards / 6px controls / 2px small buttons, and maps `--accent` / `--success`
  / `--danger` to `--st-primary` / `--st-secondary` / `--st-accent`.
- `hangar.css` is intentionally light-only: it has no dark block, and requesting
  dark resolves to the first supported mode (`light`). `hangar-ui.css` extends
  the surface language to HeaderBar controls/popovers, the complete Tasks
  workflow, its six browse modes (including LOOP) and task modals;
  `hangar-pages.css` migrates the shared Module Library / Settings pages.
  Neither file forks a workflow.

## Hangar experiment

- `HANGAR_THEME_ENABLED` in `src/shared/theme.ts` is the rollback switch. Set it
  to `false` and the theme disappears from `AVAILABLE_THEMES`; a stored Hangar
  selection falls back to Business on the next sanitize.
- For a full removal, delete `hangar.css`, `hangar-ui.css`, `hangar-pages.css`,
  `HangarDashboard.vue`, `HangarPlate.vue`, `HangarSchematic.vue`, the Hangar
  `ThemeExperience`, the Hangar `features/index.ts` mapping and the `hangar`
  metadata entry.
- Palette: `#ffffff` / `#1a1a21` structure plus one accent `#0066ec`. Accent is
  not a third theme colour: it is a semantic layer exposed as `--hg-accent`;
  change that single value (and its hover/soft derivatives) to retheme
  selection, focus, primary actions, active filters and key data. Task/group
  selection uses a light accent tint with dark text, never a black row with
  nested white labels. A separate alert layer `--hg-alert` (`#b13c45`) is
  reserved for abnormal states and is currently used only by the KANBAN
  `OVERDUE` column; it must not be mapped into `--danger` or used as a second
  general accent. Visual rules: white armor plates, near-black structural bars,
  soft multi-layer gray shadows, filleted blunt chamfers and spec-sheet micro
  labels. Chakra Petch is the closest installed display face.
- Dashboard surfaces use `HangarPlate.vue`: it measures itself and generates an
  SVG path made of 45° chamfers whose two obtuse vertices are filleted. The path
  is filled white, stroked with a 1px hairline, and carries contact + ambient
  shadows through an SVG filter. This is why it cannot be expressed with plain
  `border-radius` or `corner-shape`: those keep the chamfer vertices sharp.
- `HangarPlate` also supports approved mid-edge routes: inward trapezoid notch
  and outward trapezoid, both with 120° side walls. Positions and lengths are
  fixed pixels. Every vertex uses a true 6px fillet radius; the mixed
  rounded-corner / sharp-diagonal route and vertical rectangular tabs were
  rejected and are not generated anymore.
- `HangarDashboard.vue` owns a one-shot entry sequence: backdrop fade, Header
  drop, rail slide-in, stage rise/scale, then staggered spec bar, content,
  footer, stat cards, TASK FOCUS / SIGNAL and menu rows. It is CSS-only,
  transform + opacity, and disabled under `prefers-reduced-motion`.
- `border-image` was considered and rejected: nine-slice geometry does not adapt
  cleanly to responsive panels and would not give us the halo/soft-shadow pass.
  The generated path is local to one component and follows the real measured box.
- The schematic inside the art card is a quiet technical field: empty dimension
  frame, rings, ticks, barcode, dot matrix, 45° hatch and orthogonal lines. No
  object, no central stack, no random polygons.
- Supporting details (mini barcodes, hatch blocks, dot matrices, chevrons,
  segmented bars, QR-like blocks, ruler) are deliberately small or low-opacity
  and live below the content layer. The stage top uses a full HUD strip; the
  three white stat cards use chevron / segments / QR signatures.
- Weight is a separate layer: `--hg-gray-85: #d9d9d9` flat masses, flat panels
  without shadow, and coarse 45° arrays (11/22px). A stripe array uses one ink
  plus the panel colour only: white on black headers, black on gray pads, black
  on white/light panels. Never place black/white stripes in a panel shadow path
  — the ambient shadow introduces a third gray. The bold stripe band lives at
  the bottom of the left Project rail, spanning the rail with a short inset on
  each side; it uses a 50% gray `#808080` ground with white stripes. The old
  stage-level 80px square was removed. The larger stage gray surface and focus
  pad were also removed.
- Tasks reuse the same language: Project header white stripes on black, a flat
  gray side pad with a black stripe square, and thin white stripe bands inside
  Kanban / Stats / Calendar black headers.
- Dot matrices are only placed at a panel top or partially under content; no
  free-floating background dot matrices. The stage top carries a measurement
  line + ticks + barcode, and each white stat carries a different quiet detail.
- The Dashboard is layered: field/grid/dot background, white armor plates,
  floating black bars, detached stat and signal modules. Bars intentionally
  overlap plate edges.
- Tasks has been migrated to the same 6px white-plate + black-bar + soft-shadow
  surface system; do not clip containers that own anchored menus.
- Module Library and Settings keep the shared DOM/data but are restyled by
  `hangar-pages.css`: black module-card heads and icon blocks, black page-stat
  chips, white Settings plates with black panel heads, a black token specimen
  and About card, four-up theme slots, and Hangar control styling for Workspace
  Data / Cloud Sync. Module Shell remains on the shared page.

## Retro-Futurism

- Light-only `generation: 4` theme in the switcher's `LATEST` group. Palette:
  paper `#e7dfcc` (`--rtf-paper`), ink `#111111` (`--rtf-ink`) and signal red
  `#d9341b` (`--rtf-red`). Radius tokens are 0; no soft shadows, no gradients.
- `retro-futurism.css` owns the semantic token block, paper/grid body, HeaderBar
  / StatusBar, popovers, Command Palette, Notice and the shared Tasks shell.
  `retro-futurism-ui.css` restyles the Business Tasks workflow, modals, Global
  Search, Batch, Task Settings, LOOP, GANTT, CALENDAR and FLOW. Tags are forced
  to bracketed mono text so data colours cannot add a fourth hue.
- `retro-futurism-pages.css` restyles shared Module Library / Settings /
  WorkerHub / AI Console surfaces with ink section bars, paper plates and red
  signals; it does not fork page components.
- `views/dashboards/RetroFuturismDashboard.vue` is the bespoke Dashboard:
  stacked Anton hero, original SVG technical field, `INTELLIGENCE/` marquee,
  real module service list, Today Brief engineering log, black statement band,
  real Project index and red CTA. No CRT device image.
- Fonts: Anton for `--font-display`, Space Grotesk for body, IBM Plex Mono for
  labels. Anton is imported once in `renderer/src/main.ts`; CJK headings fall
  back to the system CJK face.
- `scripts/qa/capture.mjs` supports `--theme=retro-futurism` (default light) and
  `--width` / `--height` for minimum-window captures.

## Studio

- Dual-mode generation-6 theme. Grounds: `#08090c` dark / `#ffffff` light; no
  warm tint, no background grid. Cards use 12px, controls 6px, internal small
  buttons / chips 2px.
- Three theme colours live in a local layer: `--st-primary` (interactive blue),
  `--st-accent` (coral overdue / destructive) and `--st-secondary` (mint
  positive / secondary data). Semantic `--accent` / `--success` / `--danger`
  map onto them, so modules keep using the shared tokens.
- Files: `themes/studio.css` (tokens / chrome / body), `themes/ui/studio.css`
  (shared primitives), `themes/studio-ui.css` (Tasks / Notes / Files) and
  `themes/studio-pages.css` (Module Library / Settings).
- `views/dashboards/StudioDashboard.vue` is the bespoke Dashboard: a compact
  view bar, one Tasks tile, two independent Notes panels (left workspace entry,
  right five recently edited files from `listNotes()`), a 3×2 Module Matrix, Settings /
  Files / AI / Workers cards and a Library bar. Clicking a recent file opens it
  in Notes. At 1120×720 the matrix stays 3×2; secondary copy compresses but the
  module structure stays.
- `stores/studio-colors.ts` provides the per-mode `STUDIO PALETTE` in Settings →
  Appearance. It stores overrides in `ditto:studio:colors`, writes inline
  `--st-*` values, derives soft / hover / focus / readable ink, and clears the
  current mode on reset. It never writes a Workspace document.
- Verify only this theme with `npm run qa:studio`; unit-test it with
  `npm run test:studio`. Do not run the full theme matrix for a Studio-only
  change.

## Echo

- Dark-only generation-7 theme. Palette: void `#060607`, print `#e9e4db`, signal
  `#ba466b`; `--accent` / `--accent-fill` carry the signal, `--accent-focus`
  (`#cf6083`) is the readable text / focus variant, `--on-accent` is
  `#120208`. There is no green: `--success` maps to print-soft.
- Geometry is 0px (`--radius-card` / `--radius-control` / `--radius-chip`), with
  1px hairlines and no soft shadows. The body uses an 88px grid, a 2px scanline
  layer and a faint top magenta glow; texture stays behind the UI.
- Files: `themes/echo.css` (tokens / chrome / body), `themes/ui/echo.css`
  (shared primitives), `themes/echo-ui.css` (Tasks / Notes / Files / AI chat /
  draft panel) and `themes/echo-pages.css` (Module Library / Settings /
  WorkerHub / AI Console / Icon Pool).
- `views/dashboards/EchoDashboard.vue` is the bespoke Dashboard: `BEYOND /
  HUMAN` hero, coordinate / signal / orbit telemetry, real stats and focus
  tasks, SYSTEM MODULES and ARCHIVE. 1120×720 drops the orbit, ARCHIVE and
  footer to stay single-screen.
- `capture.mjs` / `notes.mjs` allow-list and `theme-matrix.mjs` include `echo`.
  Verify only this theme with `npm run qa:echo`; it never renders the others.
- `AGENTS.md` and `docs/THEME-DESIGN.md` own the surface matrix; do not fork
  Tasks / Notes / Files pages for Echo.

## Paper

- Dual-mode generation-8 theme. Light: paper `#f1f0ea`, panel `#f7f6f1`,
  sunken `#e7e5dc`, ink `#1c1d19`, signal `#a4492f`. Dark: warm charcoal
  `#161614`, panel `#1d1d1a`, raised `#24241f`, contrast paper `#ece9e0`,
  signal `#c76a4c`. `--accent` maps to ink, `--danger` / `--health-low` to
  signal; `--success` / `--health-high` stay a muted green for small status
  marks only.
- Material: no component outlines. Surfaces form from fill tone + soft shadow;
  6px card / 3px control / 2px chip. `paper.css` owns tokens, the single 24px
  page grid and chrome; `themes/ui/paper.css` owns shared primitives.
- `views/dashboards/PaperDashboard.vue` is the dedicated paper / drafting
  Dashboard: hero + technical schematic, ink completion tile, stat strip, task
  focus, 7-day activity, recent files / notes and the module matrix.
- Tasks / Notes / Files use `paper-ui.css`; Library / Settings / WorkerHub / AI
  Console / Icon Pool use `paper-pages.css`. Paper is not in the `qa:themes`
  allow-list yet.

## Add a theme

1. Add its id, metadata, generation, supported modes and `available / reserved`
   state to `src/shared/theme.ts`. Generations 1–8 are used; add a new
   generation to `ThemeGeneration`, the switcher labels and this table before
   registering a ninth slot.
2. Create `src/renderer/src/themes/<id>.css` with one block per supported mode.
3. Import the stylesheet in `src/renderer/src/main.ts`; for a themed Tasks
   surface add a second `<id>-ui.css` imported after the token file. The
   external panel is a separate entry, so import the same theme files from
   `src/renderer/src/panel/main.ts` as well.
4. Add optional atmosphere styling through `ThemeAtmosphere.vue`.
5. Add the Dashboard layout to `experiences.ts` and bind it to the theme id.
6. For additional theme-specific pages, add host-level mounts in the relevant view.
7. Keep the default fallback in `DEFAULT_SETTINGS` as `business` unless the
   product direction changes.
8. Add a switcher preview, Settings mode-canvas / slot-swatch colours, the
   main-process window background, and the QA capture allow-list.
9. If the theme owns a backdrop, use the shared wallpaper store and a root CSS
   custom property (as Techwear does); the renderer must never receive an
   arbitrary filesystem path.

## Required tokens

- Surface: `--bg`, `--surface`, `--surface-hover`, `--surface-raised`,
  `--surface-sunken`, `--surface-inverse`
- Lines: `--line`, `--line-soft`, `--line-strong`
- Text: `--text`, `--text-soft`, `--text-muted`, `--text-faint`
- Accent: `--accent`, `--accent-fill`, `--accent-fill-hover`, `--accent-soft`,
  `--accent-focus`, `--on-accent`
- Warm panel: `--warm`, `--warm-hover`, `--warm-ink`, `--warm-muted`
- Feedback: `--success`, `--danger`
- Project health: `--health-low` (0) and `--health-high` (100); the TODO health
  panel/ranking interpolate between them with `color-mix()` using the score
- Chrome: `--overlay`, `--shadow-popover`, `--bg-glow`, `--grid-line`,
  `--grid-opacity`
- Shape/type hooks: `--radius-card`, `--radius-control`, `--font-display`,
  `--font-body`, `--font-mono`; the last two are user-overridable through
  Settings → Appearance → Interface font. `--font-theme-body` /
  `--font-theme-mono` are the theme-owned snapshots used by the Notes editor and
  code defaults, so a UI font override never changes a document's typography.

Studio additionally exposes `--st-primary` / `--st-accent` / `--st-secondary`
as a local three-colour layer; the shared semantic tokens map onto it. These
names are Studio-only and must not leak into module CSS.

Inline one-off colors are only allowed in theme previews or decorative SVG
layers owned by a theme.
