import { createRouter, createWebHashHistory } from 'vue-router'
import DashboardView from '@renderer/views/DashboardView.vue'
import ModuleLibraryView from '@renderer/views/ModuleLibraryView.vue'
import ModuleView from '@renderer/views/ModuleView.vue'
import SettingsView from '@renderer/views/SettingsView.vue'
import IconPoolView from '@renderer/views/IconPoolView.vue'
import PythonEnvView from '@renderer/views/PythonEnvView.vue'
import AiToolView from '@renderer/views/AiToolView.vue'
import LocalServerView from '@renderer/views/LocalServerView.vue'
import MessageBoxView from '@renderer/views/MessageBoxView.vue'
import WebSearchView from '@renderer/views/WebSearchView.vue'
import TranslateView from '@renderer/views/TranslateView.vue'
import WorkersView from '@renderer/views/WorkersView.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'dashboard',
      component: DashboardView
    },
    {
      path: '/modules',
      name: 'modules',
      component: ModuleLibraryView
    },
    {
      path: '/module/:id',
      name: 'module',
      component: ModuleView,
      props: true
    },
    {
      path: '/settings/:section?',
      name: 'settings',
      component: SettingsView
    },
    {
      path: '/tools',
      redirect: '/tools/icons'
    },
    {
      path: '/tools/icons',
      name: 'tools-icons',
      component: IconPoolView
    },
    {
      path: '/tools/ai',
      name: 'tools-ai',
      component: AiToolView
    },
    {
      path: '/tools/local-server',
      name: 'tools-local-server',
      component: LocalServerView
    },
    {
      path: '/tools/message-box',
      name: 'tools-message-box',
      component: MessageBoxView
    },
    {
      path: '/tools/web-search',
      name: 'tools-web-search',
      component: WebSearchView
    },
    {
      path: '/tools/translate',
      name: 'tools-translate',
      component: TranslateView
    },
    {
      path: '/tools/python',
      name: 'tools-python',
      component: PythonEnvView
    },
    {
      path: '/workers',
      name: 'workers',
      component: WorkersView
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/'
    }
  ],
  scrollBehavior: () => ({ top: 0 })
})

router.afterEach((to) => {
  const name = typeof to.name === 'string' ? to.name : 'dashboard'
  document.title = `Ditto — ${name}`
})

export default router
