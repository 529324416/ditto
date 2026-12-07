# Theme system

Seven active theme experiences share one host contract: a theme supplies composition and material, while features keep domain state. This page is the engineering contract for registration, page overrides, file ownership and theme-specific mechanics; palettes, rationale and the surface matrix live in [theme design](../THEME-DESIGN.md).

## Active surface

- Business — default; shared Library / Settings / Module Shell, plus its TODO, Notes and Files pages.
- Sci-Fi — dedicated Dashboard, Library, Settings, Module Shell and TODO page; Notes and Files use their shared pages under Sci-Fi tokens.
- Hangar — experimental light-only Dashboard, Library / Settings surfaces, Module Shell fallback, and the Business TODO page under Hangar tokens; Notes and Files use the shared pages with `hangar-ui.css` overrides.
- Retro-Futurism — light-only engineering-paper Dashboard, shared Library / Settings / WorkerHub / AI Console restyled by `retro-futurism-pages.css`, and the Business TODO page under Retro-Futurism tokens; Notes and Files use the shared pages with `retro-futurism-ui.css` overrides.
- Techwear — dark-only tactical-glass Dashboard with a replaceable backdrop; shared Library / Settings / Module Shell / WorkerHub / AI Console / Icon Pool restyled by `techwear-pages.css`, and the Business TODO page under Techwear tokens; Notes and Files use the shared pages with `techwear-ui.css` overrides.
- Studio — dual-mode rounded flat business Dashboard; shared Library / Settings / Module Shell fall back to the Business pages, while Tasks / Notes / Files use the shared pages with `studio-ui.css` and the shared primitives with `themes/ui/studio.css`.
- Echo — dark-only deep-space print Dashboard; shared Library / Settings / Module Shell / WorkerHub / AI Console / Icon Pool restyled by `echo-pages.css`, and the Business TODO page under Echo tokens; Notes and Files use the shared pages with `echo-ui.css` overrides.
- Paper — dual-mode paper / drafting Dashboard; shared Library / Settings / Module Shell fall back to Business under Paper tokens; Tasks / Notes / Files use the shared pages with `themes/ui/paper.css`, `paper-ui.css` and `paper-pages.css`.

The five checkpoint themes remain in the repository, but their CSS, fonts and Dashboard components are no longer imported by the active renderer entry. They are not part of the active bundle and cannot be selected at runtime. Generations are recorded in [theme generations](../THEME-GENERATIONS.md).

## Experience contract

`src/renderer/src/themes/experiences.ts` exports:

```ts
interface ThemeExperience {
  dashboard: Component
  homeLabel: string
  library?: Component
  settings?: Component
  moduleShell?: Component
}
```

- Hosts use `themePage(themeId, page)`. There are no host-level `if (themeId === 'scifi')` branches. A page with no override falls back to the shared Business implementation.
- The Settings host consumes the same contract; [settings center](settings-center.md) documents the shared shells.
- The material rules, surface coverage matrix and mandatory new-surface checklist live in [theme design](../THEME-DESIGN.md). A UI change runs the seven-theme gate (`npm run qa:themes`); token correctness alone does not finish a Hangar / Retro-Futurism / Techwear / Studio / Echo surface. A Studio-only change uses the scoped `npm run qa:studio` gate; an Echo-only change uses `npm run qa:echo` instead.

## UI primitive layer

Files is the pilot for the shared, theme-agnostic UI primitive layer. Base
material lives in `src/renderer/src/styles/ui.css`; the Vue primitives live in
`src/renderer/src/ui/`; theme material lives in `src/renderer/src/themes/ui/`.

- `UiPanel`, `UiPanelHead`, `UiButton`, `UiSearchField`, `UiSegmented`,
  `UiNavRow`, `UiCard`, `UiModal`, `UiInput` and `UiSelect` own material and
  interaction. Modules keep layout and domain composition in their own CSS.
