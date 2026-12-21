# Ditto Links

Ditto Links are the in-app addresses of Ditto objects. A Tasks Project or Task,
a Notes document, a Files file or folder and a Scripts script can all be named
by one `ditto://` URL, so any surface can point at any object without knowing
which module owns it.

Status: **Phase 2 landed** — address contract, registry, index, the four module
providers, the cross-window bridge, and the Notes inline-link / block-card
rendering with the insert picker. Phase 3 (drag-to-insert, backlinks, AI chat
links) is not implemented.

## Address grammar

```text
ditto://<module>/<kind>/<id>

ditto://tasks/task/<taskId>
ditto://tasks/project/<projectId>
ditto://notes/file/<workspace-relative path>
ditto://files/file/<fileId>
ditto://files/folder/<folderId>
ditto://scripts/script/<scriptId>
```

- `module` is one of `tasks`, `notes`, `files`, `scripts` today. The shared
  allow-list grows only when a module ships linkable objects.
- `kind` is the owning module's vocabulary; the shared parser checks the shape
  and the module provider decides whether the kind is real.
- `id` is decoded in a `DittoLinkTarget`. A Notes id keeps its `/` separators,
  so a path is `ditto://notes/file/<folder>/<name>.md`.
- Links are **workspace-scoped**. Ids and paths only resolve in the workspace
  that created them; a note imported from another workspace keeps its links but
  they resolve to a MISSING card.

### Canonical form

`formatDittoLink` emits one byte-identical spelling per target:

- each segment is `encodeURIComponent` plus `! ' ( ) *` escapes; parentheses
  must be encoded because the stored form is a Markdown link destination
  (`[note](ditto://notes/file/a%281%29.md)`);
- upper-case hex only — `%2f` / `%2F` / `%252F` never become three ids for one
  link: `parseDittoLink` accepts only the canonical spelling;
- `..`, `.`, empty segments, control characters, decoded `/` and `\` are
  rejected; query strings and fragments are not part of the grammar;
- limits: 1024 characters per link, 512 per decoded id, 255 per segment.

## Layer map

| Piece | File |
| --- | --- |
| address contract (parse / format / extract) | `src/shared/ditto-link.ts` |
| module providers + `openDittoLink` | `src/renderer/src/tools/ditto-links/registry.ts` |
| target index + search ranking | `src/renderer/src/tools/ditto-links/index.ts` |
| open from any window / `COPY LINK` | `src/renderer/src/tools/ditto-links/{open,clipboard,navigate}.ts` |
| provider registration | `src/renderer/src/tools/ditto-links/providers.ts` |
| per-module providers | `src/renderer/src/features/{todo,notes,files,scripts}/ditto-link.ts` (provider + index source) |
| Notes card node / view / picker | `views/notes/extensions/DittoCard.ts`, `NotesDittoCard.vue`, `NotesDittoPicker.vue` |
| cross-window bridge | `ditto:link:open` in `src/main/index.ts`, `window.ditto.links` |
| protocol split | `registerRendererProtocol` in `src/main/index.ts` |
| contract tests | `tests/ditto-link.test.ts` |

## Providers

A module registers one provider at boot:

```ts
interface DittoLinkProvider {
  module: DittoLinkModule
  kinds: readonly string[]
  title(target): string          // live title, for the clipboard HTML
  meta(target): DittoLinkMeta    // card body; status 'missing' when gone
  reveal(target): Promise<boolean>  // navigate the current window
  toggle?(target): boolean       // card write action (Tasks only today)
}
```

`resolveDittoLink` returns `null` for invalid addresses, unknown modules and
kinds the provider does not claim — such a link renders as MISSING and never
navigates. `openDittoLink` never throws: a deleted target is a normal state.

## Navigation

Each provider maps its kinds onto the module's own "select by id" path:

| Module | Kinds | Reveal |
| --- | --- | --- |
| Tasks | `task`, `project` | switch to Tasks, focus the Project / Task (archived Projects and collapsed Groups included) and land in EDIT |
| Notes | `file` | load the Notes tree lazily, then `openNote(path)` |
| Files | `file`, `folder` | hydrate the manifest, open the parent folder and select the file; a folder opens itself |
| Scripts | `script` | load the catalog and select the script |

`focusTask` / `focusProject` only exist inside the mounted Tasks view, so the
Tasks provider records the request in `src/renderer/src/features/todo/reveal.ts`
and the view consumes it on mount; a jump while Tasks is already open runs
immediately.

**Cross-window**: a panel cannot navigate the main window, so
`openDittoLinkEverywhere` forwards the address through `window.ditto.links.open`
→ `ditto:link:open`. The main process validates it with the shared parser, shows
the main window and sends `ditto:link:open-event`; the main renderer resolves it
through the same registry. The main window skips the round trip entirely.

## Entry points

`COPY LINK` writes the canonical address as plain text:

| Surface | Target |
| --- | --- |
| Task Settings footer | `ditto://tasks/task/…` |
| Project Repository context menu | `ditto://tasks/project/…` |
| Notes tree context menu (files) | `ditto://notes/file/…` |
| Files details (`COPY REF` still copies `files/ref`) | file or folder |
| Scripts actions | `ditto://scripts/script/…` |

