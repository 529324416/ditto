import type { AppMeta, AppSettings } from './settings'
import type { AiTool } from './ai'
import type { ConfigExportResult, ConfigImportPickResult } from './config'
import type { DocumentTool } from './documents'
import type { FilesBridge } from './files'
import type { GitSyncBridge } from './git-sync'
import type { IconLibraryTool } from './icons'
import type { NoticeBridge } from './notices'
import type { NotesBridge } from './notes'
import type { WorkerBridge } from './workers'
import type { CloudSyncBridge, ModuleBridge, WorkspaceBridge } from './workspace'

export const IPC_CHANNELS = {
  settingsGet: 'ditto:settings:get',
  settingsGetSync: 'ditto:settings:get-sync',
  settingsUpdate: 'ditto:settings:update',
  appMeta: 'ditto:app:meta',
  documentsRead: 'ditto:documents:read',
  documentsWrite: 'ditto:documents:write',
  documentsDelete: 'ditto:documents:delete',
  documentsList: 'ditto:documents:list',
  notesList: 'ditto:notes:list',
  notesRead: 'ditto:notes:read',
  notesWrite: 'ditto:notes:write',
  notesCreateFile: 'ditto:notes:create-file',
  notesCreateFolder: 'ditto:notes:create-folder',
  notesRename: 'ditto:notes:rename',
  notesMove: 'ditto:notes:move',
  notesSetIcon: 'ditto:notes:set-icon',
  notesReveal: 'ditto:notes:reveal',
  notesRemove: 'ditto:notes:remove',
  filesList: 'ditto:files:list',
  filesTrash: 'ditto:files:trash',
  filesScanThumbnails: 'ditto:files:scan-thumbnails',
  filesImport: 'ditto:files:import',
  filesImportPaths: 'ditto:files:import-paths',
  filesCreateFolder: 'ditto:files:create-folder',
  filesRenameFile: 'ditto:files:rename-file',
  filesRenameFolder: 'ditto:files:rename-folder',
  filesMove: 'ditto:files:move',
  filesRemove: 'ditto:files:remove',
  filesRestore: 'ditto:files:restore',
  filesDeletePermanently: 'ditto:files:delete-permanently',
  filesEmptyTrash: 'ditto:files:empty-trash',
  filesSearch: 'ditto:files:search',
  filesSaveAs: 'ditto:files:save-as',
  filesOpen: 'ditto:files:open',
  filesReveal: 'ditto:files:reveal',
  filesRefs: 'ditto:files:refs',
  workspaceBootstrap: 'ditto:workspace:bootstrap',
  workspaceOpenFolder: 'ditto:workspace:open-folder',
  workspaceSwitch: 'ditto:workspace:switch',
  workspaceLocate: 'ditto:workspace:locate',
  workspaceForget: 'ditto:workspace:forget',
  workspaceExport: 'ditto:workspace:export',
  workspaceImportPick: 'ditto:workspace:import-pick',
  workspaceImportBundle: 'ditto:workspace:import-bundle',
  workspaceImportArchive: 'ditto:workspace:import-archive',
  moduleExport: 'ditto:module:export',
  moduleImportPick: 'ditto:module:import-pick',
  moduleImportMode: 'ditto:module:import-mode',
  moduleImportBundle: 'ditto:module:import-bundle',
  moduleBackups: 'ditto:module:backups',
  moduleRestoreBackup: 'ditto:module:restore-backup',
  cloudStatus: 'ditto:cloud:status',
  cloudLink: 'ditto:cloud:link',
  cloudUnlink: 'ditto:cloud:unlink',
  cloudPush: 'ditto:cloud:push',
  cloudPull: 'ditto:cloud:pull',
  gitSyncStatus: 'ditto:git-sync:status',
  gitSyncAttach: 'ditto:git-sync:attach',
  gitSyncConnect: 'ditto:git-sync:connect',
  gitSyncAdopt: 'ditto:git-sync:adopt',
  gitSyncReconnect: 'ditto:git-sync:reconnect',
  gitSyncDisconnect: 'ditto:git-sync:disconnect',
  gitSyncRun: 'ditto:git-sync:run',
  gitSyncUpdateConfig: 'ditto:git-sync:update-config',
  gitSyncReplaceToken: 'ditto:git-sync:replace-token',
  gitSyncGenerateSshKey: 'ditto:git-sync:generate-ssh-key',
  gitSyncGetSshKey: 'ditto:git-sync:get-ssh-key',
  gitSyncChooseSshKey: 'ditto:git-sync:choose-ssh-key',
  gitSyncScanHostKey: 'ditto:git-sync:scan-host-key',
  gitSyncGetProxy: 'ditto:git-sync:get-proxy',
  gitSyncSetProxy: 'ditto:git-sync:set-proxy',
  gitSyncTick: 'ditto:git-sync:tick',
  iconsList: 'ditto:icons:list',
  iconsRead: 'ditto:icons:read',
  iconsReadMany: 'ditto:icons:read-many',
  iconsImportFile: 'ditto:icons:import-file',
  iconsImportSvg: 'ditto:icons:import-svg',
  iconsRename: 'ditto:icons:rename',
  iconsRemove: 'ditto:icons:remove',
  fontsList: 'ditto:fonts:list',
  aiGetConfig: 'ditto:ai:get-config',
  aiUpdateConfig: 'ditto:ai:update-config',
  aiListModels: 'ditto:ai:list-models',
  aiTest: 'ditto:ai:test',
  aiChat: 'ditto:ai:chat',
  aiAbort: 'ditto:ai:abort',
  aiStreamEvent: 'ditto:ai:stream-event',
  aiStatus: 'ditto:ai:status',
  workersGetSnapshot: 'ditto:workers:get-snapshot',
  workersUpdateConfig: 'ditto:workers:update-config',
  workersAttach: 'ditto:workers:attach',
  workersReport: 'ditto:workers:report',
  workersRunNow: 'ditto:workers:run-now',
  workersLogs: 'ditto:workers:logs',
  workerTick: 'ditto:workers:tick',
  workerConfigChanged: 'ditto:workers:config-changed',
  workerStatusChanged: 'ditto:workers:status-changed',
  noticePush: 'ditto:notice:push',
  wallpaperGet: 'ditto:wallpaper:get',
  wallpaperChoose: 'ditto:wallpaper:choose',
  wallpaperClear: 'ditto:wallpaper:clear',
  wallpaperApply: 'ditto:wallpaper:apply',
  configExport: 'ditto:config:export',
  configImportPick: 'ditto:config:import-pick',
  windowMinimize: 'ditto:window:minimize',
  windowToggleMaximize: 'ditto:window:toggle-maximize',
  windowIsMaximized: 'ditto:window:is-maximized',
  windowClose: 'ditto:window:close',
  windowMaximizedChanged: 'ditto:window:maximized-changed',
  shellOpenExternal: 'ditto:shell:open-external'
} as const

