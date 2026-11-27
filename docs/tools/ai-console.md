# AI Console

The AI Console is the tool-layer surface for model providers. It exposes one
stateless chat contract that both the console page and Workers consume, and every
provider protocol is implemented by [wireclaw](https://www.npmjs.com/package/wireclaw)
inside the main process. Ditto no longer owns an HTTP adapter, stream parser or
provider SDK of its own.

## Layer map

- contracts: `src/shared/ai.ts` (`AiConfig`, `AiMessage`, `AiChatOptions`,
  `AiChatResult`, `AiStreamEvent`, sanitizers, base-URL normalisation)
- main config store: `src/main/tools/ai/config-store.ts` → `<userData>/ai/config.json`
- main service: `src/main/tools/ai/service.ts` — builds wireclaw providers, owns
  the shared queue, quotas, health snapshots and the abort registry
- attachment storage: `src/main/tools/ai/attachments/` — per-session wireclaw
  `IFileHost`, `.wireclaw` root, migration; documented in
  [AI attachments](ai-attachments.md)
- session storage: `src/main/tools/ai/sessions/` — workspace `ai/sessions/`
  tree; documented in [AI sessions](ai-sessions.md)
- configure store: `src/main/tools/ai/configures/store.ts` →
  `<userData>/ai/configures.json`; documented in
  [DittoAIConfigure](ai-configure.md)
- queue: `src/main/tools/ai/queue.ts`
- IPC bridge: `window.ditto.ai` (`ditto:ai:*`); stream events use `ditto:ai:stream-event`
- renderer client: `src/renderer/src/tools/ai.ts`
- tool page: `src/renderer/src/views/AiToolView.vue` at `#/tools/ai`, also reachable
  from the command palette (`Ctrl K` → `AI Console`)
- Worker consumer: [todo AI helper](../workers/todo-ai-helper.md)

The flow is deliberately one-way:

```text
Renderer consumer (AI Console / TODO AI Helper / future features)
        ↓ window.ditto.ai.chat({ requestId, messages, options })
main AiService (config, queue, quota, health, abort)
        ↓ wireclaw ChatProvider.chat(messages, runtimeOptions, { signal, onToken })
OllamaProvider / DeepSeekProvider / MiniMaxChatProvider / QwenChatProvider
        ↓ stream events keyed by requestId
renderer tool page today; future feature surfaces
```

## Providers

Four providers are wired through wireclaw:

| id | wireclaw provider | endpoint / notes |
| --- | --- | --- |
| `ollama` | `OllamaProvider` | native `/api/chat`, models from `/api/tags`; no key |
| `deepseek` | `DeepSeekProvider` | Chat Completions + Files API; default `https://api.deepseek.com` |
| `minimax` | `MiniMaxChatProvider` | OpenAI-compatible; default `https://api.minimax.cn` (`.io` for international) |
| `qwen` | `QwenChatProvider` | DashScope OpenAI-compatible endpoint; default `qwen-plus` |

- There is no `custom` relay. A new protocol must be implemented in wireclaw and
  then added to `AI_PROVIDERS` here; `AiService` only constructs wireclaw
  providers from stored config.
- A configured base URL may be a service root or a pasted endpoint; normalisation
  strips `/api/tags`, `/api/chat`, `/api`, `/models` and `/chat/completions`. A
  bare host keeps its path behaviour for OpenAI-compatible providers. Ollama
  drops a pasted `/v1` suffix because its native API lives at the root.
- Model catalogues come from `provider.modelProvider.initModels()`. The AI Console
  keeps embedding / non-chat models visible but disabled, so they are never sent
  to a chat request.
- Wireclaw's chat contract exposes `model`, `think` and `thinkingLv` only. There is
  no JSON-mode flag, max-token override or temperature parameter; callers that
  need structured output (the TODO brief) ask for it in the prompt and tolerate
  code fences when parsing.

## Configuration

- `AiConfig` (schema 2) contains `activeProvider` plus
  `{ baseUrl, apiKey, model }` for each of the four providers.
- Config is application-global, never workspace data, and never travels in a
  `.ditto` workspace or module export. App `ditto-config` exports it as
  `data.workers.ai`.
- API keys are stored as plain text by explicit product decision; the file lives
  under `<userData>/ai/config.json`.
- Schema 2 drops the retired `custom` entry (including its key) and adds
  `minimax` / `qwen`; the sanitized document is rewritten on load.
- Web Search is a separate tool-layer object with its own `web-search.json`; its
  optional DeepSeek search credentials are not part of `AiConfig`. See
  [web-search.md](web-search.md).
- All provider network traffic happens in the main process. The renderer cannot
  fetch a provider directly, which also avoids CORS for a local Ollama server.

## Request lifecycle

- chat always streams: the wireclaw provider forwards `thinking` / `token` chunks,
  the service re-emits them as `AiStreamEvent` keyed by `requestId`, and the final
  `AiChatResult` is returned from the invoke call. `usage` and `finishReason` are
  included when the provider supplies them.
- abort is a `requestId → AbortController` registry; the controller signal is
  passed to wireclaw as `ChatOptions.signal`. An aborted request resolves as an
  `aborted` error that UI code can ignore.
- Ditto keeps a per-provider FIFO (`AiRequestQueue`): Ollama 1 concurrent, the
  three cloud providers 2. Worker and AI Console calls share capacity; an aborted
  queued request is removed immediately.
- `AiChatRequest.consumerId` is optional; Worker calls provide their Worker id. A
  usage guard installed by the main process reserves a daily AI call against the
  Worker config and returns a `quota` error when the limit is reached. Console
  test calls have no consumer id and are not counted.
- `AiService` caches a per-provider health snapshot (`ok`, `checkedAt`, `latency`,
  error) from the last model listing / test / chat and exposes it through
  `ai:status`; AI Console and [WorkerHub](../workers/worker-hub.md) read this cache
  instead of polling providers.
- Timeouts are host-owned: 15 s for model listing, 5 min for chat, enforced with
  `AbortSignal.timeout` around the wireclaw call. Network, HTTP, model, config and
  parse failures are normalised into `AiErrorInfo` from wireclaw `SessionError`.
- `AiChatOptions` supports a per-request model override, the wireclaw `think`
  toggle and `thinkingLv`. The today brief sends only `model` + `think: false` and
  relies on its prompt for structured output.

## Configures

The `CONFIGURES` panel manages [DittoAIConfigure](ai-configure.md) presets:
provider, model, system prompt, thinking mode / level, tool scope and
permission. One configure is the default used by new chat sessions; the list can
create, save, promote and delete presets (the last one is protected). A configure
only offers thinking controls when the selected model declares thinking support.
The chat drawer and the chat footer consume the same store through
`window.ditto.aiConfigures` and the `aiChat.setThinking` / `aiChat.applyConfigure`
bridges.

## Attachment storage

AI Console also owns the `ATTACHMENT STORAGE` panel. Attachments are written
through wireclaw `AttachmentFileManager` into
`<workspace>/.wireclaw/<sessionId>/<sha256>` by default; the root can be moved to
a machine-local folder and existing files are copied + hash-verified before the
old folder is removed. Absolute paths stay in the main process; the renderer sees
only a label, counts and an outside-workspace warning.

The full storage contract and sync boundary are in
[AI attachments](ai-attachments.md).

## Out of scope

- no session history, summarisation, tool-call loop or attachment pipeline on the
  Ditto side yet. Those are wireclaw `Session` capabilities and will be adopted by
  the surface that needs them instead of being reimplemented here.
- no provider SDK, arbitrary proxy or automatic retries; a new protocol belongs in
  wireclaw, not in `src/main/tools/ai`.
