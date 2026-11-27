# Web search

Web Search is a **tool-layer object**, not an AI Console sub-panel. It exposes
`web_search` / `web_fetch` to AI sessions and the [MCP server](mcp-server.md), and
the same `WebSearchService` is intended for future consumers such as the Hot news
worker. The local browser and DeepSeek are optional providers; the service does
not require an AI session, an AI Provider key, or the editor UI.

## File map

- shared contract: `src/shared/web-search.ts` (config, sanitize, result shapes,
  public-URL validation)
- config store: `src/main/tools/web-search/config-store.ts` →
  `<userData>/web-search.json`
- provider chain / cache: `src/main/tools/web-search/service.ts`
- shared search session / proxy: `src/main/tools/web-search/proxy.ts`
- hidden Chromium provider: `src/main/tools/web-search/browser-provider.ts`
- DeepSeek Search / Fetch provider: `src/main/tools/web-search/deepseek-provider.ts`
- AI tools: `src/main/tools/ai/tools/modules/web.ts`
- composition root: `src/main/index.ts` (one `WebSearchService` per app run)
- surface: `#/tools/web-search` → `WebSearchView.vue`

## Provider chain

The chain is ordered and configurable. The default is:

```text
LOCAL BROWSER (Bing) → DEEPSEEK API
```

- The first provider that returns results wins.
- A failure, timeout, captcha or empty result set moves to the next provider.
- A `network` failure or timeout — including `ERR_ABORTED` caused by a redirect —
  is retried once on the same provider with a shorter timeout before falling
  back. Blocked / empty results are not retried.
- Operator queries (`site:`, `-site:`, quoted phrases) try DeepSeek first when it
  is in the chain: scraped engines are unreliable for operators while the
  DeepSeek Search API documents support.
- Factual queries (date / population / statistics / release / opening date) also
  try DeepSeek first: its longer summaries answer facts better than
  homepage-level scraped links. The browser stays as the fallback.
- The configured order is still used for normal queries.
- Results are validated against the operators: a positive `site:` must match the
  result host (including subdomains), `-site:` matches are dropped, and a quoted
  phrase must appear in the title / snippet / summary. If every result is
  filtered out, the provider is treated as not honoring the operator and the
  next provider runs.
- An English Bing query that lands on `cn.bing.com` is treated as a locale
  redirect and falls back to DeepSeek.
- English queries drop results whose title / snippet is CJK, Kana or Hangul,
  unless a positive `site:` operator deliberately targets a Chinese site.
- Browser results must pass a relevance gate before they are cached or returned:
  a version token in the query (`3.13`, `1.0`) must appear in at least one
  result; factual queries (date / population / statistics / release) need at
  least one numeric signal; a result set that is at least 80% domain roots is
  treated as “not specific”; and for queries with 3+ terms the best title /
  snippet / summary coverage must reach 40%. Failing the gate falls back to
  DeepSeek.
- Attempt errors are returned in `attempts`, so the model and the Web Search page
  can see what failed instead of only reading “search failed”.
- The service caches successful searches in memory (`cacheTtlMinutes`, default
  10 minutes, `0` disables it). Failures are never cached. The cache key carries
  a version prefix so entries from older result semantics cannot win.
- Results from the chosen provider are deduped by canonical URL before they are
  cached or returned: fragments, query strings, a leading `www.` and GitHub Pages
  `/pr-preview/<branch>` segments are ignored.

`PREFERRED PROVIDER` and `FALLBACK PROVIDER` on `#/tools/web-search` rewrite the
ordered list. The whole tool config, including the optional DeepSeek sub-object,
lives in `<userData>/web-search.json` and is independent from AI Provider config.

## Proxy

The tool has its own proxy mode, stored in `web-search.json` as `proxy`:

- `SYSTEM` (default) follows the OS proxy.
- `DIRECT` bypasses any proxy.
- `MANUAL` uses the entered proxy URL and Chromium bypass rules.

The hidden browser and DeepSeek share the `persist:ditto-search` session. The
service calls `session.setProxy()` on that partition before the first request and
re-applies it when the config changes; DeepSeek uses `session.fetch()` (Chromium's
network stack) instead of Node's `fetch`, so one proxy setting covers both search
providers and `web_fetch`.

