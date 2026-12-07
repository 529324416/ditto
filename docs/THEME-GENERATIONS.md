# Theme Generations / Initial Set

Ditto treats a theme as an experience, not a color preset. The active registry lives
in `src/shared/theme.ts`; Dashboard loading lives in
`src/renderer/src/themes/experiences.ts`.

## Current exposure

Eight themes are available in the UI:

| Theme | Status | Modes | Pages |
| --- | --- | --- | --- |
| Business | Default | Dark / Light | Dashboard + shared Library / Settings / Module Shell |
| Sci-Fi | Reference | Dark / Light | Dashboard + dedicated Library / Settings / Module Shell |
| Hangar | Experimental | Light | Dedicated Dashboard; themed HeaderBar, full Tasks workflow and Hangar Library / Settings surfaces; Module Shell uses the shared page |
| Retro-Futurism | Archive | Light | Dedicated Dashboard; themed HeaderBar, full Tasks workflow and shared Library / Settings / WorkerHub / AI Console surfaces via `retro-futurism-pages.css` |
| Techwear | New | Dark | Dedicated Dashboard with a replaceable backdrop; themed HeaderBar, full Tasks workflow and shared Library / Settings / Module Shell / WorkerHub / AI Console / Icon Pool surfaces via `techwear-pages.css` |
| Studio | Next | Dark / Light | Dedicated rounded / flat business Dashboard; shared Business pages with `studio.css`, `themes/ui/studio.css`, `studio-ui.css` and `studio-pages.css` |
| Echo | New | Dark | Dedicated deep-space print Dashboard; shared Library / Settings / WorkerHub / AI Console / Icon Pool via `echo-pages.css`; Tasks / Notes / Files / AI chat via `echo-ui.css` and `themes/ui/echo.css` |
| Paper | New | Light / Dark | Dedicated paper / drafting Dashboard; shared pages under Paper tokens + `themes/ui/paper.css`; workflow / page layers in `paper-ui.css` / `paper-pages.css`; QA pending |

The other five themes remain in the codebase as reserved checkpoints. Their CSS,
fonts and Dashboard components are no longer imported by the active renderer
entry, so they are not in the active bundle. They do not appear in the switcher,
Settings theme slots, or Command Palette.

## Generation 01 / Checkpoint

| Theme | Status | Direction | Lesson |
| --- | --- | --- | --- |
| Business | **Available** | Flat editorial bento | The benchmark: restraint, hierarchy and whitespace matter more than effects. |
| Industrial | Reserved | Teal/orange control-room HUD | A strong palette can feel like a filter when the layout stays the same. |
| Terminal | Reserved | Amber CRT character shell | A command model creates identity, but full card frames still hold it back. |

## Generation 02 / Checkpoint

All three are reserved.

| Theme | Direction | Interaction |
| --- | --- | --- |
| Blackline | Pure-black vector plane, node network, glassine detail sheet | Select/double-click nodes; orange selects, cyan remains data |
| Thermal | Borderless print manifest, typographic hero, white blocks, hatching, bloom | Select a manifest entry, open from the ticket CTA |
| Glass | Frosted floating workbench over a backdrop image | Module rail/dock, backdrop picker, pointer parallax |

## Generation 03 / Reference

Sci-Fi is the reference HUD reconstruction. Hangar is the light-only armor
experiment added later in the same generation slot.

