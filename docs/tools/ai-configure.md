# DittoAIConfigure

A Configure is the saved AI identity a chat Session starts from: provider, model,
system prompt, thinking options, tool scope and tool permission. It is the Step 8
layer on top of [AI sessions](ai-sessions.md) and [AI chat](ai-chat.md).

## Storage

- file: `<userData>/ai/configures.json`, schema 1
- machine-level like provider keys: never inside a Workspace, a `.ditto` export
  or cloud sync
- the store seeds one `Default` configure from the active provider / model on
  first launch, so the list is never empty
- document shape:

```json
{
  "schemaVersion": 1,
  "configures": [
    {
      "id": "uuid",
      "name": "Daily",
      "systemPrompt": "",
      "providerId": "deepseek",
      "model": "deepseek-chat",
      "thinking": null,
      "thinkingLevel": null,
      "toolScope": { "tools": ["notes_*"], "deny": [] },
      "permission": "approval",
      "isDefault": true,
      "createdAt": "ISO",
      "updatedAt": "ISO"
    }
  ]
}
```

- `thinking: null` means “send no `think` parameter and keep the provider
  default”; `false` disables it explicitly; `true` enables it, optionally with a
  provider-declared `thinkingLevel`.
- exactly one configure is the default; deleting the default promotes the first
  remaining one. The last configure cannot be deleted.
- `toolScope` follows [AI tools](ai-tools.md): absent / `null` means no
  restriction, `tools: []` means nothing is allowed, trailing `*` is a prefix
  match; `deny` always wins.
- `permission` maps to wireclaw `SessionPermission` (`readonly` / `approval` /
  `full`).

## Session integration

- a new session resolves the **default** configure; a session that already has a
  `configureId` keeps that configure
- the runtime applies provider, model, system prompt (only when the history is
  still empty), tool scope, permission and thinking options
- the applied values are copied into the session envelope as
  `configureSnapshot`; editing or deleting the configure later never rewrites an
  existing conversation
- switching provider / model / thinking in the chat footer updates the session
  and rewrites the **default** configure's provider / model / thinking, so the
  next new session starts from the same selection (the “remembered” configure)
- applying another configure from the chat drawer updates the running session's
  provider / model / thinking / tool scope / permission (history and its system
  message stay as they are)
- thinking options are fixed when wireclaw's `Session` is constructed, so an
  idle session is rebuilt with the same history after a thinking change

- `ditto-config` exports the document inside the `workers` scope (next to the AI
  provider config); older files without `configures` leave the current presets
  untouched.

## Thinking

- `AiModelInfo.thinkingLevels` is passed through from wireclaw
  (`ModelInfo.thinkingLevels`)
- the chat footer shows a `THINKING` selector only when the selected model
  declares `supportThink`; otherwise the control is hidden and no `think`
  parameter is sent
- a model switch to a model without thinking support clears the stored thinking
  option back to the provider default
- the AI Console hides the thinking fields under the same rule; a configure saved
  against a non-thinking model stores `thinking: null`

## Surfaces

- AI Console (`#/tools/ai`) → `CONFIGURES`: configure list, NEW / DEFAULT /
  DELETE, and an editor for name, permission, system prompt, provider, model,
  thinking mode / level, allow / deny tool patterns.
- AI chat panel session drawer → `CONFIGURE <name>` row opens the configure list
  and applies one to the running session.
- AI chat footer → `THINKING` popover (DEFAULT / OFF / declared levels) for
  thinking-capable models.

## QA

- `scripts/qa/ai-configure-smoke.mjs` (`npm run qa:ai:configure`) covers seeded
  default, remembered provider / model, thinking visibility + persistence,
  drawer apply, CRUD with the last-one guard, and a new session inheriting the
  remembered default.
- `scripts/qa/ai-configure-themes.mjs` (`npm run qa:ai:configure:themes`)
  captures the console section and the drawer row in every theme.
- screenshots: `devlog/screenshots/ai-configure-*.png`.

Not implemented yet: rewriting the system prompt of an already-started session,
per-configure model catalogues in the console beyond the provider's live list,
and a per-preset permission override for individual tools.
