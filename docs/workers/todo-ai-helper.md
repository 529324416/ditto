# TODO AI Helper (`todo-ai-helper`)

The first Worker. It turns the current TODO state into a bounded snapshot, asks the
AI provider for a short brief, validates the answer and writes it back as a
regenerable document.

## Output document

`modules/todo-brief.json`, key `todo-brief`, schema 2. It is TODO-owned data but
Worker-produced: it is not part of `todos.json` and does not change the TODO
document schema. Old schema-1 settings and documents are intentionally discarded
and regenerated.

Shape: `schemaVersion`, `content`, `lastGeneratedAt`, `lastFingerprint`.

## Content shape

`content` carries `headline`, `summary`, bounded `recommendations` / `reminders`
(task ids validated against the exact input), `generatedAt`, `briefDate`, the
provider / model, prompt version, included / omitted task counts, `parseFailed`
and `source` (`ai` / `local`).

Configuration — enabled, interval, power mode, daily quota, provider and model —
lives in the Worker config, not in this document. Credentials and base URLs stay
in the application-global AI tool config. Notes are never sent.

## Snapshot

`brief/snapshot.ts` builds a bounded, deterministic view: active Projects only,
global metrics, per-project stats and health, up to 40 open leaf tasks sorted by
urgency, up to 10 recent completions, resolved tag titles and group paths. Notes,
links, archived tasks, filters and UI selection are excluded. Open Tasks marked
`softDone` (in progress) and every LOOP instance (open daily tasks and legacy
retirement records) are omitted: recurring work belongs to its template, not to
the brief's suggestion statistics. The filter change bumps
`TODO_BRIEF_PROMPT_VERSION` to 3 so existing briefs regenerate.

## Fingerprint and refresh rule

`brief/fingerprint.ts` hashes exactly what the model sees plus `promptVersion`,
the local date and the resolved provider / model. UI-only state cannot trigger a
regeneration.

`brief/model.ts` owns the pure refresh rule `shouldGenerateTodoBrief`: force, no
brief, day rollover, or interval elapsed plus a changed fingerprint.

## Prompt

`brief/prompt.ts` owns the Chinese system prompt, the JSON schema and the data
rendering. Task ids are the only way a recommendation may reference a task.

## Result sanitizing

`brief/model.ts` sanitizes the content, parses model output (tolerating code
fences), filters hallucinated task ids and due dates, and owns the refresh rule
above. A failed parse is recorded as `parseFailed` instead of throwing away the
previous document.

## Worker definition

`workers/definitions/todo-ai-helper.ts` is the executable definition: it reads the
TODO store and health snapshots, builds the snapshot, calls
`window.ditto.ai.chat` with `consumerId: 'todo-ai-helper'`, validates the result
and writes the output document. The call only passes `model` and `think: false`;
wireclaw has no JSON-mode flag, so the prompt asks for JSON and the parser
tolerates code fences. Manual runs force a refresh; interval, data-change and
startup runs respect the fingerprint rule.

Generation is app-level and independent of whether the Dashboard is open. The
main-process `WorkerScheduler` sends `workers:tick`; the renderer `WorkerRuntime`
executes and reports mechanics back. The Dashboard only renders the persisted
output and falls back to local focus data. See
[worker hub](worker-hub.md) and [task health](../modules/tasks/health.md).

## Dashboard presentation

`DashboardTodoBriefWidget.vue` is shared by Business, Sci-Fi, Hangar,
Retro-Futurism and Techwear.

### Business / Sci-Fi

The top region keeps the masthead, date, headline and summary. The editorial
story section is replaced by one borderless vertical list: index + title + reason,
one item after another at 70% text opacity. The list width is 50% of the panel, so
longer text wraps into taller rows.

A `ResizeObserver` + `measureFlow()` renders all rows once, measures their heights
and keeps only complete title + description groups; when the next group would not
fit it is not rendered and a single `…` label is shown instead. The OVERDUE / DUE
TODAY / OPEN metrics are removed entirely from this branch and are not compensated
elsewhere. No `ON THE DESK` heading, columns or card outlines are rendered. Up to
five recommendations are emitted; the footer stays pinned. The same observer still
chooses `full` / `compact` / `narrow` / `tiny`; compact hides task reasons, and
every size uses the same complete-group measurement plus ellipsis.

### Retro-Futurism

Reuses the sequential list with its own `is-retro-futurism` surface: mono masthead
and dateline, Anton headline, hidden deck, full-width bordered log rows with red
indexes and a paper footer.

### Hangar

A dedicated monochrome poster branch (`is-hangar-poster`): `WORKLOG` masthead,
black bars, `ALPHA` / `BETA` blocks, a black `NEXT_ACTION` block with chevrons, a
task matrix, barcode, scanlines, corner marks and a watermark. The deck and the
secondary block collapse on compact surfaces. The host tile remains the KANBAN
entry (RouterLink in Business / Sci-Fi, focusable section in Hangar).

### Techwear

The same measured flow with the `is-techwear` branch: mono section header, compact
log rows, one-line reason / hint, neutral indices and a pinned footer. The masthead
wordmark is suppressed because the host panel already provides the `OPERATOR LOG`
title.

## Lifecycle

Switching workspace aborts the active Worker AI call and reloads the output
document from the new workspace. `tasks-focus` remains registered as a widget but
is no longer mounted.
