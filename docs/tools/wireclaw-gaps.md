# wireclaw gaps

Ditto uses wireclaw as the provider/session engine. This page keeps the gaps found
while building the AI surfaces; it is also the feedback list for wireclaw itself.
Only gaps that force Ditto-side workarounds are listed.

## Session options

- `SessionRuntimeOptions.think` / `thinkingLv` are only read when the wireclaw
  `Session` is constructed; there is no runtime setter. Ditto rebuilds an idle
  Session with the same history when the thinking option changes
  (`AiSessionRuntime.setThinking`). A `session.setRuntimeOptions()` would remove
  that rebuild.
- `switchModel` changes only `model`; it cannot change provider-specific thinking
  defaults at the same time.

## Tool calls

- Qwen tool-call arguments occasionally fail to parse inside wireclaw
  (`Invalid Qwen tool arguments at index 0`), aborting the run before the tool
  executes. The QA gate pins DeepSeek because of this; a manual Qwen run is still
  needed after provider updates.
- Text-only models can still call `notes_view_image`; wireclaw replaces the media
  with a placeholder, so the model answers about “an image” without pixels.
  Ditto labels models `VISION` / `TEXT` in the selector, but there is no
  preflight capability signal a tool could use.

## Attachments

- History attachment content parts keep only `{ contentHash }`; name and mime type
  are re-read through Ditto's attachment IPC. The chat panel can show a filename
  chip for one frame before the image resolves.
- The attachment media modality is resolved per model; Ditto has no way to ask
  “does this model accept images” without maintaining its own copy of the
  capability flags.

## Sessions

- There is no archive / compaction API, so the chat panel keeps HISTORY and
  COMPRESS as disabled placeholders.
- `SessionSerializer` is the only round-trip API; there is no schema version for
  `SessionData`, so Ditto keeps the envelope schema and the embedded session
  version separate.

## Model catalogues

- `ModelInfo.thinkingLevels` is optional and provider-specific; Ditto shows a
  plain ON switch when a model supports thinking but declares no levels.
- Embedding / non-chat models stay visible in the catalogue; Ditto filters them
  for chat consumers itself.
