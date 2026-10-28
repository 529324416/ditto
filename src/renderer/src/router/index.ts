import { createRouter, createWebHashHistory } from 'vue-router'
import DashboardView from '@renderer/views/DashboardView.vue'
import ModuleLibraryView from '@renderer/views/ModuleLibraryView.vue'
import ModuleView from '@renderer/views/ModuleView.vue'
import SettingsView from '@renderer/views/SettingsView.vue'
import IconPoolView from '@renderer/views/IconPoolView.vue'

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
      path: '/settings',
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
