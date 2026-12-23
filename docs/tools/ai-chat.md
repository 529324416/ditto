# AI chat runtime

The chat runtime turns one stored Session into a live wireclaw `Session`: it
restores `SessionHistory`, binds a provider from AI Console config, attaches the
session-scoped `AttachmentFileManager`, registers the Ditto tools and forwards
events to the host window. The floating chat panel consumes this layer.

## Layers

- runtime: `src/main/tools/ai/runtime/session-runtime.ts`
- per-session manager / IPC service: `src/main/tools/ai/runtime/service.ts`
- default prompt: `src/main/tools/ai/runtime/prompt.ts`
- shared events / bridge: `src/shared/ai-chat.ts`
- bridge: `window.ditto.aiChat`
- provider factory: `AiService.createChatProvider()`

## Opening a session

1. the renderer picks an `ai/sessions/.../<sessionId>.json` path
2. `AiSessionRuntimeService.open(path, webContents)` reads the envelope
3. `SessionSerializer.deserialize` restores the wireclaw history
4. the applied [DittoAIConfigure](ai-configure.md) is resolved from the envelope
   snapshot, else the envelope `configureId`, else the default configure; an
   empty history gets its system prompt (or the Ditto default prompt when empty)
5. `AiService.createChatProvider(configure.providerId ?? activeProvider)` builds
   the provider; the envelope model, configure model or provider default is used
6. `AiAttachmentService.getManager(sessionId)` creates the session attachment
   manager
7. a per-session `DittoAiToolService` registers the `notes` tools
8. `new Session(provider, history, { model, think?, thinkingLv? }, attachmentManager, hostOptions)`

`hostOptions` disables `ask_user` / `view_media` until the chat UI can answer
them; the run permission and tool scope come from the configure, so
`notes_replace` and the Canvas edit tools pause for approval at the default
`approval` level.

## Run lifecycle

- one live `AiSessionRuntime` per stored session can have several renderer
  subscribers (the floating panel and the Notes sidebar are the current hosts).
  Both receive every event; only one is the run **controller**.
- `send(sessionId, text, options?)` calls `Session.run(text, { tools, permission: 'approval', maxSteps: 16, toolConcurrency: 1, enableUserInput: false })`;
  the caller becomes the controller for that run. `options.webSearch: false` adds
  a `ditto__web_*` deny pattern to the active Configure scope for this run only,
  so `web_search` / `web_fetch` are neither listed nor callable.
- a `user` event is broadcast before the first token so every mirror shows the
  new turn immediately; the sender no longer pushes an optimistic message.
- events are forwarded as `AiChatEvent` through `ditto:ai:chat-event` to every
  subscriber.
- `abort` calls `Session.cancel()`; only the controller may abort, and an
  aborted run does not commit the pending user turn.
- `approve` / `respondUserInput` resume a paused run; only the controller may
  answer. A successful approval broadcasts `approval-resolved`.
- `setModel(provider, model)`, `setThinking` and `applyConfigure` are only
  allowed while idle; their new `AiChatSessionInfo` is broadcast to all hosts.
- opening another session while idle moves every current subscriber to the new
  runtime and sends `session-replaced` snapshots to the windows that were not
  driving the switch.
- attaching to a live session returns `AiChatSnapshot` (committed history +
  current run messages + streaming buffers + current-run tool calls + pending
  approval + controller flag), so a mirror opened mid-run starts from the
  current point.
- `close` detaches the caller. The last subscriber detaching persists and closes
  the runtime; a destroyed controller promotes another subscriber.

Successful runs commit messages inside wireclaw. Ditto then serializes
`SessionHistory` back into the Session envelope, updates `providerId` / `model` /
`usage` / `updatedAt`, and saves with the previous mtime. A conflict is reported
instead of silently overwriting.

A session that still has the default `New session` title is named
automatically once a run completes: the controller asks
`aiChat.generateTitle(sessionId)`, main runs one stateless completion through the
session's own provider / model with the first user message and the latest
assistant reply (truncated), sanitizes the answer to a single 60-character line,
and renames the envelope. Failures are silent and leave the default title.
Mirrors never ask, the title event is broadcast to every host, and the naming is
skipped when the session was renamed or deleted while the model answered.

