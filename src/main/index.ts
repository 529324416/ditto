import { getFonts } from 'font-list'
import { execFile } from 'node:child_process'
import { createReadStream, readFileSync } from 'node:fs'
import { readFile, open, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, sep } from 'node:path'
import { Readable } from 'node:stream'
import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  powerMonitor,
  protocol,
  safeStorage,
  screen,
  session,
  shell,
  Tray
} from 'electron'
import type { OpenDialogOptions, SaveDialogOptions } from 'electron'
import trayIconPath from '../../build/tray.png?asset'
import { APP_ID, APP_NAME } from '../shared/app'
import { IPC_CHANNELS } from '../shared/ipc'
import { isInlineSafeFilesMime, filesProtocolUrl, parseFilesProtocolId, parseFilesThumbnailProtocolId, FILES_THUMBNAIL_MAX_SIZE, type FilesFile, type FilesThumbnailKind } from '../shared/files'
import { sanitizeExternalUrl } from '../shared/links'
import { DITTO_LINK_ASSET_HOST, formatDittoLink, parseDittoLink } from '../shared/ditto-link'
import type { AppMeta, AppSettings } from '../shared/settings'
import {
  MODULE_EXPORT_FORMAT,
  MODULE_EXPORT_FORMAT_VERSION,
  MODULE_FILE_EXTENSION,
  WORKSPACE_ARCHIVE_MAX_BYTES,
  WORKSPACE_MAX_IMPORT_BYTES,
  isModuleBundle,
  isWorkspaceBundle,
  moduleExportFileName,
  workspaceExportFileName,
  type WorkspaceImportPickResult
} from '../shared/workspace'
import { getSettings, initSettings, updateSettings } from './settings'
import {
  flushWindowState,
  getInitialWindowSize,
  getWindowState,
  initWindowState,
  trackWindowState
} from './window-state'
import { IconLibrary } from './tools/icon-library'
import { PythonEnvService } from './tools/python/service'
import { ScriptsStore } from './tools/scripts/store'
import type { PythonEnvSettings } from '../shared/python-env'
import type { ScriptDraft } from '../shared/scripts'
import { SCRIPT_COMMAND_PREFIX, scriptIdFromCommandId } from '../shared/scripts'
import { AiService } from './tools/ai/service'
import { AiAttachmentService } from './tools/ai/attachments/service'
import { AiSessionStore } from './tools/ai/sessions/store'
import { AiConfigureStore } from './tools/ai/configures/store'
import { AiContextBroker } from './tools/ai/context/broker'
import { AiNotesEditBroker } from './tools/ai/context/edit-broker'
import { AiPdfBroker } from './tools/ai/context/pdf-broker'
import { AiSessionRuntimeService } from './tools/ai/runtime/service'
import { WebSearchService } from './tools/web-search/service'
import { WebSearchConfigStore } from './tools/web-search/config-store'
import { webSearchPageUrl } from '../shared/web-search'
import { TranslateConfigStore } from './tools/translate/config-store'
import { TranslateService } from './tools/translate/service'
import { LocalServerService } from './tools/local-server/service'
import { McpRoute } from './tools/local-server/routes/mcp'
import { CliRoute } from './tools/local-server/routes/cli'
import { CliTasksBroker } from './tools/cli/tasks-broker'
import { DittoCliService } from './tools/cli/service'
import { CliNotesBroker } from './tools/cli/notes-broker'
import { NotesCliService } from './tools/cli/notes-service'
import { MessageBoxManager } from './tools/message-box/manager'
import { GeneralToolbarService } from './tools/general-toolbar/service'
import { MessageBoxRoute } from './tools/message-box/route'
import { isLocalServerRouteId } from '../shared/local-server'
import { isAiProviderId } from '../shared/ai'
import { aiSessionIdFromPath, type AiSessionEnvelope } from '../shared/ai-session'
import { NoticeBus } from './notices'
import { WorkerService } from './workers/service'
import { WorkspaceManager, type CloudSyncAdapter, type WorkspaceRepository } from './tools/workspace-manager'
import { NotesStore } from './tools/notes-store'
import type { NotesExportPdfResult } from '../shared/notes'
import { FilesStore } from './tools/files-store'
import { FilesThumbnailer } from './tools/files-thumbnailer'
import { CommandService } from './tools/commands'
import { PanelManager } from './tools/panels'
import { qaHooks, qaTrashItem } from './tools/qa-hooks'
import { PANEL_COMMAND_IDS, PANEL_IDS } from '../shared/panels'
import { GitSyncConfigStore } from './tools/git-sync/config-store'
import { GitEngine } from './tools/git-sync/git-engine'
import { GitSshKeyStore } from './tools/git-sync/key-store'
import { GitProxyStore } from './tools/git-sync/proxy-store'
import { GitSyncManager } from './tools/git-sync/manager'
import { GitSyncService } from './tools/git-sync/service'
import type {
  GitSyncConnectionInput,
  GitSyncReason,
  GitSyncResult,
  GitSyncSyncInput
} from '../shared/git-sync'
import { isWorkerId, type WorkerId } from '../shared/workers'
import { chooseWallpaper, clearWallpaper, getWallpaper, applyWallpaperData } from './wallpaper'
import { exportConfigFile, importConfigFile } from './config-io'

app.setName(APP_NAME)

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'ditto',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  },
  {
    scheme: 'ditto-file',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  },
  {
    scheme: 'ditto-thumb',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  },
  {
    scheme: 'ditto-pdf',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
])

if (!app.isPackaged) {
  // Keep Chromium's writable profile inside the workspace during development.
  app.setPath('userData', join(process.cwd(), '.ditto-data'))
}

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
let workerService: WorkerService | null = null
let gitSyncService: GitSyncService | null = null
let commandService: CommandService | null = null
let panelManager: PanelManager | null = null
let webSearchService: WebSearchService | null = null
let localServerService: LocalServerService | null = null
let messageBoxManager: MessageBoxManager | null = null
let generalToolbarService: GeneralToolbarService | null = null

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  if (!mainWindow.isVisible()) mainWindow.show()
  mainWindow.focus()
}

/**
 * System-level "show Ditto" shortcut: pressing it while the window is already
 * visible and focused hides it again, so the same key toggles the main window
 * from anywhere. A visible-but-background window is brought forward instead.
 */
function toggleMainWindow(): boolean {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return true
  }
  if (mainWindow.isVisible() && !mainWindow.isMinimized() && mainWindow.isFocused()) {
    mainWindow.hide()
    return false
  }
  showMainWindow()
  return true
}

function quitApp(): void {
  isQuitting = true
  app.quit()
}

function createTray(): void {
  if (tray) return

  const icon = nativeImage.createFromPath(trayIconPath)
  if (icon.isEmpty()) {
    console.warn(`[ditto] tray icon could not be loaded: ${trayIconPath}`)
  }

  tray = new Tray(icon)
  tray.setToolTip(`${APP_NAME} — running in background`)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Show ${APP_NAME}`, click: () => showMainWindow() },
      { type: 'separator' },
      { label: `Quit ${APP_NAME}`, click: () => quitApp() }
    ])
  )

  if (process.platform !== 'darwin') {
    tray.on('click', () => showMainWindow())
  }
}

const THEME_BACKGROUNDS: Record<string, string> = {
  'business.dark': '#0c0d0f',
  'business.light': '#f0eee8',
  'industrial.dark': '#060f16',
  'terminal.dark': '#080604',
  'blackline.dark': '#030505',
  'thermal.dark': '#050505',
  'glass.dark': '#101617',
  'scifi.dark': '#050505',
  'scifi.light': '#f4f3ef',
  'hangar.light': '#f6f6f6',
  'retro-futurism.light': '#e7dfcc',
  'techwear.dark': '#070a09',
  'studio.dark': '#08090c',
  'studio.light': '#ffffff',
  'echo.dark': '#060607',
  'paper.light': '#f1f0ea',
  'paper.dark': '#161614'
}

function windowBackground(settings: AppSettings): string {
  return THEME_BACKGROUNDS[`${settings.themeId}.${settings.mode}`] ?? '#0c0d0f'
}

function applyWindowBackground(settings: AppSettings): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.setBackgroundColor(windowBackground(settings))
}

function sendMaximizedState(window: BrowserWindow): void {
  if (window.isDestroyed()) return
  window.webContents.send(IPC_CHANNELS.windowMaximizedChanged, window.isMaximized())
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  // PDF.js loads its worker with a dynamic `import()` / module Worker; an
  // octet-stream response is rejected before the module is evaluated.
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.ico': 'image/x-icon'
}

function registerRendererProtocol(): void {
  const rendererRoot = join(__dirname, '../renderer')

  protocol.handle('ditto', async (request) => {
    try {
      const url = new URL(request.url)
      // `ditto://` doubles as the Ditto Link scheme
      // (`ditto://tasks/task/<id>` …). Only the asset host serves files; every
      // other host is an item address and must never reach the filesystem.
      if (url.host !== DITTO_LINK_ASSET_HOST) {
        return new Response('Not found', { status: 404 })
      }
      const decodedPath = decodeURIComponent(url.pathname)
      const relativePath =
        decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '')
      const filePath = join(rendererRoot, relativePath)

      if (filePath !== rendererRoot && !filePath.startsWith(rendererRoot + sep)) {
        return new Response('Forbidden', { status: 403 })
      }

      const body = readFileSync(filePath)
      const contentType = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': contentType }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

/**
 * Serve Files blobs through a workspace-scoped protocol. The renderer only ever
 * receives a `ditto-file://asset/<fileId>` URL; the main process resolves the
 * current workspace manifest and validates the blob path before streaming.
 */
