# Python environment

The PythonEnv tool layer gives Ditto one Python interpreter it owns, instead of
borrowing whatever `python.exe` happens to be on `PATH`. It ships a read-only base
and creates a writable venv **only when the user asks for it**; nothing is
provisioned in the background.

> Status: the base, venv creation, pip management, the tool page and IPC landed.
> Script execution and the import check belong to the Scripts phase and are
> documented at the end as contracts.

## Why an owned interpreter

- On Windows, `python.exe` in `PATH` is very often the Store alias under
  `%LOCALAPPDATA%\Microsoft\WindowsApps`. Spawning it opens the Microsoft Store
  instead of running anything, so a global shortcut looks like it did nothing.
- A script must not break because the machine has Python 3.10 instead of 3.12, or
  because another project pinned a different version of a package.
- Packages cannot live next to the app: the install directory is read-only in
  some setups and is replaced on upgrade.

## What ships, what lives where

```text
<install>/resources/python-env/     # base interpreter (read-only, pinned)
<userData>/python/
  settings.json                     # schema 1: pip index URL + default timeout
  state.json                        # base version + created / rebuilt timestamps
  packages.json                     # pip install history, replayed on rebuild
  env/                              # venv, created by the page button
    Scripts/python.exe
    Lib/site-packages/
```

- **Base** is a `python-build-standalone` win-x64 `install_only` build: full
  standard library plus working `pip` and `venv`. The official embeddable zip is
  rejected because it ships no `pip`, no `venv` and no `ensurepip`, and needs its
  `pythonXY._pth` hand-edited before any package can be installed.
- `npm run python:fetch` downloads the archive at build time, verifies it, unpacks
  it into `vendor/python-env/` (git-ignored) and records `version` / `url` /
  `sha256` in `vendor/python-env.json`. `npm run dist:win` runs it before
  packaging; electron-builder copies the folder through `extraResources`.
  Nothing is downloaded at app runtime, and the packaged app only reads
  `process.resourcesPath/python-env`.
- **Environment** is a `venv` under `<userData>/python/env`, created from the base
  by the page's `INITIALIZE ENVIRONMENT` button (roughly 2–5 s). It is not a copy
  of the standard library: isolation comes from its own `site-packages` and its
  own `pip`, and it never touches the machine's Python.

## The page — `#/tools/python`

A tool-layer page (command palette: *Python Environment*, Settings → Tools card).
It is the only place that creates, repairs or deletes the environment.

| Base | Environment | What the page offers |
| --- | --- | --- |
| found | `absent` | `INITIALIZE ENVIRONMENT`, logs, pip settings |
| found | `ready` | `OPEN FOLDER`, `REBUILD…` (confirms), package list, `INSTALL` |
| found | `broken` | `REPAIR ENVIRONMENT` (recreates the venv, replays packages) |
| missing | — | the button is disabled with the `npm run python:fetch` hint |

- Status cards show `BASE`, `ENV` and the installed package count; facts list the
  base version, both directories and the resolved interpreter path.
- Every operation prints its full command line and output into a log panel, so
  the user can see what ran rather than trusting a spinner.
- Rebuild deletes the venv, recreates it and reinstalls the specs recorded in
  `packages.json`. A failed pip reinstall keeps the recorded spec so the user can
  retry. The same repair path is offered when `state.json` records a base version
  that differs from the running base, because compiled packages do not survive a
  base upgrade.
- Machine-level, not Workspace data: switching Workspaces never touches the env.

## Library management

The env's own `pip` is the only installer; Ditto never runs `pip` from the system
interpreter.

- **Installed list**: `python -m pip --isolated list --format=json --disable-pip-version-check`.
- **Install**: `python -m pip --isolated install --disable-pip-version-check --no-input
  <spec>...` plus `--index-url` when configured. On success the spec is recorded
  in `packages.json` (one entry per distribution, newest wins).
- **Uninstall**: `python -m pip --isolated uninstall -y <name>`; the matching recorded spec
  is removed.
- `--isolated` is deliberate: the machine's user / global `pip.ini` and `PIP_*`
  environment variables are ignored, so a stale or unreachable mirror cannot
  override the app's index. An empty `pipIndexUrl` therefore really means PyPI;
  a configured URL is passed as `--index-url` and remains authoritative.
- The failure notification shows pip's `ERROR:` lines plus the effective index
  (`PyPI (default)` or the configured URL); the operation log keeps the full
  command, index and output, including pip's own "No matching distribution"
  message when the index is unreachable.
- Every pip operation is serialized through one queue; a second request waits
  instead of racing. Output is capped like a script run and the operation times
  out after 10 minutes (`PYTHON_ENV_PIP_TIMEOUT_MS`).
