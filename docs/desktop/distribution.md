# Windows identity and distribution

Ditto is packaged as a per-user NSIS installer for Windows. This page records the
application identity, the build chain and the packaging contract.

## Identity

- `appId`: `dev.ditto.desktop`
- `productName` / app name: `Ditto`
- package `build` config mirrors the same identity
- packaged userData stays under the Ditto application data directory

## Build chain

- `build.bat` is a thin entry point for `npm run dist:win`: it checks Node / npm,
  runs `typecheck`, runs `electron-vite build`, then calls
  `electron-builder --win nsis --x64 --publish never`.
- It also rewrites `release/Ditto-0.1.0-Setup.exe.sha256` from the finished
  installer.

## Packaging contract

- `package.json` owns the packaging contract: `appId: dev.ditto.desktop`,
  `productName: Ditto`, `directories.output: release`,
  `files: ["out/**/*", "package.json"]`, `asar: true`, a custom unpacked Electron
  distribution and a per-user NSIS target.
- The packaged main process is `out/main/index.js` inside `app.asar`; the custom
  `ditto://app/` protocol resolves `../renderer` relative to `__dirname`, so the
  same renderer path works from `out/` and from `resources/app.asar/out/`.

## Installer

- NSIS is per-user (`perMachine: false`), allows choosing the install directory
  and creates desktop / start-menu shortcuts.
- Uninstalling keeps `%APPDATA%/Ditto`; workspace folders are external and are
  never touched by the installer.
- Builds are unsigned; Windows SmartScreen may warn about an unknown publisher.
- Distribution is the NSIS installer only; the build does not produce a portable
  directory.

## Related documents

- [Desktop shell](shell.md) covers window state under `<userData>`.
- [Layer contracts](boundaries.md) cover the typed preload and renderer boundary
  the packaged build runs behind.
