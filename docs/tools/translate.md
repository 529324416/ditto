# Translate

The translate tool is a tool-layer object: it calls Baidu's standard translation
API with the user's own APPID / key and is the provider behind the General
Toolbar's `翻译` action. It owns no module data and is independent of AI
providers.

## Position

- Tool layer, sibling of Web Search: `docs/ARCHITECTURE.md` → 工具层.
- Machine-level credentials only: `<userData>/translate.json`. Nothing is written
  to the Workspace, `.ditto` exports or cloud sync.
- Tool page: `#/tools/translate` (Settings → Translate).

## Files

- shared contract: `src/shared/translate.ts` — config, outcome, direction
  detection, chunk splitting
- main config store: `src/main/tools/translate/config-store.ts`
- main service: `src/main/tools/translate/service.ts`
- IPC / bridge: `src/shared/ipc.ts`, `src/preload/index.ts`
- tool page: `src/renderer/src/views/TranslateView.vue`
- consumer: `GeneralToolbarService` (`src/main/tools/general-toolbar/service.ts`)
  calls the service for the `翻译` action

## Configuration

`<userData>/translate.json`:

```jsonc
{
  "schemaVersion": 1,
  "provider": "baidu",
  "appId": "your-appid",
  "secretKey": "your-key"
}
```

`sanitizeTranslateConfig` trims both values (APPID 128 / key 512 characters) and
forces the Baidu provider. The credentials are stored as plain text, the same
level as the Web Search DeepSeek key and AI provider keys; they are machine-level
state, never workspace data. The tool page masks the key until `SHOW` is pressed.

## API

- Endpoint: `https://fanyi-api.baidu.com/api/trans/vip/translate` (POST form).
- Sign: `md5(appid + q + salt + key)`; `salt` is a random 32768–65535 integer.
- Direction: text containing CJK → `zh`→`en`; otherwise `en`→`zh`. Mixed Chinese
  paragraphs keep their English terms and translate to English.
- Chunking: 1800 characters per request, split on line boundaries; a single
  over-long line is hard-chunked. At most 12,000 characters per selection.
- Rate limit: the standard API allows 1 QPS, so chunks are spaced 1.1 s and the
  result of a multi-chunk request is joined with newlines.
- Retry: `54003` / `54005` (frequency) retry once after 1.2 s.
- Cache: the last 200 `(from, to, text)` results are kept in memory, so
  retranslating the same selection does not spend quota.
- Errors are mapped to readable Chinese (`52003` key not authorized, `54001`
  signature, `54004` balance, ...) and shown in the result window.

## General Toolbar integration

`翻译` opens the pinned result window in a `pending` state (`正在翻译…`), then the
service result replaces the body (`ok` with the translation, `error` with the
message). The window keeps its position while the text updates; a second
translation of a new selection replaces the content of the same window.

- Not configured: the window opens with a `error` hint pointing at
  `设置 → 翻译` and no request is made.
- A newer action (or closing the window) cancels the pending update: results are
  applied only when the payload id still matches.

## Limits

- Baidu's free tier has a monthly character quota; running out returns `54004`.
- Standard API is 1 QPS; a long paragraph may take a few seconds because of the
  1.1 s spacing between chunks.
- Only Chinese ↔ English is requested; other languages fall back to Baidu's auto
  behaviour only when the text contains CJK or Latin characters.
- No AI fallback yet: when the quota runs out the error is shown; switching to an
  AI provider is a later decision.

## Not in this round

- Other providers (DeepL, Google, AI) and provider fallback.
- Translation history / favorites, glossary and terminology overrides.
- Auto-translate on selection without pressing the action.
