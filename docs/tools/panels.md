# External panels

A panel is an independent, frameless top-level window that hosts one compact
surface. It is intentionally not a modal of the main window: it can be opened
while Ditto is hidden in the tray, it keeps its own bounds, and it receives theme
updates without the full application shell.

The Notes draft window, the Notes browser window, the AI chat window and the AI
chat settings window are the current consumers. The generic panel tool knows
nothing about Notes or AI. The AI chat panel is a single `ai-chat` window; its
`OPEN IN NOTES SIDEBAR` action asks the main window to open the Notes sidebar,
which attaches to the same live Session instead of creating another panel
window.

## Layers

```text
module           notes/draft-panel (PanelDefinition + content component)
      ↓ registerPanel
renderer panel   src/renderer/panel.html + src/renderer/src/panel/*
                 PanelApp → the registered component
      ↓ window.ditto.panels
main adapter     src/main/tools/panels.ts (PanelManager)
                 BrowserWindow lifecycle · bounds · always-on-top · actions
```

- `src/shared/panels.ts` — panel ids, bounds / config document, sanitizers,
  command ids, action message shape.
- `src/main/tools/panels.ts` — `PanelManager`, one `BrowserWindow` per panel id.
- `src/preload/index.ts` — `window.ditto.panels` bridge.
- `src/renderer/panel.html` + `src/renderer/src/panel/main.ts` — slim renderer
  entry (theme, panel registry, Vue app); it does not load the main shell.
- `src/renderer/src/tools/panels/` — `PanelDefinition` registry and the shared
  `PanelShell` (Header / Body / Footer, drag region, pin, close).
- `src/renderer/src/panel/register-panels.ts` — composition root; modules
  register their definitions here.

## Window lifecycle

- One window per panel id. The `toggle` path is **visibility-based, not
  focus-based**: if the panel is visible it hides even when another app owns
  focus; if it is hidden it shows and focuses. This keeps the OS-global shortcut
  working after the panel loses focus.
- `frame: false`, `resizable: true`, `skipTaskbar: true`, fixed min size,
  opaque background, native window shadow. Native frameless resizing is used;
  the window itself stays square so resize handles remain reliable. The AI chat
  panel is the one exception: its window uses the Windows 11 acrylic backdrop,
  keeps native rounded corners / shadow, and only its body surface is translucent.
  Older platforms fall back to a transparent window.
- The panel has no outer CSS border. Elevation comes from `hasShadow` plus a
  soft bottom-biased `box-shadow`; the shell background is opaque `--bg` so page
  wallpapers / `body::before` textures never leak into the panel. In the AI chat
  glass panel the shell uses `--surface` at `--ai-chat-panel-alpha` and the body
  is transparent; the header / footer chrome, text, bubbles and controls stay
  opaque.
- Close / `Esc` hides the panel instead of destroying it, so reopening is
  instant and unsaved renderer state survives.
- Every `show()` sends a `focus` action after revealing the window; content
  panels use it to return focus to their editor without resetting the selection.
- `will-quit` destroys all panels; `workspace` switch hides them because draft
  folders are workspace-scoped.
- Bounds and `alwaysOnTop` persist in `<userData>/panels.json` (machine-level,
  never Workspace data). Bounds are clamped to a visible work area on open.
  AI chat background alpha is UI state in `ditto:ai-chat:appearance`, not here.
- The Notes draft, Notes browser and AI chat windows are **locked topmost**:
  their pin button is not rendered, persisted `alwaysOnTop: false` is ignored,
  and `panels.setAlwaysOnTop(id, false)` returns the locked `true` state. They
  use the `screen-saver` always-on-top band; showing, focusing or losing focus
  to a non-locked window re-asserts that band and moves the panel to the top of
  it. Focus moving between two locked panels leaves their relative order to the
  newly focused panel. The AI chat settings window keeps the normal pin toggle.
- The renderer can signal `panels.ready(id)` and drain actions queued before it
  subscribed; `notes.draft.new` relies on this.

## Command integration

- A panel command is a normal builtin command with `runtime: 'main'`:
  `notes.draft.toggle` and `notes.draft.new` are declared by the Notes manifest.
- `CommandService.registerMainHandler()` owns the executable side; the global
  shortcut triggers it without revealing the main window. Selecting the same
  command in the palette goes through `window.ditto.commands.runMain(id)`.
- Default bindings (`Ctrl+Alt+N`, `Ctrl+Alt+Shift+N`) can be changed in
  Settings → Commands like any other command.

## Theme sync

- The panel entry (`src/renderer/src/panel/main.ts`) is a separate renderer, so
  it imports the active theme stylesheets itself: `<id>.css`,
  `themes/ui/<id>.css` when the theme has primitive material, and
  `<id>-ui.css`. Adding an active theme means adding its imports to both
  `renderer/src/main.ts` and `renderer/src/panel/main.ts`.
- The panel entry calls `hydrateAppearance()` once, hydrates the Studio palette
  from localStorage, and subscribes to `settings.onChange`.
- `settingsUpdate` in main broadcasts `settings:changed` to every window, so a
  theme / mode change in the main window repaints open panels immediately.
- Studio palette overrides are machine-local and only touch localStorage; the
  panel repaints them from the cross-window `storage` event rather than the
  settings channel.
- Panels do not load `ThemeAtmosphere` or the wallpaper; the shell uses an
  opaque `--bg` base and `--surface` body, so the six theme experiences keep
  their fonts / materials / accents without leaking the page backdrop.
- `npm run qa:panel:themes` is a panel-only matrix: it launches one app per
  active theme, opens only the draft panel and captures that window. It is not
  the full project theme gate.

## Security

- Same preload and isolation as the main window (`contextIsolation: true`,
  `nodeIntegration: false`, `sandbox: true`).
- Panel ids and actions are pattern-validated in main; bounds are finite-number
  sanitized and clamped. The AI chat window's acrylic / transparent-fallback
  setup is fixed by panel id, not controlled by renderer input.
- Navigation and `window.open` are denied by the panel window.
- A panel renderer never executes filesystem or shell code; Notes access goes
  through the existing typed `window.ditto.notes` bridge.

## Adding another panel

1. Create the content component under the owning module.
2. Export a `PanelDefinition` (`id`, `title`, `component`, optional sizes).
3. Register it in `src/renderer/src/panel/register-panels.ts`.
4. If main-process actions are needed, add a command id to `PANEL_COMMAND_IDS`
   (or a module command with `runtime: 'main'`) and register the handler in
   `src/main/index.ts`.
5. Keep panel-specific storage in its module; generic bounds / pin state stay in
   `panels.json`.

## Related

- [Notes draft panel](../modules/notes/draft-panel.md)
- [Notes browser window](../modules/notes/panel-window.md)
- [Command system](commands.md)
- [Layer contracts](../desktop/boundaries.md)
- [QA harness](../desktop/qa-harness.md)
