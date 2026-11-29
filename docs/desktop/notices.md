# Global notice / MessageBox

> The tool-layer **Message Box** is a different system: it creates standalone,
> multi-window popups from the LocalServer route and is configured on
> `#/tools/message-box`. This document is the in-app 5-second notice queue only;
> see [Message Box](../tools/message-box.md) for the standalone windows.

Ditto has one app-level notice path shared by main-process and renderer callers:
a single renderer queue and one teleported MessageBox. The theme changes its
material, never its behaviour.

## Contract and main bus

- contract: `src/shared/notices.ts` (`NoticeLevel`, `NoticeMessage`, `NoticeInput`,
  `NoticeBridge`)
- main bus: `src/main/notices.ts`; `WorkerService` publishes after repeated Worker
  failures. The bus keeps a 50-entry in-memory recent list, but the renderer queue
  is ephemeral.

## Renderer queue

`src/renderer/src/stores/notices.ts` owns the user-facing queue:

- `notify(string | NotifyOptions)` is importable from any renderer module.
- one active message at a time; further messages queue (bounded to six)
- each active message is dismissed after `NOTICE_DURATION_MS = 5000` (hardcoded,
  deliberately not configurable); the close button dismisses early
- `startNoticeBridge()` subscribes to `window.ditto.notices` at bootstrap, so
  main-process Worker warnings use exactly the same UI/queue without the Worker
  knowing the renderer

## Host component

- `src/renderer/src/components/NoticeMessageBox.vue` is mounted once in `App.vue`
  and teleported to `body`.
- It sits fixed top-right below the header, at `z-index: 300`, with
  `role="status"` (`alert` for errors), `aria-live="polite"`, and a 5-second
  progress line matching `NOTICE_DURATION_MS`.
- The Notice is never persisted or exported.

## Theme material contract

- The box uses semantic tokens only — `surface-raised`, `line-strong`, `text`,
  `accent` / `success` / `warm` / `danger`, `radius-card`, `shadow-popover`, and
  the display / body / mono font stack.
- Business gets sharp corners, SciFi its square HUD surface, Hangar its white
  plate + hairline, Retro-Futurism paper + 1px ink rules; there are only tiny
  per-theme border / letter-spacing corrections.
- The material rules and coverage matrix live in [theme design](../THEME-DESIGN.md);
  the theme contract itself is documented in [theme system](theme-system.md).

## Related documents

- [Desktop shell](shell.md) owns the window the box renders in.
- [Layer contracts](boundaries.md) explain why main and renderer share a typed
  bridge rather than a direct call.
