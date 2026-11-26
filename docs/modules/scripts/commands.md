# Scripts commands

A deployed script becomes a normal command in the catalog, so it inherits the
palette, Settings → Commands recording and the global shortcut path. It is the
first `origin: 'user'` command, which is why the dispatch path is
`runtime: 'main'` and `reveal: 'silent'`.

> Status: implemented. The page's `DEPLOY TO COMMANDS` switch is what adds a
> trusted script to the catalog; untrusted scripts never reach it.

## Command shape

| Field | Value |
| --- | --- |
| `id` | `script.<scriptId>` (see `scriptCommandId()`) |
| `origin` | `user` |
| `runtime` | `main` — runs in the main process, no renderer round trip |
| `reveal` | `silent` — never restores the window; a hotkey must not steal focus |
| `source` | `scripts` |
| `group` | `MODULES` |
| `defaultBinding` | `null` — a script starts unbound |
| `scopes` | `['app', 'system']` |
| `meta` | engine label + `UNKNOWN` / `MISSING` state |

Only trusted, deployed scripts are listed by the provider. Deleting a script, or
turning `deploy` off, removes the command; its binding override stays as an inert
orphan in `commands.json` (the sanitizer already tolerates unknown ids), so
re-deploying restores the old shortcut.

## Global shortcut path

```text
globalShortcut (main)
  → CommandService.trigger(entry)
  → entry.runtime === 'main' → runMain(entry.id)
  → scripts main handler → trust check → python spawn
```

No IPC, no window focus, no renderer work in the critical path. On a local
machine the hotkey-to-process time is the interpreter cold start measured for the
runner (roughly 100–150 ms including spawn), which is imperceptible.

## Registration order (the fragile part)

`globalEntries()` in `src/renderer/src/tools/commands/registry.ts` rebuilds the
whole global table from the catalog on every sync. If the Scripts provider is not
registered yet, a single sync silently drops every `script.*` accelerator.

Invariants:

1. The Scripts store loads and registers its `CommandProvider` **before**
   `hydrateCommandSystem()` performs its first `syncGlobalCommands()`.
2. Every action that changes the catalog (workspace switch, deploy toggle, script
   delete, approval) updates the provider first and then calls
   `syncGlobalCommands()`.
3. Main registers one **prefix fallback** for `script.` at boot
   (`CommandService.registerMainFallback`), not one handler per script id. The
   fallback re-reads the current Workspace document and re-checks trust inside
   `scripts.run()`, so ids are never guessed and a stale accelerator cannot run
   content that is no longer approved.
4. At boot `restoreGlobal()` may briefly register a table from the previous
   Workspace. Those ids either have a handler (and refuse an unknown fingerprint)
   or fail `runMain` and surface a notice. Never a silent execution.

The Workspace-scoped catalog also means a shortcut belongs to the active
Workspace: switching Workspaces rebinds `script.*` entries to the new set. The
machine-level `commands.json` still stores the binding, so switching back restores
it.

## Limits

- `COMMAND_CONFIG_MAX_SYSTEM` is 256. Scripts share that table with builtin
  system commands; a Workspace that deploys more scripts than the table can hold
  loses the excess at sync time.
- One accelerator has one owner: deploying two scripts on `Ctrl+Alt+1` is a
  conflict rejected by the existing `findAcceleratorConflict`.
- `scope: 'app'` script commands require the renderer; only `system` shortcuts keep
  working while Ditto is hidden in the tray. Both are offered because a user may
  want a palette-only script.
- A failed hotkey run publishes a notice: unknown / missing / env errors, a
  non-zero exit, and a timeout. A successful run stays silent.

## Palette and Settings

- Palette rows come from the catalog with `meta` showing the engine and state; an
  unknown script is absent, so it cannot be discovered before approval.
- Settings → Commands lists the command in the `scripts` source group while it is
  deployed, including while its module page is not mounted (module commands are
  not surface commands here — the handler lives in main).
- Binding a script command follows the existing rules: recording requires a
  modifier or `F1`–`F24`, `Esc` cancels, `Delete` clears, conflicts name the owner.

## Related

- [overview](overview.md), [security](security.md)
- [Command system](../../tools/commands.md), [Python environment](../../tools/python-env.md)
