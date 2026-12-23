# AI tools

Ditto exposes its own capabilities to wireclaw through a **local** `ToolProvider`.
In-app sessions do not take a JSON-RPC hop: the model and the tools share the
main process. A separate loopback MCP server now exposes the read-only subset to
external AI clients; the in-app runtime still calls the provider directly. See
[MCP server](mcp-server.md).

## Layer map

- shared scope: `src/shared/ai-tools.ts` (`AiToolScope`, `isAiToolAllowed`)
- module contract: `src/main/tools/ai/tools/module.ts`
- provider: `src/main/tools/ai/tools/provider.ts`
- scoped registry view: `src/main/tools/ai/tools/scope.ts`
- composition root: `src/main/tools/ai/tools/service.ts`
- wireclaw side: `ToolRegistry`, `ToolProvider`, `ToolError`, `ToolDefinition`

## Tool names

Ditto registers one provider with id `ditto`. Each module prefixes its bare tool
name with the module id, and wireclaw prefixes the provider:

```text
module `notes` + tool `read` → bare `notes_read` → model name `ditto__notes_read`
```

Rules:

- module ids: `[a-z0-9][a-z0-9-]{0,23}`
- tool names: `[a-z0-9][a-z0-9_-]{0,47}`
- the bare name must be unique and at most 64 characters
- a tool must have a non-empty description and an object `inputSchema`

## Module contract

```ts
const notesModule: DittoToolModule = {
  id: 'notes',
  description: 'Read and edit the current Notes document.',
  tools: [
    {
      definition: {
        name: 'read',
        description: 'Read a note by workspace-relative path.',
        inputSchema: { type: 'object', properties: { path: { type: 'string' } } }
      },
      handle: async (params, context) => ({
        content: [{ type: 'text', text: '…' }],
        structuredContent: { path: params.path },
        attachments: []
      })
    }
  ]
}
```

The provider validates parameters with wireclaw `validateToolParams` before the
handler runs. Handler failures become `ToolCallResult` errors, not thrown
exceptions:

- unknown tool → `ToolErrorType.NotFound`
- bad parameters → `InvalidParams`
- aborted signal → `AbortError`, handler is not invoked
- thrown handler error → `ProviderError`
- explicit `ToolError` → preserved
- scope denied → `Denied` (from `ScopedToolSource`)

Successful handlers return:

- `content`: text or ordered content parts
- `structuredContent`: optional JSON-safe data
- `attachments`: optional `PendingAttachment[]`; wireclaw `Session` ingests them
  into `.wireclaw/<sessionId>/` and exposes them on the next turn when the model
  accepts that media

## Scope

`ScopedToolSource` wraps a `ToolRegistry` with an `AiToolScope`:

- omitted field → no restriction
- `tools: []` → no tools
- pattern ending in `*` → prefix match
- `providers` filters by the part before `__`
- `deny` always wins

The [DittoAIConfigure](ai-configure.md) stores this scope and the Session runtime
passes `scopedSource(configure.toolScope)` to `Session.run({ tools })`. A missing
configure scope means no restriction, matching the contract below. The chat
panel's `WEB` switch is a separate machine-local preference: when it is off, the
runtime appends `ditto__web_*` to `deny` for that run only, so the saved Configure
and the session envelope stay unchanged.

## Lifecycle

- `DittoAiToolService` owns one provider + one `ToolRegistry`
- domain modules are registered at startup or lazily; `registerModule()` notifies
  the registry so the tool cache is invalidated
- `close()` calls `ToolRegistry.closeAll()`
- timeouts and approval are wireclaw Session / ToolRegistry concerns; a handler
  only responds to `options.signal` and reports progress via `onProgress`

## Current modules

The runtime registers the `notes` and `web` modules:

- `notes_open` — active Markdown note / Canvas / Timeline file + external draft window
- `notes_read` — Markdown text (with comments), parsed JSON Canvas or parsed Timeline document + revision id
- `notes_diff` — line hunks for Markdown, node-grouped hunks + structural changes for Canvas, structural record changes for Timeline
- `notes_read_section` — read a Markdown section by heading, including nested sub-headings
- `notes_replace` — literal Markdown replacement with `maxReplacements`
- `notes_append` — append text to a Markdown note
- `notes_insert_section_end` — insert text at a Markdown section end
- `notes_canvas_add_node` / `update_node` / `remove_node` / `add_edge` /
  `update_edge` / `remove_edge` — node-level JSON Canvas editing, approval-gated
- `notes_canvas_replace_node_text` / `append_node_text` — text / list node text editing, approval-gated
- `notes_timeline_add_milestone` / `add_region` / `add_timepin` — append Timeline records, approval-gated
- `notes_timeline_update_milestone` / `update_region` / `update_timepin` — overwrite Timeline record fields by id, approval-gated
- `notes_timeline_remove_milestone` / `remove_region` / `remove_timepin` — remove Timeline records by id, approval-gated
- `notes_comment_add` — attach a plain-text Markdown comment to a verbatim quote, approval-gated
- `notes_comment_update` — edit a comment body and / or resolved flag, approval-gated
- `notes_comment_remove` — remove a Markdown comment by id, approval-gated
- `notes_view_image` — `files/ref` image as a tool attachment for vision models
- `web_search` — host-side live search through the local browser → DeepSeek chain
- `web_fetch` — readable page text / Markdown for a public URL

See [Notes AI tools](ai-notes-tools.md) for the revision workflow, diff cache
and undo contract, and [Web search](web-search.md) for the provider chain,
settings and URL safety. Search is workspace- and editor-independent, so the MCP
server can register the same `web` module without a Ditto Session.

Still planned: Files management (upload / organize), tasks and the rest of the
App data model. The final tool surface is expected to cover the whole App, not a
Notes-only subset.
