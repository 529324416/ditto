# Command system

The command system is the tool-layer registry behind the Command Palette and the
keyboard shortcuts. Modules declare their commands once; the registry resolves
bindings, covers conflicts and dispatches both window-level and OS-global
shortcuts. This page covers the model, registration, dispatch, persistence and
the planned Scripts integration.

## Position and layers

```text
modules            notes / files / … declare builtin commands (immutable)
      ↓ provider
tools/commands     registry · accelerator matching · dispatcher · palette feed
      ↓ narrow bridge
main/tools/commands  <userData>/commands.json · globalShortcut registration
carrier UI         Command Palette · Settings → Commands
```

The registry must not import a feature module: a module manifest is wired in by
the composition root (`features/commands/register-builtin.ts`). Main never knows
the catalog; it only stores bindings and the resolved global table.

## Catalog

- **builtin** commands are declared in code (`features/<module>/commands.ts` and
  `features/commands/shell-commands.ts`). They always exist in the list; users
  can set, clear or reset their binding, but cannot delete or rename them.
- **user** commands are reserved for the planned Scripts module. The type already
  carries `origin: 'user'`, and a future provider will add them dynamically.
- A definition carries `id`, `title` / `titleZh` / `description`, `source`,
  palette `group` / `meta` / `icon`, `keywords`, `defaultBinding`,
  `defaultScope`, allowed `scopes`, `runtime`, optional `reveal`,
  `allowInEditable`, `when()` and a handler (`run` or a surface binding).