| Theme | Reference language | What was integrated |
| --- | --- | --- |
| Sci-Fi | Black/white HUD, outlined type, angled access menu, boot panel, fingerprint, halftone meters, wireframe terrain, single dark-red signal | Dashboard + Module Library + Settings + Module Shell |
| Hangar | Two-tone structure `#ffffff / #1a1a21` plus one semantic accent `#0066ec` (`--hg-accent`) and an 85% gray mass `#d9d9d9`, white armor plates, flat gray panels, coarse 45° gray/black/white stripe arrays, soft gray contact/ambient shadows, generated SVG plates with a fixed 6px fillet radius and 120° mid-edge notch / trapezoid routes, drafting grid, dense but quiet barcodes / hatching / dot matrices / HUD glyphs / dimension lines | Dedicated layered Dashboard with module-bay switching, floating black bars, a subject-less technical field instead of an object illustration and real task focus; HeaderBar and the full Tasks workflow (EDIT / KANBAN / STATS / GANTT / CALENDAR, modals) share the 6px white-plate + black-bar + soft-shadow system. Module Library and Settings use the same language through `hangar-pages.css`: black card heads / panel bars / stat chips, white plates, black icon blocks and token specimen, four-up theme slots and Hangar Workspace Data / Cloud Sync controls. Accent is limited to selection/focus/primary actions; gray masses and coarse stripes provide weight without moving layout. |

- Dark: `#050505` flat background, white linework, `#ad1723` signal.
- Light: `#f4f3ef` paper background, black linework, same `#ad1723` signal.
- No global vignette, no sweeping scanline, no chroma outside `#ad1723`.
- Typography: Michroma for display, IBM Plex Mono for technical labels, as
  open-source substitutes for the reference type.
- Hangar: Chakra Petch (already installed via `@fontsource`) as the closest
  angular display substitute; Space Grotesk for body and IBM Plex Mono for
  spec labels. Light-only, no dark inversion.

## Screenshots

- Dashboard: `docs/screenshots/dashboard-scifi.png` / `dashboard-scifi-light.png`
- Library: `docs/screenshots/module-library-scifi.png` / `module-library-scifi-light.png`
- Settings: `docs/screenshots/settings-scifi.png` / `settings-scifi-light.png`
- Module Shell: `docs/screenshots/module-shell-scifi.png` / `module-shell-scifi-light.png`

Hangar screenshots:

- Dashboard: `docs/screenshots/dashboard-hangar.png`
- Tasks: `docs/screenshots/todo-hangar.png`
- Library: `docs/screenshots/module-library-hangar.png`
- Settings: `docs/screenshots/settings-hangar.png`
- Switcher: `docs/screenshots/theme-switcher-hangar.png`

Retro-Futurism screenshots:

- Dashboard: `docs/screenshots/dashboard-retro-futurism.png`
- Tasks: `docs/screenshots/todo-retro-futurism.png`
- Kanban / Stats / Gantt / Calendar: `tasks-*-retro-futurism.png`
- Library / Settings / Switcher: `module-library-retro-futurism.png`, `settings-retro-futurism.png`, `theme-switcher-retro-futurism.png`
- WorkerHub / AI Console: `workers-retro-futurism.png`, `ai-console-retro-futurism.png`

Techwear screenshots:

- Dashboard: `docs/screenshots/dashboard-techwear.png` / `docs/screenshots/dashboard-techwear-1120.png`
- Library 1120: `docs/screenshots/module-library-techwear-1120.png`
- Tasks: `docs/screenshots/todo-techwear.png`
- Kanban / Stats / Gantt / Calendar: `tasks-*-techwear.png`
- Library / Settings / Switcher: `module-library-techwear.png`, `settings-techwear.png`, `theme-switcher-techwear.png`
- WorkerHub / AI Console / Icon Pool: `worker-hub-techwear.png`, `ai-console-techwear.png`, `icon-pool-techwear.png`

Studio screenshots (local QA output, `devlog/screenshots/`):

- Dashboard: `studio-dark-dashboard.png`, `studio-light-dashboard.png`, `studio-dark-1120x720-dashboard.png`
- Tasks: `studio-*-tasks-edit.png`, `studio-*-tasks-kanban.png`, `studio-*-tasks-*.png`
- Files / Settings: `studio-*-files-library.png`, `studio-*-settings-appearance.png`
- Notes: `notes-studio-dark-editor.png`, `notes-studio-light-editor.png`, `notes-studio-*-canvas.png`

Echo screenshots (local QA output, `devlog/screenshots/`; committed copies in `docs/screenshots/`):

