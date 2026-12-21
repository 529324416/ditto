import { createApp } from 'vue'
import '@fontsource/anton/400.css'
import '@fontsource/space-grotesk/400.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/michroma/400.css'
import '@fontsource/chakra-petch/400.css'
import '@fontsource/chakra-petch/500.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import '@renderer/styles/base.css'
import '@renderer/views/notes/notes.css'
import '@renderer/views/notes/notes-canvas.css'
import '@renderer/views/notes/notes-timeline.css'
import '@renderer/views/files/files.css'
import '@renderer/views/todo/todo.css'
import '@renderer/styles/file-picker.css'
import '@renderer/styles/media-viewer.css'
import '@renderer/styles/ui.css'
import '@renderer/themes/business.css'
import '@renderer/themes/scifi.css'
import '@renderer/themes/hangar.css'
import '@renderer/themes/ui/hangar.css'
import '@renderer/themes/hangar-ui.css'
import '@renderer/themes/hangar-pages.css'
import '@renderer/themes/retro-futurism.css'
import '@renderer/themes/ui/retro-futurism.css'
import '@renderer/themes/retro-futurism-ui.css'
import '@renderer/themes/retro-futurism-pages.css'
import '@renderer/themes/techwear.css'
import '@renderer/themes/ui/techwear.css'
import '@renderer/themes/techwear-ui.css'
import '@renderer/themes/techwear-pages.css'
import '@renderer/themes/studio.css'
import '@renderer/themes/ui/studio.css'
import '@renderer/themes/studio-ui.css'
import '@renderer/themes/studio-pages.css'
import '@renderer/themes/echo.css'
import '@renderer/themes/ui/echo.css'
import '@renderer/themes/echo-ui.css'
import '@renderer/themes/echo-pages.css'
import '@renderer/themes/paper.css'
import '@renderer/themes/ui/paper.css'
import '@renderer/themes/paper-ui.css'
import '@renderer/themes/paper-pages.css'
import '@renderer/views/notes/notes-code.css'
import '@renderer/styles/settings.css'
import App from './App.vue'
import router from './router'
import { appMeta, hydrateAppearance } from './stores/appearance'
import { hydrateStudioColors } from './stores/studio-colors'
import { registerBuiltinCommands } from './features/commands/register-builtin'
import { startScriptCommands } from './features/scripts/commands'
import { reloadScripts } from './features/scripts/store'
import {
  installNotesOpenHandler,
  installNotesSidebarHandler
} from './features/notes/open-in-main'
import './tools/ditto-links/providers'
import { openDittoLinkEverywhere } from './tools/ditto-links/open'
import {
  hydrateCommandSystem,
  setCommandPlatform
} from './tools/commands'
import {
  hydrateTodoStore,
  flushTodoStore,
  reloadTodoStore,
  startTodoLoopClock
} from './features/todo/store'
import { startTodoHealthClock } from './features/todo/health/store'
import { TODO_SCHEMA_VERSION } from './features/todo/model'
import { TODO_HEALTH_SCHEMA_VERSION } from './features/todo/health/model'
import { reloadOutputs, startWorkerRuntime } from './workers/runtime'
import { startNoticeBridge } from './stores/notices'
import './stores/navigation'
import { hydrateWorkspaceStore, setWorkspaceLifecycle } from './stores/workspace'
import { flushNotesStore, hasNotesUnresolvedConflict, isNotesStoreHydrated, reloadNotesStore } from './features/notes/store'
import { isFilesStoreHydrated, reloadFilesStore } from './features/files/store'
import { setModuleDataLifecycle } from './stores/moduleData'
import { setCloudSyncLifecycle } from './stores/cloudSync'
import { installSingleVideoPlayback } from './tools/video-playback'
import { installGeneralToolbarSelection } from './tools/general-toolbar/selection'
import { installCliTaskHandler } from './features/todo/cli-bridge'
import { installCliNotesHandler } from './features/notes/cli-bridge'
import {
  onGitSyncWorkspaceChanged,
  setGitSyncLifecycle,
  startGitSyncRuntime,
  waitForGitSyncIdle
} from './stores/gitSync'

async function bootstrap(): Promise<void> {
  installSingleVideoPlayback()
  await hydrateAppearance()
  hydrateStudioColors()
  registerBuiltinCommands()
  setCommandPlatform(
    appMeta.platform === 'darwin' ? 'darwin' : appMeta.platform === 'linux' ? 'linux' : 'win32'
  )
  // The Scripts provider must exist before the first global-shortcut sync, or
  // the boot-time rebuild would drop every script accelerator from the table.
  await startScriptCommands()
  await hydrateCommandSystem()
  setWorkspaceLifecycle({
    beforeSwitch: async () => {
      await waitForGitSyncIdle()
      await flushTodoStore()
      await flushNotesStore()
      if (hasNotesUnresolvedConflict()) {
        throw new Error('Resolve the Notes file conflict before switching workspaces.')
      }
    },
    afterSwitch: async () => {
      await reloadTodoStore()
      if (isNotesStoreHydrated()) await reloadNotesStore()
      if (isFilesStoreHydrated()) await reloadFilesStore()
      await reloadScripts()
      await onGitSyncWorkspaceChanged()
    },
    beforeSnapshot: async () => {
      await waitForGitSyncIdle()
      await flushTodoStore()
      await flushNotesStore()
      if (hasNotesUnresolvedConflict()) {
        throw new Error('Resolve the Notes file conflict before exporting or syncing.')
      }
    }
  })
  setModuleDataLifecycle({
    reloadModule: async (moduleId) => {
      if (moduleId === 'todos') await reloadTodoStore()
    }
  })
  setCloudSyncLifecycle({
    beforeSnapshot: async () => {
      await flushTodoStore()
      await flushNotesStore()
      if (hasNotesUnresolvedConflict()) {
        throw new Error('Resolve the Notes file conflict before syncing.')
      }
    },
    reloadModules: async () => {
      await reloadTodoStore()
      if (isNotesStoreHydrated()) await reloadNotesStore()
      if (isFilesStoreHydrated()) await reloadFilesStore()
      await reloadScripts()
    }
  })
  setGitSyncLifecycle({
    beforeSync: async () => {
      await flushTodoStore()
      await flushNotesStore()
      if (hasNotesUnresolvedConflict()) {
        throw new Error('Resolve the Notes file conflict before syncing.')
      }
    },
    afterSync: async () => {
      await reloadTodoStore()
      if (isNotesStoreHydrated()) await reloadNotesStore()
      if (isFilesStoreHydrated()) await reloadFilesStore()
      await reloadScripts()
      await reloadOutputs()
    },
    refreshWorkspace: hydrateWorkspaceStore,
    knownModuleVersions: () => ({
      todos: TODO_SCHEMA_VERSION,
      'todo-health': TODO_HEALTH_SCHEMA_VERSION
    })
  })
  await hydrateWorkspaceStore()
  await hydrateTodoStore()
  startTodoHealthClock()
  startTodoLoopClock()
  startNoticeBridge()

  const app = createApp(App)
  app.use(router)
  await router.isReady()
  app.mount('#app')
  installNotesOpenHandler()
  installNotesSidebarHandler()
  installGeneralToolbarSelection()
  installCliTaskHandler()
  installCliNotesHandler()
  // Providers must be registered before a panel can forward a link; the
  // listener only exists in the main window, which owns module routing.
  window.ditto?.links?.onOpen((href) => {
    void openDittoLinkEverywhere(href)
  })
  void startWorkerRuntime()
  void startGitSyncRuntime()
}

void bootstrap().catch((error: unknown) => {
  console.error('[ditto] bootstrap failed', error)
})
