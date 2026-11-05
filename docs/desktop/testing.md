# Unit test harness

Ditto's unit tests are dependency-free (no Vitest, no Playwright): `npm run test` compiles the
TypeScript test suite into `.test-build/` and runs it under the Node test runner. The Electron
screenshot gate is documented separately in [the QA harness](qa-harness.md); the module
contracts these tests pin are described in [the layer contracts](boundaries.md).

## Two layers

```text
npm run test        tsc -p tsconfig.test.json  ->  .test-build/
                    node --test --test-isolation=none ".test-build/tests/*.test.js"

npm run qa:shots    scripts/qa/fixture.mjs   ->  .qa/runtime (isolated profile + workspace)
                    scripts/qa/capture.mjs   ->  Electron + CDP -> devlog/screenshots/
```

## Build and layout

- config: `tsconfig.test.json` (CommonJS, `rootDir: "."`, `outDir: .test-build`)
- tests: `tests/*.test.ts`, fixtures in `tests/helpers/fixtures.ts`; `tests/links.test.ts` and
  `tests/window-state.test.ts` cover the two non-TODO pure modules
- alias resolution: `tests/helpers/setup.ts` patches `Module._resolveFilename` for `@shared/*`
  and `@renderer/*`, because `tsc` keeps those specifiers verbatim

## Covered areas

- `model` sanitizers and date helpers, external link sanitization/normalization, window-state
  sanitization/clamping, Collection sanitization/bindings
- tag filter validation, tag template/tag sanitization, task tag sanitization, trash entry
  sanitization and retention pruning
- completion heatmap, global stats, focus/kanban scoring, Gantt planned/actual/clipping,
  calendar month grids and counts, TaskGroup empty / finished visibility
- the v1→v25 migration chain
- LOOP recurrence / refresh / enabled / completion retirement / sanitize rules
- the SVG icon sanitizer (scripts, event handlers, external refs, malformed markup, size limits),
  TODO module merge
- Git cloud: repository URL / branch / binding sanitizers, encrypted token store, sync manager
  publish / adopt / reconnect / conflict / journal recovery against an in-memory fake Git
  engine, remote tree / manifest / schema validation
- Notes: path / file name validation, tree ordering, move guards, word stats, the real fs
  store's mtime conflict / missing-file / BOM / hidden-entry / rename / move / trash behaviour

## Shared tool-layer test

- `tests/media-viewer.test.ts` is the shared tool-layer test: MIME-first image / video / audio
  detection with extension fallback, request normalization, invalid id / unsupported type
  rejection, and `files/ref` / size labels.
- `scripts/test-module.mjs` runs it for both `notes` and `files`, so a module session verifies
  the contract it consumes.

## Git, LFS and archive coverage

- `tests/git-sync.test.ts` uses `tests/helpers/fake-git-engine.ts` for the manager flows. The
  real Git CLI engine is verified in app-level QA because this repo's test runner cannot rely on
  the local Git transport in a confined Windows session; the fake keeps the state machine,
  backups, journal and validation deterministic.
- `tests/git-lfs.test.ts` validates remote Files manifests / normal blobs / LFS pointers,
  `GIT_LFS_MISSING`, the generated `$GIT_DIR/info/attributes`, and a real local Git repo where a
  >5 MB `files/lfs` object is committed as an LFS pointer. It skips the real-git case when
  `git lfs` is unavailable.
- `tests/folder-cloud.test.ts` covers incremental directory push / pull without rewriting
  immutable blobs, and `tests/workspace-archive.test.ts` covers ZIP v2 export / import, empty
  Notes folders and Files SHA-256 rejection.

## Process isolation

- `--test-isolation=none` keeps the run in one process: the default per-file child process needs
  piped stdio, which restricted Windows sandboxes reject. The Git process runner also redirects
  stdout/stderr to temporary files instead of pipes for the same reason.

## Invariants

- pure builders stay free of Vue and the store
- migration/sanitize behavior is pinned before schema changes

## Module-scoped runs

`npm run test:module -- tasks|notes|files` runs one module's test files. The TODO feature keeps
an explicit file map because its test names are not prefixed; `notes` and `files` additionally
run the shared `media-viewer` test. Use it for a change confined to one module, and keep the
Notes-specific gate details in [the notes gate](../modules/notes/qa.md). The full `npm test`
remains the release gate and is required when a change touches shared layers or the data
contracts, or when the user asks for it.
