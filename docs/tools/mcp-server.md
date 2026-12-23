# MCP server

Ditto can act as a Model Context Protocol **server** so an external AI client
(Claude Desktop, Cursor, etc.) can read the current workspace. In-app AI still
uses the local `ToolProvider` directly; MCP is only the external-access path.

## Transport and endpoint

- Streamable HTTP, stateless (`sessionIdGenerator: undefined`), one SDK
  `Server` + `StreamableHTTPServerTransport` per POST.
- Served as the `/mcp` route on the [LocalServer](local-server.md). The listener
  binds `127.0.0.1`, defaults to port `43110` and falls back through the next 9
  ports; the bound port is shared with every other route.
- Endpoint: `http://127.0.0.1:<port>/mcp`.
- Authentication: static bearer token generated with 32 random bytes. The token
  is compared with `timingSafeEqual`.
- Only `POST` is accepted. `GET` (the optional server-to-client SSE stream) and
  `DELETE` return `405`; clients that do not need server-initiated messages keep
  working.
- The `Host` header must be loopback; a present `Origin` must be loopback (or
  `null`); request bodies are capped at 1 MB. These are DNS-rebinding guards.

## Configuration

The listener and token live in `<userData>/local-server.json`; the MCP route
enabled flag is `routes.mcp.enabled` in the same file. See
[LocalServer](local-server.md) for the full schema and `mcp.json` migration.

- The token is shared by every LocalServer route and kept outside `settings.json`,
  the Workspace, `.ditto` archives and the App `ditto-config` export.
- `ROTATE TOKEN` replaces it immediately; every route reads the token per
  request, so no restart is needed.
- The listener is enabled by default. The MCP route is disabled by default;
  `ENABLE ROUTE` in AI Console turns it on, `DISABLE ROUTE` turns it off.
- The Local Server page owns start / stop, port and token; the AI Console card
  only owns the MCP route toggle.

## Tool surface

MCP exposes only tools whose wireclaw `ToolDefinition.annotations.readOnlyHint` is
`true`. The current list is:

- `notes_open` — notes / Canvas / Timeline files open in the Ditto window (including the external draft)
- `notes_read` — Markdown text (with comments), parsed JSON Canvas or parsed Timeline document + revision id
- `notes_diff` — line hunks (Markdown), node-grouped hunks + structural changes (Canvas), or structural record changes (Timeline)
- `notes_read_section` — read a Markdown section by heading, including nested sub-headings
- `notes_view_image` — image bytes as an MCP `image` content block
- `web_search` — local browser → DeepSeek provider chain
- `web_fetch` — readable page text / Markdown for a public URL

`notes_replace`, `notes_append`, `notes_insert_section_end`, the
`notes_canvas_*` edit tools, the `notes_timeline_add_*` / `update_*` / `remove_*`
tools and the `notes_comment_add` / `update` / `remove` tools are hidden: write tools wait for the in-app
confirmation flow described below. The low-level SDK
`Server` is used instead of `McpServer`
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
would stay open until the user approves or denies it. Until then, keep the
  Markdown write tools, the `notes_canvas_*` edit tools and the
  `notes_timeline_add_*` / `update_*` / `remove_*` tools out of the MCP surface.

## Lifecycle and failures

- The LocalServer starts from `app.whenReady()` when `enabled` is true; the MCP
  route is reachable only while `routes.mcp.enabled` is true.
- A failed bind leaves the listener stopped, reports `lastError` on the Local
  Server page and in AI Console, and keeps the route toggle unchanged.
- `McpToolHost` disposes the old tool service on workspace change / listener
  stop. Tool calls that already started finish against the old service.
- The MCP route has no resources, prompts, sampling or server-initiated SSE;
  those are deliberate v1 limits.

## File map

- shared route status: `src/shared/mcp.ts`
- listener, auth, port, token, route toggles: `src/main/tools/local-server/service.ts`
- MCP route: `src/main/tools/local-server/routes/mcp.ts`
- workspace tool registry + read-only filter: `src/main/tools/mcp/tool-host.ts`
- IPC: `mcpGetStatus` / `mcpSetEnabled` / `mcpRotateToken` wrappers over the
  LocalServer route controls
- surfaces: AI Console → `MCP SERVER`, plus `#/tools/local-server`

## Verification

- `npm run typecheck` and `npm run build`.
- Confirm the LocalServer is running on `#/tools/local-server`, enable the MCP
  route, then from the client call `tools/list`; the seven read tools above must
  appear and `notes_replace` must not.
- `tools/call` with `notes_read` for a real note path, and `web_search` for a
  query; confirm the JSON envelope and citations.
- Verify an unauthenticated request gets `401`, a non-loopback `Host` / `Origin`
  gets `403`, and a body over 1 MB gets `413`.
- Switch workspaces and confirm subsequent calls read the new workspace; stop
  the server and confirm connections are refused.
