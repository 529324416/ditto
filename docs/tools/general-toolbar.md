# General Toolbar

The General Toolbar is a tool-layer surface: when text is selected in any
application (or inside Ditto) a small action bar pops up next to the selection.
It owns no module data; actions that eventually reach Tasks / Notes go through
narrow tool-layer contracts, not module stores.

## Position

- Tool layer, sibling of Message Box and the external panels:
  `docs/ARCHITECTURE.md` → 工具层.
- A tool, not a module: no Workspace document, no schema, no migration, no
  `.ditto` payload.
- Machine-level configuration only: `<userData>/general-toolbar.json`.

## Files

- shared contract: `src/shared/general-toolbar.ts` (config, payload, action
  catalog, sanitizers)
- main service: `src/main/tools/general-toolbar/service.ts` — native hook
  lifecycle, in-app selection intake, popup window, placement, action dispatch
- IPC / bridge: `src/shared/ipc.ts`, `src/preload/index.ts`
- popup renderer: `src/renderer/toolbar.html`,
  `src/renderer/src/toolbar/main.ts`, `src/renderer/src/toolbar/GeneralToolbarApp.vue`,
  `src/renderer/src/styles/general-toolbar.css`
- pinned result renderer: `src/renderer/result.html`,
  `src/renderer/src/toolbar/result-main.ts`,
  `src/renderer/src/toolbar/GeneralToolbarResultApp.vue` (shares the same stylesheet)
- in-app selection reporting: `src/renderer/src/tools/general-toolbar/selection.ts`
  (installed by the main window and every panel renderer)
- settings: `src/renderer/src/views/settings/GeneralToolbarSettings.vue`
  (section `general-toolbar`, SYSTEM group)

## Pipeline

```text
系统级选区  selection-hook (UIA / accessibility / clipboard fallback)
                  │ text + program + physical rects
Ditto 内部选区  renderer getSelection() ──IPC──┐
                  ▼                             ▼
              normalized payload  ──►  anchor in DIP  ──►  toolbar window
                  │                                         │
                  └── actions ──► COPY (real) / placeholder cards
```

1. **Capture.** The native hook emits `text-selection` after the user finishes a
   selection; Ditto renderers emit their DOM selection on `mouseup` / `keyup` and
   on collapse (null). Ditto's own program name is ignored by the native path so
   a selection inside Ditto is never handled twice.
2. **Normalize.** Text is trimmed and clipped to
   `GENERAL_TOOLBAR_MAX_TEXT_LENGTH`; the payload carries `source`
   (`system` / `app`), `programName`, `method` (`uia` / `accessibility` /
   `clipboard` / `dom`) and a monotonic `id`.
3. **Anchor.** Selection rectangles arrive in physical pixels; the service
   converts them with `screen.screenToDipPoint`. In-app rectangles are CSS
   pixels plus the sender window's content bounds. The bar is centered on the
   selection's bottom-right point, opens below it, flips above when there is no
   room, and is clamped to the work area of the display that owns the point.
4. **Popup.** A separate transparent `BrowserWindow` renders the bar. It is
   created once per enabled session and reused; the renderer measures itself
   with a `ResizeObserver` and reports the size, so the window is never bigger
   than its content (a transparent window still swallows clicks in its empty
   area).
5. **Action.** The renderer asks main to run a catalog action. `copy` writes the
   clipboard; the other actions open (or refresh) the pinned result window and
   the bar steps away.
6. **Result.** The result window shows the source text and the result, is
   draggable by its header, and is dismissed only by its close button.

## Window contract

Every GeneralToolbar popup (selection bar, result card, Explain and Search) sits
at the Windows/macOS `screen-saver` topmost level. Each one re-asserts
`setAlwaysOnTop` + `moveTop` after showing, when new content arrives while it is
already visible, and whenever it loses focus, so a floating Ditto panel or another
top-level window cannot keep covering it.

### Selection bar

- `frame: false`, `transparent: true`, `resizable: false`, `skipTaskbar: true`,
  `alwaysOnTop` at `screen-saver`, **activatable** (`focusable: true`).