export interface WallpaperState {
  dataUrl: string | null
  name: string | null
}

export interface DittoBridge {
  settings: {
    get(): Promise<AppSettings>
    getSync(): AppSettings
    update(patch: Partial<AppSettings>): Promise<AppSettings>
  }
  app: {
    meta(): AppMeta
  }
  documents: DocumentTool
  notes: NotesBridge
  files: FilesBridge
  workspace: WorkspaceBridge
  moduleData: ModuleBridge
  cloudSync: CloudSyncBridge
  gitSync: GitSyncBridge
  icons: IconLibraryTool
  fonts: {
    list(): Promise<string[]>
  }
  ai: AiTool
  workers: WorkerBridge
  notices: NoticeBridge
  wallpaper: {
    get(): Promise<WallpaperState>
    choose(): Promise<WallpaperState>
    clear(): Promise<WallpaperState>
    /** Restores a wallpaper embedded in a configuration export. */
    apply(dataUrl: string, name: string | null): Promise<WallpaperState>
  }
  config: {
    exportFile(defaultName: string, contents: string): Promise<ConfigExportResult>
    importFile(): Promise<ConfigImportPickResult>
  }
  window: {
    minimize(): void
    toggleMaximize(): Promise<boolean>
    isMaximized(): Promise<boolean>
    close(): void
    onMaximizedChange(callback: (maximized: boolean) => void): () => void
  }
  shell: {
    openExternal(url: string): Promise<boolean>
  }
}