## Event mapping

| wireclaw event | Ditto event |
| --- | --- |
| `assistant_token` | `token` (`thinking` flag) |
| `assistant_thinking_over` | `thinking-over` |
| `tool_call_start` / `tool_call_end` | `tool-start` / `tool-end` |
| `tool_approval_required` | `approval-required` |
| `tool_input_required` | `user-input-required` |
| `assistant_attachment` | `attachment` (streaming assistant media) |
| `tool_attachment` | `attachment` with `callId` / `toolName`; appended to that tool card, never the trailing assistant message |
| `assistant_complete_turn` / `assistant_complete` | `usage` |
| `state_change` | `state` |
| `error` | `error` |
| run completion | `complete` (`success` / `error` / `aborted`) |
| auto session title applied | `title` |
| host send accepted | `user` (`id` / `content`) |
| controller change | `control` (`controller` per subscriber) |
| approval accepted | `approval-resolved` |
| active session deleted | `session-closed` |
| model / thinking / configure applied | `session-updated` (`info`) |
| stable session switch | `session-replaced` (`snapshot` per subscriber) |

`usage` in the Session envelope and the `complete` event is the cumulative
`SessionHistory.usage` (`promptTokens`, `completionTokens`, `totalTokens`).

## Multiple hosts

The floating panel and the [Notes sidebar](../modules/notes/sidebar.md) can show
the same Session at the same time:

- both mount `AiChatPanel`; the panel uses `PanelShell`, the sidebar passes
  `embedded` and uses `AiChatShell` inside the Notes frame.
- opening the second host attaches it to the live runtime and returns a snapshot;
  it does not close or migrate the first host. If no runtime exists yet, the
  last-opened session is loaded.
- the sender of the current run is the controller. The mirror has a
  `MIRROR · CONTROLLED BY ANOTHER WINDOW` banner and its composer, stop,
  approval, model, configure and session controls are disabled. After the run
  completes the controller is released and both hosts may send again.
- the panel titlebar has `OPEN IN NOTES SIDEBAR`; the sidebar has
  `OPEN IN FLOATING PANEL`. Both actions only show / focus the other host and
  attach it as a mirror; they never create a second panel window or a new chat.
- `Ctrl/Cmd+Alt+A` keeps toggling the single `ai-chat` panel. When the sidebar is
  already open, showing the panel attaches it as the mirror; the shortcut still
  toggles the panel's visibility and never creates a new instance.
- closing / hiding one host leaves the other running; closing the Notes sidebar
  does not abort a run because the main-window store stays subscribed. The
  runtime is persisted and closed when the final subscriber window is destroyed,
  the session is deleted, or the session is explicitly closed.

## Chat surface

The floating `ai-chat` panel is one of two hosts; the other is the
[Notes sidebar](../modules/notes/sidebar.md).

- command: `ai.chat.toggle`, default `Ctrl/Cmd+Alt+A`; also in the command palette.
  If the Notes sidebar is already open this shows / focuses the single panel as a
  mirror; it never creates a second panel window.
- preferred size 620×820, `PanelShell` Header / Body / Input layout
- Header: session list trigger on the left; a **new session** button, `OPEN IN
  NOTES SIDEBAR`, the session menu (HISTORY / COMPRESS placeholders and
  SETTINGS) and the close action on the right. The window is locked topmost, so
  the pin action is not rendered. The new-session
  button creates and opens a session without going through the drawer. The
  sidebar action attaches / shows the Notes host without closing this panel.
- Session drawer: a collapsible folder tree, title search, star-only filter,
  open/create session, and a `CONFIGURE` row that applies another saved
  configure to the running session; right-click a session for rename / delete /
  favorite
- Body: user bubbles, assistant Markdown, thinking, tool cards,
  approval cards, inline image attachments / attachment chips, error banner,
  empty state. A tool card header shows the tool name, a compact preview of its
  first arguments (path / query / url and so on; long values and extra
  arguments are truncated) and its status; expanding it shows the full JSON
  parameters. Tool result attachments (including `notes_view_image`) and
  historical message attachments both render through the same attachment IPC.