- Themes style only the `ui-*` classes. A module must not need a per-theme rule
  for a surface it builds from primitives. A theme may carry a material value as
  a token (for example SciFi's `--ui-label-tracking` in `themes/scifi.css`).
- Structural differences stay in theme components (the Dashboards, HangarPlate,
  TechwearPanel, FLOW, the Notes canvas); the primitive layer does not flatten
  them into one style.
- The Files page and its prompt / confirm / trash modals are migrated. The Media
  Viewer shell and FilePicker compose `UiModal`; FilePicker also uses `UiButton`,
  `UiSearchField` and `UiSelect`. Media stage / tools and the FilePicker
  filters / row / image-grid internals remain surface-specific.
- The six Notes modals compose `views/notes/NotesModal.vue`, a thin `UiModal`
  wrapper that keeps the Notes compact shell (overlay token, 520/560/540 widths,
  notes head / body / footer padding, 32px borderless close). The prompt input
  uses `UiInput` with `size="lg"`, `tone="sunken"` and `:focus-ring="false"`;
  Notes buttons compose `views/notes/NotesButton.vue` (a `UiButton` wrapper with
  the 14px Notes padding and `--accent-fill` primary). Notes block / language
  selects use `UiSelect` with `size="sm"` and `tone="sunken"`. The link popover
  and the in-place math editors use `UiInput` (`size="sm"`, `tone="sunken"`,
  `mono`, no focus ring); the math editors create their DOM outside Vue, so they
  add the same `ui-input` class and data attributes manually. The Notes
  OUTLINE SIDE / OFF-ON controls use the `UiSegmented` `separated` variant
  (51×27, 4px gap, individual borders); the code tab sizes use the same variant
  with `size="sm"` (32×27). The font-size and canvas tension ranges use
  `UiRange`. Notes tree rows, toolbar icon buttons and the canvas graph
  remain intentionally bespoke; the font picker is now shared (`UiFontPicker`).
- `UiFontPicker` backs both the Notes typography rows and Settings → Appearance
  → Interface font. Its base material lives in `styles/ui.css` under
  `ui-font-picker__*`; Hangar / Retro-Futurism / Techwear / Studio material lives
  in the corresponding `themes/ui/*.css`, so it has no module-specific rule.
- `scripts/qa/capture.mjs` selects the primitive DOM in the Files walk
  (`.ui-button[data-variant="primary"]`, `.ui-modal__close`).
- Rollback is source-only: there are no workspace or schema changes. Revert the
  migration commit, or restore `views/files/files.css` plus the Files sections in
  the three `*-ui.css` files.

## Interface font override

- Settings → Appearance → Interface font is a machine-level override of the
  `--font-body` / `--font-mono` tokens. `stores/appearance.ts` applies the
  resolved stack inline on `<html>`, independent of the active theme, and removes
  the property on clear so the theme token takes over again.
- `AppSettings.uiFonts` stores `body` / `mono` families plus one fallback each in
  `<userData>/settings.json`; it is part of the `ditto-config` App section and
  never enters the Workspace.
- Notes editor body / code fall back to the per-theme `--font-theme-body` /
  `--font-theme-mono` snapshots, and `--font-display` art headings are untouched.
  This is what keeps a UI font from rewriting a note document or a code block.

## Adding a theme

1. Register `available` metadata, modes and a generation in `src/shared/theme.ts` (`ThemeGeneration` is currently `1 | 2 | 3 | 4 | 5 | 6 | 7 | 8`).
2. Add token CSS and import it in `main.ts`; add an optional `<id>-ui.css` for a themed Tasks workflow. The external panel is a separate entry: also import `<id>.css`, `themes/ui/<id>.css` (when present) and `<id>-ui.css` from `renderer/src/panel/main.ts`, or the draft panel renders without that theme's tokens.
3. Add a `ThemeExperience`; provide a dashboard and optionally page overrides.
4. If the theme changes primitive material, add `themes/ui/<id>.css` and keep module-specific rules out of the primitive surfaces.
5. Add visual preview styles if the theme switcher needs a custom thumbnail.
6. For a single-mode theme, keep the switcher/settings/status-bar copy honest (`LIGHT ONLY` / `DARK ONLY`) and let `sanitizeSettings` resolve the mode.
7. Add the main-process window background and the QA capture allow-list. If the theme owns a backdrop, route it through the shared wallpaper store and the root CSS custom property rather than reading filesystem paths in the renderer.

## Wallpaper and backdrops

- Techwear owns a machine-local wallpaper preference (`<userData>/wallpaper.json`), resolved by the main process and exposed through the typed preload. The renderer receives only a data URL / null, never an arbitrary path.
- The Dashboard separately supports a user-chosen backdrop through Settings. `stores/techwear-backdrop.ts` reads and writes `ditto:techwear:backdrop` in localStorage (PNG / JPEG / WEBP input, max 30 MB, downscaled to 1920px and re-encoded as WebP/JPEG before storage) and never writes a Workspace document.
- The image is read by the renderer through `FileReader`; no arbitrary filesystem path is handed to Vue or CSS. `clearBackdrop` removes the key and falls back to the generated/default wallpaper under `--tw-wallpaper`.

## Hangar (experimental)

- `src/shared/theme.ts` exposes `hangar` behind `HANGAR_THEME_ENABLED`. Setting the flag to `false` removes it from `AVAILABLE_THEMES`; a stored Hangar selection is then sanitized back to Business. Full removal also deletes `themes/hangar.css`, `themes/hangar-ui.css`, `themes/hangar-pages.css`, `HangarDashboard.vue`, `HangarPlate.vue`, `HangarSchematic.vue` and the registration lines in `main.ts`, `experiences.ts` and `features/index.ts`.
- Modes are `['light']`. The switcher disables the dark card with a lock and reports `LIGHT ONLY`; `AppStatusBar` does the same instead of pretending the theme is dark-only.
- `themes/hangar.css` owns the semantic token block and base shared-surface overrides. `themes/hangar-ui.css` extends the material language to HeaderBar buttons/popovers, the full Business Tasks workflow (EDIT / KANBAN / STATS / GANTT / CALENDAR / LOOP / FLOW), project rail, detail panels, every Task / Project / Tag / Collection / Trash modal, the Command Palette, WorkerHub, Worker config, AI Console and Notice boxes. It is not a third Tasks implementation; workflow and state stay in the shared views.
- `themes/hangar-pages.css` moves the shared Module Library and Settings pages onto the same material language, including responsive theme slots and Hangar-styled Workspace Data / Cloud Sync controls. It keeps the shared DOM and state; no Library / Settings page component is forked.
- The vivid accent is a single variable layer: `--hg-accent: #0066ec`, `--hg-accent-hover`, `--hg-accent-soft` and `--hg-accent-soft-strong`. The semantic `--accent`, `--accent-fill`, `--accent-soft` and `--accent-focus` map to it, so controls inherit the accent without hardcoding blue; it is reserved for selection, focus rings, primary actions, active filters/modes and key data.
- The alert signal is a separate, local variable layer: `--hg-alert: #b13c45` plus `--hg-alert-hover`, `--hg-alert-soft`, `--hg-alert-soft-strong` and `--hg-alert-ink`. It is reserved for abnormal states and must not be mapped into `--danger` (Hangar maps danger to ink so destructive controls stay structural); the KANBAN `OVERDUE` column is its first and currently only consumer, applied to the title bar while the column well stays white. Blue stays the single general accent; red is not a second theme colour.
- `views/dashboards/HangarDashboard.vue` is the bespoke experience: bay rail, spec sheet, real TODO focus/stat data, module telemetry and a `SORTIE` action. `components/HangarSchematic.vue` is a low-contrast technical field built only from circles, an empty dimension frame, rings, ticks, barcode, dot matrix, diagonal hatching and orthogonal leader lines; it has no data and is `aria-hidden`.
- The Dashboard has a CSS-only entry sequence: backdrop fades, Header drops in, rail enters from the left, Stage enters from below with a slight scale, then the remaining rows follow with staggered delays. It uses `transform` and `opacity` only, leaves the final layout unchanged and is disabled by `prefers-reduced-motion`.
- `components/HangarPlate.vue` owns the panel silhouette. It measures its own box with `ResizeObserver`, builds a clockwise SVG path, and renders it behind the slot content. The four corners use 45° chamfers; each edge can additionally carry an inward trapezoid notch or an outward trapezoid, both with 120° side walls. Events are positioned and sized in fixed pixels, then clamped so they cannot overlap corners or each other, and every vertex uses a true 6px fillet radius.
- A 1px stroke follows the same path, and an SVG filter combines a tight contact shadow with a wide ambient shadow. This is why `border-image` was not used: nine-slice geometry does not adapt cleanly to responsive panels, while the generated path follows the real measured box. It also beats `clip-path`, which would clip shadows away and prevent a stroke along the chamfer. The SVG is expanded by 84px on each side inside the component so the filter region and soft shadow are not clipped, while the visible path stays aligned to the plate's real box.
- Tasks still uses its previous hard-edge treatment and currently inherits only the two-tone tokens; `hangar-ui.css` restyles the shared workflow rather than forking it. Containers with anchored menus must continue to avoid ancestor clipping.
- Chakra Petch is an installed `@fontsource` package and is the closest available substitute for the reference's angular stencil display face; Michroma remains the technical label face.

## Retro-Futurism (light-only)

- `src/shared/theme.ts` registers `retro-futurism` with `modes: ['light']` and `generation: 4` (the switcher's `LATEST` group). A dark request is sanitized to light. There is no feature flag: removing the registry entry plus its files is the rollback.
- The palette is three values: paper `#e7dfcc` (`--rtf-paper`), ink `#111111` (`--rtf-ink`) and signal red `#d9341b` (`--rtf-red`). `retro-futurism.css` defines the semantic token block, the hard offset popover shadow, the rule grid body background, HeaderBar / StatusBar, theme popovers, Command Palette, Notice and the shared Tasks shell. Radius tokens are 0; there are no soft shadows and no gradients.
- `themes/retro-futurism-ui.css` restyles the shared Business Tasks workflow, covering the full Modal / Global Search / Batch / Task Settings / LOOP / GANTT / CALENDAR surface set. It does not fork workflow or state.
- `themes/retro-futurism-pages.css` covers the shared Module Library, Settings, Workspace Data, Cloud Sync, Module Shell, WorkerHub, Worker cards and AI Console. Layout and state remain shared; only surfaces change.
- `views/dashboards/RetroFuturismDashboard.vue` is the bespoke Dashboard:
  - top spec bar with coordinates, local status and clock
  - stacked Anton hero (`BUILD THE NEXT SYSTEM.`) with a live readiness number
  - an original SVG technical field (crosshair, rings, hatch, dimension marks) instead of the reference's CRT device
  - a repeated `INTELLIGENCE/` typographic marquee (alternating solid / outline)
  - `SYSTEM SERVICES`: the six real modules as `01 / TASKS / SVC.01 / +` rows, each routing to its module
  - `TODAY BRIEF`: `DashboardTodoBriefWidget variant="retro-futurism"` as an engineering log with mono rows and a red index
  - a black statement band with a radar field and real open / done / due values
  - `PROJECT INDEX`: up to three real active Projects with completion data
  - a red CTA footer with `START A PROJECT` routing to Tasks EDIT
- Responsive guards: `@media (max-width: 1260px)` compresses type and grid; `@media (max-height: 780px)` hides PROJECT INDEX, radar, CTA list and long copy so the 1120×720 Dashboard stays single-screen. The 1440×920 layout keeps the full index.
- Anton is imported once in `renderer/src/main.ts` (`@fontsource/anton/400.css`); `--font-display` points at it, with Space Grotesk / system sans as fallback. Chinese headings fall back to the system CJK face because Anton has no CJK glyphs.
- The theme switcher preview, Settings mode canvas / slot swatch and SciFi Settings theme card all include static Retro-Futurism previews; the main-process window background is `#e7dfcc`.

## Techwear (dark-only)

- `src/shared/theme.ts` registers `techwear` with `modes: ['dark']` and `generation: 5` (the switcher's `LATEST` group). A light request is sanitized to dark. There is no feature flag: removing the registry entry plus its files is the rollback.
- Palette: near-black field `#050505` / ink strips `#0a0a0a`, flat glass `rgba(15,15,15,.58)` (Dashboard hero `.52`), text `#f5f5f2`. `--accent` is deliberately neutral `#d2d2cc`; ordinary data bars, links, checks, status dots and progress use white/grey. The chartreuse signal `#ccff00` exists only behind explicit `--tw-neon` rules: solid primary buttons, active indicator lines, the focus ring, EDIT / STATS completion heatmaps, Kanban high-priority tags, the selected Calendar date number, WorkerHub worker titles and the FLOW milestone top edge. It is not allowed on panel fills, ordinary borders, linework, backgrounds, progress meters or ordinary icons. A local `#ff7455` alert layer remains for overdue/error states. Shared structural plates use `corner-shape: bevel` with asymmetric `18px 2px 18px 2px` radii; Dashboard uses the SVG plate path.
- `themes/techwear.css` owns tokens, the backdrop body layers, HeaderBar / StatusBar, theme/workspace popovers, Command Palette, Notice and shared surfaces. `themes/techwear-ui.css` covers the shared Business Tasks workflow (EDIT / KANBAN / STATS / GANTT / CALENDAR / LOOP / FLOW, every modal, Global Search, Batch, Task Settings, dependencies and Undo). `themes/techwear-pages.css` covers Module Library, Settings, Workspace Data, Cloud Sync, Module Shell, WorkerHub, Worker config, AI Console and Icon Pool. No page or workflow is forked.
- Backdrop: `ThemeAtmosphere.vue` writes the shared wallpaper store's resolved image into the root `--tw-wallpaper` custom property only while Techwear is active. When the localStorage custom backdrop exists, it also adds the `tw-custom-backdrop` root class and `--tw-custom-backdrop`; `techwear.css` paints it full-opacity with no overlay and no grid, so every Techwear page sees the original image outside its plates. The Dashboard has its own `::before` for the same rule.
- The generated default is `renderer/src/assets/wallpapers/techwear-default.svg`; the machine-local wallpaper store can still supply `--tw-wallpaper`. A user-chosen backdrop is set in Settings → Appearance → Theme Slots → `TECHWEAR BACKDROP`: `stores/techwear-backdrop.ts` reads the file with `FileReader`, stores the data URL plus filename under `ditto:techwear:backdrop` in localStorage after downscaling to a max 1920px side and re-encoding as WebP/JPEG (three fallback attempts at 1920 / 1440 / 1280 down to quality 0.72); it applies the compressed URL as `--tw-custom-backdrop`. That preference is not part of a Workspace or `.ditto` export; `RESET` clears the key and returns to the default. `wallpaper.json` lives under `<userData>/` and remains the shared machine-local wallpaper path.
- Dashboard surfaces use `components/TechwearPanel.vue`. It measures itself with `ResizeObserver` and uses one of two hand-written SVG paths:
  - `detail="signature"`: the approved 1080×600 armored plate, scaled to the measured box. Left-top / right-bottom large chamfers, right-top / left-bottom 3px micro fillets, a low wide top trapezoid tab, a long shallow right tab and a shallow bottom notch.
  - `detail="plain"`: the same left-top / right-bottom chamfer language without tabs/notch, used for smaller Dashboard plates and the module dock.

  The outer plate is a 1px translucent white stroke. A separate SVG path with a thick black stroke and `feDropShadow` casts the soft shadow, so the glass interior is not covered by a filled shadow plate. The glass body is flat `rgba(15,15,15,.52)` with `backdrop-filter: blur(18px)`; there is no gradient or green line inside the plate.
- `views/dashboards/TechwearDashboard.vue` is the bespoke Dashboard: a neutral context bar and a compact left hero card (660×200 at 1440, `100% × 200` at 1120) containing only the kicker, a single-line reduced title, one-line description, four inline telemetry values and the two actions on one shared row. The right column is deliberately **not** wrapped in `TechwearPanel`: `Operator Log` and `Project Index` are bare white text over the background, with no glass plate, border or shadow. The six-module bay dock remains an armored plate. The only chartreuse element is the `ENTER TASKS` primary button; the overdue number remains red. The Dashboard is a single Tasks entry path rather than a second editor.
- `DashboardTodoBriefWidget` adds `techwear` as a fifth variant: compact mono log rows, neutral indices, one-line reasons and a pinned footer; the shared `brief-flow` height measurement still decides how many complete rows fit. Its host on the Dashboard is a bare text section, not a panel.
- Scope: all Techwear surfaces share the neutral armour rules, including HeaderBar / StatusBar, Settings, Module Library, Workspace Data, Cloud Sync, Module Shell, WorkerHub, Worker config, AI Console, Icon Pool and every TODO mode/modal. Green remains limited to explicit primary buttons, focus and active lines.
- Responsive: 1440×920 keeps the compact hero, bare text side column and module dock; 1120×720 compresses the hero type further, hides secondary coordinates and module Chinese names, and keeps the Dashboard single-screen. The theme gate adds a fifth Techwear pass.

## Studio (rounded flat business)

- `src/shared/theme.ts` registers `studio` with `modes: ['dark', 'light']` and `generation: 6` (the switcher's `NEXT` group). There is no feature flag: removing the registry entry plus its files is the rollback.
- Palette: two neutral grounds — dark `#08090c` and light `#ffffff` — plus exactly three theme colours exposed as a local layer: `--st-primary: #5b8dff` (interactive / primary actions), `--st-accent: #ff6b6b` (overdue / destructive emphasis) and `--st-secondary: #35d0b0` (positive / secondary data). The light palette uses `#2f6bff`, `#e05252` and `#0f9f86` for contrast. Semantic `--accent` maps to primary, `--success` to secondary, `--danger` to accent, so modules never branch on the theme id.
- Material: `--radius-card: 12px`, `--radius-control: 6px`, `--radius-chip: 2px`; flat surfaces, no background grid and no warm-tinted paper. `studio.css` owns tokens and chrome; `themes/ui/studio.css` owns primitive material; `studio-ui.css` owns Tasks / Notes / Files; `studio-pages.css` owns the shared Module Library / Settings surfaces. Selection is a soft primary fill, not an inset left rule. Studio chrome keeps its blue-white text; only the Studio Dark Notes content overrides `--notes-theme-*` to a neutral grey snapshot (body ≈70% after the default Notes brightness shift).
- `views/dashboards/StudioDashboard.vue` is the bespoke Dashboard. It uses a compact view bar and a dense 12-column grid: one Tasks tile (real open / overdue / completion values plus six due-date-sorted rows), two independent Notes panels above the matrix (left: Markdown workspace entry; right: five most recently edited `.md` / `.canvas` files from `listNotes()`), a 3×2 Module Matrix (Tasks / Files / AI Console / Icon Pool / Worker Hub / Module Library), four module cards (Settings / Files / AI / Workers) and a Library bar. Clicking a recent note hydrates the Notes store, routes to `/module/notes` and opens that path. The 1440 layout keeps this hierarchy; 1120×720 compresses spacing and hides secondary copy, not the module structure.
- `stores/studio-colors.ts` owns the optional local palette override. Settings → Appearance → `STUDIO PALETTE` stores a per-mode `{ primary, accent, secondary }` set under `ditto:studio:colors`; `hydrateStudioColors()` runs after `hydrateAppearance()`, and a watcher re-applies or clears the inline `--st-*` variables when the theme or mode changes. Derived hover / focus / soft / ink values are computed from the selected colours; reset clears only the current mode. The external draft panel runs the same hydrate at boot and listens for the cross-window `storage` event, so a palette edit repaints an open panel. The palette is machine-local; it is not part of a Workspace, backup or `.ditto` export, but the App `ditto-config` bundle carries it as `app.studioColors`.
- The single-theme gate is `npm run qa:studio` (dark / light full surface at 1440, Dashboard + Tasks at 1120, Notes dark / light). The unit test is `npm run test:studio`; both are intentionally scoped and do not run the other themes.

## Echo (deep-space print)

- `src/shared/theme.ts` registers `echo` with `modes: ['dark']` and `generation: 7`. There is no feature flag: removal is the registry entry plus `echo.css`, `themes/ui/echo.css`, `echo-ui.css`, `echo-pages.css`, `EchoDashboard.vue`, the experience/feature mappings and the main-process background entry.
- Palette: void `#060607`, print `#e9e4db`, signal `#ba466b`. `--accent` / `--accent-fill` carry the signal, `--accent-focus` is the readable `#cf6083`, `--on-accent` is `#120208`. `--success` / `--health-high` map to print-soft (Echo has no green); `--danger` / `--health-low` use `#cf6083`; `--warm` is a dustier rose. Radius tokens are 0, `--card-shadow: none`.
- Material: `echo.css` owns tokens, body grid / scanlines / top glow, HeaderBar / StatusBar, theme / workspace popovers, Command Palette, Notice and shared surfaces. `themes/ui/echo.css` owns primitive material. `echo-ui.css` covers Tasks / Notes / Files / AI chat / draft panel; `echo-pages.css` covers Module Library, Settings, WorkerHub, AI Console and Icon Pool. No page or workflow is forked.
- `views/dashboards/EchoDashboard.vue` is the bespoke Dashboard: Anton `BEYOND / HUMAN` hero, coordinate / signal / orbit telemetry, real stats and focus tasks, SYSTEM MODULES and an ARCHIVE meter, with hazard / barcode footer. 1440×920 keeps the full field; 1120×720 and `max-height: 780px` drop the orbit, ARCHIVE column and footer, compress the title and keep hero + focus + modules on one screen.
- Typography: Anton display, Space Grotesk body, IBM Plex Mono labels. Notes body / code fall back to the theme snapshots; the editor contenteditable must not inherit the global focus outline.
- The single-theme gate is `npm run qa:echo` (main 1440×920 all surfaces, 1120×720 Dashboard + Tasks, Notes 1440×920). It is dark-only and never renders or screenshots the other themes. `capture.mjs` and `notes.mjs` include `echo` in their allow-lists; `theme-matrix.mjs` includes it for future full runs.

## Paper (light + dark)

- `src/shared/theme.ts` registers `paper` with `modes: ['light', 'dark']` and
  `generation: 8`. Both modes survive sanitize. There is no feature flag:
  removing the registry entry plus its CSS, Dashboard, experience mapping and
  the main-process background entries is the rollback.
- Light palette: paper `#f1f0ea` (`--paper-sheet`), panel `#f7f6f1`, sunken
  `#e7e5dc`, ink `#1c1d19` (`--paper-ink`), signal `#a4492f`
  (`--paper-signal`). Dark palette: warm charcoal `#161614`, panel `#1d1d1a`,
  raised `#24241f`, contrast paper `#ece9e0`, signal `#c76a4c`. `--accent` maps
  to ink; `--danger` / `--health-low` map to signal.
- Material: `paper.css` owns tokens, the single 24px page grid, mode-aware
  chrome / shadows / chart / thumb tokens, HeaderBar / StatusBar and popovers.
  `themes/ui/paper.css` owns primitive material: no outlines, fill + soft
  shadow, 6px panel / 3px control / 2px chip. `--line` is deliberately
  near-invisible.
- `views/dashboards/PaperDashboard.vue` is the bespoke Dashboard: hero +
  technical schematic, an ink completion tile, stat strip, TASK FOCUS, 7-day
  activity, recent files / notes and the module matrix, using real store data.
- Tasks / Notes / Files use `paper-ui.css`; Library / Settings / WorkerHub / AI
  Console / Icon Pool use `paper-pages.css`. Screenshot QA and the `qa:themes`
  allow-list are pending.

## Ledger (removed)

Ledger was a dark-only, type-led theme. It was removed in favour of the next theme generation; `ledger` is no longer a registered theme id, and its CSS, Dashboard and Tasks overrides are no longer part of the repository. A stored `ledger` selection falls back to Business through `sanitizeSettings`, and the `tests/theme.test.ts` registry test pins that removal.
