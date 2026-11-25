# Worker Hub

The Worker layer runs implicit background services: no page has to be open, and no
module owns a timer. Main owns time, policy, quota and logs; the renderer owns the
actual work.

## Flow

```text
app bootstrap → renderer WorkerRuntime attach
        ↓
main WorkerScheduler ticks (eco/realtime, visibility, resume)
        ↓ workers:tick
renderer WorkerRuntime reads TODO store + health → bounded snapshot
        ↓ fingerprint / interval / manual
window.ditto.ai.chat (consumerId, wireclaw provider, think=false)
        ↓
renderer writes todo-brief.json → main logs mechanical report
        ↓
DashboardTodoBriefWidget reads Worker output
```

## Files

- contracts: `src/shared/workers.ts` (definitions, config, report, status, log, bridge)
- main: `src/main/workers/config-store.ts`, `src/main/workers/state-store.ts`,
  `src/main/workers/log-store.ts`, `src/main/workers/service.ts`, `src/main/notices.ts`
- renderer: `src/renderer/src/workers/runtime.ts`,
  `src/renderer/src/workers/definitions/todo-ai-helper.ts`,
  `src/renderer/src/views/WorkersView.vue`,
  `src/renderer/src/views/workers/WorkerConfigModal.vue`

## Page and route

`#/workers` sits at the same level as Settings. It has no HeaderBar button and is
reached from the command palette, directly below Settings instead of inside the
`TOOLS` group. The page lists Workers and their status; `WorkerConfigModal` edits
one Worker.

## Config

Application-global `<userData>/workers/workers.json`, one entry per Worker:
`enabled`, `intervalMinutes`, `powerMode` (`eco` / `realtime`), `maxCallsPerDay`,
`ai.providerId` / `ai.model`, and free-form `options`. Provider connections and
keys stay in AI Console's `ai/config.json`; a Worker only references a provider
id and model. Config and logs are machine-local and never part of a `.ditto`
Workspace export — a future Worker-config export is a separate feature.

## Runtime split

- main `WorkerScheduler` owns reliable time, window visibility / power policy,
  daily quota, mechanical logs, retry backoff and `NoticeBus`. It never reads
  TODO data.
- renderer `WorkerRuntime` starts once at app bootstrap (not inside Dashboard),
  listens for ticks, performs the work, reports status, and reacts to the TODO
  store's `lastSavedAt` for data-change triggers.
- `attach` runs after bootstrap; a renderer reload or destroy clears the main
  attachment; startup ticks run once per attach.

## Scheduling and power

`eco` pauses scheduled wake-ups while the window is hidden or minimised and
catches up on show; `realtime` keeps ticking in the tray. `powerMonitor.resume`
sends catch-up ticks. If a realtime Worker is ever throttled by Chromium, the
fallback is to disable background throttling only for windows that carry
realtime Workers.

## Quota

Every AI call from a Worker carries its `consumerId`. Main's AI service reserves a
daily call against the Worker config before queueing. An exhausted quota is
reported as `quota-exceeded` and schedules the next attempt after local midnight.

## Provider queue

The AI service keeps per-provider FIFO queues (Ollama 1, DeepSeek / MiniMax /
Qwen 2). Worker and AI Console requests share them, so a local model cannot be
overloaded. Every request is executed by a wireclaw provider; see
[AI Console](../tools/ai-console.md).

## Failures

Consecutive errors never auto-pause a Worker. The scheduler doubles the retry
delay (cap 12 h), records a mechanical log and publishes a `NoticeBus` warning
after repeated failures. The user can change config, run manually or disable the
Worker. See [notices](../desktop/notices.md).

## Logs and state

- logs: `<userData>/workers/logs.json`, bounded to 500 entries / 30 days. Entries
  carry trigger, status, AI call count, provider / model, duration, prompt /
  completion tokens, HTTP status and error summary. AI output text is never
  stored.
- state: `<userData>/workers/state.json` carries daily call counters (reset at
  local midnight), last run / status / error, consecutive failures and next run
  time.

## Scope rules

The first Worker is `todo-ai-helper`; see
[todo AI helper](todo-ai-helper.md). A future Worker that has its own module view
must still keep its config in WorkerHub and use the module page only as a
read-only presentation surface.
