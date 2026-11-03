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
import '@renderer/themes/business.css'
import '@renderer/themes/scifi.css'
import '@renderer/themes/hangar.css'
import '@renderer/themes/hangar-ui.css'
import '@renderer/themes/hangar-pages.css'
import '@renderer/themes/retro-futurism.css'
import '@renderer/themes/retro-futurism-ui.css'
import '@renderer/themes/retro-futurism-pages.css'
import '@renderer/themes/techwear.css'
import '@renderer/themes/techwear-ui.css'
import '@renderer/themes/techwear-pages.css'
import '@renderer/styles/settings.css'
import App from './App.vue'
import router from './router'
import { hydrateAppearance } from './stores/appearance'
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
import { hydrateWorkspaceStore, setWorkspaceLifecycle } from './stores/workspace'
import { setModuleDataLifecycle } from './stores/moduleData'
import { setCloudSyncLifecycle } from './stores/cloudSync'
import {
  onGitSyncWorkspaceChanged,
  setGitSyncLifecycle,
  startGitSyncRuntime,
  waitForGitSyncIdle
} from './stores/gitSync'

async function bootstrap(): Promise<void> {
  await hydrateAppearance()
  setWorkspaceLifecycle({
    beforeSwitch: async () => {
      await waitForGitSyncIdle()
      await flushTodoStore()
    },
    afterSwitch: async () => {
      await reloadTodoStore()
      await onGitSyncWorkspaceChanged()
    },
    beforeSnapshot: async () => {
      await waitForGitSyncIdle()
      await flushTodoStore()
    }
  })
  setModuleDataLifecycle({
    reloadModule: async (moduleId) => {
      if (moduleId === 'todos') await reloadTodoStore()
    }
  })
  setCloudSyncLifecycle({
    reloadModules: reloadTodoStore
  })
  setGitSyncLifecycle({
    beforeSync: flushTodoStore,
    afterSync: async () => {
      await reloadTodoStore()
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
  void startWorkerRuntime()
  void startGitSyncRuntime()
}

void bootstrap().catch((error: unknown) => {
  console.error('[ditto] bootstrap failed', error)
})
