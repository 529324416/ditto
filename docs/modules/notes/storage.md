# Notes storage

Notes keeps its own Markdown tree on disk and only a thin sidecar for icon metadata; there is no JSON module document, schema version or merge path. This page covers the on-disk contract, the path and write rules in the main process, `NotesStore` and the IPC / renderer state around it. The page composition is in [overview](overview.md); the editor contract is in [editor](editor.md).

## Data model

- root: `<workspace-folder>/notes/`; it is intentionally outside `modules/`
- the root is created lazily on the first list or mutation
- tree entry: `{ path, name, kind: 'file' | 'folder' | 'pdf', updatedAt, mtimeMs, size, iconId, fileId?, children? }`; `kind: 'pdf'` only ever describes a virtual tree reference built in the renderer
- `path` is a POSIX-style path relative to the notes root, `iconId` is a pool id or `null`, and the renderer never receives an absolute path
- file contract: `{ path, name, content, updatedAt, mtimeMs, size }`
- `.md` / `.markdown` files are Markdown notes; `.canvas` files are JSON Canvas boards ([canvas](canvas.md)); `.timeline` files are Ditto Timeline boards ([timeline](timeline.md)).
  Both are plain UTF-8 text and share the same list / read / write / archive path
- notes files have no schema version, JSON envelope or merge path: the folder and file names are the data
- the hidden metadata sidecar `notes/.ditto/notes.json` (`schemaVersion: 1`, `icons` map, the optional `panel.draftFolder` used by the draft window, `pdfRefs` with optional `tags`, and `collectionFolders` folder markers) and the Markdown comment sidecars under `notes/.ditto/comments/<sha256(notePath)>.json` (`schemaVersion: 1`, `notePath`, `comments`) are read/written only by `NotesStore`; see [comments](comments.md) and [collections](collections.md)
- document tags follow each document: Markdown frontmatter (`tags` / `tag`), Canvas / Timeline JSON root `tags`, and `pdfRefs[].tags` for PDF references. Marked collection folders are `collectionFolders` in the sidecar, not a new tree entry or file type.
- portable archive (`NotesArchive` in `src/shared/notes.ts`): version 1 with `folders`, `files` (path, content, optional mtimeMs), `icons`, an optional `panel` block, an optional `pdfRefs` list, optional `comments` sidecars and optional `collectionFolders`; older archives without `panel` import with a null draft folder, older ones without `pdfRefs` import with no references, older ones without `comments` import with no comments, and older ones without `collectionFolders` import with no markers
- the archive is embedded optionally in `WorkspaceBundle.notes` and validated by `isNotesArchive` before any write
- empty folders are explicit; hidden / symlink / unsupported-extension entries are skipped; icon ids use the icon-pool pattern
- hidden names (leading `.`), symlinks, files without a Notes extension, reserved Windows names (`CON`, `NUL`, `COM1`, ...), trailing dots / spaces, invalid path characters and names over 120 characters are rejected or skipped
- limits: 5 MB per file, 2 MB `notes.json`, 25 MB Notes archive; comments use 200 per note, 4 KB body, 8 KB quote, 512 KB sidecar and 5000 sidecars
- structural limits: 32 levels, 5000 entries; max 120 chars per name

## Path and file rules

- `normalizeNotesPath` accepts only relative POSIX segments; it rejects `..`, empty segments, backslashes, absolute paths, drive letters, control characters, hidden segments and invalid Windows names
- `normalizeNotesName` trims create/rename input and applies the same segment rules; files without an extension get `.md`, folders may not end in `.md`. Canvas and Timeline creation append `.canvas` / `.timeline` instead ([canvas](canvas.md), [timeline](timeline.md))
- every operation resolves the target under the notes root and walks each path component with `lstat`; a symlink anywhere in the chain is rejected
- reads strip a UTF-8 BOM and reject NUL bytes
- writes are temp-file + rename (copy fallback for Windows) and check the previous `mtimeMs`
- `write` returns `saved`, `conflict` (external modification) or `missing` (file removed); the renderer pauses autosave on conflict/missing until the user resolves it
- deletes are delegated to `shell.trashItem` when available; the store falls back to `rm` only when no trash callback was injected (tests)
- `resolvePath` validates a relative entry and returns its absolute path to the main-process `notes:reveal` handler, which calls `shell.showItemInFolder`; the renderer never receives the absolute path
- icon ids must match the icon-pool `ICON_ID_PATTERN`; `null` / empty removes the override
- `setIcon` validates the target exists and writes the metadata atomically
- `rename` / `move` remap every exact path and descendant key in icons, `collectionFolders`, `pdfRefs` parent paths and Markdown comment sidecars; `remove` clears the target and its descendants from the metadata
- `pdfRefs` entries are `{ id, fileId, name, parentPath, iconId, createdAt }`; `id` is a fresh UUID, `fileId` must match the Files id pattern, `parentPath` is `''` or an existing folder. The same Files id may be referenced more than once, but not twice in the same folder
- adding, moving and re-iconing a reference validates the target folder and rewrites `notes.json`; removing one never touches the Files blob

## Main `NotesStore`