- Dashboard: `dashboard-echo.png` / `echo-dark-dashboard.png`; 1120: `echo-dark-1120x720-dashboard.png`
- Tasks: `todo-echo.png` / `echo-dark-tasks-edit.png`, `echo-dark-tasks-kanban.png`, `echo-dark-tasks-*.png`
- Files / Settings: `echo-dark-files-library.png`, `echo-dark-settings-appearance.png`
- Notes: `notes-echo-dark-editor.png`, `notes-echo-dark-source.png`, `notes-echo-dark-outline.png`, `notes-echo-dark-canvas.png`

### Page implementation

- Dashboard is selected through `THEME_EXPERIENCES`.
- Library, Settings and Module Shell use host-level theme checks and mount
  `src/renderer/src/views/scifi/*` components.
- Shared data, router, stores and IPC remain common; only composition is duplicated.

## Generation 04 / Engineering Paper

The first generation-4 attempt, Ledger, was removed before Retro-Futurism was
added. Its registry entry, CSS, Dashboard and Tasks overrides are no longer in
the repository; a stored `ledger` selection falls back to Business.

Retro-Futurism is a light-only print / drafting system: aged paper, pure black
structure and one signal red. Order comes from 1px ink rules, a 48–120px grid,
oversized Anton headlines and IBM Plex Mono metadata. There are no rounded
cards, soft shadows or gradients; only popovers use a hard offset shadow.

- Palette: paper `#e7dfcc`, ink `#111111`, signal `#d9341b`. No fourth grey.
- Fonts: Anton (display), Space Grotesk (body), IBM Plex Mono (labels).
- Dashboard: spec bar with coordinates, stacked hero, original SVG technical
  field, repeated `INTELLIGENCE/` marquee, real module service list, Today Brief
  engineering log, black statement band, real Project index and red CTA.
- Tasks: solid ink section bars, paper plates, ink-fill selected rows with a red
  left rule, bracket-mono tags, paper FLOW canvas with red ports.
- Library / Settings / WorkerHub / AI Console are restyled shared pages, not
  forks.
- 1440×920 keeps the full index; 1120×720 hides PROJECT INDEX, radar, CTA list
  and long copy to stay single-screen.

## Generation 05 / Tactical Glass

Techwear is the dark-only counterpart to the light industrial / paper directions.
Its current v1 uses a neutral black field, a user-replaceable grayscale backdrop,
flat dark glass, and one hard-chamfer armored-plate silhouette family.

- Palette: field `#050505`, ink `#0a0a0a`, flat glass `rgba(15,15,15,.58)`
  (Dashboard hero `.52`), text `#f5f5f2`; `--accent` is neutral `#d2d2cc`. A
  local `#ff7455` alert layer is reserved for overdue/error states. `#CCFF00`
  exists only behind explicit `--tw-neon` rules: primary buttons, active
  indicator lines, focus, EDIT / STATS completion heatmaps, Kanban
  high-priority tags, the selected Calendar date number, WorkerHub worker
  titles and the FLOW milestone top edge. It must never become a panel fill,
  ordinary border/line, background, ordinary chart/meter or large text colour.
- Material: `backdrop-filter: blur(18px)` on glass, no panel gradients, 2px
  control radii. Shared structural plates use `corner-shape: bevel` with
  asymmetric `18px 2px 18px 2px` corners; cards use `12px 2px 12px 2px`.
- Shape: `TechwearPanel.vue` measures the box and builds a hard-chamfer path
  with 3px micro fillets. The signature variant has the left-top/right-bottom
  chamfers, a low wide top trapezoid tab, a long shallow right tab and a
  shallow bottom notch; the plain variant keeps the chamfers for smaller
  plates. A separate stroked SVG shadow caster avoids blocking the glass.
