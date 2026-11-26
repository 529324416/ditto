# Configuration export

Configure (`/settings/configure`) exports machine-level Ditto preferences as a
small JSON document and imports them back. It is intentionally separate from
the Workspace archive: it never contains `modules/`, Notes files, Files blobs or
Workspace content.

## Format

```text
{
  "format": "ditto-config",
  "version": 1,
  "scope": "app" | "workers" | "notes" | "tasks" | "files" | "all",
  "exportedAt": "ISO timestamp",
  "data": { …sections for this scope… }
}
```

Every file carries a bundle subset, so the same reader handles one section and
the full profile:

- `app`: `{ settings: AppSettings, wallpaper: WallpaperState, techwearBackdrop, studioColors }` —
  `AppSettings` carries theme / mode and the machine-level interface fonts
  (`uiFonts.body` / `uiFonts.mono`, each `{ font, fallback }`; empty `font`
  means the theme default). Font entries are family names, not embedded font
  files; importing on a machine without that family falls through the configured
  fallback and the system / CJK tail. Command keybindings live in `<userData>/commands.json`
  and are deliberately **not** part of the App section yet (follow-up;
  importing a profile must never silently rebind global shortcuts)
- `workers`: `{ workers: WorkerConfigDocument, ai: AiConfig, configures: AiConfigure[] }` —
  Worker bindings, every provider's base URL / model / **plaintext API key**, and
  the machine-level [DittoAIConfigure](../tools/ai-configure.md) presets.
  `configures` is optional when reading: a file without it leaves the current
  presets untouched.
- `modules.notes` / `modules.tasks` / `modules.files`: `{ preferences }`, a map
  of the module's machine-local `localStorage` keys to their stored strings

The App section also carries the wallpaper bytes as a data URL (`png`, `jpeg`
or `webp`), because the exported profile may be imported on a machine where the
original file path does not exist. Techwear's custom backdrop is already a
localStorage data URL. `studioColors` is the optional Studio palette override:
`{ dark?: { primary, accent, secondary }, light?: { … } }`, stored under
`ditto:studio:colors`, with every value validated as `#rrggbb`.

## Scopes and files

| Scope | File | Includes |
| --- | --- | --- |
| `app` | `ditto-config-app-<timestamp>.json` | theme / mode / interface fonts / wallpaper / Techwear backdrop / Studio palette |
| `workers` | `ditto-config-workers-<timestamp>.json` | WorkerHub config + AI provider config + AI configures |
| `notes` | `ditto-config-notes-<timestamp>.json` | typography, outline, Canvas, tree layout prefs |
| `tasks` | `ditto-config-tasks-<timestamp>.json` | FLOW prefs / viewports (the old browse-mode key is accepted on import but no longer exported) |
| `files` | `ditto-config-files-<timestamp>.json` | library grid / list view |
| `all` | `ditto-config-all-<timestamp>.json` | all of the above in one file |

`all` also produces the cross-section file accepted by every per-section import
button (the reader applies only the section the button owns).

## Implementation

- shared format / types: `src/shared/config.ts`
- file dialogs and size caps: `src/main/config-io.ts` (80 MB JSON cap)
- wallpaper restore: `applyWallpaperData()` in `src/main/wallpaper.ts` copies the
  image into `<userData>/wallpapers/` and updates `wallpaper.json`
- gather / validate / apply: `src/renderer/src/stores/config.ts`
- page: `src/renderer/src/views/settings/ConfigureSettings.vue`

## Import rules

- the selected file must parse as JSON, carry `format: ditto-config`, a
  supported version and a known scope; a per-section import accepts its own
  scope or an `all` file
- the requested sections are validated before anything is written:
  - theme id / mode are checked against the available theme definitions;
    interface font families are normalized (length / control characters) and an
    absent or empty family falls back to the theme token
  - wallpaper / backdrop data URLs must be `png` / `jpeg` / `webp` base64 and
    stay inside the size caps
  - Studio palette entries must be known modes (`dark` / `light`) with three
    `#rrggbb` values; an absent or empty palette is allowed and clears the
    machine-local override
  - Worker and AI documents are structurally checked and passed through
    `sanitizeWorkerConfigDocument` / `sanitizeAiConfig`
  - `workers.configures` entries go through `sanitizeAiConfigureDocument`; a
    malformed entry rejects the import, and the store restores exactly one
    default after applying
  - module preference keys must belong to that module's allow-list, values must
    be strings, and known JSON values must parse
- any failure raises `ConfigImportError`; the page shows the reason inline and
  sends an `INVALID CONFIG DATA` notice, and nothing is applied
- a successful import writes the configuration through the normal channels
  (`settings.update`, `wallpaper.apply` / `clear`, `ai.updateConfig`,
  `workers.updateConfig`, `localStorage`) and reloads the renderer so every
  module hydrates from its standard path. A session flag makes the Configure
  page report the completed import after the reload

## Security / scope notes

- the exported Worker section contains **plaintext API keys** and the
  DittoAIConfigure system prompts; the page warns about this and the file should
  be treated like a credential
- configuration is machine-level, not Workspace data: it is not included in
  `.ditto`, cloud sync or module backups, and importing it does not touch the
  current Workspace
- permanent module data such as Notes documents, Tasks documents, Files blobs,
  icon-pool SVGs and Worker logs is out of scope
- AI chat appearance (`ditto:ai-chat:appearance`) is machine-local and not part
  of this profile yet; exporting / importing does not change it
