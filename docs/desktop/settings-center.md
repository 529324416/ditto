# Settings center

Settings is a persistent-left-navigation configuration center rather than one dense page. This page covers its routes, registry, shells and the four configuration sections.

## Files

- section / tool registry: `src/renderer/src/views/settings/sections.ts`
- shared shell: `src/renderer/src/views/SettingsView.vue`; Sci-Fi shell: `src/renderer/src/views/scifi/SciFiSettings.vue`
- navigation and outlet: `src/renderer/src/views/settings/SettingsNav.vue`, `src/renderer/src/views/settings/SettingsSectionOutlet.vue`
- sections: `src/renderer/src/views/settings/AppearanceSettings.vue`, `CommandsSettings.vue`, `ConfigureSettings.vue`, `DataSettings.vue`, `SystemSettings.vue`
- shared type scale and panel styles: `src/renderer/src/styles/settings.css`

## Routes and registry

- `/settings` renders the default Appearance section; `/settings/:section?` accepts `appearance`, `commands`, `general-toolbar`, `configure`, `data` and `system`, with any unknown value falling back to Appearance.
- There is no separate overview page: the left navigation is the configuration list.
- `views/settings/sections.ts` owns the six sections plus tool shortcuts (Worker Hub, AI Console, Icon Pool, Web Search, Translate, Module Library). `SettingsNav` groups sections by their `group` label, so the DATA group holds Configure and Data & Storage and the SYSTEM group holds Commands, General Toolbar and System & About. The hub, nav, section outlet and docs derive from this registry; adding a configuration domain is one entry.

## Shells

- `SettingsView.vue` is the shared Business / Hangar / Retro-Futurism / Techwear shell.
- `SciFiSettings.vue` keeps the Sci-Fi HUD header/footer but renders the same `SettingsNav` + `SettingsSectionOutlet`.
- `themePage(themeId, 'settings')` remains the host contract, so no host-level theme branches are added. The contract is described in [theme system](theme-system.md).

## Type scale and responsive layout

`styles/settings.css` defines the Settings type scale:

- functional labels at least 10px
- body 13–14px
- controls 34–36px
- panel headings 18–24px
- page titles 28–42px

The theme still provides the default fonts, materials and accent colour; the machine-level Interface font can override the UI BODY / MONO families, but configuration text is not allowed to fall back to the 6–8px HUD micro-labels. 1440×920 and 1120×720 are both supported; the nav narrows at 1180 and the section grids collapse before any font-size reduction.

## Appearance

- theme cards, Dark/Light, the Techwear backdrop, the Studio palette and the machine-level `INTERFACE FONT` section.
- `INTERFACE FONT` overrides UI `BODY` / `MONO` families with an optional fallback per role. It is theme-independent, can be cleared back to the theme default, and does not touch Notes editor / code typography or `--font-display` art headings. See [theme system](theme-system.md#interface-font-override).
- Studio palette edits are per-mode local colours; soft / hover / focus / ink values are derived automatically and `RESET CURRENT MODE` clears only that mode.
- the semantic token specimen, font sample and theme QA information live under System → Developer.

## Commands

- lists every builtin command grouped by source (Shell / Navigation /
  Appearance / Notes / Files / Scripts); a command cannot be deleted, only its
  binding can be set, cleared or reset.
- the filter field searches title / id / description / keywords / palette meta
  through the command model's `commandSearchText`, shows the filtered count and
  keeps the source-group order; an empty result is an explicit message.
- click a binding to record a new one; `Esc` cancels, `Backspace` clears, and a
  conflicting accelerator shows the owning command instead of saving.
- commands that declare both scopes expose an `APP` / `SYSTEM` toggle; system
  commands are registered with Electron `globalShortcut` and keep working while
  Ditto is hidden in the tray.
- global registration failures (key already owned by the OS / another app) are
  listed inline; QA runs deliberately skip global registration.
- user script commands appear under `SCRIPTS` once they are trusted and deployed
  from the Scripts page; the full model and the dynamic provider are in
  [commands](../tools/commands.md).

## Configure

- under the DATA navigation group
- one card per scope — All / App / WorkerHub / Notes / Tasks / Files — each with
  an `EXPORT` and the matching `IMPORT` button
- exports `ditto-config-<scope>-<timestamp>.json`; valid JSON, format, version
  and section structure are checked before import writes anything, and invalid
  data shows an inline error plus an `INVALID CONFIG DATA` notice
- includes the App theme / mode / wallpaper / Techwear backdrop / Studio
  palette, WorkerHub + AI provider config (plaintext keys) and module-level
  localStorage preferences; Workspace documents, Notes content, Files blobs,
  icon-pool SVGs and Worker logs stay out
- a successful import applies through the normal bridges and reloads the
  renderer so module stores hydrate from their standard path
- format, scopes and security notes: [configuration export](config-export.md)

## Data & Storage

- all workspaces are visible with LOCAL/CLOUD badges.
- selecting a workspace switches the active workspace (flush, switch, reload); the right detail then manages that workspace: Git cloud publish / reconnect / sync now / token / disconnect, Folder Sync (local only), module backups and restore, workspace / module data export/import, and FORGET.
- this deliberately reuses the current-workspace tool APIs; non-current cloud binding without activation is not a v1 feature.

## General Toolbar

- enable switch, trigger mode (auto / double click / hotkey), the global shortcut
  accelerator when `hotkey` is selected, Ditto-internal selections, clipboard
  fallback (off by default, because it temporarily owns the clipboard) and the
  excluded-program list
- appearance: independent palette by default (follow-theme opt-in), tone
  dark / light and a font-size slider (11–18px) that scales the bar and the
  result window
- an Explain system prompt used by the standalone explain chat window
- a Search row that shows the active Web Search proxy / engine and links to the
  Web Search page (the proxy is not duplicated here)
- `PREVIEW` shows the real popup at the cursor with sample text, so the surface
  can be checked without selecting text in another application
- status reflects the native hook (`available` / `running`) and registration
  failures; every field writes straight to `<userData>/general-toolbar.json`
- this is a tool-layer setting page, not a module; behaviour and limits live in
  [general-toolbar](../tools/general-toolbar.md)

## System & About

- runtime, a read-only shortcut summary derived from the command registry, three-layer architecture, About and Developer theme tokens. Editable bindings live under Commands.

## Removed panel and Command Palette

- the old narrow `WorkspaceDataPanel` is removed; data configuration is consolidated in `DataSettings.vue`.
- the workspace switcher keeps quick switching and export/import shortcuts, but the Settings center is the complete configuration entry.
- the Command Palette is now a view over the command registry, so navigation, tools, themes, appearance and module commands share one list; binding hints come from the same overrides edited under Commands.

## Related documents

- [Theme system](theme-system.md)
- [Module framework](module-framework.md)
- [Layer contracts](boundaries.md)
- [Worker hub](../workers/worker-hub.md), [AI Console](../tools/ai-console.md) and [Icon Pool](../tools/icon-pool.md) are the tool shortcuts listed in the registry.
- [Import / export](import-export.md) covers the workspace and module data commands reused by Data & Storage.