- Shown with `showInactive()`, so it does not take focus when it appears and the
  source application keeps its selection until the user clicks an action.
- The window must stay activatable: Windows delivers the mouse-down (but not the
  mouse-up) of a click on a non-activatable, non-foreground window to nobody, so
  `focusable: false` made the bar unresponsive after the first use. A hidden
  window can also stay the foreground window, so `hide()` / `closeResult()`
  blur the window before hiding it.
- Dismissed on: outside `mouse-down` (native hook), `Escape` (native key event),
  `mouse-wheel`, a collapsed / emptied Ditto selection, disabling the feature,
  after COPY, or after an action opened the result window.
- Text-only Chinese labels (`复制` / `翻译` / `解释` / `搜索` / `保存`) with faint
  dividers; the bar is ~28px tall and does not use vertical space.
- The toolbar window never navigates and never opens child windows.

### Pinned result window

- Separate `BrowserWindow` (`result.html`), `frame: false`, `transparent: true`,
  `alwaysOnTop` at `screen-saver`, `skipTaskbar`, focusable (so text can be
  selected). It is **shown only after its content has been measured** — the
  renderer's size report or a main-side measurement of `.gtr-root` — so it never
  flashes at the placeholder size and then grows; an 800ms fallback reveals it
  when no measurement arrives.
- If `result.html` fails to load (stale build, missing renderer entry), the
  window loads a small built-in error page instead of staying an invisible
  transparent rectangle.
- Lives independently of the bar: dismissing the bar, selecting new text or
  moving the bar never touches it. Only its `×` (or disabling the tool) closes
  it.
- Closing **hides** the window instead of destroying it: the next action reuses
  the same `BrowserWindow`, re-anchors it under the new selection and resets its
  size. Recreating a transparent window on every open was fragile (a window
  shown before its first paint could stay invisible), so the window is kept
  alive for the session and only destroyed when the tool is disabled or Ditto
  exits.
- First open anchors under the selection that triggered the action. Afterwards
  it keeps the position the user dragged it to, even when new content replaces
  the old one; the renderer reports its content size and main resizes in place.
  Because a missed first report used to leave long content clipped at the
  default size, main also measures the rendered card itself (150ms / 320ms after
  opening) and resizes to that.
- The header is the drag region (`-webkit-app-region: drag`); the close / copy
  buttons opt out.
- Content: action title, update time, `原文` (the selection) and `译文` / `结果`
  (the translation or placeholder body), plus a copy button and a footer that
  names the provider (`百度翻译 · 标准版免费额度` / `翻译中…` / `翻译失败`) or
  marks a placeholder result.

## Search window

`搜索` opens a compact browser popup instead of a result card: `search.html`
renders a slim draggable header plus a `<webview>` guest that loads the search
engine's result page with Electron's Chromium.

- Files: `src/renderer/search.html`, `src/renderer/src/search/main.ts`,
  `src/renderer/src/search/SearchApp.vue`, `src/renderer/src/styles/search.css`.
- The engine and locale come from the Web Search tool settings
  (`webSearchPageUrl` in `src/shared/web-search.ts`); the query is the selection.
  Bing / Google / DuckDuckGo / Baidu are supported by the same helper.
- The proxy also comes from Web Search (`SYSTEM` / `DIRECT` / `MANUAL`). The
  service applies it to the shared `persist:ditto-search` session **before each
  navigation**, so a manual proxy (for example a local Clash port) actually
  covers Google; previously the proxy was only applied when a Web Search ran.
  Settings → General Toolbar → Search shows the active proxy and links to the
  Web Search page instead of duplicating the field.
- Header: title, engine badge, query (ellipsis), `↗` opens the same page in the
  system browser, `×` closes.
- The guest is remote content: `will-attach-webview` strips its preload, forces
  `nodeIntegration: false` / `contextIsolation` / `sandbox` and rejects non-http
  sources; `target=_blank` links go to the system browser instead of a new
  window. It uses the `persist:ditto-search` partition (shared with the Web
  Search tool, so cookies and proxy settings match).
