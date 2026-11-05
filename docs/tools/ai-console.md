# AI Console

The AI Console is the tool-layer surface for model providers. It exposes one stateless chat contract that both the console page and Workers consume, and it keeps every provider request inside the main process.

## Layer map

- contracts: `src/shared/ai.ts` (`AiConfig`, `AiMessage`, `AiChatOptions`, `AiChatResult`, `AiStreamEvent`, sanitizers, URL / endpoint helpers, model-list parsers)
- pure stream parsers: `src/shared/ai-stream.ts` (OpenAI SSE and Ollama NDJSON)
- main config store: `src/main/tools/ai/config-store.ts` → `<userData>/ai/config.json`
- main adapters: `src/main/tools/ai/adapters.ts`; provider selection / timeout / abort registry: `src/main/tools/ai/service.ts`
- IPC bridge: `window.ditto.ai` (`ditto:ai:*`); stream events use `ditto:ai:stream-event`
- renderer client: `src/renderer/src/tools/ai.ts`
- tool page: `src/renderer/src/views/AiToolView.vue` at `#/tools/ai`, also reachable from the command palette (`Ctrl K` → `AI Console`)

The flow is deliberately one-way:

```text
Future consumer (Hot / TODO reminder / chat)
        ↓ window.ditto.ai.chat({ requestId, messages, options })
main AiService → provider config → adapter (Ollama native / OpenAI-compatible)
        ↓ stream events keyed by requestId
renderer tool page today; future feature surfaces
```

## Providers and adapters

- this is a stateless provider layer, not a session: callers pass `AiMessage[]` and receive one `AiChatResult`. Conversation persistence, context compression and tool-call loops are deliberately out of scope
- three providers share two adapters:
  - `ollama`: native `GET /api/tags` and `POST /api/chat` (NDJSON stream)
  - `openai`: `GET /v1/models` and `POST /v1/chat/completions` (SSE stream); used by DeepSeek and Custom Relay
- a configured base URL may be a service root or a pasted endpoint; normalisation strips `/api/tags`, `/api`, `/v1/models` and `/chat/completions`. A bare host gets `/v1` before the OpenAI path; any other non-empty base path (for example `/v1` or `/api/openai`) is used as-is
- Ollama model listing is capability-aware: embedding and non-chat models remain visible but are disabled, so a model that cannot complete is never sent to `/api/chat`

## Configuration

- `AiConfig` contains `activeProvider` plus one `{ baseUrl, apiKey, model }` per known provider; unknown provider ids are ignored rather than persisted
- config is application-global, never workspace data, and therefore never travels in a `.ditto` workspace or module export
- API keys are stored as plain text by explicit product decision; the file lives under userData
- all provider network traffic happens in the main process. The renderer cannot fetch a provider directly, which also avoids CORS for a local Ollama server

## Request lifecycle

- chat always streams internally: the main process parses the wire format, forwards `thinking` / `token` events keyed by `requestId`, and returns the final result through the invoke response. `usage` and `finishReason` are included when the provider supplies them
- abort is a `requestId → AbortController` registry; an aborted request resolves as an `aborted` error that UI code can ignore
- provider requests pass through `AiRequestQueue`: a per-adapter FIFO (Ollama 1 concurrent, OpenAI-compatible 2). Worker and AI Console calls share capacity; an aborted queued request is removed immediately
- `AiChatRequest.consumerId` is optional; Worker calls provide their Worker id. A usage guard installed by the main process reserves a daily AI call against the Worker config and returns a `quota` error when the limit is reached. Console test calls have no consumer id and are not counted
- `AiService` caches a per-provider health snapshot (`ok`, `checkedAt`, `latency`, error) from the last model listing / test / chat and exposes it through `ai:status`; AI Console and [WorkerHub](../workers/worker-hub.md) read this cache instead of polling providers
- timeouts: 15 s for model listing, 5 min for chat. Network, HTTP, parse, config and missing-model failures are normalised into `AiErrorInfo`
- `AiChatOptions` supports temperature, max tokens, JSON mode, an Ollama `think` toggle and a per-request model override. The today brief (see [todo AI helper](../workers/todo-ai-helper.md)) uses JSON mode with `think: false` to keep structured output short and deterministic

## Out of scope

- no session history, summarisation, session store or tool execution exists in this layer. A future chat / desktop-pet feature should add a session state machine and persistence on top of the same provider contract
- boundaries: no provider SDK, arbitrary proxy or custom headers yet; no automatic retries