- Thinking: the first thinking token opens the panel; while it streams, the
  220px scroll area follows the newest text, pausing when the reader scrolls up
  and resuming at the bottom. `thinking-over` collapses the panel; historical
  thinking stays collapsed until opened. The body uses the assistant font / size
  with the muted colour, while the `THINKING` summary stays in the meta
  mono treatment.
- Floating message toolbar: resend last user message, scroll to top (stops
  auto-scroll), scroll to bottom (restarts auto-scroll). The toolbar is
  translucent with a backdrop blur so it does not hide the message underneath.
- Message actions: copy and insert into the active Markdown note (the insert uses
  the editor bridge and is undoable)
- Input area: auto-growing textarea, Provider / Model popovers, a `THINKING`
  popover for models that declare thinking support, a `WEB` ON / OFF switch for
  the web tools, cumulative token count, send / stop button. The popovers reuse
  the session context-menu material (`.ai-chat__context`) instead of native
  `<select>` chrome, stay disabled while a switch is in flight, close on an
  outside click, window blur or Escape, and the composer deliberately has no
  focus ring. The `WEB` switch shares `webSearchEnabled` with the
  [preferences dialog](ai-chat-settings.md) and applies to the next message.
- Provider / model / thinking changes rewrite the session and the default
  configure, so a new session starts from the last selection.
- Message font / size and the translucent acrylic panel background come from the
  [preferences dialog](ai-chat-settings.md); the chat panel repaints from the
  cross-window storage event and the CSS variables on `.ai-chat__messages`, while
  `--ai-chat-panel-alpha` only affects the panel background layers.
- Markdown is rendered with `marked`; raw HTML is escaped and external links are
  allow-listed. Images are rendered as placeholder text for now.
- Math is rendered with KaTeX: inline `$...$` / `\(...\)` and display
  `$$...$$` / `\[...\]` become real formulas. The scanner skips fenced blocks
  and inline code spans, leaves escaped dollars and `$5 ... $10`-style currency
  alone, and only renders after a closing delimiter appears (so streaming
  answers do not flash broken formulas).

The session drawer is a real folder tree: folders expand/collapse, empty folders
survive through the sidecar index, and sessions inside each folder are ordered by
recent activity. The star button at the top filters to favorited sessions.
Right-clicking a session opens a small context menu with rename, favorite and
delete; delete asks for confirmation and trashes the session file, its last-open
pointer and the machine-local diff cache.

The top-right menu keeps HISTORY and COMPRESS as disabled placeholders.
`SETTINGS` opens the separate [AI chat preferences](ai-chat-settings.md)
panel; session-management actions are still not implemented there.

## Bridge

`window.ditto.aiChat`:

- `open(path) -> AiChatSnapshot` (attaches the calling window; returns live state)
- `send(sessionId, text, options?)`
- `abort(sessionId)`
- `approve(sessionId, 'approve' | 'deny')`
- `respondUserInput(sessionId, result)`
- `setModel(sessionId, providerId, model)`
- `setThinking(sessionId, thinking, level)`
- `applyConfigure(sessionId, configureId)`
- `generateTitle(sessionId) -> string` (auto-names a default-titled session from
  its first completed round; `''` when not eligible)
- `close(sessionId, options?)` (detaches this window; `{ force: true }` closes and
  broadcasts `session-closed` for a deleted session; the last window otherwise
  closes the runtime)
- `onEvent(callback)` (event includes `sessionId`)

The main process enforces the controller rules; the renderer only reflects them.
Every transition that changes the current workspace — `workspace.switch`,
opening another folder, importing a workspace and a folder-cloud pull — first
closes all live sessions, clears editor contexts, cancels pending edit requests,
releases attachment managers and hides the external panels.

## Diff cache

Each live Session creates the `notes` module with its session id, so its diff
cache is `<userData>/ai/cache/diffs/<workspaceId>/<sessionId>.json`. The cache is
tool-local and not part of the Workspace. Deleting a Session from the drawer
removes its cache file along with the Session file.

## QA gate

