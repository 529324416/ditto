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
4. an empty history gets the default system prompt (DittoAIConfigure replaces
   this in Step 8)
5. `AiService.createChatProvider(session.providerId ?? activeProvider)` builds
   the provider; the envelope model (or provider default) is used
6. `AiAttachmentService.getManager(sessionId)` creates the session attachment
   manager
7. a per-session `DittoAiToolService` registers the `notes` tools
8. `new Session(provider, history, { model }, attachmentManager, hostOptions)`

`hostOptions` disables `ask_user` / `view_media` until the chat UI can answer
them; the tool permission is `approval`, so `notes_replace` pauses for approval.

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
- Header: session list trigger on the left; menu placeholder on the right
- Session drawer: a collapsible folder tree, title search, star-only filter,
  open/create session; right-click a session for rename / delete / favorite
- Body: user bubbles, assistant Markdown, collapsed thinking, tool cards,
  approval cards, inline image attachments / attachment chips, error banner,
  empty state. Tool result attachments (including `notes_view_image`) and
  historical message attachments both render through the same attachment IPC.
- Floating message toolbar: resend last user message, scroll to top (stops
  auto-scroll), scroll to bottom (restarts auto-scroll)
- Message actions: copy and insert into the active Markdown note (the insert uses
  the editor bridge and is undoable)
- Input area: auto-growing textarea, Provider / Model selects, cumulative token
  count, send / stop button
- Markdown is rendered with `marked`; raw HTML is escaped and external links are
  allow-listed. Images are rendered as placeholder text for now.

The session drawer is a real folder tree: folders expand/collapse, empty folders
survive through the sidecar index, and sessions inside each folder are ordered by
recent activity. The star button at the top filters to favorited sessions.
Right-clicking a session opens a small context menu with rename, favorite and
delete; delete asks for confirmation and trashes the session file, its last-open
pointer and the machine-local diff cache.

The top-right menu intentionally keeps HISTORY and COMPRESS as disabled
placeholders. Settings and other session-management actions are not implemented
in this step.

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
it. A workspace switch closes all live sessions first, then clears editor
contexts and attachment managers.

## Diff cache

Each live Session creates the `notes` module with its session id, so its diff
cache is `<userData>/ai/cache/diffs/<workspaceId>/<sessionId>.json`. The cache is
tool-local and not part of the Workspace. Deleting a Session from the drawer
removes its cache file along with the Session file.

## Not implemented yet

- menu actions other than the disabled HISTORY / COMPRESS placeholders
- archive / history / compaction behavior
- attachment playback for video / audio (only images and filename chips now)
- `ditto-attachment://` protocol; images use a base64 IPC read capped at 20 MB
- a preflight warning when a text-only model calls `notes_view_image`; the
  selector labels models `VISION` / `TEXT`, but the tool still returns a media
  placeholder for text-only models
- DittoAIConfigure profiles and system-prompt management (Step 8)
- multiple simultaneous runs inside one session
- real Electron acceptance (theme matrix, provider streaming, approval pause,
  abort, side-by-side Notes + chat editing)
