# Desktop shell lifecycle

Ditto runs as one Electron window with a tray presence, and closing the window
hides it instead of quitting. This page covers that lifecycle and the window state
persisted across sessions.

## Window and tray

- The main process owns one `BrowserWindow` and one `Tray` icon.
- Closing the window hides it to the tray instead of quitting; `window-all-closed`
  is intentionally a no-op so the process keeps running in the background.
- Left-clicking the tray icon restores and focuses the window.
- Right-clicking the tray icon opens the native menu: `Show Ditto` restores the
  window and `Quit Ditto` is the only UI path that sets `isQuitting` and exits.
- macOS `activate` and the `second-instance` handler both restore a hidden window.
- The tray icon is `build/tray.png`, imported with electron-vite's `?asset` and
  emitted into `out/main/chunks/` so it is packaged with the main-process bundle.
- `before-quit` and the window's Windows `session-end` event both set
  `isQuitting`, so system quit/shutdown is not blocked by the hide-to-tray handler.

## Window state

- `src/shared/window-state.ts` owns the pure `WindowState` shape and sanitizer
  (`width`, `height`, `maximized`, defaults `1440×920`, minimum `1120×720`).
- `src/main/window-state.ts` persists it to `<userData>/window-state.json`; the
  file is application-global and is not part of a Workspace or a `.ditto` export.
- `resize`, `maximize`, `unmaximize`, close-to-tray and `before-quit` update the
  record; writes are debounced and flushed on close/quit.
- Startup restores the last normal size (clamped to the primary display work
  area) and calls `maximize()` before showing when the last session was
  maximized.
- Only size and maximized state are stored, not window position; the QA-only
  `DITTO_QA_DISPLAY_INDEX` placement still controls where the automated window
  opens.

## Panel windows

- `src/main/tools/panels.ts` owns optional frameless panel BrowserWindows. They
  are top-level windows (not children of the main window), so they stay usable
  while Ditto is hidden in the tray.
- A panel closes to hidden, persists bounds / always-on-top in
  `<userData>/panels.json`, and is destroyed only on quit. Workspace switches
  hide every panel because panel data is workspace-scoped.
- Panel commands execute in main (`runtime: 'main'`) and therefore do not reveal
  the main window. See [panels](../tools/panels.md).

## Global shortcuts

- `src/main/tools/commands.ts` registers the resolved global-shortcut table from
  `<userData>/commands.json` after the window exists, and re-registers on
  `powerMonitor.resume`.
- A renderer command is invoked only after the window is restored/focused; the
  future main-runtime Scripts commands execute without revealing the window.
- `will-quit` unregisters every accelerator; QA runs skip registration entirely
  (`DITTO_QA_DISPLAY_INDEX`), so the harness never owns machine-wide keys.
- Binding editing, conflicts and the resolved table are documented in
  [commands](../tools/commands.md).

## Related documents

- [Global notices](notices.md) render above the shell.
- [Layer contracts](boundaries.md) define what the renderer may reach.
- [Distribution](distribution.md) covers the packaged entry point and identity.
- [QA harness](qa-harness.md) drives the automated window.