- Backdrop: the shared wallpaper store feeds `--tw-wallpaper`; the Dashboard
  paints the default with `grayscale(1)` + a black overlay, so there is no green
  haze. The default asset is an original tactical field. A user-chosen image is
  set under Settings → Appearance → Theme Slots → `TECHWEAR BACKDROP`; the
  renderer reads it with `FileReader`, downscales to a max 1920px side and
  re-encodes it as WebP/JPEG (input limit 30 MB, stored target under 3.5 M
  characters) before writing `ditto:techwear:backdrop`. `ThemeAtmosphere`
  promotes it to the root, and every Techwear page paints it through
  `--tw-custom-backdrop` with **no overlay and no grid**; only plates and their
  shadows cover it. It is machine-local UI state, not Workspace data; `RESET`
  clears it.
- Typography: Chakra Petch display, Space Grotesk body, IBM Plex Mono labels.
- **Dashboard layout**: the left hero is a compact card (660×200 at 1440,
  `100% × 200` at 1120) with a kicker, a forced single-line title, one-line
  description, inline telemetry and two actions sharing one row; the rest of
  the left cell is background. The right column intentionally has no plate: Operator Log and
  Project Index are bare white text over the background. Only the hero card and
  the Module Bay dock keep armored-plate shells.
- **Scope**: all Techwear surfaces now share the neutral armour rules:
  Dashboard, HeaderBar / StatusBar, Tasks (EDIT / KANBAN / STATS / GANTT /
  CALENDAR / LOOP / FLOW), all modals, Library, Settings, Workspace Data, Cloud
  Sync, Module Shell, WorkerHub, AI Console and Icon Pool. Green is limited to
  explicit primary buttons, focus and active lines.
- 1440×920 keeps hero + Operator Log + Project Index + Module Bay; 1120×720
  compresses the hero, hides secondary coordinates and module Chinese names.

## Generation 06 / Rounded Flat Business

Studio is the first dual-mode generation-6 theme. It deliberately removes the
grid, paper tint and heavy chrome of the earlier themes: the dark ground is near
black `#08090c`, the light ground is pure white `#ffffff`, and the identity comes
from 12px cards, 6px controls, 2px internal buttons and a three-colour budget.

- Palette: neutral ground plus `--st-primary` (interactive blue), `--st-accent`
  (coral overdue / destructive) and `--st-secondary` (mint positive / secondary
  data). Light uses `#2f6bff` / `#e05252` / `#0f9f86`; dark uses `#5b8dff` /
  `#ff6b6b` / `#35d0b0`. Semantic `--accent`, `--success` and `--danger` map onto
  this local layer.
- Material: flat surfaces, 1px soft separators, no background grid, no warm
  paper, no large gradients or coloured shadows. Cards round to 12px, controls
  to 6px and internal small buttons / chips to 2px. Selection is a soft primary
  fill; there is no inset left rule.
- Scope: `studio.css` owns tokens / chrome; `themes/ui/studio.css` owns shared
  primitives; `studio-ui.css` owns Tasks / Notes / Files; `studio-pages.css`
  owns Library / Settings. No page or workflow is forked.
- Dashboard: `views/dashboards/StudioDashboard.vue` is deliberately denser than
  the first pass. A compact view bar sits above a 12-column grid: one Tasks tile
  with real open / overdue / completion values and six due-date-sorted rows, a
  two independent Notes panels above the matrix (left: Markdown workspace entry;
  right: the five most recently edited Markdown / Canvas files), a compact 3×2 Module Matrix
  (Tasks / Files / AI / Icons / Workers / Library), four module explanation
  cards (Settings / Files / AI / Workers) and a Library bar. The 1120×720 layout
  keeps the same information hierarchy and compresses spacing, not module data.
- Palette editing: Settings → Appearance → `STUDIO PALETTE` stores primary /
  accent / secondary per mode under `ditto:studio:colors`; derived hover / focus
  / soft / ink values keep the custom colours readable. The override is
  machine-local and reset restores the built-in palette for the current mode.
- Verification: the scoped gate is `npm run qa:studio` (dark / light full
  surface at 1440, Dashboard + Tasks at 1120, Notes dark / light); the unit test
  is `npm run test:studio`. Full `qa:themes` is not required for a Studio-only
  change.

## Generation 07 / Deep-Space Print

