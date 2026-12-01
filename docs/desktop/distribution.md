# Windows identity and distribution

Ditto is packaged as a per-machine NSIS installer for Windows. This page records the
application identity, the build chain and the packaging contract.

## Identity

- `appId`: `dev.ditto.desktop`
- `productName` / app name: `Ditto`
- package `build` config mirrors the same identity
- packaged userData stays under the Ditto application data directory

## Build chain

- `build.bat` is a thin entry point for `npm run dist:win`: it checks Node / npm,
  runs `python:fetch` (a no-op when the base is already unpacked), runs
  `typecheck`, runs `electron-vite build`, then calls
  `electron-builder --win nsis --x64 --publish never`.
- `build.bat -v <version>` (or `--version <version>`) first runs
  `build/set-version.mjs`: it validates the semantic version and writes it to
  `package.json` and `package-lock.json`, so the app metadata, installer name and
  artifact all share it. Without the flag the current `package.json` version is
  used. The change is persistent and is meant to be committed with the release.
- It writes `release/Ditto-<version>-Setup.exe.sha256` from the finished
  installer and fails when the artifact name does not match the resolved version.

## Packaging contract

- `package.json` owns the packaging contract: `appId: dev.ditto.desktop`,
  `productName: Ditto`, `directories.output: release`,
  `files: ["out/**/*", "package.json"]`, `asar: true`, a custom unpacked Electron
  distribution and a per-machine NSIS target.
- The packaged main process is `out/main/index.js` inside `app.asar`; the custom
  `ditto://app/` protocol resolves `../renderer` relative to `__dirname`, so the
  same renderer path works from `out/` and from `resources/app.asar/out/`.
- The Python base is an `extraResources` entry (`vendor/python-env` →
  `resources/python-env`), because an interpreter cannot run from inside an asar
  archive. It is read-only at runtime; the writable venv lives in `<userData>` and
  is created by the user from the Python env page.

## Installer

- NSIS is per-machine (`nsis.perMachine: true`): the installer installs for all
  users under Program Files and always requests administrator approval (UAC) on
  launch. `build.bat` fails when that flag is not `true`, so the elevation
  requirement cannot be dropped by accident.
- The assisted installer still allows choosing the install directory and creates
  desktop / start-menu shortcuts.
- Uninstalling keeps `%APPDATA%/Ditto`; workspace folders are external and are
  never touched by the installer.
- Builds are unsigned; Windows SmartScreen may warn about an unknown publisher.
- Distribution is the NSIS installer only; the build does not produce a portable
  directory.

## Related documents

- [Desktop shell](shell.md) covers window state under `<userData>`.
- [Layer contracts](boundaries.md) cover the typed preload and renderer boundary
  the packaged build runs behind.
