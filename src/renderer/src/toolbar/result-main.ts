import { createApp } from 'vue'
import '@fontsource/space-grotesk/400.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/michroma/400.css'
import '@fontsource/chakra-petch/400.css'
import '@fontsource/chakra-petch/500.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/anton/400.css'
import '@fontsource/vt323/400.css'
import '@renderer/styles/base.css'
import '@renderer/themes/business.css'
import '@renderer/themes/scifi.css'
import '@renderer/themes/hangar.css'
import '@renderer/themes/retro-futurism.css'
import '@renderer/themes/techwear.css'
import '@renderer/themes/studio.css'
import '@renderer/themes/echo.css'
import '@renderer/themes/paper.css'
import '@renderer/styles/general-toolbar.css'
import { hydrateAppearance } from '@renderer/stores/appearance'
import { hydrateStudioColors } from '@renderer/stores/studio-colors'
import GeneralToolbarResultApp from './GeneralToolbarResultApp.vue'

async function boot(): Promise<void> {
  await hydrateAppearance()
  hydrateStudioColors()
  window.ditto?.settings?.onChange(() => {
    void hydrateAppearance()
  })
  createApp(GeneralToolbarResultApp).mount('#general-toolbar-result')
}

void boot().catch((error: unknown) => {
  console.error('[ditto] general toolbar result bootstrap failed', error)
  const host = document.getElementById('general-toolbar-result')
  if (host) host.textContent = '结果窗口加载失败。'
})