Echo is the dark-only generation-7 theme. It treats the app as a derelict
station transmission: void black, off-white print, one dusty magenta signal,
oversized Anton display type and machine labels. The identity comes from
type, scale, hairlines and a single accent rather than glass or shadows.

- Palette: void `#060607`, print `#e9e4db`, signal `#ba466b`; `--accent-focus`
  is `#cf6083` for readable small text and focus, `--on-accent` is `#120208`.
  There is no green: success / health-high map to print-soft; danger /
  health-low use the lighter magenta. Radius tokens are 0 and `--card-shadow`
  is none.
- Material: 1px hairlines, near-black `surface` / `surface-raised` /
  `surface-sunken` layers, no soft shadows or glass. Selected rows use an 8–10%
  accent tint plus a 2px inset left rule, not an inverted row.
- Scope: `echo.css` owns tokens / chrome / body; `themes/ui/echo.css` owns
  primitives; `echo-ui.css` owns Tasks / Notes / Files / AI chat; `echo-pages.css`
  owns Library / Settings / WorkerHub / AI Console / Icon Pool. No page is forked.
- Dashboard: `EchoDashboard.vue` uses an Anton `BEYOND / HUMAN` hero, coordinate /
  signal / orbit telemetry, real open / overdue / done / completion values, TASK
  FOCUS, SYSTEM MODULES and ARCHIVE panels, and a hazard / barcode footer.
  1120×720 drops the orbit, ARCHIVE and footer and compresses the title.
- Typography: Anton display, Space Grotesk body, IBM Plex Mono labels. The
  Notes editor contenteditable deliberately has no global focus outline.
- Verification: `npm run qa:echo` only (main 1440×920, 1120×720 Dashboard +
  Tasks, Notes 1440×920). `capture.mjs` / `notes.mjs` allow-lists and the full
  matrix include Echo for future runs.

## Generation 08 / Paper Drafting

Paper is the dual-mode generation-8 theme, built from the borderless paper
specimen:

- Light palette: paper `#f1f0ea`, panel `#f7f6f1`, sunken `#e7e5dc`, ink
  `#1c1d19`, signal `#a4492f`. Dark palette: warm charcoal `#161614`, panel
  `#1d1d1a`, raised `#24241f`, contrast paper `#ece9e0`, signal `#c76a4c`.
  `--accent` is ink and `--danger` is signal in both modes.
- Material: no component borders; fill tone + soft shadow; 6px card / 3px
  control / 2px chip. The single 24px page grid and the Dashboard schematic
  carry the engineering-drawing cue. Dark keeps the paper metaphor: chrome,
  shadows, chart fill and file thumbs are mode-aware tokens.
- `PaperDashboard.vue` uses real task / note / file / module data: hero +
  schematic, ink completion tile, stat strip, task focus, 7-day activity and
  recent files / notes.
- Tasks / Notes / Files use `paper-ui.css`; Library / Settings / WorkerHub / AI
  Console / Icon Pool use `paper-pages.css`. Screenshot QA and the `qa:themes`
  allow-list are next.

## Design rules learned

1. A new theme must change the **skeleton**, not only tokens.
2. Keep a strict color budget. A near-monochrome HUD plus one signal color reads
   stronger than filling every surface.
3. Use local texture (dot matrix, rules, halftone, crosshairs) instead of a global
   vignette or full-screen scanline.
4. Light mode should invert the value system, not just tint the background.
5. Preserve the shared data and capability layer; duplicate composition, not state.
6. For an experimental theme, add a one-line rollback switch and reuse an
   existing feature page instead of forking a third workflow.
7. If the identity depends on silhouette, change the panel outline itself:
   use layered clipped frames and popover-safe background plates. Recoloring
   rectangles cannot carry a mecha / armor language.
8. Hard 0-blur offset shadows and 2px black outlines read as print/sticker.
   Soft contact + ambient shadows, hairlines and mixed rounded/chamfered edges
   read as modern industrial design.
9. `corner-shape` can mix a rounded corner with a blunt chamfer, but it leaves
   the chamfer vertices sharp. When the reference requires *filleted* chamfer
   vertices, generate an SVG path from the measured panel box. This also gives
   an exact 1px stroke and a shadow filter that follows the same outline.
