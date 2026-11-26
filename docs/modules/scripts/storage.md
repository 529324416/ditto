# Scripts storage

Script definitions are Workspace data so they travel with the Workspace; script
code is either managed inside the Workspace or linked to a machine-local file.
Trust, run history and links are machine-level.

## Workspace layout

```text
<Workspace>/
  scripts/
    .ditto/
      scripts.json          # schema 1: ScriptsDocument (definitions only)
    <scriptId>/             # managed scripts
      main.py               # entry, or any relative path recorded in `entry`
      helper.py             # every file in the directory is part of the fingerprint
```

- `scripts/` is a native tree like `notes/`, not a `modules/<id>.json` document.
  It is deliberately outside `modules/`: code files are the payload and the
  hidden sidecar holds the metadata, mirroring `notes/.ditto/notes.json`.
- The document is only definitions. Run output, trust and the linked absolute
  path never enter the Workspace, because they are machine facts.
- Deleting a script deletes its directory and its record. Deleting a managed
  directory outside Ditto turns the record into `missing`; it is not silently
  recreated.
- Linked scripts have no directory. `scripts.json` stores `mode: 'linked'` and an
  empty `entry`; the absolute path lives in `<userData>/scripts/links.json`
  keyed by script id.

## Document

`sanitizeScriptsDocument` in `src/shared/scripts.ts` is the single validator; main
and renderer both import it. A hand-edited document degrades to the entries that
can still be understood, never throws.

| Field | Rule |
| --- | --- |
| `id` | `[a-z0-9][a-z0-9-]{7,63}`; command id becomes `script.<id>` |
| `name` | 1–80 visible characters |
| `engine` | `python` in schema 1 |
| `mode` | `managed` / `linked` |
| `entry` | managed only: relative, forward slashes, ≤ 4 segments, no dot segments, `.py` for Python |
| `args` | ≤ 32 items, ≤ 1024 chars each, no NUL |
| `cwd` | `script` or `workspace` |
| `env` | ≤ 32 entries, identifier names, `DITTO_*` / `PYTHON*` reserved |
| `timeoutMs` | clamped to 1 s – 1 h, default 60 s |
| `deploy` | input to the command catalog, not part of the trust fingerprint |
| `order` | 0–9999, list ordering |

Schema bumps when a new engine or a breaking field change lands; unknown engines
are dropped rather than guessed.

## Machine-level files

```text
<userData>/scripts/
  trust.json     # schema 1: approved fingerprints (see security.md)
  links.json     # { schemaVersion, links: { <scriptId>: "<absolute path>" } }
  runs.json      # bounded run history, 20 per script / 256 KiB total
```

- `links.json` is keyed by script id, so a Workspace that arrives on another
  machine simply has no link for its linked scripts: they load as `missing` and
  the user re-points them. Absolute host paths therefore never enter the
  Workspace, and a synced Workspace cannot redirect execution to a file on the
  receiving machine.
- `runs.json` stores exit code, duration, timeout flag and the capped output. It
  is a convenience for the page; nothing else reads it.
- Both files are machine-level, like `commands.json`. They are not part of
  `.ditto`, Folder cloud, Git cloud or `ditto-config`.

## Sync integration

Adding a Workspace folder is not free: every transport enumerates its roots
explicitly. All of these are implemented together, or scripts silently fail to
travel (or worse, travel without being re-checked):

| File | Change |
| --- | --- |
| `src/main/tools/workspace-archive.ts` | `ALLOWED_ROOTS` + `scripts`; walk into the ZIP; restore on import; metadata validation |
| `src/main/tools/folder-snapshot.ts` | `syncTree` for `scripts` in both `buildFolderSnapshot` and `applyFolderSnapshot` |
| `src/main/tools/git-sync/git-engine.ts` | `scripts` in the changed / staged / clean path lists |
| `src/main/tools/git-sync/remote.ts` | remote tree validation accepts `scripts/.ditto/scripts.json` and `scripts/<id>/**` |
| `src/main/tools/git-sync/manager.ts` | copy `scripts/` into the staging folder and remove it on failed adopt |
| `src/main/tools/git-sync/backup.ts`, `workspace-manager.ts` | include `scripts/` in pre-pull / pre-import backups and `.ditto` restore |
| `src/shared/git-sync.ts` | `GIT_SYNC_SYNC_PATH_SCRIPTS`, `GIT_SYNC_MAX_SCRIPT_FILES` |

Enforcement does not depend on these hooks: trust is re-computed from disk at run
time, so a script that arrives through any path is unknown until approved even if
a transport forgot to notify the renderer.

## Workspace switching

- Switching flushes pending script edits, then reloads the document and re-registers
  the command provider.
- Linked scripts from the previous Workspace keep their `links.json` entry (ids are
  stable and cheap to keep); they are simply not loaded.
- A command binding override for a script that is not in the current Workspace
  stays as an inert orphan in `commands.json`, which the command sanitizer already
  tolerates. It comes back if the script returns.

## Related

- [security](security.md) for the fingerprint and approval rules
- [commands](commands.md) for deployment
- [Workspace](../../desktop/workspace.md) for the surrounding layout
- [import / export](../../desktop/import-export.md), [folder cloud](../../desktop/cloud-folder-sync.md),
  [Git cloud](../../desktop/git-cloud-sync.md)
