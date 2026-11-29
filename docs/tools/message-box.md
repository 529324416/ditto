# Message Box

Message Box is a tool-layer popup system. External programs create short-lived,
frameless Ditto windows over the LocalServer API; a translation card and an alarm
can coexist because every request gets its own window.

The caller passes a logical `tag` (e.g. `translate`, `alarm`) plus an optional
`requestId` and `source`. Ditto adds a stable `id`. The response and the recent
list keep all four so a client can track its own request.

## Window model

- One independent `BrowserWindow` per request, up to `maxBoxes` (default 5).
- Frameless and transparent; `alwaysOnTop` (`floating` or `screen-saver`).
- No taskbar entry; window navigation and `window.open` are denied.
- `titlebar: true` renders a compact draggable header with title, source / tag
  and close. `titlebar: false` renders a hero row instead (used by alarms).
- `focus: 'none' | 'click' | 'show'`:
  - `none` — non-focusable; best for display-only alarms.
  - `click` — shown inactive; clicking the box focuses it (translation COPY).
  - `show` — shown and focused immediately.
- `mouse: 'interactive' | 'pass-through'`: pass-through uses
  `setIgnoreMouseEvents(true, { forward: true })`; use it only for display-only
  boxes because buttons are unreachable.
- `durationMs: 0` keeps the box open until closed; any positive value
  auto-closes after that time (minimum 1000 ms). The main process owns the timer.
- The window is transparent with a 24 px shadow gutter. `width` / `height` in a
  profile are the content size; the real window is `width + 48` ×
  `height + 48`. Rounded corners and the CSS shadow live inside that gutter.

## HTTP API

The route is mounted on the [LocalServer](local-server.md) and uses its bearer
token and loopback guards.

```text
POST   /api/v1/message-box        create a box
GET    /api/v1/message-box        list recent boxes (open + closed)
GET    /api/v1/message-box/:id    one summary
DELETE /api/v1/message-box/:id    dismiss one box
```

Example:

```http
POST /api/v1/message-box
Authorization: Bearer <token>
Content-Type: application/json

{
  "tag": "translate",
  "requestId": "translate-42",
  "source": "translate-helper",
  "preset": "translate",
  "title": "Ditto Translate",
  "icon": "translate",
  "durationMs": 12000,
  "sections": [
    { "label": "SOURCE", "text": "hello" },
    { "label": "TRANSLATION", "text": "你好" }
  ],
  "actions": [
    { "id": "copy", "label": "COPY TRANSLATION", "kind": "copy", "value": "你好", "primary": true },
    { "id": "close", "label": "CLOSE", "kind": "dismiss" }
  ],
  "replace": true
}
```

Response:

```json
{
  "ok": true,
  "data": {
    "id": "…",
    "requestId": "translate-42",
    "tag": "translate",
    "source": "translate-helper",
    "preset": "translate",
    "status": "open",
    "createdAt": "…",
    "expiresAt": "…",
    "actionCount": 2
  }
}
```

- `tag` is the logical request kind. `replace: true` closes currently open boxes
  with the same tag before creating the new one. Without a tag, Ditto generates a
  unique tag so untagged requests never replace each other.
- `requestId` is the caller's own tracking value; Ditto stores it but does not
  interpret it.
- `preset` selects a profile. `appearance` may be a profile id or a partial
  appearance override. A request may also set `titlebar`, `closable`,
  `durationMs`, `focus`, `mouse`, `level`, `position`, `icon`, `tone` and
  `sections` / `actions`.
- Errors use `{ "ok": false, "error": { "code", "message" } }`. `400` invalid
  request, `401` missing token, `404` unknown id, `429` too many open boxes,
  `405` wrong method. The LocalServer also applies a global rate limit (30-request
  burst / about 120 per minute); excess requests return `429` with
  `Retry-After: 1`, independent of the per-box limit.

## Appearance

Profiles live in `<userData>/message-box.json` and are edited on
`#/tools/message-box`. The built-in profiles are:

| Profile | Size | Behaviour |
| --- | --- | --- |
| `default` | 380 × 260 | titlebar, 5 s, bottom-right |
| `translate` | 760 × 560 | titlebar, 12 s, cursor display top-center at 25% height |
| `alarm` | 360 × 180 | no titlebar, 3 s, bottom-right, pass-through, no close |

Each profile stores:

- `baseTheme: 'app' | ThemeId` and `baseMode: 'auto' | 'light' | 'dark'`; the
  base theme supplies font tokens, while the explicit appearance values supply
  the box surface.
- `width`, `height`, `radius`, `padding`, `contentPadding`, `gap`.
- `background`: solid color or linear gradient with alpha.
- `titleColor`, `bodyColor`, `mutedColor`, `accentColor`.
- `titleSize`, `bodySize`, `fontDisplay`, `fontBody`, `fontMono`.
- `shadow`: blur / x / y / color.
- `animation`: enter / exit preset and duration.
- `titlebar`, `closable`, `durationMs`, `focus`, `mouse`, `level`, `position`.
- `icon`: `info` / `success` / `warning` / `error` / `translate` / `alarm` /
  `message` / `ditto`.

