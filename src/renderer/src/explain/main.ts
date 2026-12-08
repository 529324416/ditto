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
import '@renderer/styles/explain.css'
import { hydrateAppearance } from '@renderer/stores/appearance'
import { hydrateStudioColors } from '@renderer/stores/studio-colors'
import ExplainApp from './ExplainApp.vue'

async function boot(): Promise<void> {
  await hydrateAppearance()
  hydrateStudioColors()
  window.ditto?.settings?.onChange(() => {
    void hydrateAppearance()
  })
  createApp(ExplainApp).mount('#explain')
}

void boot().catch((error: unknown) => {
  console.error('[ditto] explain window bootstrap failed', error)
  const host = document.getElementById('explain')
  if (host) host.textContent = '解释窗口加载失败。'
})