Manual URL examples: `http://127.0.0.1:7890`,
`socks5://127.0.0.1:7891`. Electron's `proxyRules` expects a proxy URL for
SOCKS5 (`socks5://host:port`), not a `socks5=host:port` scheme key; Ditto
normalizes the entered URL accordingly. `BYPASS` accepts Chromium proxy bypass
rules (`localhost,127.0.0.1` by default). Credentials in the proxy URL are
rejected; use a local no-auth proxy. `TEST SEARCH` exercises the configured
proxy, and an invalid manual URL disables the test button with an inline error.

## Local browser provider

A single hidden `BrowserWindow` is lazily created and reused:

- dedicated persistent partition `persist:ditto-search`, so a one-time consent or
  login survives between searches
- a real Chrome user agent (Electron's default UA gets rejected by engines)
- `sandbox: true`, `contextIsolation: true`, no node integration, no devtools,
  denied permissions, no window.open, no webviews
- each request gets its own hidden window. The queue bounds the number of live
  windows; the persistent partition still shares cookies / consent, but one
  search can never read another search's page.
- after extraction, the page URL's `q` / `wd` must equal the requested query. A
  mismatch is discarded and retried / falls back, so a wrong page is never
  written to the cache.
- the adapter waits for the result selector, gives the list a short settle, then
  extracts.
- supported engines: Bing, Google, DuckDuckGo (Lite first, HTML fallback) and
  Baidu. Each adapter owns its URL and DOM selectors; extraction handles
  DuckDuckGo `uddg` redirects, Bing `a1` wrappers, Google `/url?q=` wrappers,
  the DuckDuckGo Lite sibling-row snippet layout, and skips Baidu ad entries.
- queries are passed verbatim: `site:`, `-site:`, quoted phrases and other
  operators are encoded into `q` / `wd`, never tokenized or stripped.
- market is chosen from the query language, not the UI locale: Bing uses
  `www.bing.com` with `setmkt=en-US&setlang=en&cc=us` for non-CJK queries and
  `cn.bing.com` with `setmkt=zh-CN&setlang=zh-Hans&cc=cn` for CJK queries;
  DuckDuckGo uses `kl=us-en` / `kl=cn-zh`; Google uses `hl=en&gl=us` /
  `hl=zh-CN&gl=cn`; Baidu uses `ie=utf-8`. The request also sends a matching
  `Accept-Language` header plus a browser-like `Accept` / `Sec-Fetch-*` set.
- `SHOW BROWSER WINDOW` makes the window visible while it works. It is positioned
  relative to the Ditto main window, so it stays on the same display. When an
  engine asks for verification the window is deliberately left visible so the
  user can finish it; the tool returns a `blocked` error.

The browser page is treated as hostile: it runs sandboxed, cannot open windows or
attach webviews, and its readable text is capped before it reaches the model.

## DeepSeek provider

Uses the standalone tool endpoints from the DeepSeek full-suite API:

```text
POST <deepseek base>/v1/tools/search   { query, count, need_content: false }
POST <deepseek base>/v1/tools/fetch    { url }
```

- dedicated Bearer key and base URL in the `deepseek` sub-object of
  `<userData>/web-search.json`. They are separate from any AI Provider key (the
  same value is allowed). A one-time migration copies the old layout (settings
  `webSearch` + `ai/config.json` search key) into this file; after that they are
  independent. The key is plain text by product decision; the file is machine
  local and is not exported with `ditto-config` or placed in a Workspace.
- Search returns `title` / `url` / `snippet` / `summary` / `site_name` / `date` /
  `rerank_score`; Ditto keeps the snippet for normal results. Factual queries
  (date / population / statistics / release) automatically include the longer
  `summary`; `detail: true` forces it for other queries.
- Fetch returns `title` + Markdown `content`
- requests are serialized with a 220 ms gap because the account is limited to
  5 QPS; the API is billed per successful call
- errors are classified as `config` (401/403), `rate` (429), `invalid` (400/422)
  or `network`

The model-side `deepseek_web_search` tool is not used: that tool only works inside
a DeepSeek chat request and lets the model decide whether to search. Ditto needs
host-side results that any provider can consume.

## Tools

`ditto__web_search`:

```json
{
  "query": "string",
  "detail": false
}
```

`query` is sent to the engine verbatim. Factual queries (date / population /
statistics / release) automatically include DeepSeek's longer per-result
`summary`; `detail: true` forces it for other queries.
Returns `{result:{query,provider,engine,cached,results,attempts,note},success,error_message}`.
Each result carries `title`, `url`, `snippet`, and optionally `summary`,
`siteName`, `publishedAt`, `score`.

`ditto__web_fetch`:

```json
{ "url": "https://example.com/article" }
```

Returns `{result:{url,finalUrl,title,provider,truncated,content,note},success,error_message}`.
The local browser extracts `article` / `main` text; DeepSeek Fetch returns
Markdown. `fetchMaxChars` caps the content (default 20,000; configurable up to
80,000).

Both tools are `readOnlyHint: true`, so `approval` permission mode runs them
without a prompt. Both descriptions and results state that web content is
untrusted, because a page can try to prompt-inject the model into calling the
Notes write tools.

## URL safety

`web_fetch` only accepts absolute `http(s)` URLs with a hostname and no embedded
credentials. `parsePublicHttpUrl` rejects:

- `localhost`, `*.localhost`, `*.local`, `*.internal`, `*.home.arpa`
- IPv4 loopback / private / link-local / CGNAT / multicast / reserved ranges
- IPv6 loopback, unique-local (`fc00::/7`) and link-local (`fe80::/10`)
- bare `::ffff:` IPv4-mapped forms of the above

Search results are also filtered through the same host check before they are
returned, so a result page cannot make the model fetch a router admin page.

`publishedAt` is DeepSeek's RFC3339 `date` passed through unchanged. Date-only
sources may appear as `YYYY-MM-DDT16:00:00+00:00` because the provider normalizes
local dates to UTC; treat it as a date, not as a local time.

Known gap: redirects and DNS rebinding are not fully resolved. The browser window
is sandboxed and has no Node access, but a public hostname that resolves to a
private address could still be rendered. Treat `web_fetch` as a development tool,
not a hardened SSRF proxy.

## Verification

- `npm run typecheck`
- `npm run test:build` + `node --test .test-build/tests/web-search.test.js`
  covers operator pass-through, locale detection, URL dedup and private-URL
  rejection.
- `#/tools/web-search` → `TEST SEARCH` runs the full chain and shows the provider,
  engine, cache state and per-provider attempts.
- Operator checks: `site:doc.rust-lang.org ownership`,
  `"borrow checker" ... xyzzy`, `python asyncio tutorial -site:youtube.com`;
  confirm the returned `query` still contains the operators and that an English
  query does not come back with Chinese-market results.
- Manual checks: local browser provider with Bing / Google / DuckDuckGo Lite;
  fallback with the DeepSeek search key (try a different key from the chat
  provider); `SHOW BROWSER WINDOW`; captcha / consent path; `web_fetch` on a
  normal article and on a private URL (must be rejected); search through an AI
  chat session in `approval` permission mode (must not prompt).

## Known limits

- Search-engine DOM changes will break a browser adapter; the DeepSeek fallback
  is the safety net. Google may show a consent or “unusual traffic” page: enable
  `SHOW BROWSER WINDOW`, finish the consent once, and retry; the persistent
  `persist:ditto-search` partition keeps it. DuckDuckGo may return an anti-bot
  shell on the HTML endpoint; the Lite endpoint is tried first and the HTML
  layout is the fallback.
- Operator support follows each engine's own rules. Ditto passes `site:`,
  `-site:`, quotes and other operators through verbatim and validates
  `site:` / `-site:` / quotes after the fact; if an engine ignores an operator,
  the result is rejected and the next provider runs, so a failed operator becomes
  an `attempts` entry instead of silently wrong links.
- Browser searches are queued, not run concurrently: parallel tool calls wait
  for the current hidden window. This keeps page state isolated and bounds the
  number of live windows.
- Baidu is Chinese-first. English technical queries should use Bing, Google or
  DuckDuckGo; Bing keeps the English path on `www.bing.com` with `setmkt=en-US`.
- Scraping result pages may violate an engine's terms of service; the setting is
  explicit and the remote API is the supported path.
- The browser provider is a visible/hidden Chromium window, not the user's own
  Chrome/Edge profile. It cannot reuse an existing browser login.
- `web_fetch` is text/Markdown only; PDFs, images and JS-heavy apps are not
  rendered for the model.
- Proxy auth is not wired: a `user:pass@host` proxy URL is rejected. Use a local
  no-auth proxy (Clash / sing-box / v2rayN) or a PAC-aware system proxy via
  `SYSTEM`. The setting is scoped to `persist:ditto-search`, so it does not affect
  Git Sync, updates or other Ditto network paths.
