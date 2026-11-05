# External Links

Opening a link in the system browser is the one narrow escape hatch from the renderer. The URL is validated by the shared contract and validated again in the main process before Electron sees it.

## Layer map

- contract/validator: `src/shared/links.ts`; renderer client: `src/renderer/src/tools/external.ts`
- IPC bridge: `window.ditto.shell.openExternal(url)` → `ditto:shell:open-external`
- main adapter validates again with `sanitizeExternalUrl` before calling Electron `shell.openExternal`

```text
renderer client → window.ditto.shell.openExternal(url) → ditto:shell:open-external
        ↓
main adapter: sanitizeExternalUrl → Electron shell.openExternal
```

## Validation contract

- absolute `http(s)` URLs only
- maximum 2048 characters
- no credentials in the URL
- `normalizeExternalUrl` adds `https://` before validation
- this is intentionally narrow: the renderer cannot launch arbitrary protocols, executables or files; a feature that needs a new URL kind must extend the shared allow-list explicitly

## Consumers

- Tasks: the link chip and the task settings modal. See [task editing](../modules/tasks/editing.md)
- Notes: inline links in the editor. See [notes multimedia](../modules/notes/multimedia.md)
