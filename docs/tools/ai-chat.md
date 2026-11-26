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
`notes_replace` pauses for approval at the default `approval` level.

## Run lifecycle

- `send(sessionId, text)` calls `Session.run(text, { tools, permission: 'approval', maxSteps: 16, toolConcurrency: 1, enableUserInput: false })`
- events are forwarded as `AiChatEvent` through `ditto:ai:chat-event`
- `abort` calls `Session.cancel()`; an aborted run does not commit the pending
  user turn
- `approve` resumes a paused tool call with `approve` / `deny`
- `respondUserInput` is wired for future host tools
- `setModel(provider, model)` is only allowed while idle; it calls
  `Session.setProvider` + `Session.switchModel`
- `close` cancels, persists, releases the attachment manager and closes the
  per-session tool registry

Successful runs commit messages inside wireclaw. Ditto then serializes
`SessionHistory` back into the Session envelope, updates `providerId` / `model` /
`usage` / `updatedAt`, and saves with the previous mtime. A conflict is reported
instead of silently overwriting.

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

`usage` in the Session envelope and the `complete` event is the cumulative
`SessionHistory.usage` (`promptTokens`, `completionTokens`, `totalTokens`).

## Chat surface

The first chat surface is the floating `ai-chat` panel:

- command: `ai.chat.toggle`, default `Ctrl/Cmd+Alt+A`; also in the command palette
- preferred size 620×820, `PanelShell` Header / Body / Input layout
- Header: session list trigger on the left; menu with HISTORY / COMPRESS placeholders and a working SETTINGS entry on the right
- Session drawer: a collapsible folder tree, title search, star-only filter,
  open/create session, and a `CONFIGURE` row that applies another saved
  configure to the running session; right-click a session for rename / delete /
  favorite
- Body: user bubbles, assistant Markdown, collapsed thinking, tool cards,
  approval cards, inline image attachments / attachment chips, error banner,
  empty state. Tool result attachments (including `notes_view_image`) and
  historical message attachments both render through the same attachment IPC.
- Floating message toolbar: resend last user message, scroll to top (stops
  auto-scroll), scroll to bottom (restarts auto-scroll). The toolbar is
  translucent with a backdrop blur so it does not hide the message underneath.
- Message actions: copy and insert into the active Markdown note (the insert uses
  the editor bridge and is undoable)
- Input area: auto-growing textarea, Provider / Model popovers, a `THINKING`
  popover for models that declare thinking support, cumulative token count,
  send / stop button. The popovers reuse the session context-menu material
  (`.ai-chat__context`) instead of native `<select>` chrome, stay disabled while
  a switch is in flight, close on an outside click, window blur or Escape, and
  the composer deliberately has no focus ring.
- Provider / model / thinking changes rewrite the session and the default
  configure, so a new session starts from the last selection.
- Message font / size and the translucent acrylic panel background come from the
  [appearance settings](ai-chat-settings.md); the chat panel repaints from the
  cross-window storage event and the CSS variables on `.ai-chat__messages`, while
  `--ai-chat-panel-alpha` only affects the panel background layers.
- Markdown is rendered with `marked`; raw HTML is escaped and external links are
  allow-listed. Images are rendered as placeholder text for now.

The session drawer is a real folder tree: folders expand/collapse, empty folders
survive through the sidecar index, and sessions inside each folder are ordered by
recent activity. The star button at the top filters to favorited sessions.
Right-clicking a session opens a small context menu with rename, favorite and
delete; delete asks for confirmation and trashes the session file, its last-open
pointer and the machine-local diff cache.

The top-right menu keeps HISTORY and COMPRESS as disabled placeholders.
`SETTINGS` opens the separate [AI chat appearance settings](ai-chat-settings.md)
panel; session-management actions are still not implemented there.

## Bridge

`window.ditto.aiChat`:

- `open(path) -> AiChatSessionInfo`
- `send(sessionId, text)`
- `abort(sessionId)`
- `approve(sessionId, 'approve' | 'deny')`
- `respondUserInput(sessionId, result)`
- `setModel(sessionId, providerId, model)`
- `close(sessionId)`
- `onEvent(callback)` (event includes `sessionId`)

A Session is owned by the window that opened it; another window cannot send into
it. Every transition that changes the current workspace — `workspace.switch`,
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
- side-by-side Notes + chat editing acceptance beyond the single-note gate