- constructed once with `getWorkspaceRoot: () => workspace.getCurrentRootPath()` so a workspace switch is picked up without re-instantiating the store
- methods: `list`, `read`, `write`, `createFile`, `createFolder`, `rename`, `move`, `setIcon`, `setCollectionFolder`, `addPdfRef`, `updatePdfRef`, `removePdfRef`, `readComments`, `addComment`, `updateComment`, `removeComment`, `panelConfig`, `setPanelConfig`, `remove`
- every successful mutation calls `onNotesChanged`, wired in `index.ts` to `WorkspaceManager.touchCurrent()`
- notes live outside the module store, so bumping `workspace.json.updatedAt` is what lets folder-cloud status detect a native note edit; a manifest-write failure only logs and never fails the note operation
- metadata helpers: `readMeta` / `writeMeta` (atomic, schema 1, `.ditto` must not be a symlink), `remapIcons`, `clearIcons`; icon remap and cleanup preserve `panel.draftFolder` and follow / drop `pdfRefs` the same way
- corrupt or unsupported metadata falls back to an empty map instead of breaking the tree; malformed reference rows are dropped individually by `sanitizeNotesPdfRefs`
- `list` reads metadata once and attaches `iconId` to each entry, and returns the sanitized `pdfRefs` alongside the entries
- `move` reuses `canMoveNotesEntry`; it refuses the same folder, a folder into itself and a folder into a descendant. Renaming a folder keeps its subtree
- create uses `flag: 'wx'` so duplicate names cannot race; rename/move check the destination first
- listing sorts folders before files and uses numeric-aware, case-insensitive ordering; folder expansion and selection are renderer state, not disk state
- no arbitrary filesystem browsing: the renderer can only address a validated relative path through `window.ditto.notes`

## IPC and renderer state

- channels: `notes:list`, `notes:read`, `notes:write`, `notes:create-file`, `notes:create-folder`, `notes:rename`, `notes:move`, `notes:set-icon`, `notes:set-collection-folder`, `notes:add-pdf-ref`, `notes:update-pdf-ref`, `notes:remove-pdf-ref`, `notes:comments-read`, `notes:comments-add`, `notes:comments-update`, `notes:comments-remove`, `notes:comments-changed-event`, `notes:panel-config-get`, `notes:panel-config-set`, `notes:reveal`, `notes:remove`, `fonts:list`
- `features/notes/repository.ts` wraps `window.ditto.notes`; `features/notes/store.ts` owns the reactive state and autosave
- localStorage keys are UI-only: `ditto:notes:workspace:<workspace-id>` (version-4 panel list `{ panels: [{ path, collection?, collectionMode?, collectionRails? } | { fileId, collection?, collectionMode?, collectionRails? }], active }`), `ditto:notes:last-file:<workspace-id>`, `ditto:notes:mode`, `ditto:notes:tree-width`, `ditto:notes:tree-collapsed`, `ditto:notes:wide-mode`, `ditto:notes:outline-side`, `ditto:notes:outline-enabled` (per-note map), `ditto:notes:expanded`, `ditto:notes:panel-weights:<workspace-id>` (relative width of each expanded panel)
- the detached [Notes browser window](panel-window.md) scopes its open-document key to `ditto:notes:workspace:<workspace-id>:panel` (one panel maximum) and its last-file key to `ditto:notes:last-file:<workspace-id>:panel`; its file-browser toggle uses `ditto:notes:panel-browser-open`. These are machine-level UI state and never enter the Workspace, `.ditto` or cloud sync.
- `ditto:notes:pdf:<fileId>` stores a PDF panel's read state (`scale` / `fit` / `page`); it is machine-level and never enters the Workspace (see [pdf](pdf.md))
- `ditto:notes:mode` is the default editor mode for newly opened panels (Settings → Notes → `DEFAULT MODE`). Each panel may hold an in-memory WYSIWYG / SOURCE override that is deliberately not persisted; closing the panel drops it.
- `ditto:notes:comments-visible` is a per-note Markdown comment-rail visibility map; comments themselves live in the hidden sidecars, not in localStorage.
- `ditto:notes:editor` holds body / code families, one per-glyph fallback per role, font size, text opacity, text colour brightness, tab size, toolbar and slash-menu switches
- `ditto:notes:last-code-language` remembers the last language chosen or typed for a code block; newly inserted blocks start with it and `PLAIN` removes the key
- these keys never enter the Workspace or the Markdown files
- open documents are renderer state: one `NotesDocument` per path holds the buffer and save state, panels are views onto it, and only the version-4 panel shell is persisted; version 1–3 tab shells migrate to the panel list on read. Restored panels load their documents eagerly so every panel paints.
- opening a note flushes the previous document; switching files/workspaces and hiding the window flush pending edits
- the store serialises saves through one promise chain, debounces each document by 800 ms and keeps `saved / dirty / saving / error / conflict / missing` states per document
- `flushNotesStore` saves every open document and `hasNotesUnresolvedConflict` reports any document with a conflict / missing file, so the workspace switch and snapshot guards cover background panels
- a scoped Notes browser save first verifies the main process's current Workspace and aborts with `WORKSPACE CHANGED` when a hidden window still holds an old Workspace's document; the panel window re-hydrates on show after a workspace switch
- `reloadNotesStore` reads the tree and re-reads the open documents; it does not run for an unused Notes module, so switching workspaces never creates `notes/` unless Notes has been opened
- `hydrate` is idempotent and flushes before reloading on a remount; an unresolved conflict/missing draft is preserved rather than overwritten
- `WorkspaceLifecycle.beforeSwitch` / `beforeSnapshot` flush Notes; `afterSwitch` reloads only when the Notes store was already hydrated
- `beforeSnapshot` / Git `beforeSync` / folder-cloud `beforeSnapshot` also refuse an unresolved Notes conflict. Cloud pull and Git after-sync reload Notes when hydrated
- an unresolved conflict/missing draft makes `beforeSwitch` throw, so the workspace switch aborts instead of writing the draft against another workspace's path
- conflicts offer `RELOAD FROM DISK` / `OVERWRITE DISK`; missing files offer `RECREATE FILE` / `DISCARD DRAFT`
- external changes are detected by mtime, not by a file watcher