`scripts/qa/ai-chat-smoke.mjs` (`npm run qa:ai`) is the real-machine acceptance
gate for this surface. `scripts/qa/ai-fixture.mjs` writes a disposable profile
with two workspaces and a note that references a real `files/ref` PNG, and copies
the provider config from `.ditto-data/ai/config.json` into the git-ignored `.qa/`
tree. The script launches the built app on `DITTO_QA_DISPLAY_INDEX=1` and drives
the panel over CDP:

1. open through the `ai.chat.toggle` main command
2. session tree: create, rename, favorite, title search, move into a folder
3. streaming round-trip, envelope persistence and history restore after a reload
4. `notes_read` + `notes_replace` with the approval pause, applied to the note
   that is open in the Notes editor
5. `notes_view_image` tool attachment rendered in the tool card, also after a
   panel reload
6. provider / model switch persisted to the envelope, plus outside-click and
   Escape dismissal of the popover
7. workspace switch closes live sessions; the session file survives and is listed
   again after switching back
8. folder cloud: link and push (the snapshot contains the AI session), then pull:
   the pull closes the live session and keeps the session file
9. `.ditto` export through the real main-process archive writer
10. import into an empty folder: the live session is released, and the imported
    workspace still contains the AI session and the edited note; opening another
    workspace folder releases the session as well

Screenshots land in `devlog/screenshots/ai-chat-*.png`; renderer errors fail the
run. The gate uses the QA-only `DITTO_QA_*` hooks documented in the
[QA harness](../desktop/qa-harness.md) to bypass native save / open dialogs and
the recycle bin (a sandboxed launcher cannot call `shell.trashItem`); unset hooks
leave the shipped dialogs and OS trash in place. It pins a test provider
(DeepSeek, then Qwen, then MiniMax when a key exists, otherwise Ollama) so a
flaky model does not fail the gate; `DITTO_QA_AI_PROVIDER` overrides the choice.

Known provider gap: Qwen tool-call arguments occasionally fail to parse inside
wireclaw (`Invalid Qwen tool arguments at index 0`), which aborts the run before
the tool executes. The gate therefore pins DeepSeek; a manual Qwen run is still
needed to re-check that provider. The full workaround list lives in
[wireclaw gaps](wireclaw-gaps.md).

`scripts/qa/ai-panel-themes.mjs` (`npm run qa:ai:themes`) captures the panel
composer and the Provider popover in Business dark / light, Sci-Fi dark / light,
Hangar, Retro-Futurism, Techwear and Studio dark / light without provider calls,
so a material change to the panel does not need a full conversation run.

The Notes sidebar / dual-host mirror currently has mount, same-session and
running-mirror smoke checks (Notes sidebar + embedded `AiChatPanel` +
`panels.show('ai-chat')` on 1440×920 and 1120×720) but no committed theme or
conversation gate. A full `qa:ai` mirror run and a `qa:notes` sidebar surface are
follow-ups; the notes-only theme gate does not yet render this surface.

`scripts/qa/ai-configure-smoke.mjs` (`npm run qa:ai:configure`) covers
[DittoAIConfigure](ai-configure.md): seeded default, remembered provider / model,
thinking visibility and persistence, drawer apply, CRUD and the new-session
inheritance. `scripts/qa/ai-configure-themes.mjs` (`npm run qa:ai:configure:themes`)
captures the console section and the drawer row in every theme.

## Not implemented yet

- HISTORY / COMPRESS behavior; only the appearance SETTINGS panel is implemented
- archive / history / compaction behavior
- attachment playback for video / audio (only images and filename chips now)
- `ditto-attachment://` protocol; images use a base64 IPC read capped at 20 MB
- a preflight warning when a text-only model calls `notes_view_image`: the
  selector labels models `VISION` / `TEXT`, the tool still returns a media
  placeholder for text-only models, and the gate verifies the attachment
  plumbing rather than the answer
- multiple simultaneous runs inside one session
- multiple AI panel windows / dynamic panel ids (the single `ai-chat` panel is the
  only floating host)
- full dual-host conversation / theme acceptance; the Notes sidebar and mirror
  are currently covered by a mount smoke only
