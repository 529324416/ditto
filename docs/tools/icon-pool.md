# Icon Pool

The Icon Pool is the application-wide icon library shared by every module and workspace, alongside the [AI console](ai-console.md) and the [media viewer](media-viewer.md). It bundles the Lucide catalog next to user SVG imports, sanitizes them on the way in and renders them through one shared component.

## Layer map

- contract: `src/shared/icons.ts` (`IconMeta`, `IconImportResult`, sanitizer)
- main adapter: `src/main/tools/icon-library.ts`
- renderer client/cache: `src/renderer/src/stores/icons.ts`
- renderer component: `src/renderer/src/components/AppIcon.vue`
- management UI: `src/renderer/src/components/IconLibraryPanel.vue`, hosted by `IconPoolView` at `/tools/icons` and opened from the command palette (`Ctrl K` → `Icon Pool`)
- IPC bridge: `window.ditto.icons`
- scope: application assets, not workspace data, so every module and workspace shares them

## Picker

`src/renderer/src/components/IconPicker.vue` is the reusable "icon dropdown" for forms, including the tag-template editor. It is an anchored popup, not a modal: user icons first, search across id/name/keywords, 120 results per page, arrow keys + Enter, Esc / outside click close, and a `MANAGE ICONS` link to the tool page. It is teleported to `<body>` at `z-index: 380` — the shared popover layer, above base (320) and confirm (350) modal overlays — so it stays clickable inside nested modals such as TAG TEMPLATES.

## Tool surfaces and routes

- tool surfaces are one route per tool (`/tools/icons`, `/tools/ai`); `/tools` redirects to the icon pool
- WorkerHub is `/workers`, at the same level as Settings, not under `/tools`
- `AppIcon` stays the shared renderer for every tool; `IconPicker` is the shared entry point for module forms

## Storage

- built-in: bundled `icons.json` (Lucide, 1,856 ids), read-only, imported into the main bundle
- user: `<userData>/icons/<id>.svg` plus `index.json` (`id`, `name`, `keywords`, timestamps, bytes)
- ids: built-in ids stay `lucide-id`; user icons use `user-<uuid>`; `index.json` is rebuilt from valid `user-*.svg` files when it is missing or corrupt
- single-colour normalization: when every `fill`/`stroke`/`stop-color` resolves to one colour, it is rewritten to `currentColor` so the icon follows the tag/theme colour; multi-colour icons and icons with `url(#…)` paint servers keep their palette. Applied on import and again on read, so icons imported before this rule also start following colours
- writes are temp-file + rename; the previous index is kept as `index.json.bak`
- limits: 128 KB per SVG, 80-character names, root `<svg>` and a `viewBox` required

## Sanitizer rules (`sanitizeIconSvg`)

- allow-list of tags only: `svg/g/path/circle/ellipse/rect/line/polyline/polygon/defs/linearGradient/radialGradient/stop/use`
- allow-list of attributes (geometry, paint, gradients, `viewBox`, local `href`); no `style`, `class`, event handlers, `script`, `style`, `foreignObject`, `image` or `a`
- values may not contain markup, control characters, `javascript:`, `expression(`, `@import` or `data:` URLs; `url(...)` must be a local `url(#id)` and `href` must be `#id`
- numeric `width`/`height` synthesize a `viewBox` when it is missing
- applied on import *and* on read, so a hand-edited file cannot bypass validation

## Rendering

- `AppIcon` injects the sanitized SVG inline and scopes its ids by icon id before injection, so two icons cannot collide on `id` / `url(#…)`
- size and color are presentation only: the wrapper sets width/height and `color`, and CSS sizes the inner `<svg>` (`width/height` attributes are never rewritten)
- a missing icon falls back to a neutral tag glyph, so module data can reference an icon that was deleted without breaking
- `v-html` is limited to sanitized output; the page CSP remains the second line of defense
- `AppIcon` tracks the pool version explicitly: the SVG cache is a plain `Map`, so without that dependency a late-arriving icon would keep rendering the fallback forever
- user icon deletion asks for an explicit confirmation strip and the panel re-reads the pool from disk after every mutation, so the UI and `userData/icons` cannot drift apart
- page scrolling: `.app-main` is `overflow: hidden`, so every routed view owns its own scroll container; the icon pool page uses `height: 100%` + `overflow-y: auto` and keeps the built-in catalog in normal flow (no nested scroll) so `SHOW MORE` stays reachable

## Notes

- user icons are app-global and are not part of a `.ditto` workspace export; a module that references a missing icon keeps the id and renders the fallback until the user re-adds it
- the tool deliberately exposes no "resize SVG string" API; callers pass a size to `AppIcon`