- Reopening reuses the window: a new query navigates the guest, the position is
  kept while open and re-anchored after close.

## Explain window

`解释` does not borrow the floating AI panel: it opens a standalone, compact chat
window (`explain.html`) that keeps the toolbar's palette and stays pinned like
the result window.

- Files: `src/renderer/explain.html`, `src/renderer/src/explain/main.ts`,
  `src/renderer/src/explain/ExplainApp.vue`, `src/renderer/src/styles/explain.css`;
  main-side window management lives in `GeneralToolbarService`.
- On open it shows the selected text as `原文`, then creates an **ephemeral**
  in-memory AI session (`aiChat.openEphemeral`), binds the single reusable
  configure named `划词解释` (system prompt from
  `GeneralToolbarConfig.explainPrompt`, no tools, read-only) and sends the
  explanation request. No session file is written, so the explanation never
  appears in the default AI chat session list; closing the window, `↻` and
  starting another explanation discard that session.
- Header: the title, provider / model pickers, `↻` starts a new session with the
  same selection and `×` closes. The pickers are custom menus (rounded, borderless,
  soft shadow) merged into the header row so the chat body gets the full height.
  There is intentionally **no session list or history switching**; the window only
  ever shows the current explanation.
- The input is a single-line textarea that grows with the text up to 96px and has
  no focus border; Enter sends, Shift+Enter inserts a newline.
- The conversation renders with the same Markdown / KaTeX pipeline as the AI
  panel; follow-up questions go through the normal `aiChat.send` stream.
- Errors (no model selected, missing key, provider offline) are shown inline
  with a short hint pointing at AI Console.
- Limits: it needs a configured AI provider (this tool owns no key); tools and
  approvals are disabled, so it cannot read Notes / Files. The window is
  independent of the bar and of the translate result window.

## Trigger modes

| `trigger` | Behaviour |
| --- | --- |
| `auto` | Show for every selection (system and in-app). |
| `double-click` | Show only when the selection came from a double click; drag selections stay quiet. In-app double clicks are detected from `MouseEvent.detail`. |
| `hotkey` | Native hook runs in passive mode; pressing the configured accelerator reads the current selection (`getCurrentSelection()`) or the last Ditto selection. |

`excludedPrograms` is applied through the hook's global filter (exclude list).
The clipboard fallback (`clipboardFallback`) is passed to the hook and can be
toggled live; it is off by default.

## Actions

`GENERAL_TOOLBAR_ACTIONS` is the extension point:

- `copy` is real — `clipboard.writeText(payload.text)`, then the bar hides.
- `translate` is real: the pinned window opens with `正在翻译…`, the translate
  tool (`docs/tools/translate.md`) calls Baidu with the user's own credentials,
  and the result replaces the body. A missing key opens the window with a hint
  pointing at `设置 → 翻译`; a Baidu error is shown verbatim.
- `explain` is real: it opens the standalone Explain window described above,
  using the configured system prompt.
- `search` is real: it opens the Chromium-backed Search window described below
  with the selection as the query.
- `save` still opens the pinned result window with clearly labelled placeholder
  content. A second action updates the same window (new source text, new
  timestamp) without moving it.
- A failed translation shows `重试` in the result footer; it re-runs the same
  selection and goes back to the pending state.

Real providers attach in the main service's `invoke()` / `openResult()`; they
must not reach into module stores directly. A Tasks / Notes action should call a
command (`commands` registry) or the owning tool contract.

## Configuration

`<userData>/general-toolbar.json`:

```jsonc
{
  "schemaVersion": 2,
  "enabled": false,
  "trigger": "auto",            // auto | double-click | hotkey
  "hotkey": "CommandOrControl+Shift+D",
  "inAppEnabled": true,
  "clipboardFallback": false,
  "excludedPrograms": [],
  "appearance": {
    "followTheme": false,       // false = the toolbar's own neutral palette
    "tone": "dark",             // dark | light, only while followTheme is false
    "fontSize": 13              // 11–18 px; the bar and result window scale
  }
}
```

