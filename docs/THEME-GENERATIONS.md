# Theme Generations / Initial Set

Ditto treats a theme as an experience, not a color preset. The active registry lives
in `src/shared/theme.ts`; Dashboard loading lives in
`src/renderer/src/themes/experiences.ts`.

## Current exposure

Only two themes are available in the UI:

| Theme | Status | Modes | Pages |
| --- | --- | --- | --- |
| Business | Default | Dark / Light | Dashboard + shared Library / Settings / Module Shell |
| Sci-Fi | Reference | Dark / Light | Dashboard + dedicated Library / Settings / Module Shell |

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

Sci-Fi is the current reference reconstruction and the only theme with dedicated
pages beyond the Dashboard.

| Theme | Reference language | What was integrated |
| --- | --- | --- |
| Sci-Fi | Black/white HUD, outlined type, angled access menu, boot panel, fingerprint, halftone meters, wireframe terrain, single dark-red signal | Dashboard + Module Library + Settings + Module Shell |

- Dark: `#050505` flat background, white linework, `#ad1723` signal.
- Light: `#f4f3ef` paper background, black linework, same `#ad1723` signal.
- No global vignette, no sweeping scanline, no chroma outside `#ad1723`.
- Typography: Michroma for display, IBM Plex Mono for technical labels, as
  open-source substitutes for the reference type.

Screenshots:

- Dashboard: `docs/screenshots/dashboard-scifi.png` / `dashboard-scifi-light.png`
- Library: `docs/screenshots/module-library-scifi.png` / `module-library-scifi-light.png`
- Settings: `docs/screenshots/settings-scifi.png` / `settings-scifi-light.png`
- Module Shell: `docs/screenshots/module-shell-scifi.png` / `module-shell-scifi-light.png`

### Page implementation

- Dashboard is selected through `THEME_EXPERIENCES`.
- Library, Settings and Module Shell use host-level theme checks and mount
  `src/renderer/src/views/scifi/*` components.
- Shared data, router, stores and IPC remain common; only composition is duplicated.

## Design rules learned

1. A new theme must change the **skeleton**, not only tokens.
2. Keep a strict color budget. A near-monochrome HUD plus one signal color reads
   stronger than filling every surface.
3. Use local texture (dot matrix, rules, halftone, crosshairs) instead of a global
   vignette or full-screen scanline.
4. Light mode should invert the value system, not just tint the background.
5. Preserve the shared data and capability layer; duplicate composition, not state.

## Known boundaries

- Only Business and Sci-Fi are exposed and imported.
- The five checkpoint themes remain implemented but reserved; their assets and
  components are not imported into the active bundle.
- Tasks is now a real feature module shared by both themes; the other module
  shells remain placeholders.
- Sci-Fi is an integration of a reference set, not a 1:1 copy of one image.
