# Scripts module

Scripts is a user-data module, not a Python feature: a script carries an `engine`
field and today only `python` is implemented. It owns the user's script
collection, gives each script a page, and can deploy one into the command system
so it can own a global shortcut. Execution itself belongs to the
[Python environment](../../tools/python-env.md) tool layer.

> Status: implemented — managed / linked scripts, trust approval, run + output,
> import check, deployment to the command catalog and global shortcuts.

## Position

```text
Scripts page (module layer)
  ├─ Workspace document   <workspace>/scripts/.ditto/scripts.json
  ├─ Managed code         <workspace>/scripts/<scriptId>/*
  ├─ Machine link         <userData>/scripts/links.json      (linked mode only)
  ├─ Machine trust        <userData>/scripts/trust.json
  ├─ Run history          <userData>/scripts/runs.json
  ↓ narrow IPC
main/tools/python (tool layer)   base + venv + pip + spawn + timeout + kill tree
  ↓ provider
tools/commands (tool layer)      script.<id> · app scope · system scope
```

The module never imports `child_process`, never receives an absolute path from
the renderer, and never runs `pip` itself.

## Page

`/module/scripts`, one shared page for all themes (no per-theme fork). The layout
follows the Notes page: a list rail on the left, the selected script on the right.

- **List**: name, engine tag, deployment badge, trust badge (`UNKNOWN` /
  `MISSING` / running), search, new / import / link actions.
- **Detail**: name, description, engine, entry (managed or linked), argv, cwd,
  timeout, env, deploy toggle, and `RUN` / `CANCEL`.
- **Editor**: CodeMirror with `@codemirror/lang-python` (new dependency) for
  managed scripts; linked scripts show a read-only preview and a `REVEAL` action
  that opens the system file manager. Saving from this editor is a **local**
  approval — see [security](security.md).
- **Run panel**: last N runs with exit code, duration, stdout / stderr. Output is
  text only, never rendered as HTML.
- **Libraries**: the env's installed package list, install / uninstall, and the
  per-script `MISSING` import check. Package management is env-wide, not
  per-script.
- **Trust banner**: an unknown script cannot run; the banner explains why and
  opens the approval dialog.

All surfaces are built from the shared UI primitives (`src/renderer/src/ui/`) with
semantic tokens; material themes restyle through `themes/*-ui.css`. The page needs
its own capture group and fixture before it can pass the theme gate.

## Script states

| State | Meaning | Can run |
| --- | --- | --- |
| `trusted` | Fingerprint is in the machine ledger | yes |
| `unknown` | New content from Workspace sync / import, or edited outside Ditto | no |
| `missing` | Managed entry file or linked path cannot be resolved | no |

Deployment is independent of trust: a deployed but unknown script is not in the
command catalog at all, so it has no palette entry and no global shortcut.

## What v1 does

- create / edit / delete a managed script, link one from disk
- run, cancel, timeout, capture output, keep a bounded history
- install / uninstall packages in Ditto's own env, check missing imports
- unknown-script approval with content preview and a risk declaration
- deploy a trusted script to the command catalog and bind `App` or `System` scope

## What v1 does not do

- no Ditto context for scripts (current task / note / selection). Scripts do
  receive `DITTO_LOCAL_SERVER_URL` / `DITTO_LOCAL_SERVER_TOKEN` /
  `DITTO_MESSAGE_BOX_URL` while the LocalServer is running and can call the
  MessageBox API; a read-only `/api/v1/context` route remains a future item in
  [TODO.md](../../../TODO.md).
- no engines other than Python (the adapter boundary is `engine` + entry, but no
  JS / Lua runner is built)
- no scheduling / cron, no background daemons, no stdin prompting
- no script marketplace, no remote download, no auto-update of script code
- no sandbox: a script runs with the user's own permissions

## File map

| Concern | Path |
| --- | --- |
| Shared schema / sanitize / fingerprint input | `src/shared/scripts.ts` |
| Workspace store, trust ledger, links, run history | `src/main/tools/scripts/` (next) |
| Interpreter, venv, pip, spawn | `src/main/tools/python/` (next) |
| IPC contract | `src/shared/ipc.ts`, `src/preload/index.ts` |
| Feature store + page | `src/renderer/src/features/scripts/`, `src/renderer/src/views/scripts/` |
| Command provider | `src/renderer/src/features/scripts/commands.ts` |
| Theme material | `src/renderer/src/themes/*-ui.css` |

## IPC surface

The renderer only sends ids and drafts; main owns paths, files and the ledger.

| Channel | Purpose |
| --- | --- |
| `scripts.state` | document + per-script `{ trust, running, missingImports }` |
| `scripts.save` | create / update a definition, write a managed entry file, approve local saves |
| `scripts.remove` | delete definition + managed directory (path validated in main) |
| `scripts.import` | copy a picked `.py` file into `scripts/<id>/` as a new unknown script |
| `scripts.link` / `scripts.unlink` | pick / forget a machine-local entry for linked mode |
| `scripts.approve` | write the fingerprint to `trust.json` |
| `scripts.runs` | bounded run history for one script |
| `scripts.reveal` | reveal the entry in the system file manager |
| `scripts.onChanged` | push after a Workspace sync / switch so the page and catalog refresh |

## Related

- [storage](storage.md), [security](security.md), [commands](commands.md)
- [Python environment](../../tools/python-env.md)
- [Command system](../../tools/commands.md)
