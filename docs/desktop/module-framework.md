# Module registry and feature views

Modules are defined once in a domain registry and then given presentation metadata and a theme-aware feature page. This page covers both registries, the registration steps and the view fallback chain.

## Domain registry

`src/shared/modules.ts` is the domain registry. It contains only IDs, names, descriptions, tags and route helpers. It has no Vue, icons or demo numbers.

## Presentation registry

`src/renderer/src/data/modules.ts` merges domain definitions with presentation metadata:

- icon
- display index
- demo metric / unit / metric label

Those demo metrics are still presentation fixtures. A real feature must source its metrics from a feature store; they are not domain state.

## Registering a module

A future module registration will be:

1. Add a `ModuleDefinition` to the shared domain registry.
2. Add presentation metadata for Library / Dashboards.
3. Add a feature store and route/view.
4. Register its theme-specific feature views in `features/index.ts`.

## Feature view mapping

`src/renderer/src/features/index.ts` maps a module + theme to a full page:

```ts
moduleFeaturePage(moduleId, themeId): Component | undefined
```

If a view exists, `ModuleView` renders it directly. Otherwise it falls back to the theme's Module Shell or the shared placeholder.

Tasks currently provides:

- business → `views/todo/TodoBusinessView.vue`
- scifi → `views/todo/TodoSciFiView.vue`
- hangar → the Business view again, restyled by `themes/hangar.css` + `themes/hangar-ui.css`; Module Library / Settings use `themes/hangar-pages.css` over the shared pages; no third copy of the task workflow exists
- retro-futurism → the Business view again, restyled by `themes/retro-futurism.css` + `themes/retro-futurism-ui.css`; Module Library / Settings / WorkerHub / AI Console use `retro-futurism-pages.css`
- techwear → the Business view again, restyled by `themes/techwear.css` + `themes/techwear-ui.css`; Library / Settings / WorkerHub / AI Console / Icon Pool use `techwear-pages.css`

All consume `useTodoView()`, which exposes the same shared store and actions.

## Shared Notes and Files pages

Notes provides one shared page for every theme:

- business / scifi / hangar / retro-futurism / techwear → async `views/notes/NotesView.vue`, loaded on demand so Tiptap + CodeMirror stay out of the initial renderer chunk.
- `themes/hangar-ui.css`, `retro-futurism-ui.css` and `techwear-ui.css` only restyle it.

Files provides one shared page for every theme:

- business / scifi / hangar / retro-futurism / techwear → async `views/files/FilesView.vue`, loaded on demand through `features/index.ts`.
- `views/files/files.css` owns the semantic-token surface; the three material themes add a Files section to `hangar-ui.css`, `retro-futurism-ui.css` and `techwear-ui.css`.
- state / pure model / bridge live in `features/files/{store,model,repository}.ts`; there is no per-theme fork.

Scripts provides one shared page for every theme:

- business / scifi / hangar / retro-futurism / techwear / studio → async `views/scripts/ScriptsView.vue`, loaded on demand because it pulls CodeMirror + `@codemirror/lang-python`.
- state and command-provider wiring live in `features/scripts/{store,commands}.ts`; the page is token-only and adds no per-theme rules (coverage decision recorded in [THEME-DESIGN](../THEME-DESIGN.md)).
- module commands are not surface commands: a trusted, deployed script is registered by the provider and its handler lives in main, so it works while the page is not mounted.

## No-fork rule

- A theme adds a feature view only through `features/index.ts`; the material themes restyle the shared pages through their `*-ui.css` / `*-pages.css` files.
- No theme keeps a second copy of the Tasks workflow, the Notes page or the Files page.

## Related documents

- [Tasks overview](../modules/tasks/overview.md), [Notes overview](../modules/notes/overview.md) and [Files overview](../modules/files/overview.md)
- [Theme system](theme-system.md)
- [Settings center](settings-center.md)
- [Layer contracts](boundaries.md)
