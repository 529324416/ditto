import type { AppMeta, AppSettings } from './settings'
import type { AiTool } from './ai'
import type { AiSessionBridge } from './ai-session'
import type { AiChatBridge } from './ai-chat'
import type { AiConfigureBridge } from './ai-configure'
import type {
  DittoCliNotesBridgeRequest,
  DittoCliNotesBridgeResult,
  DittoCliTasksRequest,
  DittoCliTasksResult
} from './cli'
import type {
  CommandBindingOverride,
  CommandConfigDocument,
  CommandGlobalSyncResult,
  CommandSystemEntry
} from './commands'
import type {
  PanelActionMessage,
  PanelState
} from './panels'
import type { ConfigExportResult, ConfigImportPickResult } from './config'
import type { DocumentTool } from './documents'
import type { FilesBridge } from './files'
import type {
  GeneralToolbarActionResult,
  GeneralToolbarAppSelection,
  GeneralToolbarConfig,
  GeneralToolbarExplainPayload,
  GeneralToolbarPayload,
  GeneralToolbarResultPayload,
  GeneralToolbarSearchPayload,
  GeneralToolbarState
} from './general-toolbar'
import type { GitSyncBridge } from './git-sync'
import type { IconLibraryTool } from './icons'
import type { NoticeBridge } from './notices'
import type { McpStatus } from './mcp'
import type { LocalServerRouteId, LocalServerStatus } from './local-server'
import type {
  MessageBoxActionResult,
  MessageBoxConfig,
  MessageBoxRecord,
  MessageBoxSummary
} from './message-box'
import type { NotesBridge } from './notes'
import type {
  PythonEnvOperationResult,
  PythonEnvSettings,
  PythonEnvStatus,
  PythonPackageInfo
} from './python-env'
import type {
  ScriptDraft,
  ScriptEntryFile,
  ScriptImportCheck,
  ScriptRunOutcome,
  ScriptRunRecord,
  ScriptsState
} from './scripts'
import type { WorkerBridge } from './workers'
import type { TranslateConfig, TranslateOutcome } from './translate'
import type {
  WebFetchOutcome,
  WebSearchConfig,
  WebSearchOutcome
} from './web-search'
import type { CloudSyncBridge, ModuleBridge, WorkspaceBridge } from './workspace'

