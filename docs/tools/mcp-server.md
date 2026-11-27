# MCP server

Ditto can act as a Model Context Protocol **server** so an external AI client
(Claude Desktop, Cursor, etc.) can read the current workspace. In-app AI still
uses the local `ToolProvider` directly; MCP is only the external-access path.

## Transport and endpoint

- Streamable HTTP, stateless (`sessionIdGenerator: undefined`), one SDK
  `Server` + `StreamableHTTPServerTransport` per POST.
- Binds `127.0.0.1` only. Default port `43110`; if it is busy Ditto tries the next
  9 ports and persists the port it actually bound.
- Endpoint: `http://127.0.0.1:<port>/mcp`.
- Authentication: static bearer token generated with 32 random bytes. The token
  is compared with `timingSafeEqual`.
- Only `POST` is accepted. `GET` (the optional server-to-client SSE stream) and
  `DELETE` return `405`; clients that do not need server-initiated messages keep
  working.
- The `Host` header must be loopback; a present `Origin` must be loopback (or
  `null`); request bodies are capped at 1 MB. These are DNS-rebinding guards.

## Configuration

`<userData>/mcp.json`:

```json
{
  "schemaVersion": 1,
  "enabled": false,
  "port": 43110,
  "token": "…",
  "createdAt": "…"
}
```

- Kept outside `settings.json`, the Workspace, `.ditto` archives and the App
  `ditto-config` export because of the token.
- `ROTATE TOKEN` replaces it immediately; the server reads the token per request,
  so no restart is needed.
- Disabled by default. `START SERVER` in AI Console enables and starts it;
  `STOP SERVER` closes the listener.

## Tool surface

MCP exposes only tools whose wireclaw `ToolDefinition.annotations.readOnlyHint` is
`true`. The current list is:

- `notes_open` — notes open in the Ditto window (including the external draft)
- `notes_read` — Markdown content + revision id
- `notes_diff` — line hunks against a revision
- `notes_view_image` — image bytes as an MCP `image` content block
- `web_search` — local browser → DeepSeek provider chain
- `web_fetch` — readable page text / Markdown for a public URL

`notes_replace` is hidden: write tools wait for the in-app confirmation flow
described below. The low-level SDK `Server` is used instead of `McpServer`
because Ditto's tools already carry plain JSON Schema, not Zod schemas.

## Workspace scope

`McpToolHost` builds a workspace-level `DittoAiToolService` (Notes + Web modules)
and rebuilds it when the current workspace id changes. The Notes module runs
with a synthetic `sessionId: 'mcp'` so its diff cache is independent from any
chat session. The edit host is a stub that reports read-only, so even a direct
`notes_replace` call cannot write.

There is no cross-workspace access: MCP clients see the workspace currently open
in Ditto. With no workspace, `tools/list` returns an empty list and tool calls
return an error.

## Client configuration

AI Console → `MCP SERVER` → `COPY CLIENT CONFIG` copies:

```json
{
  "mcpServers": {
    "ditto": {
      "type": "http",
      "url": "http://127.0.0.1:43110/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

Paste it into the client's MCP configuration and restart the client. The token
and endpoint are also individually copyable.

## Permissions / writes

This build is strictly read-only:

- `tools/list` never includes a non-read-only tool.
- `tools/call` re-checks the same filter and returns an error without reaching the
  provider for a hidden tool.
- The MCP server has no renderer approval surface, so writes must not be silently
  allowed.

The next step is an in-app confirmation flow: a write call would create a pending
request, the main window would show the tool + arguments, and the HTTP request
would stay open until the user approves or denies it. Until then, keep
`notes_replace` out of the MCP surface.

## Lifecycle and failures

- Started from `app.whenReady()` when `enabled` is true; stopped on disable and
  on `before-quit`.
- A failed bind leaves `enabled: true`, `running: false` and reports `lastError`
  in AI Console.
- `McpToolHost` disposes the old tool service on workspace change / stop. Tool
  calls that already started finish against the old service.
- The server has no resources, prompts, sampling or server-initiated SSE; those
  are deliberate v1 limits.

## File map

- shared contract: `src/shared/mcp.ts`
- config: `src/main/tools/mcp/config-store.ts`
- workspace tool registry + read-only filter: `src/main/tools/mcp/tool-host.ts`
- HTTP / MCP transport and auth: `src/main/tools/mcp/service.ts`
- IPC: `mcpGetStatus` / `mcpSetEnabled` / `mcpRotateToken`
- surface: AI Console → `MCP SERVER`

## Verification

- `npm run typecheck` and `npm run build`.
- Enable the server, then from the client call `tools/list`; the six read tools
  above must appear and `notes_replace` must not.
- `tools/call` with `notes_read` for a real note path, and `web_search` for a
  query; confirm the JSON envelope and citations.
- Verify an unauthenticated request gets `401`, a non-loopback `Host` / `Origin`
  gets `403`, and a body over 1 MB gets `413`.
- Switch workspaces and confirm subsequent calls read the new workspace; stop
  the server and confirm connections are refused.
