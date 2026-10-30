import type { AppMeta, AppSettings } from './settings'
import type { AiTool } from './ai'
import type { DocumentTool } from './documents'
import type { IconLibraryTool } from './icons'
import type { NoticeBridge } from './notices'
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
  workspaceBootstrap: 'ditto:workspace:bootstrap',
  workspaceOpenFolder: 'ditto:workspace:open-folder',
  workspaceSwitch: 'ditto:workspace:switch',
  workspaceLocate: 'ditto:workspace:locate',
  workspaceForget: 'ditto:workspace:forget',
  workspaceExport: 'ditto:workspace:export',
  workspaceImportPick: 'ditto:workspace:import-pick',
  workspaceImportBundle: 'ditto:workspace:import-bundle',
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
  iconsList: 'ditto:icons:list',
  iconsRead: 'ditto:icons:read',
  iconsReadMany: 'ditto:icons:read-many',
  iconsImportFile: 'ditto:icons:import-file',
  iconsImportSvg: 'ditto:icons:import-svg',
  iconsRename: 'ditto:icons:rename',
  iconsRemove: 'ditto:icons:remove',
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
  workspace: WorkspaceBridge
  moduleData: ModuleBridge
  cloudSync: CloudSyncBridge
  icons: IconLibraryTool
  ai: AiTool
  workers: WorkerBridge
  notices: NoticeBridge
  wallpaper: {
    get(): Promise<WallpaperState>
    choose(): Promise<WallpaperState>
    clear(): Promise<WallpaperState>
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
