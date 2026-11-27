# Navigation history

Ditto has no browser history: module switching, Tasks Project / view changes and
Notes document changes are renderer state. The navigation store records those
locations so `back` / `forward` replays them — including jumps made by a Ditto
Link.

## What is recorded

| Location | Source | Key |
| --- | --- | --- |
| `route` | every route that is not Tasks / Notes (Dashboard, Settings, Files, Scripts, tools, workers…) | `route:<fullPath>` |
| `tasks` | active Project **plus** browse mode (EDIT / KANBAN / STATS / GANTT / CALENDAR / LOOP / FLOW) | `tasks:<projectId>:<mode>` |
| `notes` | the open document path | `notes:<path>` |

- Consecutive duplicates are ignored, so re-renders do not flood the stack.
- Going back and then navigating elsewhere drops the forward tail, like a browser.
- The stack is capped at `NAVIGATION_HISTORY_MAX` (100).
- A jump can settle through two states (old Project / view → new one). Entries of
  the same type recorded within `COALESCE_MS` (600 ms) replace each other, so the
  transitional state never becomes a step the user has to click through.
- The history is **session-only**: nothing is persisted, nothing enters the
  Workspace, `.ditto`, cloud sync or `commands.json`.

## Restore

`stores/navigation.ts` keeps a `restoring` flag for the async restore plus one
tick, so the watchers that observe the restored state do not record new entries.

- `route` → `router.push(path)`.
- `notes` → ensure the Notes module route, then `openNote(path)`.
- `tasks` → ensure the Tasks route, then `revealTodoTarget({ kind: 'project',
  id, mode })` so the view focuses the Project and applies the recorded browse
  mode. If the Project is gone, only the mode is restored.

## Entry points

- Title bar `←` / `→` buttons (`AppTitleBar.vue`), disabled when the stack has
  nowhere to go.
- Commands `nav.history.back` / `nav.history.forward` with default bindings
  `Alt+Left` / `Alt+Right` (rebindable in Settings → Commands).
- The command palette lists both as `Go Back` / `Go Forward`.

## Files

| Piece | File |
| --- | --- |
| pure stack (`record` / `stepBack` / `stepForward` / keys / cap) | `src/renderer/src/features/navigation/history.ts` |
| router + store wiring, restore, coalescing | `src/renderer/src/stores/navigation.ts` |
| sidebar buttons | `src/renderer/src/components/AppTitleBar.vue` |
| commands | `src/renderer/src/features/commands/shell-commands.ts` |
| tests | `tests/navigation.test.ts` |

## Limits

- Restoring a Notes entry opens the document by path; a renamed / moved note is
  skipped (`openNote` returns false) and the entry stays inert.
- Zen mode hides the title bar, so the buttons disappear; the commands and
  shortcuts still work.
- Module-internal sub-views other than Tasks browse modes and Notes documents
  (e.g. a Settings section) are recorded only as their route.
