# AI chat preferences

The AI chat panel has its own settings dialog, separate from the main Settings
center. It covers chat appearance and whether the model may use the web tools;
more AI preferences can follow in the same surface.

## Surface

- entry: AI chat header menu → `SETTINGS` (the previous placeholder)
- window: independent panel `ai-chat-settings`, registered like the chat panel
  itself, so it keeps its own bounds and theme while the chat panel stays usable
  next to it
- layout: `PanelShell` Header / scrolling Body / 30px Footer; large numbered
  sections (`Messages`, `AI tools`, `Panel background`) with grouped rows
- controls: `UiFontPicker` for family / fallback, `UiRange` for sizes and the
  panel background alpha, `UiSegmented` for the frosted-glass switch and the web
  search switch, `UiButton` for reset / done
- files: `features/ai/chat/AiChatSettingsPanel.vue`, `features/ai/chat/appearance.ts`,
  `features/ai/chat/definition.ts`, `src/renderer/src/panel/register-panels.ts`

## Storage

Preferences are machine-local UI state and do not enter the Workspace, `.ditto`,
cloud sync or `ditto-config`:

- localStorage key `ditto:ai-chat:appearance`
- shape:

```json
{
  "userFont": "",
  "userFallback": "",
  "assistantFont": "",
  "assistantFallback": "",
  "userFontSize": 14,
  "assistantFontSize": 14,
  "metaFontSize": 11,
  "webSearchEnabled": true,
  "glassEnabled": true,
  "panelAlpha": 1
}
```

- family names are trimmed, stripped of control characters / quotes / `;{}` and
  capped at 80 characters
- sizes are clamped to the control ranges: user / assistant 12–20 px and
  thinking / tools 9–16 px
- `webSearchEnabled` defaults to `true`; when `false`, the chat runtime hides
  `web_search` / `web_fetch` from the model and rejects direct invocations for
  that run. It is a chat-level switch, not a saved Configure tool scope, so the
  Configure document is never rewritten. `true` does not override a Configure
  deny; the switch can only narrow what the Configure already allows.
- `panelAlpha` is clamped to 0.4–1; `1` means a fully opaque panel background
- `glassEnabled` is the master switch: `false` forces the panel surface opaque
  and hides / disables the background-opacity control; the saved alpha is kept
  for when glass is enabled again
- an empty family means the current theme body font; the resolved stack is
  `primary → fallback → var(--font-body)`, so a missing glyph falls through
  without a custom fallback being configured

## Panel glass

The chat window is the only glass panel:

- `PanelManager` creates `ai-chat` with `backgroundColor: '#00000000'`. On
  Windows 11 22H2+ it requests the system `acrylic` backdrop **without**
  `transparent: true`; the material makes the page backing translucent and keeps
  DWM's native rounded corners and window shadow. Older Windows / non-Windows
  fall back to a transparent frameless window
- the theme's `--radius-card` is applied to `.panel-shell` so the content follows
  the native rounded window; Studio gets its 12px corner
- `backgroundMaterial` alone is enough for the acrylic surface in Electron 45;
  `transparent: true` is avoided because it disables Windows 11 native rounding
- the renderer writes `--ai-chat-panel-alpha` on `<html>`; the chat panel uses the
  saved alpha only while `glassEnabled` is true, otherwise it writes `1`.
  `panel.css` applies `color-mix(... transparent)` to `.panel-shell` and makes
  `.panel-shell__body` transparent, so the body area shows the acrylic backdrop.
  Header / footer keep their themed chrome and stay opaque
- `FROSTED GLASS` ON uses the acrylic surface; OFF restores an opaque panel and
  hides the background-opacity row. The window itself stays acrylic, so Windows
  11 keeps its native rounded corners and shadow in both states.
- the transparency selector is scoped as `:root[data-panel-id='ai-chat'] body`;
  a plain `body[data-panel-id]` rule loses to the theme `:root[data-theme] body`
  background and makes Hangar / Retro-Futurism / Sci-Fi / Techwear / Studio look
  opaque. The same scope hides `body::before` / `body::after`, which carry theme
  wallpapers and grids in the main window
- the theme's `--radius-card` rounds `.panel-shell`; the acrylic window itself
  keeps Windows 11 native rounded corners, so Studio gets its 12px card look
- the message text, icons, bubbles, tool cards, menus and composer keep their own
  opaque colors. This is the difference from the earlier
  `BrowserWindow.setOpacity()` approach, which faded the text as well
- the settings window's slider can make the chat background translucent while
  the settings window itself stays fully opaque, so it remains readable while
  previewing the chat panel

## Live application

- both windows load `useAiChatAppearance()`; the settings window writes
  localStorage, and the chat window receives the cross-window `storage` event and
  repaints without a reload. The footer `WEB` switch and the settings dialog write
  the same `webSearchEnabled` field, so changing either updates the other live
- `aiChatAppearanceStyle()` writes CSS variables on `.ai-chat__messages`:
  `--ai-chat-user-font`, `--ai-chat-assistant-font`, `--ai-chat-user-size`,
  `--ai-chat-assistant-size`, `--ai-chat-meta-size`
- the chat panel separately writes `--ai-chat-panel-alpha` on `<html>`, because
  the value has to reach `PanelShell`, not just the message body
- user messages use the user family / size; assistant Markdown uses the assistant
  family / size, with headings and inline code scaled from the same base
- thinking content uses the assistant family / size (muted colour); its
  `THINKING` summary and tool logs keep the theme mono family and use the meta
  size
- `RESET` per group restores its defaults; `RESET ALL` also restores 100% panel
  background opacity and re-enables web search
- the web switch is sent with the next `aiChat.send` call; it does not interrupt a
  run that is already in flight

## Notes

- the settings window is a full panel, not a modal inside the 620px chat window,
  so the transparency preview cannot make the settings controls themselves fade
- first open prefers the chat window's right side, then left, then below / above,
  so a portrait display still shows both windows while dragging the slider
- opening `SETTINGS` while the window exists focuses it through
  `window.ditto.panels.show()`
- theme material comes from `PanelShell`, `themes/ui/*`, and the shared controls;
  the content groups use `--surface-raised` / `--line` tokens only
- acrylic windows keep native rounded corners and shadow on Windows 11; the
  old transparent fallback still depends on the platform / compositor for those
  window decorations
- the web switch is intentionally machine-local: it is not written into a
  Configure, a session envelope or the Workspace, so it cannot be overridden by a
  saved preset

Not implemented: exporting these preferences through `ditto-config`, per-workspace
or per-session appearance, a per-session web switch, and a broader AI section.