`sanitizeGeneralToolbarConfig` is the only reader: unknown values fall back to
defaults, the program list is trimmed / de-duplicated / capped at 100, the
hotkey is capped at 64 characters. Schema 2 makes `clipboardFallback` opt-in:
existing configs are migrated to `false`. The fallback saves, clears and then
restores the clipboard around simulated Ctrl+Insert / Ctrl+C, so a screenshot
another application writes during that window can be overwritten by the old
clipboard content. Enable it only in apps that need simulated copies and accept
that tradeoff. QA and CI runs set
`DITTO_QA_DISPLAY_INDEX` / `DITTO_DISABLE_GLOBAL_SHORTCUTS`, which suppresses
global shortcut registration exactly like the command table.

## Appearance

The popup is a tool surface that floats over other applications, so it does not
follow the Ditto theme by default — the same decision as the Message Box. The
fixed palette lives in `styles/general-toolbar.css` (`--gt-*` variables, dark
and light tone blocks) and is used for both the bar and the result card.
`appearance.followTheme` switches the same variables to theme tokens
(`surface-raised` / `text-*` / `line` / `surface-hover` / `accent`); the tone
choice is ignored while following.

The bar itself is intentionally compact: text-only Chinese labels (no icons),
3px bar padding, 1px hairline dividers between actions. The label size comes
from `appearance.fontSize` (11–18px, default 13) through the `--gt-font`
variable, and padding / dividers / the result window scale from it, so the bar
grows with the text instead of clipping it: at 11px it is ~208px wide, at 18px
~336px. The window keeps a 10px transparent gutter around the content for the
popup shadow; shadows must stay within that gutter or they get clipped by the
window edge. The same gutter and palette apply to the result window.

The settings slider writes the UI immediately and persists after a short pause;
`PREVIEW` flushes a pending size first.

## Native dependency

`selection-hook` (MIT, prebuilt N-API binaries) provides cross-application
selection capture on Windows / macOS / Linux. Ditto requires it lazily: a
missing binary disables the feature and reports `available: false` instead of
crashing the main process.

- The package is unpacked from the asar (`asarUnpack`) because a `.node` file
  cannot be loaded from inside the archive.
- `npmRebuild: false` in `package.json#build` keeps electron-builder from
  recompiling the prebuilt binary during packaging.
- The hook performs UIA work on its own worker thread; the Electron main thread
  only receives events. A misbehaving accessibility provider can still freeze
  the *target* application (there is a known Chromium `GetSelection()` hang with
  iframes), which is why the feature can be disabled without restarting Ditto.

## Limits

- Elevated (administrator) windows are unreachable from a non-elevated Ditto
  (UIPI): no selection and no synthetic Ctrl+C.
- Programs without an accessibility text provider (games, custom-drawn UIs,
  some Java / Qt / remote-desktop surfaces) fall back to the clipboard or show
  nothing.
- The clipboard fallback is off by default. When enabled it temporarily rewrites
  the clipboard and sends Ctrl+C; in a terminal that can interrupt a running
  process, and a concurrent clipboard write (for example a finished screenshot)
  can be overwritten by the restored old content.
- Linux (Wayland) and macOS need their own accessibility permissions; the popup
  placement there is less precise.
- Multi-monitor mixed DPI is handled by `screenToDipPoint`; a zoomed renderer
  still reports CSS pixels, so in-app anchors stay correct.

## Not in this round

- Real save provider (translate, explain and search are wired; save is still a
  labelled placeholder).
- Per-action visibility, ordering and custom actions in settings.
- Theme-specific material for Sci-Fi / Hangar / Retro-Futurism / Techwear /
  Studio / Echo / Paper (currently token-only).
- Inclusion in the automated screenshot matrix; acceptance uses the settings
  `PREVIEW` button plus a real selection on display `1` (the second monitor).
- Persisting the result window position across app restarts; the position lives
  while the window is open and resets when it is closed.
