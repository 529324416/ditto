# Scripts security

Scripts is the first Ditto feature where Workspace data is executable. A Workspace
can be pulled from Git cloud, restored from `.ditto` or synced from a folder —
which makes every one of those transports a potential code channel. The rule is
simple: **content that arrived from outside and was never approved on this machine
does not run.** The user is warned, not blocked; approval is one click and it is
recorded per machine.

## Threat model

| Threat | Mitigation |
| --- | --- |
| Cloud / imported Workspace silently adds or edits a script | New content has no fingerprint in the ledger → `unknown`, cannot run, no palette entry, no shortcut |
| Cloud edits argv / cwd / env / timeout to run something else | Those fields are part of the fingerprint, so a change is a new unknown content |
| Cloud swaps `entry` to another file inside the same directory | `entry` is part of the fingerprint |
| Cloud adds a helper module imported by the entry | Every file in a managed directory is hashed |
| A synced Workspace points a linked script at an arbitrary host file | Linked paths are machine-local; a foreign Workspace has no link and loads as `missing` |
| Hand-edited `trust.json` | The file is machine-local and user-owned; there is nothing to protect against the user |

Not mitigated, by design: a script the user approved can do anything the user can
do. There is no sandbox, no permission model, no network restriction.

## What "approved" means

Trust is a fingerprint, not a flag. It covers exactly what will execute:

| Part of the fingerprint | Why |
| --- | --- |
| `engine` | a different runtime is different code execution |
| `mode` + `entry` | which file runs |
| managed directory manifest (`relativePath:sha256` of every file, sorted) | content and the helper files it can import |
| linked absolute path | which external file runs (its content is not hashed, see below) |
| `args` | argv is part of the invocation |
| `cwd` | relative paths inside the script resolve from it |
| `env` | injected variables can change behaviour |
| `timeoutMs` | not executable, but part of the stored spec |

Deliberately **not** in the fingerprint: `name`, `description`, `order`, `deploy`.
Renaming a script or deploying it must not ask for approval again.

`src/shared/scripts.ts` exposes `scriptFingerprintSource()`; main hashes the
returned canonical string with sha256. File hashing is cached per file by
`mtimeMs` + size so a 100 MB script directory is not re-read on every run.

## States

| State | Condition | Executable |
| --- | --- | --- |
| `trusted` | fingerprint is in `<userData>/scripts/trust.json` | yes |
| `unknown` | fingerprint is not in the ledger | no |
| `missing` | entry file / directory / linked path cannot be resolved | no |

Deployment is orthogonal: a deployed unknown script is left out of the command
catalog entirely, so a leftover global accelerator is dropped at the next sync.

## How a script becomes known

| Origin | Result |
| --- | --- |
| Created in Ditto, or code saved for an already trusted script | Approved automatically (`approvedVia: 'local'`) |
| Code saved for an `unknown` script | **Not** approved — saving must not bypass the declaration |
| Imported from a file / linked on this machine | `unknown` until the user approves it in the page |
| Arrives through Folder cloud, Git cloud or `.ditto` | `unknown` |
| Content changes outside Ditto (Explorer, external editor, `git pull`) | Fingerprint changes → `unknown` again |
| Same content re-arrives on a machine that already approved it | `trusted` — trust is content-addressed, not path-addressed |

Linked mode trusts the **path**, not the content: the file is machine-local and
cannot be changed by Workspace sync, so re-approving on every local edit would be
pure friction. The approval dialog says so explicitly.

## Approval flow

The page shows an `UNKNOWN` badge and the reason (imported / changed on disk /
linked file). Running, deploying or binding it is disabled. `REVIEW` and `RUN`
open the same dialog:

1. Script name, engine and origin (`managed` inside the Workspace, or the linked
   path).
2. Read-only code preview (capped, with a `REVEAL` link for the full file) and the
   execution spec: argv, cwd, env, timeout.
3. The declaration: *"This script will run on this computer with your user
   permissions and can read, modify or delete your files and network data. Only
   approve scripts you trust."*
4. `APPROVE & RUN` — the checkbox is required — writes the fingerprint to the
   ledger and then executes. `CANCEL` leaves the script unknown.

The dialog is the only place that writes `trust.json`; a Workspace sync never
does. Approving without running is available from the detail view.

## Enforcement points

1. **Main, at execution** — the authoritative check. `python.run` recomputes the
   fingerprint immediately before spawning and refuses unknown content with a
   typed error. A stale catalog cannot bypass it.
2. **Catalog** — the renderer's command provider lists only trusted, deployed
   scripts. Unknown scripts have no palette entry, so they cannot be bound.
3. **Global shortcut table** — main only registers accelerators present in the
   synced `system` table, which is built from the same filtered catalog.
4. **Page** — buttons disabled with the reason shown; the run panel never starts a
   process for an unknown script.

## Related

- [storage](storage.md) for the ledger file and layout
- [commands](commands.md) for the global shortcut path
- [Python environment](../../tools/python-env.md) for the spawn contract
