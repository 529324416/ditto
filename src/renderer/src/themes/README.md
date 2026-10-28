# Ditto Theme Contract

Token-level components consume semantic tokens only. Page hosts may choose a
theme-specific composition at the route level; shared data and state stay common.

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

## Add a theme

1. Add its id, metadata, generation, supported modes and `available / reserved`
   state to `src/shared/theme.ts`.
2. Create `src/renderer/src/themes/<id>.css` with one block per supported mode.
3. Import the stylesheet in `src/renderer/src/main.ts`.
4. Add optional atmosphere styling through `ThemeAtmosphere.vue`.
5. Add the Dashboard layout to `experiences.ts` and bind it to the theme id.
6. For additional theme-specific pages, add host-level mounts in the relevant view.
7. Keep the default fallback in `DEFAULT_SETTINGS` as `business` unless the
   product direction changes.

## Required tokens

- Surface: `--bg`, `--surface`, `--surface-hover`, `--surface-raised`,
  `--surface-sunken`, `--surface-inverse`
- Lines: `--line`, `--line-soft`, `--line-strong`
- Text: `--text`, `--text-soft`, `--text-muted`, `--text-faint`
- Accent: `--accent`, `--accent-fill`, `--accent-fill-hover`, `--accent-soft`,
  `--accent-focus`, `--on-accent`
- Warm panel: `--warm`, `--warm-hover`, `--warm-ink`, `--warm-muted`
- Feedback: `--success`, `--danger`
- Chrome: `--overlay`, `--shadow-popover`, `--bg-glow`, `--grid-line`,
  `--grid-opacity`
- Shape/type hooks: `--radius-card`, `--radius-control`, `--font-display`,
  `--font-body`, `--font-mono`

Inline one-off colors are only allowed in theme previews or decorative SVG
layers owned by a theme.
