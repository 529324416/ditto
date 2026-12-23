# Notes global search

Notes has one global search surface: the file tree Menu's `SEARCH NOTES` item and
the internal `Ctrl`/`Cmd`+`Shift`+`F` shortcut open a modal that scans the whole
Notes tree and fills its result list as each file finishes reading. It is a
Notes-local shortcut, **not** a command-system binding.

## Files

- pure matching / grouping: `src/renderer/src/features/notes/search.ts`
- modal and async read loop: `src/renderer/src/views/notes/NotesSearchModal.vue`
- entry points: `src/renderer/src/views/notes/NotesView.vue` (the file tree Menu
  handler and the window keydown handler)
- surface styles: `src/renderer/src/views/notes/notes.css` (`notes-search*`)
- tests: `tests/notes-search.test.ts`
- QA: `scripts/qa/notes.mjs` (`search` surface)

## Entry points

- `SEARCH NOTES` in the file tree Menu, immediately before **Refresh file tree**,
  so it is available even with no note open
- `Ctrl`/`Cmd`+`Shift`+`F` while the Notes module page is mounted. The handler
  lives in `NotesView.onKeydown` and is deliberately not registered in the
  command catalog; it is ignored while another Notes modal is open.
- `Esc` closes the modal, `Enter` opens the first result.

## Async, progressive results

- opening the modal resets the query and list and focuses the input
- typing debounces for 160 ms, then walks the flattened tree **one file at a
  time**; each file's matches are pushed immediately, and the loop yields
  between files so the list visibly grows instead of waiting for the whole tree
- a new query or closing the modal bumps a run token; the stale loop stops at
  its next check and in-flight reads are ignored
- the open note is read from `notesState.draft` (unsaved edits included); every
  other file is read through `window.ditto.notes.read` (no new IPC)
- status line reports `SEARCHING · n/total FILES`, then `N FILES · M MATCHES`;
  the empty state distinguishes "no query", "still searching" and "no matches"

There is no persistent index. The scan is linear in the number of notes and in
their text size, which matches the module's current native-file model.

## Matching and result shape

- query matching is case-insensitive **literal substring**, not a regular
  expression; a space is part of the needle
- Markdown: every source line is checked; results carry the one-based line
  number (`L12`). Lines are capped at six per file, while `totalMatches` counts
  every occurrence so the file header can show `6 / 42`
- Markdown frontmatter (`---` block at the top) is not part of the body scan:
  tag / metadata lines do not produce content matches. Per-document tags are
  browsed through the [tag index](collections.md) instead.
- Canvas: parses the JSON and searches node `text`, `label`, `file`, `url`, list
  row `text` and edge `label`; each hit is labelled `CARD n` / `EDGE`
- Timeline: parses the JSON and searches milestone and region `title` /
  `description` plus time pin `title`; hits are labelled `MILESTONE n` /
  `REGION n` / `TIMEPIN n`
- snippet: whitespace is collapsed; lines over 180 characters keep a window
  around the first hit with leading / trailing `…`
- every occurrence inside a displayed line is highlighted; one line is one row
- files are grouped with their tree icon, display name, relative path and match
  count; clicking the file header or any hit opens that file through
  `openNote(path)` (Canvas and Timeline files included)

## Known scope

- results do not scroll to the matched line inside the editor; clicking opens
  the file at its current/default position
- the scan uses the already loaded tree (`state.entries`); a search does not
  refresh the tree first
- unreadable / removed files are skipped silently; the run still completes
- no search history, saved queries, regex, case-sensitive toggle or per-file
  filters in this version