Notes renders every `ditto://` link as a normal underlined link; clicking jumps.
Pasting a bare link becomes a titled link (`[live title](ditto://…)`). The
Markdown source keeps the plain link, so save round-trip is unchanged.

Canvas document-reference `file` nodes reuse the same Notes provider for their
title, preview and click-to-open behaviour, but store the notes-relative `file`
path and a `title` rather than a `ditto://` URL. See [canvas](../modules/notes/canvas.md).

Ditto Timeline files are listed and resolved like Notes files too; their card
preview summarises milestone titles and descriptions. See
[timeline](../modules/notes/timeline.md).

## Notes rendering

The same address has two representations:

- **Inline link** — a normal Markdown link, underlined like any other.
- **Block card** — a `ditto-card` fenced block on its own line:

  ````text
  ```ditto-card
  ditto://tasks/task/<id>
  ```
  ````

  `DittoCard` (extensions) + `NotesDittoCard.vue` render it through a Vue node
  view. Only the address is stored, so a renamed target shows its new title
  without rewriting the note.

Card contents come from `provider.meta()`: TASK (checkbox + title + Project /
priority / due), PROJECT (progress), NOTE (path), FILE (thumbnail + extension),
FOLDER, SCRIPT (engine + trust), MISSING (raw address). Only the TASK checkbox
writes — it calls `provider.toggle()`, i.e. the Tasks store's `toggleTask`, so
the dependency gate, LOOP retirement, dependent reopen and save all run as
usual. `provider.writable()` decides whether a card shows a checkbox at all.

Two kinds add a body below the header, capped at 200px high with a scrollbar and
a collapse button on the card:

- NOTE — `provider.loadPreview()` reads the document (the live draft when it is
  the open note), strips Markdown and shows the first 200 characters.
- PROJECT — `provider.cardItems()` lists the Project's tasks (open and done, up
  to 80); it is read inside a computed, so the list follows store changes.

Conversion: card hover actions are `OPEN`, `COPY`, `TO LINK` and `REMOVE`; the
link popover offers `TO CARD` when the current address is a Ditto Link.

Reordering has two input paths, both producing one ordinary move transaction
(so `Ctrl/Cmd+Z` undoes a single step):

- `↑` / `↓` swap the card with the previous / next top-level block — that block
  may be a paragraph, so the other card can need two presses to cross it.
- Drag the grip: the pointer is snapped to the nearest top-level boundary with
  `coordsAtPos` (not DOM rects, which drifted) and a 2px accent line marks the
  drop. `Esc` cancels; every button keeps `mousedown.stop.prevent`, so clicking
  a card still opens it.

Insert: `/` → `Ditto 内容` opens `NotesDittoPicker.vue` (target index, `CARD` /
`LINK` switch, default card). Canvas cards exclude the slash item — a block card
does not fit a canvas card.

The card is token-only (`notes.css`); the picker is a `UiModal` + `UiInput`
surface. Card text uses the un-dimmed `--notes-theme-*` snapshots, so it ignores
the Notes TEXT OPACITY / TEXT BRIGHTNESS sliders (navigation chrome, like images
and media). See the coverage matrix in `docs/THEME-DESIGN.md`.

## Target index

`buildDittoIndex()` asks each registered source to hydrate (Notes / Files /
Scripts load lazily in the app) and concatenates entries. `searchDittoIndex`
ranks exact title, title prefix, word prefix, then path / metadata matches, with
a stable tie-break.

The index is built on demand and **never persisted**: no Workspace schema
change, no backup / `.ditto` / cloud-sync surface. It is the search source for
the Notes "insert Ditto content" picker and the basis for future backlinks.

## Protocol split

`ditto://` also serves the packaged renderer's assets. Only the `app` host is a
file host:

- `ditto://app/index.html` → renderer asset (unchanged);
- any other host → `404`, never resolved against the filesystem, so a link can
  never read a file.

## Not yet

- Drag a Task / File into a note, a backlinks panel, and clickable links inside
  the AI chat panel (Phase 3).
- OS-level `ditto://` registration, cross-workspace jumps, block transclusion,
  link rewriting on rename (v1 explicitly excludes them).
