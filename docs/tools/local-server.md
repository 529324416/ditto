# LocalServer

Ditto hosts one loopback HTTP listener for external tools. MCP is the first
route; the `/api/v1/*` surface is where future local tools (MessageBox, script
context, translation jobs) will be added. The listener, bearer token and route
toggles are machine-level state, never Workspace data.

## Shape

```text
http://127.0.0.1:43110
  POST /mcp                  MCP Streamable HTTP (read-only tools)
  GET  /api/v1/health        version, bound port, route status
  GET  /api/v1/capabilities  route list and methods
```

- Binds `127.0.0.1` only.
- One bearer token is shared by every route. The token is compared with
  `timingSafeEqual` and can be rotated without restarting.
- `Host` must be loopback; a present `Origin` must be loopback or `null`.
- Request bodies are capped at 1 MB; the server uses a 120 s request timeout.
- No CORS headers are sent. Browser pages cannot call it without a deliberate
  future allow-list.
- `405` for unsupported methods on `/mcp`; `404` for unknown paths or disabled
  routes; `401` without a valid bearer token.

## Configuration

`<userData>/local-server.json`:

```json
{
  "schemaVersion": 1,
  "enabled": true,
  "port": 43110,
  "token": "…",
  "createdAt": "…",
  "routes": {
    "mcp": { "enabled": false },
    "message-box": { "enabled": true },
    "cli": { "enabled": true }
  }
}
```

- Enabled by default. Disabling it closes the listener; enabling it binds again.
- Default port `43110`; if busy, Ditto tries the next 9 ports and persists the
  port it actually bound. The UI always shows the live endpoint.
- `routes` is the per-route toggle. A route cannot be reached while disabled,
  even with a valid token.
- The token, port and route state stay in `<userData>`; they are not included in
  the Workspace, `.ditto` archives or the App `ditto-config` export.

## Migration from the MCP-only build

The first launch after this change imports the old `<userData>/mcp.json`:

- `port` and `token` are preserved.
- The MCP route enabled state becomes `routes.mcp.enabled`.
- The `message-box` route is added enabled for existing configurations.
- The LocalServer itself starts enabled.
- The old file is renamed to `mcp.json.v1.bak`; the new source of truth is
  `local-server.json`.

Client configs keep working because the endpoint is still
`http://127.0.0.1:<port>/mcp` with the same bearer token.

## Routes

A route implements `LocalServerRoute` (`src/main/tools/local-server/types.ts`):
id, label, description, path, methods, `matches`, `handle` and optional
`getTools` / `getLastError` / `dispose`. The LocalServer owns auth, host / origin
guards, body parsing and error envelopes; routes only handle their own surface.

Current routes:

| Route | Transport | Notes |
| --- | --- | --- |
| `mcp` | `POST /mcp` | Streamable HTTP, stateless, read-only tool filter in `McpToolHost` |
| `message-box` | `POST / GET / DELETE /api/v1/message-box` | Multi-window popup API; see [Message Box](message-box.md) |
| `cli` | `POST /api/v1/cli` | ditto CLI Tasks and Notes tools; Tasks writes and open Notes reads / writes go through the renderer; see [ditto CLI](ditto-cli.md) |

`GET /api/v1/health` and `GET /api/v1/capabilities` are built into the
LocalServer and require the bearer token like every other request.

The `message-box` and `cli` routes are enabled by default; the MCP route is
disabled by default. Existing `local-server.json` files without a `cli` entry
receive it enabled. A route cannot be reached while disabled, even with a valid
token.

## UI

`#/tools/local-server` is the listener control surface:

- running / stopped, live port, endpoint and bearer token (show / copy / rotate)
- start / stop, preferred port, startup state
- route list with enable / disable and per-route error
- the last 50 requests (method, path, status, duration, route); bodies are never
  logged and the list is in-memory only

AI Console → `MCP SERVER` is now a route card: it shows the `/mcp` endpoint,
client config and read tools, and enables / disables the MCP route. The
listener itself is started and stopped from the Local Server page.

## Scripts

While the listener is running, Ditto Scripts adds three variables to an approved
script process:

- `DITTO_LOCAL_SERVER_URL` — base endpoint, e.g. `http://127.0.0.1:43110`
- `DITTO_LOCAL_SERVER_TOKEN` — the same machine-level bearer token
- `DITTO_MESSAGE_BOX_URL` — `…/api/v1/message-box`

The script can therefore call the MessageBox API without reading `<userData>`.
If the listener is stopped, the three variables are omitted and the script must
fail visibly; there is no silent fallback. The token is visible to the script
process; approved scripts are trusted code. Per-script scopes are a later
hardening step.

## Rate limit and headers

- The listener keeps a global token bucket: 30-request burst, refilled at 2/s
  (about 120 requests per minute). Excess requests get `429` with
  `Retry-After: 1` and are recorded in the request log.
- The bucket is per listener, not per route or per client. A script that sends
  more than 30 requests in a burst should back off; normal MessageBox / MCP
  traffic is far below the limit.
- JSON and text responses set `Cache-Control: no-store` and
  `X-Content-Type-Options: nosniff`; `401` also sets `WWW-Authenticate: Bearer`.
- Starting the listener resets the bucket. This is a local misbehaviour guard,
  not a defence against a malicious local process.

## File map

- shared contract: `src/shared/local-server.ts`
- config store + `mcp.json` migration: `src/main/tools/local-server/config-store.ts`
- listener, auth, guards and route dispatch: `src/main/tools/local-server/service.ts`
- route interface: `src/main/tools/local-server/types.ts`
- MCP route: `src/main/tools/local-server/routes/mcp.ts`
- MCP tool host (unchanged): `src/main/tools/mcp/tool-host.ts`
- CLI route: `src/main/tools/local-server/routes/cli.ts`
- CLI service / Tasks bridge: `src/main/tools/cli/service.ts`,
  `src/main/tools/cli/tasks-broker.ts`, `src/main/tools/cli/notes-broker.ts`,
  `src/main/tools/cli/notes-service.ts`
- CLI script: `cli/ditto.mjs`
- IPC: `localServerGetStatus` / `localServerSetEnabled` /
  `localServerRotateToken` / `localServerSetPort` /
  `localServerSetRouteEnabled` / `localServerClearLog`, plus the existing
  `mcpGetStatus` / `mcpSetEnabled` / `mcpRotateToken` route wrappers
- surface: `src/renderer/src/views/LocalServerView.vue`

## Verification

- `npm run typecheck` and `npm run build`.
- Open `#/tools/local-server`: listener is running, endpoint / port / token
  render, route card shows MCP disabled by default.
- `GET /api/v1/health` with the token returns `200`; without it returns `401`;
  a non-loopback `Host` / `Origin` returns `403`.
- Enable the MCP route, then call `initialize` and `tools/list` on `/mcp`; the
  seven read-only tools must appear and `notes_replace` / `notes_canvas_*` edit
  tools must not.
- Send more than 30 requests in a burst: later requests return `429` with
  `Retry-After: 1`; a `200` carries `X-Content-Type-Options: nosniff`.
- Restart with an old `mcp.json`: the port / token are preserved, the MCP route
  state is imported, and `mcp.json.v1.bak` exists.

## Limits

- One token means a client that can call MCP can also call every other route
  once it exists. Per-route tokens / scopes are a later hardening step.
- The rate limit is global (30 burst / 2 per second); it does not distinguish
  routes or clients.
- The token is readable by any process that can read `<userData>`; loopback +
  bearer is an accidental-access / browser boundary, not a defence against
  malicious local software.
- The request log is a 50-entry in-memory ring; nothing is persisted.