10. `border-image` is a poor fit for responsive panels: nine-slice geometry is
   fixed, and it does not solve the soft halo. A measured path component is
   easier to keep correct across 1440 / 1120 layouts.
11. Edge personality belongs on the route, not in the layout: allow controlled
   mid-edge notches / trapezoids / tabs, but keep the information modules on one
   strict grid. Random multi-sided artwork reads as noise; regular circles,
   rectangles, rings and ticks read as a technical drawing. Avoid a large round
   flowing into a sharp diagonal break; use a fixed 6px radius at every vertex.
12. Quiet detail must be anchored: put dot matrices at a panel top or let content
   cover them, never leave them floating between panels. Prefer several small or
   low-opacity details (barcode, hatch, dots, measurement line) over one loud
   decorative object.
13. Keep a vivid accent as its own variable layer. A black selected row is a
   trap once child labels, notes and badges are involved: use an accent tint +
   left bar + dark text instead. Bind semantic focus/primary tokens to the same
   accent so future colour changes are one variable, not a search-and-replace.
14. Weight can come from underlays, not from layout changes: 85% gray flat
   blocks, coarse stripes and flat panels should sit behind content (or in a
   dedicated content-underlay) and use z-order, not new margins. Use a height
   media query to drop underlays that would collide with dense lists at 1120×720.
15. A stripe array must be flat: one ink plus the panel colour. Never place a
   black/white stripe behind a panel's ambient shadow; the shadow adds a third
   gray and breaks the two-colour rule. Prefer stripes inside black headers or
   on flat gray pads, and keep external bands clear of panel shadows.
16. A theme can be strong without any outline language. Let type scale, mono
   metadata, whitespace and 1px rules define regions, reserve a grey rounded
   panel for modules that need weight, and keep borders for controls. The
   retired Ledger theme was built on this constraint and remains a useful
   counterweight to the plate/chamfer approach.
17. Print energy comes from scale and contrast, not effects. Oversized display
    type, a three-colour budget, flat paper and hard rules can carry a theme
    without images. When a reference centres on a photographic object, replace
    it with a belonging technical field (coordinates, rings, hatch, rulers)
    instead of embedding or tracing the object.

## Known boundaries

- Business, Sci-Fi, Hangar, Retro-Futurism, Techwear, Studio, Echo and Paper are exposed and
  imported; Hangar is gated by `HANGAR_THEME_ENABLED` for cheap rollback.
- The five checkpoint themes remain implemented but reserved; their assets and
  components are not imported into the active bundle.
- Tasks is now a real feature module shared by all eight themes; Hangar,
  Retro-Futurism, Techwear, Studio, Echo and Paper reuse the Business page, and the other
  module shells remain placeholders.
- Hangar's Module Library and Settings are restyled shared pages via
  `hangar-pages.css`; Retro-Futurism's Library / Settings / WorkerHub / AI
  Console are restyled via `retro-futurism-pages.css`; Techwear's Library /
  Settings / WorkerHub / AI Console / Icon Pool are restyled via
  `techwear-pages.css`; Studio's Library / Settings / WorkerHub / AI Console /
  Icon Pool use token material plus `studio-pages.css`; Echo's shared pages use
  token material plus `echo-pages.css`. None forks a page
  component, and Module Shell still uses the shared layout.
- Sci-Fi, Hangar, Retro-Futurism, Techwear, Studio and Echo are integrations of a
  reference / brief, not 1:1 copies of one image. Hangar deliberately avoids a literal
  object: its art is an abstract armored-plate assembly diagram, not a suit or
  character. Retro-Futurism replaces the reference's CRT device with a
  typographic engineering field. Techwear uses an original tactical-field
  backdrop and hard-chamfered armored glass plates instead of copying the
  reference character. Echo keeps the reference's type / hazard / barcode /
  telemetry language, but replaces its station photographs with CSS orbit /
  reticle fields.
