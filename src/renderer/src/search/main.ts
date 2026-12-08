import { createApp } from 'vue'
import '@fontsource/space-grotesk/400.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@renderer/styles/base.css'
import '@renderer/themes/business.css'
import '@renderer/themes/scifi.css'
import '@renderer/themes/hangar.css'
import '@renderer/themes/retro-futurism.css'
import '@renderer/themes/techwear.css'
import '@renderer/themes/studio.css'
import '@renderer/themes/echo.css'
import '@renderer/themes/paper.css'
import '@renderer/styles/search.css'
import { hydrateAppearance } from '@renderer/stores/appearance'
import { hydrateStudioColors } from '@renderer/stores/studio-colors'
import SearchApp from './SearchApp.vue'

async function boot(): Promise<void> {
  await hydrateAppearance()
  hydrateStudioColors()
  window.ditto?.settings?.onChange(() => {
    void hydrateAppearance()
  })
  createApp(SearchApp).mount('#search')
}

void boot().catch((error: unknown) => {
  console.error('[ditto] search window bootstrap failed', error)
  const host = document.getElementById('search')
  if (host) host.textContent = '搜索窗口加载失败。'
})