- Notes surface commands include `notes.zen` (default `F11`), which toggles the
  immersive editor described in
  [Notes overview](../modules/notes/overview.md#zen-mode), and
  `notes.export-pdf`, which exports the current Markdown note through the
  carrier's built-in `webContents.printToPDF` path. Both are renderer-only
  surface commands and disappear from the palette when Notes is not mounted.
- Ids are stable and namespaced (`notes.save`, `app.window.show`, future
  `script.<uuid>`). Never reuse an id for a different command.

Registry files:

- `src/renderer/src/tools/commands/accelerator.ts` — parse / match / format /
  record; the canonical storage form is an Electron accelerator string
- `src/renderer/src/tools/commands/model.ts` — pure resolution, conflict and
  search rules
- `src/renderer/src/tools/commands/registry.ts` — Vue-reactive catalog, surface
  handler slots, persistence and dispatch
- `src/renderer/src/features/commands/register-builtin.ts` — composition root
- `src/shared/commands.ts` — persisted document shape and sanitizer

## Registration and surface handlers

- The boot composition registers one provider per area: shell/navigation/
  appearance, Notes, Files.
- Module-local actions are **surface commands**: the definition (metadata,
  default binding) is always present, but `NotesView` / `FilesView` bind the
  actual handler on mount and unbind on unmount. The palette only lists a surface
  command while its module is mounted; Settings lists it permanently so its
  binding can still be edited.
- `bindSurfaceCommands(owner, handlers)` / `unbindSurfaceCommands(owner)` are the
  only module-facing handler API. A handler may also expose `when()` for
  selection / modal state, evaluated at dispatch and palette time.
- A future Scripts module plugs in through `registerCommandProvider`; the
  command tool does not import it.

## Bindings and scopes

- `scope: 'app'` is matched by the renderer's window keydown dispatcher.
- `scope: 'system'` is registered with Electron `globalShortcut` by the main
  process; it fires even while Ditto is hidden in the tray.
- `scopes` is a code declaration. Builtin commands only allow the scopes their
  implementation can support (a DOM-only command cannot become global); users
  may switch scope only when both are declared.
- `reveal: 'focus' | 'silent'` decides whether a global trigger restores the
  window before the renderer runs the command. Main-runtime commands (panel
  toggles today, script commands later) default to `silent`; `app.window.show`
  uses `focus` and toggles: a focused visible window is hidden, a hidden or
  background window is shown / focused.
- `runtime: 'main'` executes a handler registered through
  `CommandService.registerMainHandler` (external panel windows today, future
  script commands). These commands can open a window without revealing the main
  window; the palette routes them through `window.ditto.commands.runMain`.
- One accelerator has one owner. Surface commands from different modules may
  share a key because only one module page is mounted at a time; anything else
  is a conflict and the binding is rejected with the owning command's title.
- `allowInEditable: true` opts a command into text fields/editors. Without it the
  dispatcher keeps editing-shaped keys (`A`, `Delete`, `Enter`, arrows, …) with
  the focused editor, while modifier shortcuts such as `Ctrl+S` and function keys
  keep working.

## Dispatch

1. A single `window` keydown listener (installed at boot, before the app mounts)
   checks the capture/recording flag, `defaultPrevented`, composition and
   repeat.
2. It matches `scope: 'app'` bindings, applies the editable-key rule and
   `when()`/surface availability, then `preventDefault` + `stopPropagation` and
   runs the handler.
3. Global triggers arrive from main as a `commands:invoke` IPC event and run by
   id, still respecting `when()` and the enabled state. `runtime: 'main'`
   commands are executed inside main instead and never need a renderer.
4. Handlers may be async; failures are reported through the notice bus, not
   thrown into the key event.

Keybinding recording (Settings → Commands) installs a capture-phase listener,
suspends the dispatcher, and requires a modifier or an `F1`–`F24` key. `Esc`
cancels, `Backspace`/`Delete` clears.

## Persistence

`<userData>/commands.json` (machine-level, never Workspace data):

```text
{
  "schemaVersion": 1,
  "bindings": { "<commandId>": { "accelerator": "Ctrl+S" | null, "scope": "app" } },
  "system": [{ "id", "accelerator", "runtime", "reveal" }]
}
```

- `bindings` is a sparse override map; the catalog itself is code.
- `system` is the resolved global table the renderer writes after every change,
  so main can register the shortcuts at startup without knowing the catalog.
- Orphans are tolerated (a removed module/script leaves an inert override);
  unknown ids are preserved by the sanitizer and ignored by the UI.
- Bindings are per machine. They are not yet part of `ditto-config` export; that
  is a deliberate follow-up.

## Scripts integration (implemented)

The command model reserves the two extension points needed for user scripts:

- **Python runtime (tool layer)** — implemented: a bundled base plus a
  user-initialized venv, pip package management, spawn / timeout / kill-tree
  execution, documented in [python-env.md](python-env.md).
- **Scripts (module layer)** — implemented: an independent module that owns the
  user's script collection. A trusted script with `deploy` enabled is exposed by
  the module's `CommandProvider` as `script.<id>` with `origin: 'user'`,
  `runtime: 'main'`, `reveal: 'silent'` and `scopes: ['app', 'system']`.
  Removing or undeploying the script removes the command.
- **Dynamic main handler**: script ids come from Workspace data, so main does not
  enumerate commands. It registers one `script.` prefix fallback at boot
  (`CommandService.registerMainFallback`); the fallback re-reads the script and
  re-checks its trust fingerprint before spawning, so a stale accelerator cannot
  execute unapproved content.
- Security rules: scripts travel with the Workspace, so content that arrived from
  sync / import is `unknown` until approved on this machine, and unknown scripts
  never enter the catalog. See [scripts security](../modules/scripts/security.md).

## Palette and Settings

- `CommandPalette.vue` is a view over `availableCommands`: it searches title /
  id / keywords / meta, groups by `GO` / `MODULES` / `TOOLS` / `THEMES` /
  `APPEARANCE`, shows the effective binding in the row meta and runs through
  `runCommand`.
- Settings → Commands (`views/settings/CommandsSettings.vue`) lists every
  builtin command grouped by source, records/changes/clears/resets bindings,
  toggles the scope for commands that declare both, and reports global
  registration conflicts. The System & About shortcut list is read-only and
  derived from the same registry.

## Related

- [Layer contracts](../desktop/boundaries.md), [Settings center](../desktop/settings-center.md)
- [Desktop shell](../desktop/shell.md) for hide-to-tray and global shortcut lifecycle
- [QA harness](../desktop/qa-harness.md) for the Settings screenshot gate
