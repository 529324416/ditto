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
import '@renderer/styles/file-picker.css'
import '@renderer/styles/media-viewer.css'
import '@renderer/styles/ui.css'
import '@renderer/themes/business.css'
import '@renderer/themes/scifi.css'
import '@renderer/themes/hangar.css'
import '@renderer/themes/ui/hangar.css'
import '@renderer/themes/hangar-ui.css'
import '@renderer/themes/retro-futurism.css'
import '@renderer/themes/ui/retro-futurism.css'
import '@renderer/themes/retro-futurism-ui.css'
import '@renderer/themes/techwear.css'
import '@renderer/themes/ui/techwear.css'
import '@renderer/themes/techwear-ui.css'
import '@renderer/views/notes/notes-code.css'
import '@renderer/styles/panel.css'
import PanelApp from './PanelApp.vue'
import { registerPanels } from './register-panels'
import { hydrateAppearance } from '@renderer/stores/appearance'

async function boot(): Promise<void> {
  await hydrateAppearance()
  // The main window owns the theme switch; panels only repaint from the broadcast.
  window.ditto?.settings?.onChange(() => {
    void hydrateAppearance()
  })
  registerPanels()
  createApp(PanelApp).mount('#panel')
}

void boot().catch((error: unknown) => {
  console.error('[ditto] panel bootstrap failed', error)
})