export const IPC_CHANNELS = {
  settingsGet: 'ditto:settings:get',
  settingsGetSync: 'ditto:settings:get-sync',
  settingsUpdate: 'ditto:settings:update',
  settingsChanged: 'ditto:settings:changed',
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
  notesCommentsRead: 'ditto:notes:comments-read',
  notesCommentsAdd: 'ditto:notes:comments-add',
  notesCommentsUpdate: 'ditto:notes:comments-update',
  notesCommentsRemove: 'ditto:notes:comments-remove',
  notesCommentsChangedEvent: 'ditto:notes:comments-changed-event',
  notesAddPdfRef: 'ditto:notes:add-pdf-ref',
  notesUpdatePdfRef: 'ditto:notes:update-pdf-ref',
  notesRemovePdfRef: 'ditto:notes:remove-pdf-ref',
  notesPanelConfigGet: 'ditto:notes:panel-config-get',
  notesPanelConfigSet: 'ditto:notes:panel-config-set',
  notesSetCollectionFolder: 'ditto:notes:set-collection-folder',
  notesOpenInMain: 'ditto:notes:open-in-main',
  notesOpenInMainEvent: 'ditto:notes:open-in-main-event',
  notesOpenSidebar: 'ditto:notes:open-sidebar',
  notesOpenSidebarEvent: 'ditto:notes:open-sidebar-event',
  notesReveal: 'ditto:notes:reveal',
  notesRemove: 'ditto:notes:remove',
  notesExportPdf: 'ditto:notes:export-pdf',
  filesList: 'ditto:files:list',
  filesTrash: 'ditto:files:trash',
  filesHidden: 'ditto:files:hidden',
  filesNames: 'ditto:files:names',
  filesScanThumbnails: 'ditto:files:scan-thumbnails',
  filesImport: 'ditto:files:import',
  filesImportPaths: 'ditto:files:import-paths',
  filesImportClipboardImage: 'ditto:files:import-clipboard-image',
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
  clipboardWriteImage: 'ditto:clipboard:write-image',
  clipboardWriteFiles: 'ditto:clipboard:write-files',
  clipboardWriteText: 'ditto:clipboard:write-text',
  commandsGet: 'ditto:commands:get',
  commandsUpdate: 'ditto:commands:update',
  commandsSyncGlobal: 'ditto:commands:sync-global',
  commandsInvoke: 'ditto:commands:invoke',
  commandsRunMain: 'ditto:commands:run-main',
  panelsToggle: 'ditto:panels:toggle',
  panelsShow: 'ditto:panels:show',
  panelsHide: 'ditto:panels:hide',
  panelsSetAlwaysOnTop: 'ditto:panels:set-always-on-top',
  panelsGetState: 'ditto:panels:get-state',
  panelsReady: 'ditto:panels:ready',
  panelsTakePending: 'ditto:panels:take-pending',
  panelsAction: 'ditto:panels:action',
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
  pythonEnvStatus: 'ditto:python-env:status',
  pythonEnvInitialize: 'ditto:python-env:initialize',
  pythonEnvRebuild: 'ditto:python-env:rebuild',
  pythonEnvReveal: 'ditto:python-env:reveal',
  pythonEnvPackages: 'ditto:python-env:packages',
  pythonEnvInstall: 'ditto:python-env:install',
  pythonEnvUninstall: 'ditto:python-env:uninstall',
  pythonEnvGetSettings: 'ditto:python-env:get-settings',
  pythonEnvUpdateSettings: 'ditto:python-env:update-settings',
  scriptsState: 'ditto:scripts:state',
  scriptsRead: 'ditto:scripts:read',
  scriptsSave: 'ditto:scripts:save',
  scriptsRemove: 'ditto:scripts:remove',
  scriptsImport: 'ditto:scripts:import',
  scriptsLink: 'ditto:scripts:link',
  scriptsUnlink: 'ditto:scripts:unlink',
  scriptsApprove: 'ditto:scripts:approve',
  scriptsReveal: 'ditto:scripts:reveal',
  scriptsRun: 'ditto:scripts:run',
  scriptsCancel: 'ditto:scripts:cancel',
  scriptsRuns: 'ditto:scripts:runs',
  scriptsCheckImports: 'ditto:scripts:check-imports',
  aiGetConfig: 'ditto:ai:get-config',
  aiUpdateConfig: 'ditto:ai:update-config',
  aiListModels: 'ditto:ai:list-models',
  aiTest: 'ditto:ai:test',
  aiChat: 'ditto:ai:chat',
  aiAbort: 'ditto:ai:abort',
  aiStreamEvent: 'ditto:ai:stream-event',
  aiStatus: 'ditto:ai:status',
  aiAttachmentsInfo: 'ditto:ai:attachments-info',
  aiAttachmentsRead: 'ditto:ai:attachments-read',
  aiAttachmentsChoose: 'ditto:ai:attachments-choose',
  aiAttachmentsReset: 'ditto:ai:attachments-reset',
  aiAttachmentsReveal: 'ditto:ai:attachments-reveal',
  aiSessionsList: 'ditto:ai:sessions-list',
  aiSessionsRead: 'ditto:ai:sessions-read',
  aiSessionsCreate: 'ditto:ai:sessions-create',
  aiSessionsSave: 'ditto:ai:sessions-save',
  aiSessionsRename: 'ditto:ai:sessions-rename',
  aiSessionsSetFavorite: 'ditto:ai:sessions-set-favorite',
  aiSessionsMove: 'ditto:ai:sessions-move',
  aiSessionsRemove: 'ditto:ai:sessions-remove',
  aiSessionsCreateFolder: 'ditto:ai:sessions-create-folder',
  aiSessionsMoveFolder: 'ditto:ai:sessions-move-folder',
  aiSessionsRemoveFolder: 'ditto:ai:sessions-remove-folder',
  aiSessionsSetLast: 'ditto:ai:sessions-set-last',
  aiConfiguresList: 'ditto:ai:configures-list',
  aiConfiguresSave: 'ditto:ai:configures-save',
  aiConfiguresRemove: 'ditto:ai:configures-remove',
  aiConfiguresSetDefault: 'ditto:ai:configures-set-default',
  aiConfiguresReplace: 'ditto:ai:configures-replace',
  aiContextUpdate: 'ditto:ai:context-update',
  aiNotesEditRequest: 'ditto:ai:notes-edit-request',
  aiNotesEditResult: 'ditto:ai:notes-edit-result',
  aiPdfRequest: 'ditto:ai:pdf-request',
  aiPdfResult: 'ditto:ai:pdf-result',
  aiNotesInsert: 'ditto:ai:notes-insert',
  aiChatOpen: 'ditto:ai:chat-open',
  aiChatOpenEphemeral: 'ditto:ai:chat-open-ephemeral',
  aiChatSend: 'ditto:ai:chat-send',
  aiChatAbort: 'ditto:ai:chat-abort',
  aiChatApprove: 'ditto:ai:chat-approve',
  aiChatRespondUserInput: 'ditto:ai:chat-respond-user-input',
  aiChatSetModel: 'ditto:ai:chat-set-model',
  aiChatSetThinking: 'ditto:ai:chat-set-thinking',
  aiChatApplyConfigure: 'ditto:ai:chat-apply-configure',
  aiChatGenerateTitle: 'ditto:ai:chat-generate-title',
  aiChatClose: 'ditto:ai:chat-close',
  aiChatEvent: 'ditto:ai:chat-event',
  webSearchGet: 'ditto:web-search:get',
  webSearchUpdate: 'ditto:web-search:update',
  webSearchTest: 'ditto:web-search:test',
  webSearchFetch: 'ditto:web-search:fetch',
  translateGetConfig: 'ditto:translate:get-config',
  translateUpdateConfig: 'ditto:translate:update-config',
  translateTest: 'ditto:translate:test',
  mcpGetStatus: 'ditto:mcp:get-status',
  mcpSetEnabled: 'ditto:mcp:set-enabled',
  mcpRotateToken: 'ditto:mcp:rotate-token',
  localServerGetStatus: 'ditto:local-server:get-status',
  localServerSetEnabled: 'ditto:local-server:set-enabled',
  localServerRotateToken: 'ditto:local-server:rotate-token',
  localServerSetPort: 'ditto:local-server:set-port',
  localServerSetRouteEnabled: 'ditto:local-server:set-route-enabled',
  localServerClearLog: 'ditto:local-server:clear-log',
  cliTasksRequest: 'ditto:cli:tasks-request',
  cliTasksResult: 'ditto:cli:tasks-result',
  cliNotesRequest: 'ditto:cli:notes-request',
  cliNotesResult: 'ditto:cli:notes-result',
  messageBoxGetConfig: 'ditto:message-box:get-config',
  messageBoxUpdateConfig: 'ditto:message-box:update-config',
  messageBoxTest: 'ditto:message-box:test',
  messageBoxRecent: 'ditto:message-box:recent',
  messageBoxDismiss: 'ditto:message-box:dismiss',
  messageBoxGet: 'ditto:message-box:get',
  messageBoxAction: 'ditto:message-box:action',
  messageBoxReady: 'ditto:message-box:ready',
  messageBoxClosing: 'ditto:message-box:closing',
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
  shellOpenExternal: 'ditto:shell:open-external',
  dittoLinkOpen: 'ditto:link:open',
  dittoLinkOpenEvent: 'ditto:link:open-event',
  generalToolbarState: 'ditto:general-toolbar:state',
  generalToolbarGetConfig: 'ditto:general-toolbar:get-config',
  generalToolbarUpdateConfig: 'ditto:general-toolbar:update-config',
  generalToolbarHide: 'ditto:general-toolbar:hide',
  generalToolbarInvoke: 'ditto:general-toolbar:invoke',
  generalToolbarPreview: 'ditto:general-toolbar:preview',
  generalToolbarCurrent: 'ditto:general-toolbar:current',
  generalToolbarSelect: 'ditto:general-toolbar:select',
  generalToolbarResize: 'ditto:general-toolbar:resize',
  generalToolbarShow: 'ditto:general-toolbar:show',
  generalToolbarResult: 'ditto:general-toolbar:result',
  generalToolbarResultCurrent: 'ditto:general-toolbar:result-current',
  generalToolbarResultResize: 'ditto:general-toolbar:result-resize',
  generalToolbarResultClose: 'ditto:general-toolbar:result-close',
  generalToolbarExplain: 'ditto:general-toolbar:explain',
  generalToolbarExplainCurrent: 'ditto:general-toolbar:explain-current',
  generalToolbarExplainClose: 'ditto:general-toolbar:explain-close',
  generalToolbarSearch: 'ditto:general-toolbar:search',
  generalToolbarSearchCurrent: 'ditto:general-toolbar:search-current',
  generalToolbarSearchClose: 'ditto:general-toolbar:search-close',
  generalToolbarRetry: 'ditto:general-toolbar:retry'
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
    /** Fires in every window when the app-wide appearance changes. */
    onChange(callback: (settings: AppSettings) => void): () => void
  }
  app: {
    meta(): AppMeta
  }
  documents: DocumentTool
  notes: NotesBridge
  files: FilesBridge
  clipboard: {
    /** Writes PNG bytes (already rasterized by the caller) to the OS clipboard. */
    writeImage(png: Uint8Array): Promise<boolean>
    /** Puts Files entries on the clipboard as an OS file list. */
    writeFiles(fileIds: string[]): Promise<boolean>
    /**
     * Writes plain text through Electron's clipboard. The renderer's async
     * Clipboard API can be denied by Chromium's permission model, which broke
     * `COPY LINK`; this path is always available.
     */
    writeText(text: string): Promise<boolean>
  }
  commands: {
    get(): Promise<CommandConfigDocument>
    update(bindings: Record<string, CommandBindingOverride>): Promise<CommandConfigDocument>
    syncGlobal(entries: CommandSystemEntry[]): Promise<CommandGlobalSyncResult>
    /** Executes a command whose handler lives in the main process. */
    runMain(commandId: string): Promise<boolean>
    /** Fires when a global shortcut asks the renderer to run a command. */
    onInvoke(callback: (commandId: string) => void): () => void
  }
  panels: {
    toggle(panelId: string): Promise<PanelState | null>
    show(panelId: string): Promise<PanelState | null>
    hide(panelId: string): Promise<void>
    setAlwaysOnTop(panelId: string, value: boolean): Promise<PanelState | null>
    getState(panelId: string): Promise<PanelState | null>
    /** Marks the panel renderer as ready to receive queued main actions. */
    ready(panelId: string): Promise<void>
    /** Drains actions queued before the panel renderer subscribed. */
    takePending(panelId: string): Promise<string[]>
    /** Main-process actions such as "new-draft" from a global shortcut. */
    onAction(callback: (message: PanelActionMessage) => void): () => void
  }
  workspace: WorkspaceBridge
  moduleData: ModuleBridge
  cloudSync: CloudSyncBridge
  gitSync: GitSyncBridge
  icons: IconLibraryTool
  fonts: {
    list(): Promise<string[]>
  }
  pythonEnv: {
    status(): Promise<PythonEnvStatus>
    /** Creates the venv from the bundled base; only ever called by an explicit user action. */
    initialize(): Promise<PythonEnvOperationResult>
    rebuild(): Promise<PythonEnvOperationResult>
    reveal(): Promise<void>
    packages(): Promise<PythonPackageInfo[]>
    install(specs: string[]): Promise<PythonEnvOperationResult>
    uninstall(name: string): Promise<PythonEnvOperationResult>
    getSettings(): Promise<PythonEnvSettings>
    updateSettings(patch: Partial<PythonEnvSettings>): Promise<PythonEnvSettings>
  }
  scripts: {
    state(): Promise<ScriptsState>
    read(id: string): Promise<ScriptEntryFile>
    save(draft: ScriptDraft): Promise<ScriptsState>
    remove(id: string): Promise<ScriptsState>
    importFile(): Promise<ScriptsState>
    linkFile(id?: string): Promise<ScriptsState>
    unlink(id: string): Promise<ScriptsState>
    approve(id: string): Promise<ScriptsState>
    reveal(id: string): Promise<boolean>
    run(id: string): Promise<ScriptRunOutcome>
    cancel(id: string): Promise<boolean>
    runs(id: string): Promise<ScriptRunRecord[]>
    checkImports(id: string): Promise<ScriptImportCheck>
  }
  ai: AiTool
  aiSessions: AiSessionBridge
  aiConfigures: AiConfigureBridge
  aiChat: AiChatBridge
  webSearch: {
    get(): Promise<WebSearchConfig>
    update(config: WebSearchConfig): Promise<WebSearchConfig>
    /** Runs the configured provider chain for the Web Search page. */
    test(query: string): Promise<WebSearchOutcome>
    fetch(url: string): Promise<WebFetchOutcome>
  }
  translate: {
    get(): Promise<TranslateConfig>
    update(config: TranslateConfig): Promise<TranslateConfig>
    /** Runs one translation through the configured provider (settings test). */
    test(text: string): Promise<TranslateOutcome>
  }
  mcp: {
    status(): Promise<McpStatus>
    setEnabled(enabled: boolean): Promise<McpStatus>
    rotateToken(): Promise<McpStatus>
  }
  localServer: {
    status(): Promise<LocalServerStatus>
    setEnabled(enabled: boolean): Promise<LocalServerStatus>
    rotateToken(): Promise<LocalServerStatus>
    setPort(port: number): Promise<LocalServerStatus>
    setRouteEnabled(id: LocalServerRouteId, enabled: boolean): Promise<LocalServerStatus>
    clearLog(): Promise<LocalServerStatus>
  }
  cli: {
    /** Main process: receives one Tasks command from the `cli` LocalServer route. */
    onTasksRequest(callback: (request: DittoCliTasksRequest) => void): () => void
    /** Sends the command result back to main. */
    respondTasks(result: DittoCliTasksResult): Promise<void>
    /** Main process: queries an open Notes document draft for the CLI. */
    onNotesRequest(callback: (request: DittoCliNotesBridgeRequest) => void): () => void
    respondNotes(result: DittoCliNotesBridgeResult): Promise<void>
  }
  generalToolbar: {
    state(): Promise<GeneralToolbarState>
    getConfig(): Promise<GeneralToolbarConfig>
    updateConfig(patch: Partial<GeneralToolbarConfig>): Promise<GeneralToolbarState>
    hide(): Promise<void>
    /** Runs one action against the current selection (COPY is real, rest fake). */
    invoke(actionId: string): Promise<GeneralToolbarActionResult>
    /** Shows the bar next to the cursor with sample text (settings preview). */
    preview(): Promise<boolean>
    /** Payload for a toolbar renderer that (re)loaded after the show event. */
    current(): Promise<GeneralToolbarPayload | null>
    /** Ditto renderers report their own selection; null clears it. */
    select(selection: GeneralToolbarAppSelection | null): void
    /** The toolbar renderer reports its content size; main keeps the anchor. */
    resize(size: { width: number; height: number }): void
    onShow(callback: (payload: GeneralToolbarPayload) => void): () => void
    /** Dismisses the pinned result window; nothing else closes it. */
    closeResult(): Promise<void>
    /** Payload for a result window that (re)loaded after the update event. */
    currentResult(): Promise<GeneralToolbarResultPayload | null>
    /** The result window reports its content size; its position is kept. */
    resizeResult(size: { width: number; height: number }): void
    onResult(callback: (payload: GeneralToolbarResultPayload) => void): () => void
    /** Payload for the explain chat window (selection to explain). */
    currentExplain(): Promise<GeneralToolbarExplainPayload | null>
    onExplain(callback: (payload: GeneralToolbarExplainPayload) => void): () => void
    /** Dismisses the explain chat window. */
    closeExplain(): Promise<void>
    /** Payload for the browser-backed search window. */
    currentSearch(): Promise<GeneralToolbarSearchPayload | null>
    onSearch(callback: (payload: GeneralToolbarSearchPayload) => void): () => void
    /** Dismisses the search window. */
    closeSearch(): Promise<void>
    /** Re-runs the action that produced the current result (translate retry). */
    retry(): Promise<GeneralToolbarActionResult>
  }
  messageBox: {
    getConfig(): Promise<MessageBoxConfig>
    updateConfig(config: MessageBoxConfig): Promise<MessageBoxConfig>
    test(profileId: string): Promise<MessageBoxSummary | null>
    recent(): Promise<MessageBoxSummary[]>
    dismiss(id: string): Promise<boolean>
    get(id: string): Promise<MessageBoxRecord | null>
    action(id: string, actionId: string): Promise<MessageBoxActionResult>
    ready(id: string): Promise<boolean>
    onClosing(callback: (id: string) => void): () => void
  }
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
  links: {
    /**
     * Asks the main window to open a Ditto Link (`ditto://…`). Used by panels,
     * whose own router cannot navigate the main window. Returns false when the
     * address is not a valid link.
     */
    open(href: string): Promise<boolean>
    /** Main window: receives link requests from panels (and from itself). */
    onOpen(callback: (href: string) => void): () => void
  }
}
