import { contextBridge, ipcRenderer } from 'electron'
import { IPC_CHANNELS, type DittoBridge, type WallpaperState } from '../shared/ipc'
import type { DocumentWriteOptions, JsonDocument } from '../shared/documents'
import type { IconImportResult, IconMeta } from '../shared/icons'
import type { AppMeta, AppSettings } from '../shared/settings'
import type {
  ModuleBackupEntry,
  ModuleBackupRestoreResult,
  ModuleBundle,
  ModuleExportResult,
  ModuleImportMode,
  ModuleImportPickResult,
  ModuleImportResult,
  CloudSyncResult,
  CloudSyncStatus,
  WorkspaceBundle,
  WorkspaceExportResult,
  WorkspaceFolderResult,
  WorkspaceForgetResult,
  WorkspaceImportPickResult,
  WorkspaceImportResult,
  WorkspaceState
} from '../shared/workspace'

const bridge: DittoBridge = {
  settings: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.settingsGet) as Promise<AppSettings>,
    getSync: () => ipcRenderer.sendSync(IPC_CHANNELS.settingsGetSync) as AppSettings,
    update: (patch) =>
      ipcRenderer.invoke(IPC_CHANNELS.settingsUpdate, patch) as Promise<AppSettings>
  },
  app: {
    meta: () => ipcRenderer.sendSync(IPC_CHANNELS.appMeta) as AppMeta
  },
  documents: {
    read: <T>(key: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.documentsRead, key) as Promise<JsonDocument<T> | null>,
    write: <T>(key: string, data: T, options?: DocumentWriteOptions) =>
      ipcRenderer.invoke(IPC_CHANNELS.documentsWrite, key, data, options) as Promise<
        JsonDocument<T>
      >,
    delete: (key: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.documentsDelete, key) as Promise<void>,
    list: () => ipcRenderer.invoke(IPC_CHANNELS.documentsList) as Promise<string[]>
  },
  workspace: {
    bootstrap: () =>
      ipcRenderer.invoke(IPC_CHANNELS.workspaceBootstrap) as Promise<WorkspaceState>,
    openFolder: () =>
      ipcRenderer.invoke(IPC_CHANNELS.workspaceOpenFolder) as Promise<WorkspaceFolderResult>,
    switch: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.workspaceSwitch, id) as Promise<WorkspaceState>,
    locate: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.workspaceLocate, id) as Promise<WorkspaceFolderResult>,
    forget: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.workspaceForget, id) as Promise<WorkspaceForgetResult>,
    exportCurrent: () =>
      ipcRenderer.invoke(IPC_CHANNELS.workspaceExport) as Promise<WorkspaceExportResult>,
    pickImport: () =>
      ipcRenderer.invoke(IPC_CHANNELS.workspaceImportPick) as Promise<WorkspaceImportPickResult>,
    importBundle: (bundle: WorkspaceBundle) =>
      ipcRenderer.invoke(IPC_CHANNELS.workspaceImportBundle, bundle) as Promise<WorkspaceImportResult>
  },
  moduleData: {
    export: (moduleId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.moduleExport, moduleId) as Promise<ModuleExportResult>,
    pickImport: () =>
      ipcRenderer.invoke(IPC_CHANNELS.moduleImportPick) as Promise<ModuleImportPickResult>,
    chooseImportMode: (moduleId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.moduleImportMode, moduleId) as Promise<ModuleImportMode | null>,
    importBundle: (bundle: ModuleBundle) =>
      ipcRenderer.invoke(IPC_CHANNELS.moduleImportBundle, bundle) as Promise<ModuleImportResult>,
    listBackups: () =>
      ipcRenderer.invoke(IPC_CHANNELS.moduleBackups) as Promise<ModuleBackupEntry[]>,
    restoreBackup: (fileName: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.moduleRestoreBackup, fileName) as Promise<ModuleBackupRestoreResult>
  },
  cloudSync: {
    status: () => ipcRenderer.invoke(IPC_CHANNELS.cloudStatus) as Promise<CloudSyncStatus>,
    link: () => ipcRenderer.invoke(IPC_CHANNELS.cloudLink) as Promise<CloudSyncResult>,
    unlink: () => ipcRenderer.invoke(IPC_CHANNELS.cloudUnlink) as Promise<CloudSyncResult>,
    push: () => ipcRenderer.invoke(IPC_CHANNELS.cloudPush) as Promise<CloudSyncResult>,
    pull: () => ipcRenderer.invoke(IPC_CHANNELS.cloudPull) as Promise<CloudSyncResult>
  },
  icons: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.iconsList) as Promise<IconMeta[]>,
    read: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.iconsRead, id) as Promise<string | null>,
    readMany: (ids: string[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.iconsReadMany, ids) as Promise<Record<string, string>>,
    importFile: () =>
      ipcRenderer.invoke(IPC_CHANNELS.iconsImportFile) as Promise<IconImportResult>,
    importSvg: (svg: string, name?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.iconsImportSvg, svg, name) as Promise<IconImportResult>,
    rename: (id: string, name: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.iconsRename, id, name) as Promise<IconImportResult>,
    remove: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.iconsRemove, id) as Promise<boolean>
  },
  wallpaper: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.wallpaperGet) as Promise<WallpaperState>,
    choose: () => ipcRenderer.invoke(IPC_CHANNELS.wallpaperChoose) as Promise<WallpaperState>,
    clear: () => ipcRenderer.invoke(IPC_CHANNELS.wallpaperClear) as Promise<WallpaperState>
  },
  window: {
    minimize: () => ipcRenderer.send(IPC_CHANNELS.windowMinimize),
    toggleMaximize: () =>
      ipcRenderer.invoke(IPC_CHANNELS.windowToggleMaximize) as Promise<boolean>,
    isMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.windowIsMaximized) as Promise<boolean>,
    close: () => ipcRenderer.send(IPC_CHANNELS.windowClose),
    onMaximizedChange: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, maximized: boolean): void => {
        callback(maximized)
      }
      ipcRenderer.on(IPC_CHANNELS.windowMaximizedChanged, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.windowMaximizedChanged, listener)
    }
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('ditto', bridge)
} else {
  // This branch should never run because contextIsolation is always enabled.
  Object.assign(window, { ditto: bridge })
}