- Specs are passed as argv, never through a shell. The shared guard accepts
  distribution names, version specifiers and extras, and rejects paths,
  whitespace tricks and NUL.

## Import check — next (Scripts)

The library panel will ask the env which third-party modules a script imports but
cannot find:

- The probe is passed with `-c` (a string constant in main, no extra asset to
  package). It parses the entry file with `ast`, collects top-level `import` /
  `from … import` names, drops relative imports, filters names present in
  `sys.stdlib_module_names`, then maps the rest to installed distributions with
  `importlib.metadata.packages_distributions()`.
- The result is advisory: dynamic imports, optional dependencies and
  `try/except ImportError` are invisible to it.

## Run contract — next (Scripts)

The renderer never executes code and never sees host paths. Main resolves the
script entry, checks its trust fingerprint, spawns, and streams the result.

- **Spawn**: `spawn(envPython, [absoluteEntry, ...args], { cwd, env, shell: false,
  windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })`. No shell, no `PATH`
  lookup for the interpreter.
- **Environment**: a strict allow-list (`SystemRoot`, `windir`, `SystemDrive`,
  `TEMP`, `TMP`, `USERPROFILE`, `APPDATA`, `LOCALAPPDATA`, `COMSPEC`, `PATHEXT`,
  `PROCESSOR_ARCHITECTURE`, `PATH` prefixed with the env's `Scripts` directory),
  plus `PYTHONUTF8=1`, `PYTHONUNBUFFERED=1`, `PYTHONIOENCODING=utf-8`,
  `PYTHONDONTWRITEBYTECODE=1`, `DITTO_SCRIPT_ID`, `DITTO_SCRIPT_NAME`,
  `DITTO_WORKSPACE`, `DITTO_APP_VERSION`, and — while the LocalServer is running —
  `DITTO_LOCAL_SERVER_URL`, `DITTO_LOCAL_SERVER_TOKEN`, `DITTO_MESSAGE_BOX_URL`.
  The script's own env entries are added last; `DITTO_*` and `PYTHON*` names are
  reserved. `PYTHONDONTWRITEBYTECODE` keeps generated `.pyc` caches out of a
  managed script directory, because the trust fingerprint covers every file
  there.
- **Temp directory**: `TEMP` and `TMP` are forced to `<userData>/scripts/tmp`
  after the script's env entries. The directory is created before spawn, so a
  missing or unusable host temp directory cannot break `tempfile` in a script.
- **Timeout**: 1 s – 1 h, default 60 s. On timeout the whole process tree is killed
  (`taskkill /PID <pid> /T /F` on Windows, because `kill()` leaves grandchildren
  behind).
- **Concurrency**: a script is single-flight; triggering it again while it runs is
  a no-op with a notice.
- **Output**: stdout / stderr decoded as UTF-8, capped at 64 KiB each with a
  `…[truncated]` marker, stored with the run record.

## Settings

`<userData>/python/settings.json`, edited on the page:

| Key | Meaning |
| --- | --- |
| `pipIndexUrl` | pip `--index-url`; empty means PyPI. Must be `http(s)`. Passed explicitly because pip runs with `--isolated`. |
| `defaultTimeoutMs` | default timeout for new script definitions, 1 s – 1 h |

A `system` interpreter mode is deliberately **not** implemented yet: the bundled
env is the only path, so there is no silent fallback to an unknown Python.

## IPC surface

Everything goes through the typed preload bridge (`src/shared/ipc.ts`). The
renderer passes pip specs and names only; main resolves every path.

| Channel | Result |
| --- | --- |
| `pythonEnv:status` | `PythonEnvStatus` (base / env state / paths / settings) |
| `pythonEnv:initialize` | creates the venv, replays packages, returns `{ ok, log, status }` |
| `pythonEnv:rebuild` | deletes and recreates the venv |
| `pythonEnv:reveal` | reveals the interpreter in the system file manager |
| `pythonEnv:packages` | `{ name, version }[]` from `pip list` |
| `pythonEnv:install` / `pythonEnv:uninstall` | pip operation + updated status |
| `pythonEnv:get-settings` / `pythonEnv:update-settings` | sanitized machine settings |

There is no `ensure`-on-boot call: a missing environment is a valid, idle state.

## Limits

| Item | Limit |
| --- | --- |
| venv creation | 3 min timeout, one at a time |
| pip operations | serialized, 10 min timeout |
| package specs | 100 per record, 120 chars each |
| operation log | 64 KiB per operation |
| import check | 5 s timeout (next phase) |

## Related

- [Scripts module](../modules/scripts/overview.md), [storage](../modules/scripts/storage.md),
  [security](../modules/scripts/security.md), [commands](../modules/scripts/commands.md)
- [Command system](commands.md), [Layer contracts](../desktop/boundaries.md),
  [Distribution](../desktop/distribution.md)