function registerFilesProtocol(files: FilesStore): void {
  protocol.handle('ditto-file', async (request) => {
    try {
      const id = parseFilesProtocolId(request.url)
      if (!id) return new Response('Forbidden', { status: 403 })
      const blob = await files.readBlob(id)
      const info = await stat(blob.path)
      const headers = new Headers({
        'Content-Type': blob.file.mime,
        'Content-Length': String(info.size),
        'Cache-Control': 'private, max-age=3600',
        'Accept-Ranges': 'bytes',
        // The hidden thumbnail window reads pixels back into a canvas; the
        // request is CORS-anonymous, so the media itself must opt into CORS.
        'Access-Control-Allow-Origin': '*'
      })
      headers.set(
        'Content-Disposition',
        isInlineSafeFilesMime(blob.file.mime) ? 'inline' : 'attachment'
      )
      const range = request.headers.get('range')
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
        if (!match) {
          return new Response('Range not satisfiable', {
            status: 416,
            headers: { 'Content-Range': `bytes */${info.size}` }
          })
        }
        let start = match[1] ? Number(match[1]) : 0
        let end = match[2] ? Number(match[2]) : info.size - 1
        if (!match[1] && match[2]) {
          start = Math.max(0, info.size - Number(match[2]))
          end = info.size - 1
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= info.size || end < start) {
          return new Response('Range not satisfiable', {
            status: 416,
            headers: { 'Content-Range': `bytes */${info.size}` }
          })
        }
        end = Math.min(end, info.size - 1)
        const partial = new Headers(headers)
        partial.set('Content-Length', String(end - start + 1))
        partial.set('Content-Range', `bytes ${start}-${end}/${info.size}`)
        const stream = Readable.toWeb(
          createReadStream(blob.path, { start, end })
        ) as ReadableStream
        return new Response(stream, { status: 206, headers: partial })
      }
      const stream = Readable.toWeb(createReadStream(blob.path)) as ReadableStream
      return new Response(stream, { status: 200, headers })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })

  protocol.handle('ditto-thumb', async (request) => {
    try {
      const id = parseFilesThumbnailProtocolId(request.url)
      if (!id) return new Response('Forbidden', { status: 403 })
      const thumbnail = await files.thumbnailFor(id)
      if (!thumbnail) {
        // File cards request a thumbnail optimistically; a transparent 200 keeps
        // a missing preview from turning into a broken image / console error.
        const fallback = Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAALSURBVBhXY2AAAgAABQABqtXIUQAAAABJRU5ErkJggg==',
          'base64'
        )
        return new Response(fallback, {
          status: 200,
          headers: {
            'Content-Type': 'image/png',
            'Content-Length': String(fallback.byteLength),
            'Cache-Control': 'no-store'
          }
        })
      }
      const body = await readFile(thumbnail.path)
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Content-Length': String(body.byteLength),
          'Cache-Control': 'private, max-age=3600'
        }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

/**
 * Serves the PDF.js CMap / standard-font data from the packaged renderer folder.
 * The renderer page is loaded from `file://`, where `fetch()` of another file URL
 * is blocked, so PDF.js needs a real fetch-capable scheme for these assets.
 * `build/copy-pdfjs-assets.mjs` copies them into `out/renderer/pdfjs`.
 */
function registerPdfAssetsProtocol(): void {
  protocol.handle('ditto-pdf', async (request) => {
    try {
      const url = new URL(request.url)
      const relative = decodeURIComponent(`${url.host}${url.pathname}`).replace(/^\/+/, '')
      if (!relative || relative.includes('..') || relative.includes('\\')) {
        return new Response('Forbidden', { status: 403 })
      }
      const base = join(app.getAppPath(), 'out', 'renderer', 'pdfjs')
      const target = join(base, relative)
      if (target !== base && !target.startsWith(`${base}${sep}`)) {
        return new Response('Forbidden', { status: 403 })
      }
      const body = await readFile(target)
      const extension = extname(target).toLowerCase()
      const type =
        extension === '.ttf'
          ? 'font/ttf'
          : extension === '.otf'
            ? 'font/otf'
            : 'application/octet-stream'
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': type,
          'Content-Length': String(body.byteLength),
          'Cache-Control': 'private, max-age=3600',
          'Access-Control-Allow-Origin': '*'
        }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

/**
 * Generate a low-resolution preview for image / video / PDF files. Common
 * raster images go through `nativeImage` first; WebP / animated / AVIF images
 * and the first frame of a video are decoded by Chromium in a hidden window.
 * PDFs keep using the Windows/macOS shell thumbnail provider. Failures are
 * cached by the store so a scan does not retry forever.
 */
async function createFilesThumbnail(
  sourcePath: string,
  targetPath: string,
  kind: FilesThumbnailKind,
  file: FilesFile,
  thumbnailer: FilesThumbnailer
): Promise<boolean> {
  try {
    if (kind === 'image') {
      const direct = nativeImage.createFromPath(sourcePath)
      if (!direct.isEmpty()) {
        const size = direct.getSize()
        const scale = Math.min(1, FILES_THUMBNAIL_MAX_SIZE / Math.max(size.width, size.height))
        const image =
          scale < 1
            ? direct.resize({
                width: Math.max(1, Math.round(size.width * scale)),
                height: Math.max(1, Math.round(size.height * scale)),
                quality: 'good'
              })
            : direct
        await writeFile(targetPath, image.toPNG())
        return true
      }
    }
    if (kind === 'image' || kind === 'video') {
      const preview = await thumbnailer.render(file.id, kind)
      if (preview) {
        await writeFile(targetPath, preview)
        return true
      }
    }
    if (typeof nativeImage.createThumbnailFromPath === 'function') {
      const thumbnail = await nativeImage.createThumbnailFromPath(sourcePath, {
        width: FILES_THUMBNAIL_MAX_SIZE,
        height: FILES_THUMBNAIL_MAX_SIZE
      })
      if (!thumbnail.isEmpty()) {
        await writeFile(targetPath, thumbnail.toPNG())
        return true
      }
    }
    return false
  } catch {
    return false
  }
}

function gitSyncConnectionInput(value: unknown): GitSyncConnectionInput {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const rawSsh =
    raw.sshKey && typeof raw.sshKey === 'object'
      ? (raw.sshKey as Record<string, unknown>)
      : null
  return {
    repoUrl: typeof raw.repoUrl === 'string' ? raw.repoUrl : '',
    ...(typeof raw.branch === 'string' ? { branch: raw.branch } : {}),
    ...(typeof raw.authOptionId === 'string' ? { authOptionId: raw.authOptionId } : {}),
    ...(typeof raw.username === 'string' ? { username: raw.username } : {}),
    ...(typeof raw.token === 'string' ? { token: raw.token } : {}),
    ...(rawSsh?.source === 'generated' || rawSsh?.source === 'imported'
      ? {
          sshKey: {
            source: rawSsh.source,
            ...(typeof rawSsh.path === 'string' ? { path: rawSsh.path } : {})
          }
        }
      : {}),
    ...(typeof raw.sshHostKeyFingerprint === 'string'
      ? { sshHostKeyFingerprint: raw.sshHostKeyFingerprint }
      : {}),
    ...(typeof raw.autoSync === 'boolean' ? { autoSync: raw.autoSync } : {}),
    ...(typeof raw.intervalMinutes === 'number' ? { intervalMinutes: raw.intervalMinutes } : {}),
    ...(raw.knownModuleVersions && typeof raw.knownModuleVersions === 'object'
      ? { knownModuleVersions: raw.knownModuleVersions as Record<string, number> }
      : {})
  }
}

function gitSyncRunInput(value: unknown): GitSyncSyncInput {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const reason =
    raw.reason === 'startup' ||
    raw.reason === 'interval' ||
    raw.reason === 'resume' ||
    raw.reason === 'focus' ||
    raw.reason === 'workspace' ||
    raw.reason === 'manual'
      ? (raw.reason as GitSyncReason)
      : 'manual'
  return {
    reason,
    ...(typeof raw.workspaceId === 'string' ? { workspaceId: raw.workspaceId } : {}),
    ...(raw.knownModuleVersions && typeof raw.knownModuleVersions === 'object'
      ? { knownModuleVersions: raw.knownModuleVersions as Record<string, number> }
      : {})
  }
}

/**
 * Installed font families are read **once per app run** and shared by every
 * renderer call. The Notes settings only need a snapshot; re-reading the OS font
 * table on every open was slow and made the picker jittery. A font installed
 * while the app runs shows up after a restart, which keeps the picker fast.
 */
let systemFontsPromise: Promise<string[]> | null = null

function loadSystemFonts(): Promise<string[]> {
  if (systemFontsPromise) return systemFontsPromise
  systemFontsPromise = getFonts({ disableQuoting: true })
    .then((fonts) => {
      const unique = new Map<string, string>()
      for (const font of fonts) {
        const name = font.trim().replace(/^"|"$/g, '').trim()
        if (!name) continue
        const key = name.toLowerCase()
        if (!unique.has(key)) unique.set(key, name)
      }
      return [...unique.values()].sort((a, b) => a.localeCompare(b))
    })
    .catch((error) => {
      console.warn('[ditto] system fonts could not be listed', error)
      // A failed read is not cached, so the next call can retry.
      systemFontsPromise = null
      return []
    })
  return systemFontsPromise
}

/**
 * Put workspace files on the Windows clipboard as a file-drop list. Electron's
 * clipboard module has no CF_HDROP writer, so the inbox shell helper sets the
 * list instead; the paths travel through the environment as JSON so quoting and
 * wildcard characters in file names never reach the command line.
 */
function writeFilesToClipboard(paths: readonly string[]): Promise<boolean> {
  if (process.platform !== 'win32' || paths.length === 0) return Promise.resolve(false)
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Set-Clipboard -LiteralPath (ConvertFrom-Json $env:DITTO_CLIPBOARD_PATHS)'
      ],
      {
        timeout: 10_000,
        windowsHide: true,
        env: { ...process.env, DITTO_CLIPBOARD_PATHS: JSON.stringify(paths) }
      },
      (error) => resolve(!error)
    )
  })
}

const CLIPBOARD_IMAGE_MAX_BYTES = 256 * 1024 * 1024
/** Sanity bound for `COPY` actions; the longest Ditto Link is 1 KB. */
const CLIPBOARD_TEXT_MAX_LENGTH = 1024 * 1024

function registerIpc(
  workspace: WorkspaceRepository & CloudSyncAdapter,
  notes: NotesStore,
  files: FilesStore,
  icons: IconLibrary,
  ai: AiService,
  aiAttachments: AiAttachmentService,
  aiSessions: AiSessionStore,
  aiContext: AiContextBroker,
  aiNotesEdit: AiNotesEditBroker,
  aiPdf: AiPdfBroker,
  aiChat: AiSessionRuntimeService,
  aiConfigures: AiConfigureStore,
  webSearch: WebSearchService,
  webSearchConfig: WebSearchConfigStore,
  translateConfig: TranslateConfigStore,
  translate: TranslateService,
  localServer: LocalServerService,
  messageBox: MessageBoxManager,
  workers: WorkerService,
  gitSync: GitSyncService,
  gitProxy: GitProxyStore,
  commands: CommandService,
  panels: PanelManager,
  pythonEnv: PythonEnvService,
  scripts: ScriptsStore,
  generalToolbar: GeneralToolbarService,
  cliTasks: CliTasksBroker,
  cliNotes: CliNotesBroker
): void {
  ipcMain.handle(IPC_CHANNELS.settingsGet, () => getSettings())

  ipcMain.handle(IPC_CHANNELS.fontsList, () => loadSystemFonts())

  ipcMain.handle(IPC_CHANNELS.pythonEnvStatus, () => pythonEnv.getStatus())
  ipcMain.handle(IPC_CHANNELS.pythonEnvInitialize, () => pythonEnv.initialize())
  ipcMain.handle(IPC_CHANNELS.pythonEnvRebuild, () => pythonEnv.rebuild())
  ipcMain.handle(IPC_CHANNELS.pythonEnvReveal, () => pythonEnv.reveal())
  ipcMain.handle(IPC_CHANNELS.pythonEnvPackages, () => pythonEnv.packages())
  ipcMain.handle(IPC_CHANNELS.pythonEnvInstall, (_event, specs: unknown) =>
    pythonEnv.install(
      Array.isArray(specs) ? specs.filter((spec): spec is string => typeof spec === 'string') : []
    )
  )
  ipcMain.handle(IPC_CHANNELS.pythonEnvUninstall, (_event, name: unknown) =>
    pythonEnv.uninstall(typeof name === 'string' ? name : '')
  )
  ipcMain.handle(IPC_CHANNELS.pythonEnvGetSettings, () => pythonEnv.getSettings())
  ipcMain.handle(IPC_CHANNELS.pythonEnvUpdateSettings, (_event, patch: unknown) =>
    pythonEnv.updateSettings(
      patch && typeof patch === 'object' && !Array.isArray(patch)
        ? (patch as Partial<PythonEnvSettings>)
        : {}
    )
  )

  ipcMain.handle(IPC_CHANNELS.scriptsState, () => scripts.state())
  ipcMain.handle(IPC_CHANNELS.scriptsRead, (_event, id: unknown) =>
    scripts.readEntry(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.scriptsSave, (_event, draft: unknown) =>
    scripts.save(
      draft && typeof draft === 'object' && !Array.isArray(draft) ? (draft as ScriptDraft) : {}
    )
  )
  ipcMain.handle(IPC_CHANNELS.scriptsRemove, (_event, id: unknown) =>
    scripts.remove(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.scriptsImport, () => scripts.importFile())
  ipcMain.handle(IPC_CHANNELS.scriptsLink, (_event, id: unknown) =>
    scripts.linkFile(typeof id === 'string' ? id : undefined)
  )
  ipcMain.handle(IPC_CHANNELS.scriptsUnlink, (_event, id: unknown) =>
    scripts.unlink(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.scriptsApprove, (_event, id: unknown) =>
    scripts.approve(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.scriptsReveal, (_event, id: unknown) =>
    scripts.reveal(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.scriptsRun, (_event, id: unknown) =>
    scripts.run(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.scriptsCancel, (_event, id: unknown) =>
    scripts.cancel(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.scriptsRuns, (_event, id: unknown) =>
    scripts.listRuns(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.scriptsCheckImports, (_event, id: unknown) =>
    scripts.checkImports(typeof id === 'string' ? id : '')
  )

  ipcMain.on(IPC_CHANNELS.settingsGetSync, (event) => {
    event.returnValue = getSettings()
  })

  ipcMain.handle(IPC_CHANNELS.settingsUpdate, (_event, patch: Partial<AppSettings>) => {
    const settings = updateSettings(patch)
    applyWindowBackground(settings)
    // Panels are separate windows; they repaint their theme from this event.
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.webContents.send(IPC_CHANNELS.settingsChanged, settings)
      }
    }
    return settings
  })

  ipcMain.on(IPC_CHANNELS.appMeta, (event) => {
    const meta: AppMeta = {
      version: app.getVersion(),
      platform: process.platform,
      electron: process.versions.electron
    }
    event.returnValue = meta
  })

  ipcMain.handle(IPC_CHANNELS.documentsRead, (_event, key: string) => workspace.readModule(key))
  ipcMain.handle(
    IPC_CHANNELS.documentsWrite,
    (_event, key: string, data: unknown, options?: { schemaVersion?: number }) =>
      workspace.writeModule(key, data, options)
  )
  ipcMain.handle(IPC_CHANNELS.documentsDelete, (_event, key: string) => workspace.deleteModule(key))
  ipcMain.handle(IPC_CHANNELS.documentsList, () => workspace.listModules())

  ipcMain.handle(IPC_CHANNELS.notesList, () => notes.list())
  ipcMain.handle(IPC_CHANNELS.notesRead, (_event, path: unknown) => notes.read(path))
  ipcMain.handle(
    IPC_CHANNELS.notesWrite,
    (_event, path: unknown, content: unknown, expectedMtimeMs: unknown) =>
      notes.write(path, content, expectedMtimeMs)
  )
  ipcMain.handle(IPC_CHANNELS.notesCreateFile, (_event, parentPath: unknown, name: unknown) =>
    notes.createFile(parentPath, name)
  )
  ipcMain.handle(IPC_CHANNELS.notesCreateFolder, (_event, parentPath: unknown, name: unknown) =>
    notes.createFolder(parentPath, name)
  )
  ipcMain.handle(IPC_CHANNELS.notesRename, (_event, path: unknown, nextName: unknown) =>
    notes.rename(path, nextName)
  )
  ipcMain.handle(IPC_CHANNELS.notesMove, (_event, path: unknown, targetFolder: unknown) =>
    notes.move(path, targetFolder)
  )
  ipcMain.handle(IPC_CHANNELS.notesSetIcon, (_event, path: unknown, iconId: unknown) =>
    notes.setIcon(path, iconId)
  )
  ipcMain.handle(IPC_CHANNELS.notesCommentsRead, (_event, path: unknown) =>
    notes.readComments(path)
  )
  ipcMain.handle(
    IPC_CHANNELS.notesCommentsAdd,
    (_event, path: unknown, input: unknown) => notes.addComment(path, input)
  )
  ipcMain.handle(
    IPC_CHANNELS.notesCommentsUpdate,
    (_event, path: unknown, id: unknown, patch: unknown) =>
      notes.updateComment(path, id, patch)
  )
  ipcMain.handle(
    IPC_CHANNELS.notesCommentsRemove,
    (_event, path: unknown, id: unknown) => notes.removeComment(path, id)
  )
  ipcMain.handle(
    IPC_CHANNELS.notesAddPdfRef,
    (_event, fileId: unknown, name: unknown, parentPath: unknown) =>
      notes.addPdfRef(fileId, name, parentPath)
  )
  ipcMain.handle(IPC_CHANNELS.notesUpdatePdfRef, (_event, id: unknown, patch: unknown) =>
    notes.updatePdfRef(id, patch)
  )
  ipcMain.handle(IPC_CHANNELS.notesRemovePdfRef, (_event, id: unknown) =>
    notes.removePdfRef(id)
  )
  ipcMain.handle(IPC_CHANNELS.notesPanelConfigGet, () => notes.panelConfig())
  ipcMain.handle(IPC_CHANNELS.notesPanelConfigSet, (_event, config: unknown) =>
    notes.setPanelConfig(config)
  )
  ipcMain.handle(
    IPC_CHANNELS.notesSetCollectionFolder,
    (_event, path: unknown, enabled: unknown) => notes.setCollectionFolder(path, enabled)
  )
  ipcMain.handle(IPC_CHANNELS.notesOpenInMain, async (_event, path: unknown) => {
    // resolvePath validates the relative path before the main window sees it.
    await notes.resolvePath(path)
    showMainWindow()
    const relative = String(path ?? '')
    setTimeout(() => {
      mainWindow?.webContents.send(IPC_CHANNELS.notesOpenInMainEvent, relative)
    }, 80)
  })
  ipcMain.handle(IPC_CHANNELS.notesOpenSidebar, async (_event, view: unknown) => {
    if (view !== 'ai') throw new Error('Unknown Notes sidebar view.')
    showMainWindow()
    setTimeout(() => {
      mainWindow?.webContents.send(IPC_CHANNELS.notesOpenSidebarEvent, view)
    }, 80)
  })
  ipcMain.handle(IPC_CHANNELS.notesReveal, async (_event, path: unknown) => {
    const absolute = await notes.resolvePath(path)
    shell.showItemInFolder(absolute)
  })
  ipcMain.handle(IPC_CHANNELS.notesRemove, (_event, path: unknown) => notes.remove(path))
  ipcMain.handle(
    IPC_CHANNELS.notesExportPdf,
    async (event, suggestedName: unknown): Promise<NotesExportPdfResult> => {
      try {
        const owner = BrowserWindow.fromWebContents(event.sender)
        if (!owner || owner.isDestroyed() || event.sender.isDestroyed()) {
          return { canceled: false, error: 'The main window is unavailable' }
        }
        const raw = typeof suggestedName === 'string' ? suggestedName : ''
        const cleaned = basename(raw)
          .replace(/\.pdf$/i, '')
          .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/[. ]+$/g, '')
          .slice(0, 120)
        const stem = cleaned || 'note'
        const result = await dialog.showSaveDialog(owner, {
          title: 'Export Note as PDF',
          defaultPath: join(app.getPath('documents'), `${stem}.pdf`),
          filters: [{ name: 'PDF', extensions: ['pdf'] }]
        })
        if (result.canceled || !result.filePath) return { canceled: true }
        const target = result.filePath.toLowerCase().endsWith('.pdf')
          ? result.filePath
          : `${result.filePath}.pdf`
        // The renderer has already switched to WYSIWYG and waited for fonts /
        // images. printToPDF applies the `@media print` document stylesheet.
        const pdf = await event.sender.printToPDF({
          pageSize: 'A4',
          landscape: false,
          printBackground: true,
          displayHeaderFooter: true,
          headerTemplate: '<div></div>',
          footerTemplate:
            '<div style="width:100%; padding:0 14mm; color:#777; font-family:Arial,sans-serif; font-size:8px; text-align:center;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
          margins: { top: 0.6, bottom: 0.7, left: 0.65, right: 0.65 }
        })
        await writeFile(target, pdf)
        return { canceled: false, path: target }
      } catch (error) {
        return {
          canceled: false,
          error: error instanceof Error ? error.message : 'Could not export the note as PDF'
        }
      }
    }
  )

  ipcMain.handle(IPC_CHANNELS.filesList, () => files.list())
  ipcMain.handle(IPC_CHANNELS.filesTrash, () => files.listTrash())
  ipcMain.handle(IPC_CHANNELS.filesHidden, () => files.listHidden())
  ipcMain.handle(IPC_CHANNELS.filesNames, () => files.names())
  ipcMain.handle(IPC_CHANNELS.filesScanThumbnails, () => files.scanThumbnails())
  ipcMain.handle(IPC_CHANNELS.filesImport, (_event, folderId: unknown) =>
    files.importFiles(typeof folderId === 'string' ? folderId : null)
  )
  ipcMain.handle(
    IPC_CHANNELS.filesImportPaths,
    (_event, paths: unknown, folderId: unknown, scope: unknown) => {
      const list = Array.isArray(paths)
        ? paths.filter((value): value is string => typeof value === 'string').slice(0, 200)
        : []
      return files.importPaths(
        list,
        typeof folderId === 'string' ? folderId : null,
        scope === 'hidden' ? 'hidden' : 'library'
      )
    }
  )
  ipcMain.handle(IPC_CHANNELS.filesImportClipboardImage, async (_event, scope: unknown) => {
    const items = await clipboard.read()
    const item = items.find((entry) =>
      entry.types.some((type) => type.toLowerCase().startsWith('image/'))
    )
    const mime = item?.types.find((type) => type.toLowerCase().startsWith('image/'))
    if (!item || !mime) {
      return {
        imported: 0,
        files: [],
        skipped: ['Clipboard does not contain an image'],
        canceled: false
      }
    }
    const blob = (await item.getType(mime)) as Blob
    const bytes = Buffer.from(await blob.arrayBuffer())
    const extension =
      mime === 'image/jpeg'
        ? 'jpg'
        : mime === 'image/svg+xml'
          ? 'svg'
          : mime.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png'
    const name = `pasted-image-${new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .replace(/Z$/, '')}.${extension}`
    return files.importBytes(
      bytes,
      name,
      mime,
      null,
      scope === 'hidden' ? 'hidden' : 'library'
    )
  })
  ipcMain.handle(IPC_CHANNELS.filesCreateFolder, (_event, parentId: unknown, name: unknown) =>
    files.createFolder(typeof parentId === 'string' ? parentId : null, name)
  )
  ipcMain.handle(IPC_CHANNELS.filesRenameFile, (_event, id: unknown, name: unknown) =>
    files.renameFile(String(id ?? ''), name)
  )
  ipcMain.handle(IPC_CHANNELS.filesRenameFolder, (_event, id: unknown, name: unknown) =>
    files.renameFolder(String(id ?? ''), name)
  )
  ipcMain.handle(IPC_CHANNELS.filesMove, (_event, ids: unknown, folderId: unknown) => {
    const list = Array.isArray(ids)
      ? ids.filter((value): value is string => typeof value === 'string')
      : []
    return files.move(list, typeof folderId === 'string' ? folderId : null)
  })
  ipcMain.handle(IPC_CHANNELS.filesRemove, (_event, ids: unknown) => {
    const list = Array.isArray(ids)
      ? ids.filter((value): value is string => typeof value === 'string')
      : []
    return files.remove(list)
  })
  ipcMain.handle(IPC_CHANNELS.filesRestore, (_event, trashId: unknown) =>
    files.restore(String(trashId ?? ''))
  )
  ipcMain.handle(IPC_CHANNELS.filesDeletePermanently, (_event, trashId: unknown) =>
    files.deletePermanently(String(trashId ?? ''))
  )
  ipcMain.handle(IPC_CHANNELS.filesEmptyTrash, () => files.emptyTrash())
  ipcMain.handle(IPC_CHANNELS.filesSearch, (_event, query: unknown) =>
    files.search(typeof query === 'string' ? query : '')
  )
  ipcMain.handle(IPC_CHANNELS.filesSaveAs, (_event, id: unknown) =>
    files.saveAs(String(id ?? ''))
  )
  ipcMain.handle(IPC_CHANNELS.filesOpen, (_event, id: unknown) =>
    files.open(String(id ?? ''))
  )
  ipcMain.handle(IPC_CHANNELS.filesReveal, (_event, id: unknown) =>
    files.reveal(String(id ?? ''))
  )
  ipcMain.handle(IPC_CHANNELS.filesRefs, (_event, id: unknown) =>
    files.refs(String(id ?? ''))
  )

  ipcMain.handle(IPC_CHANNELS.clipboardWriteImage, async (_event, png: unknown) => {
    const bytes = png instanceof Uint8Array ? png : null
    if (!bytes || bytes.byteLength === 0 || bytes.byteLength > CLIPBOARD_IMAGE_MAX_BYTES) {
      return false
    }
    try {
      // Copy into a fresh ArrayBuffer-backed view: IPC hands over a generic
      // Uint8Array, which the DOM BlobPart type does not accept directly.
      const copy = new Uint8Array(bytes.byteLength)
      copy.set(bytes)
      await clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([copy], { type: 'image/png' }) })
      ])
      return true
    } catch (error) {
      console.warn('[ditto] copying an image to the clipboard failed', error)
      return false
    }
  })

  ipcMain.handle(IPC_CHANNELS.clipboardWriteFiles, async (_event, ids: unknown) => {
    const list = Array.isArray(ids)
      ? [...new Set(ids.filter((id): id is string => typeof id === 'string'))].slice(0, 50)
      : []
    if (list.length === 0) return false
    const paths: string[] = []
    for (const id of list) paths.push(await files.materializeForClipboard(id))
    return writeFilesToClipboard(paths)
  })

  ipcMain.handle(IPC_CHANNELS.clipboardWriteText, (_event, text: unknown) => {
    if (typeof text !== 'string' || !text || text.length > CLIPBOARD_TEXT_MAX_LENGTH) {
      return false
    }
    clipboard.writeText(text)
    return true
  })

  ipcMain.handle(IPC_CHANNELS.commandsGet, () => commands.getConfig())
  ipcMain.handle(IPC_CHANNELS.commandsUpdate, (_event, bindings: unknown) =>
    commands.updateBindings(bindings)
  )
  ipcMain.handle(IPC_CHANNELS.commandsSyncGlobal, (_event, entries: unknown) =>
    commands.syncGlobal(entries)
  )
  ipcMain.handle(IPC_CHANNELS.commandsRunMain, (_event, id: unknown) =>
    commands.runMain(String(id ?? ''))
  )

  ipcMain.handle(IPC_CHANNELS.panelsToggle, (_event, id: unknown) =>
    panels.toggle(String(id ?? ''))
  )
  ipcMain.handle(IPC_CHANNELS.panelsShow, (_event, id: unknown) =>
    panels.show(String(id ?? ''))
  )
  ipcMain.handle(IPC_CHANNELS.panelsHide, (_event, id: unknown) => panels.hide(String(id ?? '')))
  ipcMain.handle(
    IPC_CHANNELS.panelsSetAlwaysOnTop,
    (_event, id: unknown, value: unknown) => panels.setAlwaysOnTop(String(id ?? ''), value === true)
  )
  ipcMain.handle(IPC_CHANNELS.panelsGetState, (_event, id: unknown) =>
    panels.getState(String(id ?? ''))
  )
  ipcMain.handle(IPC_CHANNELS.panelsReady, (_event, id: unknown) => {
    panels.markReady(String(id ?? ''))
  })
  ipcMain.handle(IPC_CHANNELS.panelsTakePending, (_event, id: unknown) =>
    panels.takePending(String(id ?? ''))
  )

  ipcMain.handle(IPC_CHANNELS.workspaceBootstrap, () => workspace.getState())

  /**
   * Every path that changes the current workspace must release the surfaces
   * bound to the old root: live AI runtimes, editor contexts, pending edit
   * requests, attachment managers and the external panels.
   */
  async function releaseWorkspaceSurfaces(): Promise<void> {
    await aiChat.closeAll()
    aiContext.clearAll()
    aiNotesEdit.cancelAll('The workspace changed.')
    aiPdf.cancelAll('The workspace changed.')
    cliTasks.cancelAll('The workspace changed.')
    cliNotes.cancelAll('The workspace changed.')
    await aiAttachments.closeAll()
    panels.hideAll()
  }

  ipcMain.handle(IPC_CHANNELS.workspaceOpenFolder, async (event) => {
    try {
      let folderPath = qaHooks.openFolder
      if (!folderPath) {
        const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
        const options: OpenDialogOptions = {
          title: 'Open or Create Workspace Folder',
          properties: ['openDirectory', 'createDirectory']
        }
        const result = owner
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options)
        folderPath = result.filePaths[0]
        if (result.canceled || !folderPath) return { canceled: true }
      }
      await releaseWorkspaceSurfaces()
      const state = await workspace.openFolder(folderPath)
      gitSync.onWorkspaceChanged()
      return { canceled: false, state }
    } catch (error) {
      return {
        canceled: false,
        error:
          error instanceof Error ? error.message : 'Could not open the selected workspace folder'
      }
    }
  })
  ipcMain.handle(IPC_CHANNELS.workspaceSwitch, async (_event, id: string) => {
    await releaseWorkspaceSurfaces()
    const state = await workspace.switch(id)
    gitSync.onWorkspaceChanged()
    return state
  })
  ipcMain.handle(IPC_CHANNELS.workspaceLocate, async (event, id: string) => {
    try {
      const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options: OpenDialogOptions = {
        title: 'Locate Workspace Folder',
        properties: ['openDirectory']
      }
      const result = owner
        ? await dialog.showOpenDialog(owner, options)
        : await dialog.showOpenDialog(options)
      const folderPath = result.filePaths[0]
      if (result.canceled || !folderPath) return { canceled: true }
      const state = await workspace.locate(id, folderPath)
      gitSync.onWorkspaceChanged()
      return { canceled: false, state }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Could not locate the workspace folder'
      }
    }
  })
  ipcMain.handle(IPC_CHANNELS.workspaceForget, async (_event, id: string) => {
    try {
      const state = workspace.getState()
      if (state.current.id === id) {
        return {
          canceled: false,
          error: 'Switch to another workspace before removing this one from the registry'
        }
      }
      const target = state.workspaces.find((item) => item.id === id)
      if (!target) return { canceled: false, error: 'Workspace is not registered' }

      const response = await dialog.showMessageBox({
        type: 'warning',
        buttons: ['Keep', 'Remove'],
        defaultId: 0,
        cancelId: 0,
        title: 'Remove Workspace from Registry',
        message: `Remove "${target.name}" from Ditto?`,
        detail:
          target.mode === 'cloud'
            ? `Cloud sync for this workspace will stop. The folder and the remote repository are kept.\n\n${target.rootPath}`
            : `The folder and all data in\n${target.rootPath}\nwill not be deleted.`
      })
      if (response.response !== 1) return { canceled: true }
      await gitSync.forgetWorkspace(id)
      const next = await workspace.forget(id)
      gitSync.onWorkspaceChanged()
      return { canceled: false, state: next }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Could not remove the workspace'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.workspaceExport, async (event) => {
    try {
      const name = workspace.getState().current.name
      if (qaHooks.exportPath) {
        await workspace.exportArchive(qaHooks.exportPath)
        return { canceled: false, path: qaHooks.exportPath }
      }
      const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options: SaveDialogOptions = {
        title: 'Export Workspace',
        defaultPath: join(app.getPath('documents'), workspaceExportFileName(name)),
        filters: [{ name: 'Ditto Workspace', extensions: ['ditto'] }]
      }
      const result = owner
        ? await dialog.showSaveDialog(owner, options)
        : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return { canceled: true }
      const target = result.filePath.endsWith('.ditto')
        ? result.filePath
        : `${result.filePath}.ditto`
      await workspace.exportArchive(target)
      return { canceled: false, path: target }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Export failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.workspaceImportPick, async (event): Promise<WorkspaceImportPickResult> => {
    try {
      const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options: OpenDialogOptions = {
        title: 'Import Workspace',
        properties: ['openFile'],
        filters: [{ name: 'Ditto Workspace', extensions: ['ditto', 'json'] }]
      }
      const result = owner
        ? await dialog.showOpenDialog(owner, options)
        : await dialog.showOpenDialog(options)
      const filePath = result.filePaths[0]
      if (result.canceled || !filePath) return { canceled: true }

      const info = await stat(filePath)
      if (info.size > WORKSPACE_ARCHIVE_MAX_BYTES) {
        return { canceled: false, error: 'Workspace file is too large' }
      }
      const handle = await open(filePath, 'r')
      let header: Buffer
      try {
        header = Buffer.alloc(4)
        await handle.read(header, 0, 4, 0)
      } finally {
        await handle.close()
      }
      if (header[0] === 0x50 && header[1] === 0x4b) {
        return {
          canceled: false,
          path: filePath,
          fileName: basename(filePath),
          archivePath: filePath
        }
      }
      if (info.size > WORKSPACE_MAX_IMPORT_BYTES) {
        return { canceled: false, error: 'Workspace file is too large' }
      }
      const raw = await readFile(filePath, 'utf8')
      let parsed: unknown
      try {
        parsed = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw)
      } catch {
        return { canceled: false, error: 'Workspace file is not valid JSON' }
      }
      if (!isWorkspaceBundle(parsed)) {
        return { canceled: false, error: 'Unsupported or incompatible workspace file' }
      }
      return { canceled: false, path: filePath, fileName: basename(filePath), bundle: parsed }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Import failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.workspaceImportArchive, async (event, archivePath: unknown) => {
    try {
      if (typeof archivePath !== 'string' || !archivePath) {
        return { canceled: false, error: 'Invalid workspace archive path' }
      }
      let folderPath = qaHooks.importFolder
      if (!folderPath) {
        const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
        const options: OpenDialogOptions = {
          title: 'Choose an Empty Folder for the Imported Workspace',
          properties: ['openDirectory', 'createDirectory']
        }
        const result = owner
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options)
        folderPath = result.filePaths[0]
        if (result.canceled || !folderPath) return { canceled: true }
      }
      await releaseWorkspaceSurfaces()
      const state = await workspace.importArchive(archivePath, folderPath)
      gitSync.onWorkspaceChanged()
      return { canceled: false, state }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Workspace import failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.workspaceImportBundle, async (event, bundle: unknown) => {
    try {
      let folderPath = qaHooks.importFolder
      if (!folderPath) {
        const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
        const options: OpenDialogOptions = {
          title: 'Choose an Empty Folder for the Imported Workspace',
          properties: ['openDirectory', 'createDirectory']
        }
        const result = owner
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options)
        folderPath = result.filePaths[0]
        if (result.canceled || !folderPath) return { canceled: true }
      }
      await releaseWorkspaceSurfaces()
      const state = await workspace.importIntoFolder(bundle, folderPath)
      gitSync.onWorkspaceChanged()
      return { canceled: false, state }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Workspace import failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.moduleExport, async (event, moduleId: string) => {
    try {
      const module = await workspace.exportModule(moduleId)
      const current = workspace.getState().current
      const bundle = {
        format: MODULE_EXPORT_FORMAT,
        formatVersion: MODULE_EXPORT_FORMAT_VERSION,
        appId: APP_ID,
        appVersion: app.getVersion(),
        exportedAt: new Date().toISOString(),
        workspaceName: current.name,
        module
      }
      const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options: SaveDialogOptions = {
        title: 'Export Module Data',
        defaultPath: join(
          app.getPath('documents'),
          moduleExportFileName(current.name, moduleId)
        ),
        filters: [{ name: 'Ditto Module', extensions: ['ditto-module'] }]
      }
      const result = owner
        ? await dialog.showSaveDialog(owner, options)
        : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) return { canceled: true }
      const target = result.filePath.endsWith(MODULE_FILE_EXTENSION)
        ? result.filePath
        : `${result.filePath}${MODULE_FILE_EXTENSION}`
      await writeFile(target, JSON.stringify(bundle, null, 2), 'utf8')
      return { canceled: false, path: target }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Module export failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.moduleImportPick, async (event) => {
    try {
      const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
      const options: OpenDialogOptions = {
        title: 'Import Module Data',
        properties: ['openFile'],
        filters: [{ name: 'Ditto Module', extensions: ['ditto-module', 'json'] }]
      }
      const result = owner
        ? await dialog.showOpenDialog(owner, options)
        : await dialog.showOpenDialog(options)
      const filePath = result.filePaths[0]
      if (result.canceled || !filePath) return { canceled: true }

      const info = await stat(filePath)
      if (info.size > WORKSPACE_MAX_IMPORT_BYTES) {
        return { canceled: false, error: 'Module file is too large' }
      }
      const raw = await readFile(filePath, 'utf8')
      let parsed: unknown
      try {
        parsed = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw)
      } catch {
        return { canceled: false, error: 'Module file is not valid JSON' }
      }
      if (!isModuleBundle(parsed)) {
        return { canceled: false, error: 'Unsupported or incompatible module file' }
      }
      return { canceled: false, path: filePath, fileName: basename(filePath), bundle: parsed }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Module import failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.moduleImportMode, async (_event, moduleId: string) => {
    const response = await dialog.showMessageBox({
      type: 'question',
      buttons: ['Cancel', 'Merge', 'Replace'],
      defaultId: 0,
      cancelId: 0,
      title: 'Import Module Data',
      message: `How should ${moduleId} data be imported?`,
      detail:
        'Merge appends the incoming task tree and remaps IDs. Replace overwrites the current module. Both create a backup first.'
    })
    if (response.response === 1) return 'merge'
    if (response.response === 2) return 'replace'
    return null
  })

  ipcMain.handle(IPC_CHANNELS.moduleImportBundle, async (event, bundle: unknown) => {
    try {
      if (!isModuleBundle(bundle)) return { canceled: false, error: 'Unsupported module file' }
      if (bundle.appId !== APP_ID) {
        return { canceled: false, error: 'Module belongs to another application' }
      }
      await workspace.writeModule(bundle.module.id, bundle.module.data, {
        schemaVersion: bundle.module.schemaVersion,
        backup: true
      })
      return { canceled: false }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Module import failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.moduleBackups, () => workspace.listBackups())
  ipcMain.handle(IPC_CHANNELS.moduleRestoreBackup, async (_event, fileName: string) => {
    try {
      const backups = await workspace.listBackups()
      const backup = backups.find((entry) => entry.fileName === fileName)
      if (!backup) return { canceled: false, error: 'Backup file not found' }
      const response = await dialog.showMessageBox({
        type: 'warning',
        buttons: ['Cancel', 'Restore'],
        defaultId: 0,
        cancelId: 0,
        title: 'Restore Module Backup',
        message: `Restore ${backup.moduleId} schema v${backup.schemaVersion}?`,
        detail: `Backup from ${new Date(backup.createdAt).toLocaleString()}\nThe current module will be backed up before restore.`
      })
      if (response.response !== 1) return { canceled: true }
      const moduleId = await workspace.restoreBackup(fileName)
      return { canceled: false, moduleId }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Backup restore failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.cloudStatus, async () => {
    try {
      return await workspace.status()
    } catch (error) {
      return {
        linked: false,
        state: 'error',
        message: error instanceof Error ? error.message : 'Cloud status unavailable'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.cloudLink, async (event) => {
    try {
      let folderPath = qaHooks.cloudFolder
      if (!folderPath) {
        const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
        const options: OpenDialogOptions = {
          title: 'Choose a Cloud Sync Folder',
          properties: ['openDirectory', 'createDirectory']
        }
        const result = owner
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options)
        folderPath = result.filePaths[0]
        if (result.canceled || !folderPath) return { canceled: true }
      }
      return { canceled: false, status: await workspace.link(folderPath) }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Could not link cloud folder'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.cloudUnlink, async () => {
    try {
      if (!qaHooks.autoConfirm) {
        const response = await dialog.showMessageBox({
          type: 'question',
          buttons: ['Keep Link', 'Unlink'],
          defaultId: 0,
          cancelId: 0,
          title: 'Unlink Cloud Sync',
          message: 'Stop syncing this workspace with its cloud folder?',
          detail: 'Cloud and local files are not deleted.'
        })
        if (response.response !== 1) return { canceled: true }
      }
      return { canceled: false, status: await workspace.unlink() }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Could not unlink cloud folder'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.cloudPush, async () => {
    try {
      const current = await workspace.status()
      if (!qaHooks.autoConfirm) {
        const response = await dialog.showMessageBox({
          type: 'question',
          buttons: ['Cancel', 'Push'],
          defaultId: 0,
          cancelId: 0,
          title: 'Push Workspace to Cloud',
          message: 'Overwrite the cloud snapshot with this workspace?',
          detail: current.remoteUpdatedAt
            ? `Cloud snapshot: ${new Date(current.remoteUpdatedAt).toLocaleString()}\nLocal workspace: ${new Date(current.localUpdatedAt ?? Date.now()).toLocaleString()}`
            : 'No cloud snapshot exists yet.'
        })
        if (response.response !== 1) return { canceled: true }
      }
      return { canceled: false, status: await workspace.push() }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Cloud push failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.cloudPull, async () => {
    try {
      const current = await workspace.status()
      if (!qaHooks.autoConfirm) {
        const response = await dialog.showMessageBox({
          type: 'warning',
          buttons: ['Cancel', 'Pull'],
          defaultId: 0,
          cancelId: 0,
          title: 'Pull Workspace from Cloud',
          message: 'Replace this workspace with the cloud snapshot?',
          detail: `Current modules will be backed up in the workspace backups folder first.\nCloud snapshot: ${new Date(current.remoteUpdatedAt ?? Date.now()).toLocaleString()}`
        })
        if (response.response !== 1) return { canceled: true }
      }
      await releaseWorkspaceSurfaces()
      const result = await workspace.pull()
      return { canceled: false, status: result.status, moduleIds: result.moduleIds }
    } catch (error) {
      return {
        canceled: false,
        error: error instanceof Error ? error.message : 'Cloud pull failed'
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.gitSyncStatus, () => gitSync.status())

  ipcMain.handle(IPC_CHANNELS.gitSyncAttach, (event) => {
    gitSync.attach(event.sender)
  })

  ipcMain.handle(IPC_CHANNELS.gitSyncConnect, (_event, input: unknown) =>
    gitSync.connect(gitSyncConnectionInput(input))
  )

  ipcMain.handle(IPC_CHANNELS.gitSyncReconnect, (_event, input: unknown) =>
    gitSync.reconnect(gitSyncConnectionInput(input))
  )

  ipcMain.handle(IPC_CHANNELS.gitSyncAdopt, async (event, input: unknown) => {
    const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: OpenDialogOptions = {
      title: 'Choose an Empty Local Folder for the Cloud Workspace',
      properties: ['openDirectory', 'createDirectory']
    }
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options)
    const folderPath = result.filePaths[0]
    if (result.canceled || !folderPath) {
      return {
        canceled: true,
        ok: false,
        action: 'error',
        status: await gitSync.status()
      } satisfies GitSyncResult
    }
    return gitSync.adopt(gitSyncConnectionInput(input), folderPath)
  })

  ipcMain.handle(IPC_CHANNELS.gitSyncDisconnect, async () => {
    const response = await dialog.showMessageBox({
      type: 'question',
      buttons: ['Keep Cloud Sync', 'Switch to Local'],
      defaultId: 0,
      cancelId: 0,
      title: 'Switch Workspace to Local Storage',
      message: 'Stop syncing this workspace with its Git repository?',
      detail:
        'The local folder and the remote repository are kept. Local changes that were not synced stay local; reconnecting later will again prefer the cloud data.'
    })
    if (response.response !== 1) {
      return {
        canceled: true,
        ok: false,
        action: 'error',
        status: await gitSync.status()
      } satisfies GitSyncResult
    }
    return gitSync.disconnect()
  })

  ipcMain.handle(IPC_CHANNELS.gitSyncRun, (_event, input: unknown) =>
    gitSync.sync(gitSyncRunInput(input))
  )

  ipcMain.handle(IPC_CHANNELS.gitSyncUpdateConfig, (_event, patch: unknown) => {
    const raw = patch && typeof patch === 'object' ? (patch as Record<string, unknown>) : {}
    return gitSync.updateConfig({
      ...(typeof raw.autoSync === 'boolean' ? { autoSync: raw.autoSync } : {}),
      ...(typeof raw.intervalMinutes === 'number'
        ? { intervalMinutes: raw.intervalMinutes }
        : {})
    })
  })

  ipcMain.handle(IPC_CHANNELS.gitSyncReplaceToken, (_event, token: unknown) =>
    gitSync.replaceToken(typeof token === 'string' ? token : '')
  )

  ipcMain.handle(IPC_CHANNELS.gitSyncGenerateSshKey, () => gitSync.generateSshKey())
  ipcMain.handle(IPC_CHANNELS.gitSyncGetSshKey, () => gitSync.getSshKey())
  ipcMain.handle(IPC_CHANNELS.gitSyncChooseSshKey, async (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: OpenDialogOptions = {
      title: 'Choose an SSH Private Key',
      properties: ['openFile']
    }
    const result = owner
      ? await dialog.showOpenDialog(owner, options)
      : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })
  ipcMain.handle(IPC_CHANNELS.gitSyncScanHostKey, (_event, repoUrl: unknown) =>
    gitSync.scanHostKey(typeof repoUrl === 'string' ? repoUrl : '')
  )
  ipcMain.handle(IPC_CHANNELS.gitSyncGetProxy, () => gitProxy.get())
  ipcMain.handle(IPC_CHANNELS.gitSyncSetProxy, (_event, url: unknown) =>
    gitProxy.set(typeof url === 'string' && url.trim() ? url : null)
  )

  ipcMain.handle(IPC_CHANNELS.wallpaperGet, () => getWallpaper())
  ipcMain.handle(IPC_CHANNELS.wallpaperChoose, () => chooseWallpaper())
  ipcMain.handle(IPC_CHANNELS.wallpaperClear, () => clearWallpaper())
  ipcMain.handle(IPC_CHANNELS.wallpaperApply, (_event, dataUrl: unknown, name: unknown) =>
    applyWallpaperData(dataUrl, name)
  )
  ipcMain.handle(IPC_CHANNELS.configExport, (_event, defaultName: unknown, contents: unknown) =>
    exportConfigFile(defaultName, contents)
  )
  ipcMain.handle(IPC_CHANNELS.configImportPick, () => importConfigFile())

  ipcMain.handle(IPC_CHANNELS.iconsList, () => icons.list())
  ipcMain.handle(IPC_CHANNELS.iconsRead, (_event, id: string) => icons.read(id))
  ipcMain.handle(IPC_CHANNELS.iconsReadMany, (_event, ids: unknown) =>
    icons.readMany(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [])
  )
  ipcMain.handle(IPC_CHANNELS.iconsImportFile, () => icons.importFile())
  ipcMain.handle(IPC_CHANNELS.iconsImportSvg, (_event, svg: unknown, name?: unknown) =>
    icons.importSvg(
      typeof svg === 'string' ? svg : '',
      typeof name === 'string' ? name : undefined
    )
  )
  ipcMain.handle(IPC_CHANNELS.iconsRename, (_event, id: string, name: string) =>
    icons.rename(id, name)
  )
  ipcMain.handle(IPC_CHANNELS.iconsRemove, (_event, id: string) => icons.remove(id))

  ipcMain.handle(IPC_CHANNELS.aiGetConfig, () => ai.getConfig())
  ipcMain.handle(IPC_CHANNELS.aiUpdateConfig, (_event, config: unknown) => ai.updateConfig(config))
  ipcMain.handle(IPC_CHANNELS.aiListModels, (_event, providerId: unknown) =>
    ai.listModels(providerId)
  )
  ipcMain.handle(IPC_CHANNELS.aiTest, (_event, providerId: unknown) => ai.test(providerId))
  ipcMain.handle(IPC_CHANNELS.aiChat, async (event, request: unknown) => {
    const sender = event.sender
    return ai.chat(request, (streamEvent) => {
      if (!sender.isDestroyed()) sender.send(IPC_CHANNELS.aiStreamEvent, streamEvent)
    })
  })
  ipcMain.handle(IPC_CHANNELS.aiAbort, (_event, requestId: unknown) => ai.abort(requestId))
  ipcMain.handle(IPC_CHANNELS.aiStatus, () => ai.getStatus())
  ipcMain.handle(IPC_CHANNELS.aiAttachmentsInfo, () => aiAttachments.getInfo())
  ipcMain.handle(
    IPC_CHANNELS.aiAttachmentsRead,
    (_event, sessionId: unknown, contentHash: unknown) =>
      aiAttachments.readAttachment(
        typeof sessionId === 'string' ? sessionId : '',
        typeof contentHash === 'string' ? contentHash : ''
      )
  )
  ipcMain.handle(IPC_CHANNELS.aiAttachmentsChoose, (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
    return aiAttachments.chooseRoot(owner)
  })
  ipcMain.handle(IPC_CHANNELS.aiAttachmentsReset, (event) => {
    const owner = BrowserWindow.fromWebContents(event.sender) ?? undefined
    return aiAttachments.resetRoot(owner)
  })
  ipcMain.handle(IPC_CHANNELS.aiAttachmentsReveal, () => aiAttachments.reveal())

  ipcMain.handle(IPC_CHANNELS.webSearchGet, () => webSearchConfig.get())
  ipcMain.handle(IPC_CHANNELS.webSearchUpdate, (_event, config: unknown) =>
    webSearchConfig.update(config)
  )
  ipcMain.handle(IPC_CHANNELS.webSearchTest, (_event, query: unknown) =>
    webSearch.search(query)
  )
  ipcMain.handle(IPC_CHANNELS.webSearchFetch, (_event, url: unknown) =>
    webSearch.fetch(url)
  )
  ipcMain.handle(IPC_CHANNELS.translateGetConfig, () => translateConfig.get())
  ipcMain.handle(IPC_CHANNELS.translateUpdateConfig, (_event, config: unknown) =>
    translateConfig.update(config)
  )
  ipcMain.handle(IPC_CHANNELS.translateTest, (_event, text: unknown) =>
    translate.translate(typeof text === 'string' ? text : '')
  )
  ipcMain.handle(IPC_CHANNELS.localServerGetStatus, () => localServer.getStatus())
  ipcMain.handle(IPC_CHANNELS.localServerSetEnabled, (_event, enabled: unknown) =>
    localServer.setEnabled(enabled === true)
  )
  ipcMain.handle(IPC_CHANNELS.localServerRotateToken, () => localServer.rotateToken())
  ipcMain.handle(IPC_CHANNELS.localServerSetPort, (_event, port: unknown) =>
    localServer.setPort(typeof port === 'number' ? port : Number.NaN)
  )
  ipcMain.handle(
    IPC_CHANNELS.localServerSetRouteEnabled,
    (_event, id: unknown, enabled: unknown) => {
      if (!isLocalServerRouteId(id)) throw new Error('Unknown LocalServer route.')
      return localServer.setRouteEnabled(id, enabled === true)
    }
  )
  ipcMain.handle(IPC_CHANNELS.localServerClearLog, () => localServer.clearLog())
  ipcMain.handle(IPC_CHANNELS.messageBoxGetConfig, () => messageBox.getConfig())
  ipcMain.handle(IPC_CHANNELS.messageBoxUpdateConfig, (_event, config: unknown) =>
    messageBox.updateConfig(config)
  )
  ipcMain.handle(IPC_CHANNELS.messageBoxTest, (_event, profileId: unknown) =>
    messageBox.test(typeof profileId === 'string' ? profileId : '')
  )
  ipcMain.handle(IPC_CHANNELS.messageBoxRecent, () => messageBox.list())
  ipcMain.handle(IPC_CHANNELS.messageBoxDismiss, (_event, id: unknown) =>
    messageBox.dismiss(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.messageBoxGet, (event, id: unknown) =>
    messageBox.getForSender(typeof id === 'string' ? id : '', event.sender.id)
  )
  ipcMain.handle(
    IPC_CHANNELS.messageBoxAction,
    (event, id: unknown, actionId: unknown) =>
      messageBox.action(
        typeof id === 'string' ? id : '',
        typeof actionId === 'string' ? actionId : '',
        event.sender.id
      )
  )
  ipcMain.handle(IPC_CHANNELS.messageBoxReady, (event, id: unknown) =>
    messageBox.ready(typeof id === 'string' ? id : '', event.sender.id)
  )
  ipcMain.handle(IPC_CHANNELS.generalToolbarState, () => generalToolbar.getState())
  ipcMain.handle(IPC_CHANNELS.generalToolbarGetConfig, () => generalToolbar.getState().config)
  ipcMain.handle(IPC_CHANNELS.generalToolbarUpdateConfig, (_event, patch: unknown) =>
    generalToolbar.updateConfig(patch)
  )
  ipcMain.handle(IPC_CHANNELS.generalToolbarHide, () => generalToolbar.hide())
  ipcMain.handle(IPC_CHANNELS.generalToolbarInvoke, (_event, actionId: unknown) =>
    generalToolbar.invoke(actionId)
  )
  ipcMain.handle(IPC_CHANNELS.generalToolbarPreview, () => generalToolbar.preview())
  ipcMain.handle(IPC_CHANNELS.generalToolbarCurrent, () => generalToolbar.currentPayload())
  ipcMain.on(IPC_CHANNELS.generalToolbarSelect, (event, selection: unknown) => {
    generalToolbar.handleAppSelection(BrowserWindow.fromWebContents(event.sender), selection)
  })
  ipcMain.on(IPC_CHANNELS.generalToolbarResize, (_event, size: unknown) => {
    generalToolbar.resize((size ?? {}) as { width?: unknown; height?: unknown })
  })
  ipcMain.handle(IPC_CHANNELS.generalToolbarResultClose, () => generalToolbar.closeResult())
  ipcMain.handle(IPC_CHANNELS.generalToolbarResultCurrent, () => generalToolbar.currentResult())
  ipcMain.on(IPC_CHANNELS.generalToolbarResultResize, (_event, size: unknown) => {
    generalToolbar.resizeResult((size ?? {}) as { width?: unknown; height?: unknown })
  })
  ipcMain.handle(IPC_CHANNELS.generalToolbarExplainCurrent, () => generalToolbar.currentExplain())
  ipcMain.handle(IPC_CHANNELS.generalToolbarExplainClose, () => generalToolbar.closeExplain())
  ipcMain.handle(IPC_CHANNELS.generalToolbarSearchCurrent, () => generalToolbar.currentSearch())
  ipcMain.handle(IPC_CHANNELS.generalToolbarSearchClose, () => generalToolbar.closeSearch())
  ipcMain.handle(IPC_CHANNELS.generalToolbarRetry, () => generalToolbar.retry())
  ipcMain.handle(IPC_CHANNELS.mcpGetStatus, () => localServer.getMcpStatus())
  ipcMain.handle(IPC_CHANNELS.mcpSetEnabled, async (_event, enabled: unknown) => {
    await localServer.setRouteEnabled('mcp', enabled === true)
    return localServer.getMcpStatus()
  })
  ipcMain.handle(IPC_CHANNELS.mcpRotateToken, async () => {
    localServer.rotateToken()
    return localServer.getMcpStatus()
  })

  ipcMain.handle(IPC_CHANNELS.aiSessionsList, () => aiSessions.list())
  ipcMain.handle(IPC_CHANNELS.aiSessionsRead, (_event, path: unknown) =>
    aiSessions.read(typeof path === 'string' ? path : '')
  )
  ipcMain.handle(
    IPC_CHANNELS.aiSessionsCreate,
    (_event, folder: unknown, options: unknown) => {
      const raw =
        typeof options === 'object' && options !== null
          ? (options as Record<string, unknown>)
          : {}
      return aiSessions.create(typeof folder === 'string' ? folder : '', {
        title: typeof raw.title === 'string' ? raw.title : undefined,
        providerId: isAiProviderId(raw.providerId) ? raw.providerId : null,
        model: typeof raw.model === 'string' ? raw.model : null
      })
    }
  )
  ipcMain.handle(
    IPC_CHANNELS.aiSessionsSave,
    (_event, path: unknown, envelope: unknown, expectedMtimeMs: unknown) =>
      aiSessions.save(
        typeof path === 'string' ? path : '',
        envelope as AiSessionEnvelope,
        typeof expectedMtimeMs === 'number' && Number.isFinite(expectedMtimeMs)
          ? expectedMtimeMs
          : undefined
      )
  )
  ipcMain.handle(IPC_CHANNELS.aiSessionsRename, (_event, path: unknown, title: unknown) =>
    aiSessions.rename(
      typeof path === 'string' ? path : '',
      typeof title === 'string' ? title : ''
    )
  )
  ipcMain.handle(
    IPC_CHANNELS.aiSessionsSetFavorite,
    (_event, path: unknown, favorite: unknown) =>
      aiSessions.setFavorite(
        typeof path === 'string' ? path : '',
        favorite === true
      )
  )
  ipcMain.handle(
    IPC_CHANNELS.aiSessionsMove,
    (_event, path: unknown, targetFolder: unknown) =>
      aiSessions.move(
        typeof path === 'string' ? path : '',
        typeof targetFolder === 'string' ? targetFolder : ''
      )
  )
  ipcMain.handle(IPC_CHANNELS.aiSessionsRemove, async (_event, path: unknown) => {
    const value = typeof path === 'string' ? path : ''
    const sessionId = (() => {
      try {
        return aiSessionIdFromPath(value)
      } catch {
        return null
      }
    })()
    await aiSessions.remove(value)
    const workspaceId = workspace.getState().current?.id
    if (sessionId && workspaceId) {
      await rm(
        join(app.getPath('userData'), 'ai', 'cache', 'diffs', workspaceId, `${sessionId}.json`),
        { force: true }
      ).catch(() => undefined)
    }
  })
  ipcMain.handle(IPC_CHANNELS.aiSessionsCreateFolder, (_event, folder: unknown) =>
    aiSessions.createFolder(typeof folder === 'string' ? folder : '')
  )
  ipcMain.handle(IPC_CHANNELS.aiSessionsMoveFolder, (_event, from: unknown, to: unknown) =>
    aiSessions.moveFolder(
      typeof from === 'string' ? from : '',
      typeof to === 'string' ? to : ''
    )
  )
  ipcMain.handle(IPC_CHANNELS.aiSessionsRemoveFolder, (_event, folder: unknown) =>
    aiSessions.removeFolder(typeof folder === 'string' ? folder : '')
  )
  ipcMain.handle(IPC_CHANNELS.aiSessionsSetLast, (_event, id: unknown) =>
    aiSessions.setLastSession(typeof id === 'string' ? id : null)
  )

  ipcMain.handle(IPC_CHANNELS.aiConfiguresList, () => aiConfigures.list())
  ipcMain.handle(IPC_CHANNELS.aiConfiguresSave, (_event, input: unknown) =>
    aiConfigures.save(input)
  )
  ipcMain.handle(IPC_CHANNELS.aiConfiguresRemove, (_event, id: unknown) => {
    aiConfigures.remove(typeof id === 'string' ? id : '')
  })
  ipcMain.handle(IPC_CHANNELS.aiConfiguresSetDefault, (_event, id: unknown) =>
    aiConfigures.setDefault(typeof id === 'string' ? id : '')
  )
  ipcMain.handle(IPC_CHANNELS.aiConfiguresReplace, (_event, input: unknown) =>
    aiConfigures.replace(input)
  )

  ipcMain.handle(IPC_CHANNELS.aiContextUpdate, (event, update: unknown) => {
    aiContext.update(event.sender, update)
  })
  ipcMain.handle(IPC_CHANNELS.aiNotesEditResult, (event, result: unknown) => {
    aiNotesEdit.handleResult(event.sender, result)
  })
  ipcMain.handle(IPC_CHANNELS.aiPdfResult, (event, result: unknown) => {
    aiPdf.handleResult(event.sender, result)
  })
  ipcMain.handle(IPC_CHANNELS.cliTasksResult, (event, result: unknown) => {
    cliTasks.handleResult(event.sender, result)
  })
  ipcMain.handle(IPC_CHANNELS.cliNotesResult, (event, result: unknown) => {
    cliNotes.handleResult(event.sender, result)
  })
  ipcMain.handle(IPC_CHANNELS.aiNotesInsert, async (_event, text: unknown) => {
    const result = await aiNotesEdit.insert(typeof text === 'string' ? text : '')
    return result.ok
  })

  ipcMain.handle(IPC_CHANNELS.aiChatOpen, (event, path: unknown) =>
    aiChat.open(typeof path === 'string' ? path : '', event.sender)
  )
  ipcMain.handle(IPC_CHANNELS.aiChatOpenEphemeral, (event, configureId: unknown) =>
    aiChat.openEphemeral(
      event.sender,
      typeof configureId === 'string' ? configureId : null
    )
  )
  ipcMain.handle(
    IPC_CHANNELS.aiChatSend,
    (event, sessionId: unknown, text: unknown, options: unknown) =>
      aiChat.send(
        typeof sessionId === 'string' ? sessionId : '',
        text,
        options,
        event.sender
      )
  )
  ipcMain.handle(IPC_CHANNELS.aiChatAbort, (event, sessionId: unknown) =>
    aiChat.abort(typeof sessionId === 'string' ? sessionId : '', event.sender)
  )
  ipcMain.handle(
    IPC_CHANNELS.aiChatApprove,
    (event, sessionId: unknown, decision: unknown) =>
      aiChat.approve(
        typeof sessionId === 'string' ? sessionId : '',
        decision,
        event.sender
      )
  )
  ipcMain.handle(
    IPC_CHANNELS.aiChatRespondUserInput,
    (event, sessionId: unknown, input: unknown) =>
      aiChat.respondUserInput(
        typeof sessionId === 'string' ? sessionId : '',
        input,
        event.sender
      )
  )
  ipcMain.handle(
    IPC_CHANNELS.aiChatSetModel,
    (event, sessionId: unknown, providerId: unknown, model: unknown) =>
      aiChat.setModel(
        typeof sessionId === 'string' ? sessionId : '',
        providerId,
        model,
        event.sender
      )
  )
  ipcMain.handle(
    IPC_CHANNELS.aiChatSetThinking,
    (event, sessionId: unknown, thinking: unknown, thinkingLevel: unknown) =>
      aiChat.setThinking(
        typeof sessionId === 'string' ? sessionId : '',
        thinking,
        thinkingLevel,
        event.sender
      )
  )
  ipcMain.handle(
    IPC_CHANNELS.aiChatApplyConfigure,
    (event, sessionId: unknown, configureId: unknown) =>
      aiChat.applyConfigure(
        typeof sessionId === 'string' ? sessionId : '',
        configureId,
        event.sender
      )
  )
  ipcMain.handle(
    IPC_CHANNELS.aiChatGenerateTitle,
    (event, sessionId: unknown) =>
      aiChat.generateTitle(typeof sessionId === 'string' ? sessionId : '', event.sender)
  )
  ipcMain.handle(
    IPC_CHANNELS.aiChatClose,
    (event, sessionId: unknown, options: unknown) =>
      aiChat.close(
        typeof sessionId === 'string' ? sessionId : '',
        event.sender,
        options && typeof options === 'object'
          ? (options as { force?: boolean })
          : undefined
      )
  )
  ipcMain.handle(IPC_CHANNELS.workersGetSnapshot, () => workers.getSnapshot())
  ipcMain.handle(
    IPC_CHANNELS.workersUpdateConfig,
    (_event, workerId: unknown, config: unknown) => {
      if (!isWorkerId(workerId)) throw new Error('Unknown worker')
      return workers.updateConfig(workerId, config)
    }
  )
  ipcMain.handle(IPC_CHANNELS.workersAttach, (event) => {
    workers.attach(event.sender)
  })
  ipcMain.handle(IPC_CHANNELS.workersReport, (_event, report: unknown) => {
    workers.report(report)
  })
  ipcMain.handle(IPC_CHANNELS.workersRunNow, (_event, workerId: unknown) => {
    return isWorkerId(workerId) ? workers.runNow(workerId) : false
  })
  ipcMain.handle(
    IPC_CHANNELS.workersLogs,
    (_event, workerId: unknown, limit: unknown) => {
      const id: WorkerId | undefined = isWorkerId(workerId) ? workerId : undefined
      const count =
        typeof limit === 'number' && Number.isFinite(limit) ? Math.round(limit) : 100
      return workers.listLogs(id, count)
    }
  )

  ipcMain.on(IPC_CHANNELS.windowMinimize, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })

  ipcMain.handle(IPC_CHANNELS.windowToggleMaximize, (event) => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) return false
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
    return window.isMaximized()
  })

  ipcMain.handle(IPC_CHANNELS.windowIsMaximized, (event) => {
    return BrowserWindow.fromWebContents(event.sender)?.isMaximized() ?? false
  })

  ipcMain.on(IPC_CHANNELS.windowClose, (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  ipcMain.handle(IPC_CHANNELS.shellOpenExternal, async (_event, url: unknown) => {
    // The renderer validates too, but this boundary must never trust it.
    const safeUrl = sanitizeExternalUrl(url)
    if (!safeUrl) return false
    try {
      await shell.openExternal(safeUrl)
      return true
    } catch {
      return false
    }
  })

  /**
   * Ditto Link bridge: a panel cannot navigate the main window, so it forwards
   * the address here. The main process validates it and hands the canonical
   * form to the main renderer, which owns module routing and reveal.
   */
  ipcMain.handle(IPC_CHANNELS.dittoLinkOpen, (_event, href: unknown) => {
    const target = parseDittoLink(href)
    const link = target ? formatDittoLink(target) : null
    if (!link) return false

    showMainWindow()
    const contents = mainWindow?.webContents
    if (!contents || contents.isDestroyed()) return false

    if (contents.isLoadingMainFrame()) {
      // A window created by showMainWindow() has no renderer listener yet.
      contents.once('did-finish-load', () => {
        if (!contents.isDestroyed()) contents.send(IPC_CHANNELS.dittoLinkOpenEvent, link)
      })
    } else {
      contents.send(IPC_CHANNELS.dittoLinkOpenEvent, link)
    }
    return true
  })
}

/**
 * QA-only window placement. `DITTO_QA_DISPLAY_INDEX` lets the automated
 * screenshot/flow harness open on a secondary monitor without covering the
 * user's primary workspace. Normal launches never set the variable.
 */
function qaWindowPlacement(width: number, height: number): { x?: number; y?: number } {
  const raw = process.env.DITTO_QA_DISPLAY_INDEX
  if (!raw) return {}
  const index = Number.parseInt(raw, 10)
  if (!Number.isInteger(index) || index < 0) return {}
  try {
    const display = screen.getAllDisplays()[index]
    if (!display) return {}
    const { workArea } = display
    return {
      x: workArea.x + Math.max(0, Math.floor((workArea.width - width) / 2)),
      y: workArea.y + Math.max(0, Math.floor((workArea.height - height) / 2))
    }
  } catch {
    return {}
  }
}

function createWindow(): void {
  const settings = getSettings()
  const { width, height } = getInitialWindowSize()

  mainWindow = new BrowserWindow({
    width,
    height,
    ...qaWindowPlacement(width, height),
    minWidth: 1120,
    minHeight: 720,
    show: false,
    frame: false,
    backgroundColor: windowBackground(settings),
    autoHideMenuBar: true,
    title: 'Ditto',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  })

  trackWindowState(mainWindow)
  if (getWindowState().maximized) mainWindow.maximize()

  mainWindow.once('ready-to-show', () => {
    // QA runs on a secondary monitor so it never covers the user's primary
    // workspace; showInactive keeps the harness from stealing keyboard focus.
    if (process.env.DITTO_QA_DISPLAY_INDEX) mainWindow?.showInactive()
    else mainWindow?.show()
  })

  mainWindow.on('show', () => workerService?.handleVisibilityChange())
  mainWindow.on('hide', () => workerService?.handleVisibilityChange())
  mainWindow.on('minimize', () => workerService?.handleVisibilityChange())
  mainWindow.on('restore', () => workerService?.handleVisibilityChange())

  mainWindow.on('maximize', () => {
    if (mainWindow) sendMaximizedState(mainWindow)
  })
  mainWindow.on('unmaximize', () => {
    if (mainWindow) sendMaximizedState(mainWindow)
  })
  mainWindow.on('close', (event) => {
    if (isQuitting) return
    event.preventDefault()
    mainWindow?.hide()
  })
  mainWindow.on('session-end', () => {
    // Do not block Windows shutdown/logoff with the hide-to-tray close handler.
    isQuitting = true
  })
  mainWindow.on('closed', () => {
    workerService?.detach()
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const safeUrl = sanitizeExternalUrl(url)
    if (safeUrl) void shell.openExternal(safeUrl)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const currentUrl = mainWindow?.webContents.getURL()
    if (currentUrl && url !== currentUrl) event.preventDefault()
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void mainWindow.loadURL(rendererUrl)
  } else {
    void mainWindow.loadURL('ditto://app/index.html')
  }

  mainWindow.webContents.on('did-fail-load', (_event, code, description) => {
    console.error(`[ditto] renderer failed to load: ${code} ${description}`)
  })
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[ditto] renderer process gone:', details)
  })
}

const singleInstance = app.requestSingleInstanceLock()

if (!singleInstance) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.on('before-quit', () => {
    isQuitting = true
    workerService?.dispose()
    gitSyncService?.dispose()
    gitSyncService = null
    commandService?.dispose()
    commandService = null
    panelManager?.dispose()
    panelManager = null
    webSearchService?.dispose()
    webSearchService = null
    localServerService?.dispose()
    localServerService = null
    messageBoxManager?.dispose()
    messageBoxManager = null
    generalToolbarService?.dispose()
    generalToolbarService = null
    flushWindowState()
  })

  app.on('will-quit', () => {
    tray?.destroy()
    tray = null
  })

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null)
    app.setAppUserModelId(APP_ID)
    initSettings()
    initWindowState()
    // Warm the Notes font catalogue once, so opening the picker never waits on
    // the OS font table.
    void loadSystemFonts()
    const workspace: WorkspaceRepository & CloudSyncAdapter = new WorkspaceManager({
      userDataPath: app.getPath('userData'),
      appId: APP_ID,
      appVersion: app.getVersion()
    })
    await workspace.initialize()
    const userDataPath = app.getPath('userData')
    const commandRuntime = new CommandService({
      userDataPath,
      // QA must not take over the developer's machine-wide accelerators.
      disabled:
        Boolean(process.env.DITTO_QA_DISPLAY_INDEX) ||
        process.env.DITTO_DISABLE_GLOBAL_SHORTCUTS === '1',
      toggleWindow: toggleMainWindow,
      invokeRenderer: (commandId) => {
        mainWindow?.webContents.send(IPC_CHANNELS.commandsInvoke, commandId)
      }
    })
    commandRuntime.load()
    commandService = commandRuntime
    const panelRuntime = new PanelManager({
      userDataPath,
      preloadPath: join(__dirname, '../preload/index.js'),
      rendererUrl: process.env['ELECTRON_RENDERER_URL'] ?? null,
      isQuitting: () => isQuitting,
      getAnchorBounds: () =>
        mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null
    })
    panelRuntime.load()
    panelManager = panelRuntime
    commandRuntime.registerMainHandler(PANEL_COMMAND_IDS.notesDraftToggle, () => {
      panelRuntime.toggle(PANEL_IDS.notesDraft)
    })
    commandRuntime.registerMainHandler(PANEL_COMMAND_IDS.aiChatToggle, () => {
      panelRuntime.toggle(PANEL_IDS.aiChat)
    })
    commandRuntime.registerMainHandler(PANEL_COMMAND_IDS.notesDraftNew, () => {
      panelRuntime.show(PANEL_IDS.notesDraft)
      panelRuntime.sendAction(PANEL_IDS.notesDraft, 'new-draft')
    })
    commandRuntime.registerMainHandler(PANEL_COMMAND_IDS.notesPanelToggle, () => {
      panelRuntime.toggle(PANEL_IDS.notesPanel)
    })
    const gitTokenCipher = {
      available: () => {
        try {
          return safeStorage.isEncryptionAvailable()
        } catch {
          return false
        }
      },
      encrypt: (value: string) => safeStorage.encryptString(value).toString('base64'),
      decrypt: (value: string) => safeStorage.decryptString(Buffer.from(value, 'base64'))
    }
    const gitConfigStore = new GitSyncConfigStore(userDataPath, gitTokenCipher)
    const gitKeyStore = new GitSshKeyStore(userDataPath, gitTokenCipher)
    const gitProxyStore = new GitProxyStore(userDataPath)
    const gitSyncManager = new GitSyncManager({
      userDataPath,
      workspace,
      configStore: gitConfigStore,
      keyStore: gitKeyStore,
      getProxy: () => gitProxyStore.get(),
      engine: new GitEngine()
    })
    const gitSync = new GitSyncService(gitSyncManager)
    await gitSync.initialize()
    gitSyncService = gitSync
    const iconLibrary = new IconLibrary({ userDataPath })
    const pythonEnv = new PythonEnvService({
      userDataPath,
      baseDir: app.isPackaged
        ? join(process.resourcesPath, 'python-env')
        : join(app.getAppPath(), 'vendor', 'python-env')
    })
    await pythonEnv.load()
    const scripts = new ScriptsStore({
      userDataPath,
      getWorkspaceRoot: () => {
        try {
          return workspace.getCurrentRootPath()
        } catch {
          return null
        }
      },
      getInterpreter: () => pythonEnv.interpreter(),
      getAppVersion: () => app.getVersion(),
      getLocalServerEnv: () => {
        const status = localServerService?.getStatus()
        return status?.running
          ? { url: status.endpoint, token: status.token }
          : { url: '', token: '' }
      },
      onScriptsChanged: () => workspace.touchCurrent()
    })
    await scripts.load()
    let notesChanged: (() => void) | null = null
    const notes = new NotesStore({
      getWorkspaceRoot: () => workspace.getCurrentRootPath(),
      trashItem: qaHooks.permanentDelete ? qaTrashItem : (absolutePath) => shell.trashItem(absolutePath),
      onNotesChanged: () => {
        workspace.touchCurrent()
        notesChanged?.()
      },
      onCommentsChanged: (path) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.notesCommentsChangedEvent, path)
        }
      }
    })
    const filesThumbnailer = new FilesThumbnailer(FILES_THUMBNAIL_MAX_SIZE, (id) =>
      filesProtocolUrl(id)
    )
    const files = new FilesStore({
      getWorkspaceRoot: () => workspace.getCurrentRootPath(),
      pickFiles: async () => {
        const owner = mainWindow ?? undefined
        const options: OpenDialogOptions = {
          title: 'Add Files',
          properties: ['openFile', 'multiSelections']
        }
        const result = owner
          ? await dialog.showOpenDialog(owner, options)
          : await dialog.showOpenDialog(options)
        return result.canceled ? [] : result.filePaths
      },
      pickSavePath: async (defaultName) => {
        const owner = mainWindow ?? undefined
        const options: SaveDialogOptions = {
          title: 'Save File As',
          defaultPath: join(app.getPath('downloads'), defaultName)
        }
        const result = owner
          ? await dialog.showSaveDialog(owner, options)
          : await dialog.showSaveDialog(options)
        return result.canceled || !result.filePath ? null : result.filePath
      },
      openPath: (absolutePath) => shell.openPath(absolutePath),
      showItemInFolder: (absolutePath) => shell.showItemInFolder(absolutePath),
      onFilesChanged: () => workspace.touchCurrent(),
      getThumbnailRoot: () =>
        join(
          app.getPath('userData'),
          'files-thumbnails',
          workspace.getState().current?.id ?? 'default'
        ),
      createThumbnail: (sourcePath, targetPath, kind, file) =>
        createFilesThumbnail(sourcePath, targetPath, kind, file, filesThumbnailer)
    })
    let hiddenAttachmentsTimer: ReturnType<typeof setTimeout> | null = null
    notesChanged = () => {
      if (hiddenAttachmentsTimer) clearTimeout(hiddenAttachmentsTimer)
      hiddenAttachmentsTimer = setTimeout(() => {
        hiddenAttachmentsTimer = null
        void files.reconcileHiddenAttachments().catch((error) => {
          console.warn('[ditto] notes attachments could not be reconciled', error)
        })
      }, 5000)
    }
    const webSearchConfig = new WebSearchConfigStore(userDataPath)
    const translateConfig = new TranslateConfigStore(userDataPath)
    const translate = new TranslateService({ getConfig: () => translateConfig.get() })
    const ai = new AiService(userDataPath)
    const webSearch = new WebSearchService({
      getConfig: () => webSearchConfig.get(),
      getOwnerWindow: () => mainWindow
    })
    webSearchService = webSearch
    const aiConfigures = new AiConfigureStore({
      userDataPath,
      currentSelection: () => {
        const config = ai.getConfig()
        const provider = config.providers[config.activeProvider]
        return {
          providerId: config.activeProvider,
          model: provider?.model ?? '',
          thinking: null,
          thinkingLevel: null
        }
      }
    })
    const aiAttachments = new AiAttachmentService(userDataPath, () => {
      const current = workspace.getState().current
      return { id: current.id, rootPath: current.rootPath }
    })
    const aiSessions = new AiSessionStore({
      getWorkspaceRoot: () => workspace.getCurrentRootPath(),
      trashItem: qaHooks.permanentDelete ? qaTrashItem : (absolutePath) => shell.trashItem(absolutePath),
      onSessionsChanged: () => workspace.touchCurrent()
    })
    const aiContext = new AiContextBroker(
      () => workspace.getState().current?.id ?? null
    )
    const aiNotesEdit = new AiNotesEditBroker(aiContext)
    const aiPdf = new AiPdfBroker(aiContext)
    const aiChat = new AiSessionRuntimeService({
      userDataPath,
      getWorkspaceId: () => workspace.getState().current?.id ?? null,
      ai,
      sessions: aiSessions,
      configures: aiConfigures,
      attachments: aiAttachments,
      notes,
      files,
      context: aiContext,
      edit: aiNotesEdit,
      pdf: aiPdf,
      webSearch
    })
    const mcpRoute = new McpRoute({
      userDataPath,
      getWorkspaceId: () => workspace.getState().current?.id ?? null,
      notes,
      files,
      context: aiContext,
      edit: aiNotesEdit,
      webSearch,
      getAppVersion: () => app.getVersion()
    })
    const messageBox = new MessageBoxManager({
      userDataPath,
      preloadPath: join(__dirname, '../preload/index.js'),
      rendererUrl: process.env['ELECTRON_RENDERER_URL'] ?? null,
      isQuitting: () => isQuitting
    })
    messageBoxManager = messageBox
    const generalToolbar = new GeneralToolbarService({
      userDataPath,
      preloadPath: join(__dirname, '../preload/index.js'),
      rendererUrl: process.env['ELECTRON_RENDERER_URL'] ?? null,
      isQuitting: () => isQuitting,
      globalShortcutsDisabled:
        Boolean(process.env.DITTO_QA_DISPLAY_INDEX) ||
        process.env.DITTO_DISABLE_GLOBAL_SHORTCUTS === '1',
      ownProgramNames: app.isPackaged ? ['ditto'] : ['ditto', 'electron'],
      translate,
      searchPage: (query: string) => {
        const engine = webSearchConfig.get().engine
        return { url: webSearchPageUrl(engine, query), engine }
      },
      prepareSearchSession: () => webSearch.syncProxy()
    })
    generalToolbar.load()
    generalToolbarService = generalToolbar
    const messageBoxRoute = new MessageBoxRoute(messageBox)
    const cliTasks = new CliTasksBroker({
      getWorkspaceId: () => workspace.getState().current?.id ?? null,
      getWebContents: () => mainWindow?.webContents ?? null
    })
    const cliNotes = new CliNotesBroker({
      getWorkspaceId: () => workspace.getState().current?.id ?? null,
      getWebContents: () => mainWindow?.webContents ?? null
    })
    const notesCli = new NotesCliService({
      userDataPath,
      getWorkspaceId: () => workspace.getState().current?.id ?? null,
      notes,
      openDrafts: cliNotes,
      findActiveDraft: (path) => aiContext.findActive(path)?.context.draft ?? null,
      applyActiveContent: (path, oldText, newText) =>
        aiNotesEdit.applyContent(path, oldText, newText),
      applyActiveCanvas: (path, oldText, newText) =>
        aiNotesEdit.applyCanvas(path, oldText, newText),
      applyActiveTimeline: (path, oldText, newText) =>
        aiNotesEdit.applyTimeline(path, oldText, newText)
    })
    const cliService = new DittoCliService({
      getAppVersion: () => app.getVersion(),
      getWorkspace: () => {
        const current = workspace.getState().current
        return current ? { id: current.id, name: current.name } : null
      },
      tasks: cliTasks,
      notes: notesCli
    })
    const cliRoute = new CliRoute({ service: cliService })
    const localServer = new LocalServerService({
      userDataPath,
      getAppVersion: () => app.getVersion(),
      routes: [mcpRoute, messageBoxRoute, cliRoute]
    })
    localServerService = localServer
    const notices = new NoticeBus(() => mainWindow?.webContents ?? null)
    commandRuntime.registerMainFallback(SCRIPT_COMMAND_PREFIX, async (commandId) => {
      const scriptId = scriptIdFromCommandId(commandId)
      if (!scriptId) return
      const outcome = await scripts.run(scriptId)
      if (!outcome.ok) {
        notices.publish({
          level: 'error',
          title: 'SCRIPT',
          message: outcome.message ?? commandId,
          source: 'SCRIPTS'
        })
        return
      }
      const run = outcome.run
      if (!run) return
      if (run.timedOut) {
        notices.publish({
          level: 'warning',
          title: 'SCRIPT TIMED OUT',
          message: commandId,
          source: 'SCRIPTS'
        })
      } else if (run.exitCode !== 0) {
        notices.publish({
          level: 'error',
          title: 'SCRIPT EXITED',
          message: `${commandId} · exit ${run.exitCode}`,
          source: 'SCRIPTS'
        })
      }
    })
    const workers = new WorkerService({
      userDataPath,
      isWindowHidden: () =>
        !mainWindow || !mainWindow.isVisible() || mainWindow.isMinimized(),
      notices
    })
    workerService = workers
    ai.setUsageGuard((consumerId) => workers.consumeAiCall(consumerId))
    registerIpc(
      workspace,
      notes,
      files,
      iconLibrary,
      ai,
      aiAttachments,
      aiSessions,
      aiContext,
      aiNotesEdit,
      aiPdf,
      aiChat,
      aiConfigures,
      webSearch,
      webSearchConfig,
      translateConfig,
      translate,
      localServer,
      messageBox,
      workers,
      gitSync,
      gitProxyStore,
      commandRuntime,
      panelRuntime,
      pythonEnv,
      scripts,
      generalToolbar,
      cliTasks,
      cliNotes
    )
    await localServer.initialize()
    powerMonitor.on('resume', () => {
      workerService?.handlePowerResume()
      gitSyncService?.handlePowerResume()
      // A resume can drop OS shortcut registrations; restoring is idempotent.
      commandRuntime.restoreGlobal()
    })

    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false)
    })
    registerRendererProtocol()
    registerFilesProtocol(files)
  registerPdfAssetsProtocol()
    // The toolbar window may load `ditto://app/toolbar.html`; it must start
    // after the renderer protocol exists or the pre-created window fails.
    generalToolbar.apply()

    createWindow()
    createTray()
    commandRuntime.restoreGlobal()

    app.on('activate', () => {
      showMainWindow()
    })
  })

  // Keep Ditto alive in the background after the window is closed.
  // Quitting is explicit and only happens from the tray menu or app.quit().
  app.on('window-all-closed', () => {})
}
