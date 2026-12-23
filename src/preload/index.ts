import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC_CHANNELS, type DittoBridge, type WallpaperState } from '../shared/ipc'
import type {
  AiContextUpdate,
  AiNotesEditRequest,
  AiNotesEditResult,
  AiPdfRequest,
  AiPdfResponse
} from '../shared/ai-context'
import type {
  AiChatEvent,
  AiChatSendOptions,
  AiChatSessionInfo,
  AiChatSnapshot,
  AiUserInputResult
} from '../shared/ai-chat'
import type {
  AiAttachmentData,
  AiAttachmentStorageInfo,
  AiAttachmentStorageResult,
  AiChatRequest,
  AiChatResponse,
  AiConfig,
  AiModelsResponse,
  AiProviderId,
  AiStatusResponse,
  AiStreamEvent,
  AiTestResponse
} from '../shared/ai'
import type { AiConfigure } from '../shared/ai-configure'
import type {
  AiSessionEnvelope,
  AiSessionFile,
  AiSessionTree,
  AiSessionWriteResult
} from '../shared/ai-session'
import type { NoticeMessage } from '../shared/notices'
import type {
  GeneralToolbarActionResult,
  GeneralToolbarAppSelection,
  GeneralToolbarConfig,
  GeneralToolbarExplainPayload,
  GeneralToolbarPayload,
  GeneralToolbarResultPayload,
  GeneralToolbarSearchPayload,
  GeneralToolbarState
} from '../shared/general-toolbar'
import type {
  GitSshKeyInfo,
  GitSyncConfigPatch,
  GitSyncConnectionInput,
  GitSyncHostKeyInfo,
  GitSyncResult,
  GitSyncStatus,
  GitSyncSyncInput,
  GitSyncTick
} from '../shared/git-sync'
import type {
  WorkerConfig,
  WorkerConfigDocument,
  WorkerId,
  WorkerLogEntry,
  WorkerReport,
  WorkerSnapshot,
  WorkerStatus,
  WorkerTick
} from '../shared/workers'
import type { DocumentWriteOptions, JsonDocument } from '../shared/documents'
import type {
  DittoCliNotesBridgeRequest,
  DittoCliNotesBridgeResult,
  DittoCliTasksRequest,
  DittoCliTasksResult
} from '../shared/cli'
import type {
  FilesFile,
  FilesFolder,
  FilesHiddenAttachment,
  FilesImportResult,
  FilesReference,
  FilesRemoveResult,
  FilesTrashEntry,
  FilesTree
} from '../shared/files'
import type {
  NotesEntry,
  NotesExportPdfResult,
  NotesFile,
  NotesPanelConfig,
  NotesPdfRef,
  NotesTree,
  NotesWriteResult
} from '../shared/notes'
import type {
  NotesComment,
  NotesCommentInput,
  NotesCommentMutation,
  NotesCommentPatch
} from '../shared/notes-comments'
import type { IconImportResult, IconMeta } from '../shared/icons'
import type {
  PythonEnvOperationResult,
  PythonEnvSettings,
  PythonEnvStatus,
  PythonPackageInfo
} from '../shared/python-env'
import type {
  ScriptDraft,
  ScriptEntryFile,
  ScriptImportCheck,
  ScriptRunOutcome,
  ScriptRunRecord,
  ScriptsState
} from '../shared/scripts'
import type { AppMeta, AppSettings } from '../shared/settings'
import type {
  CommandConfigDocument,
  CommandGlobalSyncResult
} from '../shared/commands'
import type {
  WebFetchOutcome,
  WebSearchConfig,
  WebSearchOutcome
} from '../shared/web-search'
import type { TranslateConfig, TranslateOutcome } from '../shared/translate'
import type { McpStatus } from '../shared/mcp'
import type { LocalServerRouteId, LocalServerStatus } from '../shared/local-server'
import type {
  MessageBoxActionResult,
  MessageBoxConfig,
  MessageBoxRecord,
  MessageBoxSummary
} from '../shared/message-box'
import type { PanelActionMessage, PanelState } from '../shared/panels'
import type { ConfigExportResult, ConfigImportPickResult } from '../shared/config'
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
      ipcRenderer.invoke(IPC_CHANNELS.settingsUpdate, patch) as Promise<AppSettings>,
    onChange: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, settings: AppSettings): void => {
        callback(settings)
      }
      ipcRenderer.on(IPC_CHANNELS.settingsChanged, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.settingsChanged, listener)
    }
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
  notes: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.notesList) as Promise<NotesTree>,
    read: (path: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.notesRead, path) as Promise<NotesFile>,
    write: (path: string, content: string, expectedMtimeMs?: number | null) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesWrite,
        path,
        content,
        expectedMtimeMs
      ) as Promise<NotesWriteResult>,
    createFile: (parentPath: string, name: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesCreateFile,
        parentPath,
        name
      ) as Promise<NotesEntry>,
    createFolder: (parentPath: string, name: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesCreateFolder,
        parentPath,
        name
      ) as Promise<NotesEntry>,
    rename: (path: string, nextName: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.notesRename, path, nextName) as Promise<NotesEntry>,
    move: (path: string, targetFolder: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.notesMove, path, targetFolder) as Promise<NotesEntry>,
    setIcon: (path: string, iconId: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.notesSetIcon, path, iconId) as Promise<NotesEntry>,
    addPdfRef: (fileId: string, name: string, parentPath: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesAddPdfRef,
        fileId,
        name,
        parentPath
      ) as Promise<NotesPdfRef>,
    updatePdfRef: (
      id: string,
      patch: { parentPath?: string; iconId?: string | null; tags?: string[] }
    ) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesUpdatePdfRef,
        id,
        patch
      ) as Promise<NotesPdfRef>,
    removePdfRef: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.notesRemovePdfRef, id) as Promise<void>,
    readComments: (path: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesCommentsRead,
        path
      ) as Promise<NotesComment[]>,
    addComment: (path: string, input: NotesCommentInput) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesCommentsAdd,
        path,
        input
      ) as Promise<NotesCommentMutation>,
    updateComment: (path: string, id: string, patch: NotesCommentPatch) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesCommentsUpdate,
        path,
        id,
        patch
      ) as Promise<NotesCommentMutation>,
    removeComment: (path: string, id: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesCommentsRemove,
        path,
        id
      ) as Promise<NotesCommentMutation>,
    onCommentsChanged: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, path: string): void => {
        callback(path)
      }
      ipcRenderer.on(IPC_CHANNELS.notesCommentsChangedEvent, listener)
      return () =>
        ipcRenderer.removeListener(IPC_CHANNELS.notesCommentsChangedEvent, listener)
    },
    panelConfig: () =>
      ipcRenderer.invoke(IPC_CHANNELS.notesPanelConfigGet) as Promise<NotesPanelConfig>,
    setPanelConfig: (config) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesPanelConfigSet,
        config
      ) as Promise<NotesPanelConfig>,
    setCollectionFolder: (path: string, enabled: boolean) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesSetCollectionFolder,
        path,
        enabled
      ) as Promise<string[]>,
    openInMain: (path: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.notesOpenInMain, path) as Promise<void>,
    onOpenInMain: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, path: string): void => {
        callback(path)
      }
      ipcRenderer.on(IPC_CHANNELS.notesOpenInMainEvent, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.notesOpenInMainEvent, listener)
    },
    openSidebar: (view: 'ai') =>
      ipcRenderer.invoke(IPC_CHANNELS.notesOpenSidebar, view) as Promise<void>,
    onOpenSidebar: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, view: 'ai'): void => {
        callback(view)
      }
      ipcRenderer.on(IPC_CHANNELS.notesOpenSidebarEvent, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.notesOpenSidebarEvent, listener)
    },
    reveal: (path: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.notesReveal, path) as Promise<void>,
    remove: (path: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.notesRemove, path) as Promise<void>,
    exportPdf: (suggestedName: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.notesExportPdf,
        suggestedName
      ) as Promise<NotesExportPdfResult>
  },
  files: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.filesList) as Promise<FilesTree>,
    listTrash: () =>
      ipcRenderer.invoke(IPC_CHANNELS.filesTrash) as Promise<FilesTrashEntry[]>,
    listHidden: () =>
      ipcRenderer.invoke(IPC_CHANNELS.filesHidden) as Promise<FilesHiddenAttachment[]>,
    names: () =>
      ipcRenderer.invoke(IPC_CHANNELS.filesNames) as Promise<Record<string, string>>,
    scanThumbnails: () =>
      ipcRenderer.invoke(IPC_CHANNELS.filesScanThumbnails) as Promise<number>,
    pathForFile: (file: unknown) => webUtils.getPathForFile(file as File),
    importFiles: (folderId: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesImport, folderId) as Promise<FilesImportResult>,
    importPaths: (paths: string[], folderId: string | null, scope?: 'library' | 'hidden') =>
      ipcRenderer.invoke(
        IPC_CHANNELS.filesImportPaths,
        paths,
        folderId,
        scope
      ) as Promise<FilesImportResult>,
    importClipboardImage: (scope?: 'library' | 'hidden') =>
      ipcRenderer.invoke(
        IPC_CHANNELS.filesImportClipboardImage,
        scope
      ) as Promise<FilesImportResult>,
    createFolder: (parentId: string | null, name: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesCreateFolder, parentId, name) as Promise<FilesFolder>,
    renameFile: (id: string, name: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesRenameFile, id, name) as Promise<FilesFile>,
    renameFolder: (id: string, name: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesRenameFolder, id, name) as Promise<FilesFolder>,
    move: (ids: string[], folderId: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesMove, ids, folderId) as Promise<void>,
    remove: (ids: string[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesRemove, ids) as Promise<FilesRemoveResult>,
    restore: (trashId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesRestore, trashId) as Promise<void>,
    deletePermanently: (trashId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesDeletePermanently, trashId) as Promise<void>,
    emptyTrash: () => ipcRenderer.invoke(IPC_CHANNELS.filesEmptyTrash) as Promise<void>,
    search: (query: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesSearch, query) as Promise<FilesFile[]>,
    saveAs: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesSaveAs, id) as Promise<boolean>,
    open: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesOpen, id) as Promise<void>,
    reveal: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesReveal, id) as Promise<void>,
    refs: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.filesRefs, id) as Promise<FilesReference[]>
  },
  clipboard: {
    writeImage: (png) =>
      ipcRenderer.invoke(IPC_CHANNELS.clipboardWriteImage, png) as Promise<boolean>,
    writeFiles: (fileIds) =>
      ipcRenderer.invoke(IPC_CHANNELS.clipboardWriteFiles, fileIds) as Promise<boolean>,
    writeText: (text) =>
      ipcRenderer.invoke(IPC_CHANNELS.clipboardWriteText, text) as Promise<boolean>
  },
  commands: {
    get: () =>
      ipcRenderer.invoke(IPC_CHANNELS.commandsGet) as Promise<CommandConfigDocument>,
    update: (bindings) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.commandsUpdate,
        bindings
      ) as Promise<CommandConfigDocument>,
    syncGlobal: (entries) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.commandsSyncGlobal,
        entries
      ) as Promise<CommandGlobalSyncResult>,
    runMain: (commandId) =>
      ipcRenderer.invoke(IPC_CHANNELS.commandsRunMain, commandId) as Promise<boolean>,
    onInvoke: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, commandId: string): void => {
        callback(commandId)
      }
      ipcRenderer.on(IPC_CHANNELS.commandsInvoke, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.commandsInvoke, listener)
    }
  },
  panels: {
    toggle: (panelId) =>
      ipcRenderer.invoke(IPC_CHANNELS.panelsToggle, panelId) as Promise<PanelState | null>,
    show: (panelId) =>
      ipcRenderer.invoke(IPC_CHANNELS.panelsShow, panelId) as Promise<PanelState | null>,
    hide: (panelId) => ipcRenderer.invoke(IPC_CHANNELS.panelsHide, panelId) as Promise<void>,
    setAlwaysOnTop: (panelId, value) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.panelsSetAlwaysOnTop,
        panelId,
        value
      ) as Promise<PanelState | null>,
    getState: (panelId) =>
      ipcRenderer.invoke(IPC_CHANNELS.panelsGetState, panelId) as Promise<PanelState | null>,
    ready: (panelId) => ipcRenderer.invoke(IPC_CHANNELS.panelsReady, panelId) as Promise<void>,
    takePending: (panelId) =>
      ipcRenderer.invoke(IPC_CHANNELS.panelsTakePending, panelId) as Promise<string[]>,
    onAction: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, message: PanelActionMessage): void => {
        callback(message)
      }
      ipcRenderer.on(IPC_CHANNELS.panelsAction, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.panelsAction, listener)
    }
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
      ipcRenderer.invoke(IPC_CHANNELS.workspaceImportBundle, bundle) as Promise<WorkspaceImportResult>,
    importArchive: (archivePath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.workspaceImportArchive, archivePath) as Promise<WorkspaceImportResult>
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
  gitSync: {
    status: () => ipcRenderer.invoke(IPC_CHANNELS.gitSyncStatus) as Promise<GitSyncStatus>,
    attach: () => ipcRenderer.invoke(IPC_CHANNELS.gitSyncAttach) as Promise<void>,
    connect: (input: GitSyncConnectionInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncConnect, input) as Promise<GitSyncResult>,
    adopt: (input: GitSyncConnectionInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncAdopt, input) as Promise<GitSyncResult>,
    reconnect: (input: GitSyncConnectionInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncReconnect, input) as Promise<GitSyncResult>,
    disconnect: () =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncDisconnect) as Promise<GitSyncResult>,
    sync: (input: GitSyncSyncInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncRun, input) as Promise<GitSyncResult>,
    updateConfig: (patch: GitSyncConfigPatch) =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncUpdateConfig, patch) as Promise<GitSyncStatus>,
    replaceToken: (token: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncReplaceToken, token) as Promise<GitSyncStatus>,
    generateSshKey: () =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncGenerateSshKey) as Promise<GitSshKeyInfo>,
    getSshKey: () =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncGetSshKey) as Promise<GitSshKeyInfo | null>,
    chooseSshKey: () =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncChooseSshKey) as Promise<string | null>,
    scanHostKey: (repoUrl: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncScanHostKey, repoUrl) as Promise<GitSyncHostKeyInfo>,
    getProxy: () =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncGetProxy) as Promise<string | null>,
    setProxy: (url: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.gitSyncSetProxy, url) as Promise<string | null>,
    onTick: (callback: (tick: GitSyncTick) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, tick: GitSyncTick): void => {
        callback(tick)
      }
      ipcRenderer.on(IPC_CHANNELS.gitSyncTick, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.gitSyncTick, listener)
    }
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
  fonts: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.fontsList) as Promise<string[]>
  },
  pythonEnv: {
    status: () =>
      ipcRenderer.invoke(IPC_CHANNELS.pythonEnvStatus) as Promise<PythonEnvStatus>,
    initialize: () =>
      ipcRenderer.invoke(
        IPC_CHANNELS.pythonEnvInitialize
      ) as Promise<PythonEnvOperationResult>,
    rebuild: () =>
      ipcRenderer.invoke(IPC_CHANNELS.pythonEnvRebuild) as Promise<PythonEnvOperationResult>,
    reveal: () => ipcRenderer.invoke(IPC_CHANNELS.pythonEnvReveal) as Promise<void>,
    packages: () =>
      ipcRenderer.invoke(IPC_CHANNELS.pythonEnvPackages) as Promise<PythonPackageInfo[]>,
    install: (specs) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.pythonEnvInstall,
        specs
      ) as Promise<PythonEnvOperationResult>,
    uninstall: (name) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.pythonEnvUninstall,
        name
      ) as Promise<PythonEnvOperationResult>,
    getSettings: () =>
      ipcRenderer.invoke(IPC_CHANNELS.pythonEnvGetSettings) as Promise<PythonEnvSettings>,
    updateSettings: (patch) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.pythonEnvUpdateSettings,
        patch
      ) as Promise<PythonEnvSettings>
  },
  scripts: {
    state: () => ipcRenderer.invoke(IPC_CHANNELS.scriptsState) as Promise<ScriptsState>,
    read: (id) => ipcRenderer.invoke(IPC_CHANNELS.scriptsRead, id) as Promise<ScriptEntryFile>,
    save: (draft) => ipcRenderer.invoke(IPC_CHANNELS.scriptsSave, draft) as Promise<ScriptsState>,
    remove: (id) => ipcRenderer.invoke(IPC_CHANNELS.scriptsRemove, id) as Promise<ScriptsState>,
    importFile: () => ipcRenderer.invoke(IPC_CHANNELS.scriptsImport) as Promise<ScriptsState>,
    linkFile: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.scriptsLink, id) as Promise<ScriptsState>,
    unlink: (id) => ipcRenderer.invoke(IPC_CHANNELS.scriptsUnlink, id) as Promise<ScriptsState>,
    approve: (id) => ipcRenderer.invoke(IPC_CHANNELS.scriptsApprove, id) as Promise<ScriptsState>,
    reveal: (id) => ipcRenderer.invoke(IPC_CHANNELS.scriptsReveal, id) as Promise<boolean>,
    run: (id) => ipcRenderer.invoke(IPC_CHANNELS.scriptsRun, id) as Promise<ScriptRunOutcome>,
    cancel: (id) => ipcRenderer.invoke(IPC_CHANNELS.scriptsCancel, id) as Promise<boolean>,
    runs: (id) => ipcRenderer.invoke(IPC_CHANNELS.scriptsRuns, id) as Promise<ScriptRunRecord[]>,
    checkImports: (id) =>
      ipcRenderer.invoke(IPC_CHANNELS.scriptsCheckImports, id) as Promise<ScriptImportCheck>
  },
  ai: {
    getConfig: () => ipcRenderer.invoke(IPC_CHANNELS.aiGetConfig) as Promise<AiConfig>,
    updateConfig: (config: AiConfig) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiUpdateConfig, config) as Promise<AiConfig>,
    listModels: (providerId?: AiProviderId) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiListModels, providerId) as Promise<AiModelsResponse>,
    test: (providerId?: AiProviderId) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiTest, providerId) as Promise<AiTestResponse>,
    chat: (request: AiChatRequest, onEvent?: (event: AiStreamEvent) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: AiStreamEvent): void => {
        if (!payload || payload.requestId !== request.requestId) return
        onEvent?.(payload)
      }
      if (onEvent) ipcRenderer.on(IPC_CHANNELS.aiStreamEvent, listener)
      const pending = ipcRenderer.invoke(
        IPC_CHANNELS.aiChat,
        request
      ) as Promise<AiChatResponse>
      return pending.finally(() => {
        if (onEvent) ipcRenderer.removeListener(IPC_CHANNELS.aiStreamEvent, listener)
      })
    },
    abort: (requestId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiAbort, requestId) as Promise<boolean>,
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.aiStatus) as Promise<AiStatusResponse>,
    getAttachmentsInfo: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiAttachmentsInfo) as Promise<AiAttachmentStorageInfo>,
    readAttachment: (sessionId: string, contentHash: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiAttachmentsRead,
        sessionId,
        contentHash
      ) as Promise<AiAttachmentData | null>,
    chooseAttachmentsRoot: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiAttachmentsChoose) as Promise<AiAttachmentStorageResult>,
    resetAttachmentsRoot: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiAttachmentsReset) as Promise<AiAttachmentStorageResult>,
    revealAttachmentsRoot: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiAttachmentsReveal) as Promise<boolean>,
    updateContext: (update: AiContextUpdate) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiContextUpdate, update) as Promise<void>,
    onNotesEditRequest: (callback: (request: AiNotesEditRequest) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        request: AiNotesEditRequest
      ): void => {
        callback(request)
      }
      ipcRenderer.on(IPC_CHANNELS.aiNotesEditRequest, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.aiNotesEditRequest, listener)
    },
    respondNotesEdit: (result: AiNotesEditResult) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiNotesEditResult, result) as Promise<void>,
    onPdfRequest: (callback: (request: AiPdfRequest) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, request: AiPdfRequest): void => {
        callback(request)
      }
      ipcRenderer.on(IPC_CHANNELS.aiPdfRequest, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.aiPdfRequest, listener)
    },
    respondPdf: (result: AiPdfResponse) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiPdfResult, result) as Promise<void>,
    insertIntoActiveNote: (text: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiNotesInsert, text) as Promise<boolean>
  },
  webSearch: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.webSearchGet) as Promise<WebSearchConfig>,
    update: (config: WebSearchConfig) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.webSearchUpdate,
        config
      ) as Promise<WebSearchConfig>,
    test: (query: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.webSearchTest, query) as Promise<WebSearchOutcome>,
    fetch: (url: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.webSearchFetch, url) as Promise<WebFetchOutcome>
  },
  translate: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.translateGetConfig) as Promise<TranslateConfig>,
    update: (config: TranslateConfig) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.translateUpdateConfig,
        config
      ) as Promise<TranslateConfig>,
    test: (text: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.translateTest, text) as Promise<TranslateOutcome>
  },
  mcp: {
    status: () => ipcRenderer.invoke(IPC_CHANNELS.mcpGetStatus) as Promise<McpStatus>,
    setEnabled: (enabled: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.mcpSetEnabled, enabled) as Promise<McpStatus>,
    rotateToken: () =>
      ipcRenderer.invoke(IPC_CHANNELS.mcpRotateToken) as Promise<McpStatus>
  },
  localServer: {
    status: () =>
      ipcRenderer.invoke(IPC_CHANNELS.localServerGetStatus) as Promise<LocalServerStatus>,
    setEnabled: (enabled: boolean) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.localServerSetEnabled,
        enabled
      ) as Promise<LocalServerStatus>,
    rotateToken: () =>
      ipcRenderer.invoke(IPC_CHANNELS.localServerRotateToken) as Promise<LocalServerStatus>,
    setPort: (port: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.localServerSetPort, port) as Promise<LocalServerStatus>,
    setRouteEnabled: (id: LocalServerRouteId, enabled: boolean) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.localServerSetRouteEnabled,
        id,
        enabled
      ) as Promise<LocalServerStatus>,
    clearLog: () =>
      ipcRenderer.invoke(IPC_CHANNELS.localServerClearLog) as Promise<LocalServerStatus>
  },
  cli: {
    onTasksRequest: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        request: DittoCliTasksRequest
      ): void => {
        callback(request)
      }
      ipcRenderer.on(IPC_CHANNELS.cliTasksRequest, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.cliTasksRequest, listener)
    },
    respondTasks: (result: DittoCliTasksResult) =>
      ipcRenderer.invoke(IPC_CHANNELS.cliTasksResult, result) as Promise<void>,
    onNotesRequest: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        request: DittoCliNotesBridgeRequest
      ): void => {
        callback(request)
      }
      ipcRenderer.on(IPC_CHANNELS.cliNotesRequest, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.cliNotesRequest, listener)
    },
    respondNotes: (result: DittoCliNotesBridgeResult) =>
      ipcRenderer.invoke(IPC_CHANNELS.cliNotesResult, result) as Promise<void>
  },
  generalToolbar: {
    state: () => ipcRenderer.invoke(IPC_CHANNELS.generalToolbarState) as Promise<GeneralToolbarState>,
    getConfig: () =>
      ipcRenderer.invoke(IPC_CHANNELS.generalToolbarGetConfig) as Promise<GeneralToolbarConfig>,
    updateConfig: (patch: Partial<GeneralToolbarConfig>) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.generalToolbarUpdateConfig,
        patch
      ) as Promise<GeneralToolbarState>,
    hide: () => ipcRenderer.invoke(IPC_CHANNELS.generalToolbarHide) as Promise<void>,
    invoke: (actionId: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.generalToolbarInvoke,
        actionId
      ) as Promise<GeneralToolbarActionResult>,
    preview: () => ipcRenderer.invoke(IPC_CHANNELS.generalToolbarPreview) as Promise<boolean>,
    current: () =>
      ipcRenderer.invoke(IPC_CHANNELS.generalToolbarCurrent) as Promise<GeneralToolbarPayload | null>,
    select: (selection: GeneralToolbarAppSelection | null) => {
      ipcRenderer.send(IPC_CHANNELS.generalToolbarSelect, selection)
    },
    resize: (size: { width: number; height: number }) => {
      ipcRenderer.send(IPC_CHANNELS.generalToolbarResize, size)
    },
    onShow: (callback: (payload: GeneralToolbarPayload) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: GeneralToolbarPayload): void => {
        callback(payload)
      }
      ipcRenderer.on(IPC_CHANNELS.generalToolbarShow, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.generalToolbarShow, listener)
    },
    closeResult: () => ipcRenderer.invoke(IPC_CHANNELS.generalToolbarResultClose) as Promise<void>,
    currentResult: () =>
      ipcRenderer.invoke(
        IPC_CHANNELS.generalToolbarResultCurrent
      ) as Promise<GeneralToolbarResultPayload | null>,
    resizeResult: (size: { width: number; height: number }) => {
      ipcRenderer.send(IPC_CHANNELS.generalToolbarResultResize, size)
    },
    onResult: (callback: (payload: GeneralToolbarResultPayload) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: GeneralToolbarResultPayload
      ): void => {
        callback(payload)
      }
      ipcRenderer.on(IPC_CHANNELS.generalToolbarResult, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.generalToolbarResult, listener)
    },
    currentExplain: () =>
      ipcRenderer.invoke(
        IPC_CHANNELS.generalToolbarExplainCurrent
      ) as Promise<GeneralToolbarExplainPayload | null>,
    onExplain: (callback: (payload: GeneralToolbarExplainPayload) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: GeneralToolbarExplainPayload
      ): void => {
        callback(payload)
      }
      ipcRenderer.on(IPC_CHANNELS.generalToolbarExplain, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.generalToolbarExplain, listener)
    },
    closeExplain: () =>
      ipcRenderer.invoke(IPC_CHANNELS.generalToolbarExplainClose) as Promise<void>,
    currentSearch: () =>
      ipcRenderer.invoke(
        IPC_CHANNELS.generalToolbarSearchCurrent
      ) as Promise<GeneralToolbarSearchPayload | null>,
    onSearch: (callback: (payload: GeneralToolbarSearchPayload) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: GeneralToolbarSearchPayload
      ): void => {
        callback(payload)
      }
      ipcRenderer.on(IPC_CHANNELS.generalToolbarSearch, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.generalToolbarSearch, listener)
    },
    closeSearch: () =>
      ipcRenderer.invoke(IPC_CHANNELS.generalToolbarSearchClose) as Promise<void>,
    retry: () =>
      ipcRenderer.invoke(IPC_CHANNELS.generalToolbarRetry) as Promise<GeneralToolbarActionResult>
  },
  messageBox: {
    getConfig: () =>
      ipcRenderer.invoke(IPC_CHANNELS.messageBoxGetConfig) as Promise<MessageBoxConfig>,
    updateConfig: (config: MessageBoxConfig) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.messageBoxUpdateConfig,
        config
      ) as Promise<MessageBoxConfig>,
    test: (profileId: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.messageBoxTest,
        profileId
      ) as Promise<MessageBoxSummary | null>,
    recent: () =>
      ipcRenderer.invoke(IPC_CHANNELS.messageBoxRecent) as Promise<MessageBoxSummary[]>,
    dismiss: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.messageBoxDismiss, id) as Promise<boolean>,
    get: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.messageBoxGet, id) as Promise<MessageBoxRecord | null>,
    action: (id: string, actionId: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.messageBoxAction,
        id,
        actionId
      ) as Promise<MessageBoxActionResult>,
    ready: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.messageBoxReady, id) as Promise<boolean>,
    onClosing: (callback: (id: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, id: string): void => {
        callback(id)
      }
      ipcRenderer.on(IPC_CHANNELS.messageBoxClosing, listener)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.messageBoxClosing, listener)
      }
    }
  },
  aiChat: {
    open: (path: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiChatOpen, path) as Promise<AiChatSnapshot>,
    openEphemeral: (configureId?: string | null) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiChatOpenEphemeral,
        configureId
      ) as Promise<AiChatSnapshot>,
    send: (sessionId: string, text: string, options?: AiChatSendOptions) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiChatSend,
        sessionId,
        text,
        options
      ) as Promise<void>,
    abort: (sessionId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiChatAbort, sessionId) as Promise<boolean>,
    approve: (sessionId: string, decision: 'approve' | 'deny') =>
      ipcRenderer.invoke(IPC_CHANNELS.aiChatApprove, sessionId, decision) as Promise<boolean>,
    respondUserInput: (sessionId: string, result: AiUserInputResult) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiChatRespondUserInput,
        sessionId,
        result
      ) as Promise<boolean>,
    setModel: (sessionId: string, providerId: AiProviderId, model: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiChatSetModel,
        sessionId,
        providerId,
        model
      ) as Promise<AiChatSessionInfo>,
    setThinking: (
      sessionId: string,
      thinking: boolean | null,
      thinkingLevel: string | number | null
    ) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiChatSetThinking,
        sessionId,
        thinking,
        thinkingLevel
      ) as Promise<AiChatSessionInfo>,
    applyConfigure: (sessionId: string, configureId: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiChatApplyConfigure,
        sessionId,
        configureId
      ) as Promise<AiChatSessionInfo>,
    generateTitle: (sessionId: string) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiChatGenerateTitle,
        sessionId
      ) as Promise<string>,
    close: (sessionId: string, options?: { force?: boolean }) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiChatClose, sessionId, options) as Promise<void>,
    onEvent: (callback: (event: AiChatEvent & { sessionId: string }) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: { sessionId: string; event: AiChatEvent }
      ): void => {
        if (!payload?.sessionId || !payload.event) return
        callback({ ...payload.event, sessionId: payload.sessionId })
      }
      ipcRenderer.on(IPC_CHANNELS.aiChatEvent, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.aiChatEvent, listener)
    }
  },
  aiConfigures: {
    list: () =>
      ipcRenderer.invoke(IPC_CHANNELS.aiConfiguresList) as Promise<AiConfigure[]>,
    save: (input: Partial<AiConfigure> & { id?: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiConfiguresSave, input) as Promise<AiConfigure>,
    remove: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiConfiguresRemove, id) as Promise<void>,
    setDefault: (id: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiConfiguresSetDefault, id) as Promise<AiConfigure>,
    replace: (input: AiConfigure[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiConfiguresReplace, input) as Promise<AiConfigure[]>
  },
  aiSessions: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.aiSessionsList) as Promise<AiSessionTree>,
    read: (path: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiSessionsRead, path) as Promise<AiSessionFile>,
    create: (folder: string, options?: unknown) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiSessionsCreate, folder, options) as Promise<AiSessionFile>,
    save: (path: string, envelope: AiSessionEnvelope, expectedMtimeMs?: number) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiSessionsSave,
        path,
        envelope,
        expectedMtimeMs
      ) as Promise<AiSessionWriteResult>,
    rename: (path: string, title: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiSessionsRename, path, title) as Promise<AiSessionFile>,
    setFavorite: (path: string, favorite: boolean) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.aiSessionsSetFavorite,
        path,
        favorite
      ) as Promise<AiSessionFile>,
    move: (path: string, targetFolder: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiSessionsMove, path, targetFolder) as Promise<AiSessionFile>,
    remove: (path: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiSessionsRemove, path) as Promise<void>,
    createFolder: (folder: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiSessionsCreateFolder, folder) as Promise<string>,
    moveFolder: (from: string, to: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiSessionsMoveFolder, from, to) as Promise<string>,
    removeFolder: (folder: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiSessionsRemoveFolder, folder) as Promise<void>,
    setLastSession: (id: string | null) =>
      ipcRenderer.invoke(IPC_CHANNELS.aiSessionsSetLast, id) as Promise<void>
  },
  workers: {
    getSnapshot: () =>
      ipcRenderer.invoke(IPC_CHANNELS.workersGetSnapshot) as Promise<WorkerSnapshot>,
    updateConfig: (workerId: WorkerId, config: WorkerConfig) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.workersUpdateConfig,
        workerId,
        config
      ) as Promise<WorkerConfig>,
    attach: () => ipcRenderer.invoke(IPC_CHANNELS.workersAttach) as Promise<void>,
    report: (report: WorkerReport) =>
      ipcRenderer.invoke(IPC_CHANNELS.workersReport, report) as Promise<void>,
    runNow: (workerId: WorkerId) =>
      ipcRenderer.invoke(IPC_CHANNELS.workersRunNow, workerId) as Promise<boolean>,
    listLogs: (workerId?: WorkerId, limit?: number) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.workersLogs,
        workerId,
        limit
      ) as Promise<WorkerLogEntry[]>,
    onTick: (callback: (tick: WorkerTick) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, tick: WorkerTick): void => {
        callback(tick)
      }
      ipcRenderer.on(IPC_CHANNELS.workerTick, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.workerTick, listener)
    },
    onConfigChange: (callback: (config: WorkerConfigDocument) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        config: WorkerConfigDocument
      ): void => {
        callback(config)
      }
      ipcRenderer.on(IPC_CHANNELS.workerConfigChanged, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.workerConfigChanged, listener)
    },
    onStatusChange: (callback: (statuses: WorkerStatus[]) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, statuses: WorkerStatus[]): void => {
        callback(statuses)
      }
      ipcRenderer.on(IPC_CHANNELS.workerStatusChanged, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.workerStatusChanged, listener)
    }
  },
  notices: {
    on: (callback: (notice: NoticeMessage) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, notice: NoticeMessage): void => {
        callback(notice)
      }
      ipcRenderer.on(IPC_CHANNELS.noticePush, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.noticePush, listener)
    }
  },
  wallpaper: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.wallpaperGet) as Promise<WallpaperState>,
    choose: () => ipcRenderer.invoke(IPC_CHANNELS.wallpaperChoose) as Promise<WallpaperState>,
    clear: () => ipcRenderer.invoke(IPC_CHANNELS.wallpaperClear) as Promise<WallpaperState>,
    apply: (dataUrl, name) =>
      ipcRenderer.invoke(IPC_CHANNELS.wallpaperApply, dataUrl, name) as Promise<WallpaperState>
  },
  config: {
    exportFile: (defaultName, contents) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.configExport,
        defaultName,
        contents
      ) as Promise<ConfigExportResult>,
    importFile: () =>
      ipcRenderer.invoke(IPC_CHANNELS.configImportPick) as Promise<ConfigImportPickResult>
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
  },
  shell: {
    openExternal: (url: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.shellOpenExternal, url) as Promise<boolean>
  },
  links: {
    open: (href: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.dittoLinkOpen, href) as Promise<boolean>,
    onOpen: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, href: string): void => {
        callback(href)
      }
      ipcRenderer.on(IPC_CHANNELS.dittoLinkOpenEvent, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.dittoLinkOpenEvent, listener)
    }
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('ditto', bridge)
} else {
  // This branch should never run because contextIsolation is always enabled.
  Object.assign(window, { ditto: bridge })
}
