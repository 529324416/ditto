# AI tools

Ditto exposes its own capabilities to wireclaw through a **local** `ToolProvider`.
There is no MCP server in the desktop app: the model runs in the same main
process as the tools, so a JSON-RPC hop and a localhost listener would add
surface without adding capability. A future external client can wrap the same
tool modules in an MCP transport, but that is not part of the runtime path.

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
configure scope means no restriction, matching the contract below.

## Lifecycle

- `DittoAiToolService` owns one provider + one `ToolRegistry`
- domain modules are registered at startup or lazily; `registerModule()` notifies
  the registry so the tool cache is invalidated
- `close()` calls `ToolRegistry.closeAll()`
- timeouts and approval are wireclaw Session / ToolRegistry concerns; a handler
  only responds to `options.signal` and reports progress via `onProgress`

## Current modules

The runtime currently registers the `notes` module:

- `notes_open` — active note + external draft window
- `notes_read` — Markdown content + revision id
- `notes_diff` — line hunks against a stored revision
- `notes_replace` — exact replacement through the editor undo stack
- `notes_view_image` — `files/ref` image as a tool attachment for vision models

See [Notes AI tools](ai-notes-tools.md) for the revision workflow, diff cache
and undo contract.

Still planned: Files management (upload / organize), tasks, search and the rest
of the App data model. The final tool surface is expected to cover the whole App,
not a Notes-only subset.