The request may override the appearance with a sanitized subset (colors, icon,
size, background, animation, etc.). Raw CSS / QSS is never accepted; this keeps
the window safe and theme-compatible. Solid colors and linear gradients are
supported; background images are a later addition.

## Position

```json
{
  "display": "cursor",
  "anchor": "top-center",
  "offsetX": 0,
  "offsetY": 0,
  "margin": 16,
  "biasX": null,
  "biasY": 0.25
}
```

- `display`: `cursor` / `primary` / a 1-based display index (sorted by x, then y).
- `anchor`: the nine compass anchors.
- `biasX` / `biasY`: 0–1 position inside the free space; `null` uses the anchor's
  default (0 / 0.5 / 1). The translation profile uses `top-center` with
  `biasY: 0.25` to reproduce the old popup position.
- `offsetX` / `offsetY` are pixels inside the display work area; `margin` keeps
  the window away from the work-area edges.
- Bounds are clamped to the display work area. The window size includes the
  24 px shadow gutter.

## Actions

At most six actions per box:

| Kind | Behaviour |
| --- | --- |
| `copy` | Main process writes the stored `value` to the system clipboard; the renderer only sends the action id. |
| `dismiss` | Closes the box. |
| `open-url` | Uses the shared `http(s)` external-link allow-list. |

A box can also be dismissed by its close button, `Esc` while focused, the timer,
or `DELETE /api/v1/message-box/:id`.

## Script client

Ditto Scripts injects the LocalServer endpoint and token into an approved script
process:

- `DITTO_LOCAL_SERVER_URL` — `http://127.0.0.1:<port>`
- `DITTO_LOCAL_SERVER_TOKEN` — the shared bearer token
- `DITTO_MESSAGE_BOX_URL` — `http://127.0.0.1:<port>/api/v1/message-box`

The translation helper in `scripts/translator-helper/` uses these variables to
post a `translate` payload (`tag: "translate"`, `replace: true`, the `translate`
profile, SOURCE / TRANSLATION sections and a `copy` action). If the variables are
missing because the LocalServer is stopped, or the message-box route is disabled,
the script prints a clear error and exits non-zero; there is no local tkinter
fallback.

The token is readable by the script process. Treat an approved script as trusted
code: it already runs with the user's permissions. Per-script scopes / per-route
tokens are a later hardening step.

## Configuration and limits

`<userData>/message-box.json`:

```json
{
  "schemaVersion": 1,
  "profiles": { "default": { }, "translate": { }, "alarm": { } },
  "defaultProfile": "default",
  "maxBoxes": 5,
  "maxBodyChars": 40000,
  "maxDurationMs": 300000
}
```

- Machine-level; not in the Workspace, `.ditto` archives or `ditto-config`.
- Existing files with a lower `maxBodyChars` are raised to 40,000 on load; the
  translation helper sends source + translation in one box.
- Built-in profiles (`default`, `translate`, `alarm`) cannot be deleted; custom
  profiles can be added / duplicated / deleted.
- Body text is capped at 40,000 characters per request, actions at six, title at
  200 characters; durations are 0 or 1,000–300,000 ms.
- The recent list keeps the last 30 summaries in memory: no body text, no
  persistence. Closing Ditto clears it.
- The HTTP route is enabled by default. Disabling the route in LocalServer stops
  new external requests but does not close boxes that are already open.
- One LocalServer token is shared by every route; per-route tokens / scopes are a
  later hardening step.

## File map

- shared contract, defaults, sanitizers, bounds: `src/shared/message-box.ts`
- config store: `src/main/tools/message-box/config-store.ts`
- window manager: `src/main/tools/message-box/manager.ts`
- HTTP route: `src/main/tools/message-box/route.ts`
- renderer entry: `src/renderer/message-box.html` +
  `src/renderer/src/message-box/`
- settings page: `src/renderer/src/views/MessageBoxView.vue`
- IPC: `messageBoxGetConfig` / `messageBoxUpdateConfig` / `messageBoxTest` /
  `messageBoxRecent` / `messageBoxDismiss` / `messageBoxGet` /
  `messageBoxAction` / `messageBoxReady` / `messageBoxClosing`

## Verification

- `npm run typecheck` and `npm run build`.
- `POST /api/v1/message-box` with `preset: "translate"` and an alarm with
  `preset: "alarm"`; both windows open, the alarm has no titlebar and closes by
  itself, the translation card keeps its titlebar and actions.
- Create the same `tag` twice with `replace: true`; the old summary becomes
  `closed` and only the new box remains.
- Override `icon` and `appearance.accentColor` / gradient; the new box uses them.
- Settings page: profiles, save, test, recent, API sample; six active themes and
  1440×920 / 1120×720.

Known limits: no background image, no auto-height, no client callbacks / SSE, and
the built-in profiles are part of the default config rather than removable user
content.
