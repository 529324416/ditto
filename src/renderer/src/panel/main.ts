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
import '@renderer/themes/studio.css'
import '@renderer/themes/ui/studio.css'
import '@renderer/themes/studio-ui.css'
import '@renderer/themes/echo.css'
import '@renderer/themes/ui/echo.css'
import '@renderer/themes/echo-ui.css'
import '@renderer/themes/paper.css'
import '@renderer/themes/ui/paper.css'
import '@renderer/themes/paper-ui.css'
import '@renderer/views/notes/notes-code.css'
import '@renderer/styles/panel.css'
import PanelApp from './PanelApp.vue'
import { registerPanels } from './register-panels'
import { hydrateAppearance } from '@renderer/stores/appearance'
import { hydrateStudioColors, STUDIO_COLORS_KEY } from '@renderer/stores/studio-colors'
import { installSingleVideoPlayback } from '@renderer/tools/video-playback'
import { installGeneralToolbarSelection } from '@renderer/tools/general-toolbar/selection'

async function boot(): Promise<void> {
  // The chat panel is a transparent acrylic window; CSS selects it from this
  // marker to make only the panel backgrounds translucent, never the text.
  const panelId = new URLSearchParams(window.location.search).get('panel') ?? ''
  document.documentElement.dataset.panelId = panelId
  document.body.dataset.panelId = panelId
  installSingleVideoPlayback()
  await hydrateAppearance()
  // Studio palette overrides are machine-local (localStorage); the panel entry
  // loads the main entry's theme stylesheets, so it must mirror the palette too.
  hydrateStudioColors()
  // Palette edits in the main window only touch localStorage, so repaint this
  // window from the cross-window storage event instead of the settings channel.
  window.addEventListener('storage', (event) => {
    if (event.key === STUDIO_COLORS_KEY) hydrateStudioColors()
  })
  // The main window owns the theme switch; panels only repaint from the broadcast.
  window.ditto?.settings?.onChange(() => {
    void hydrateAppearance()
  })
  registerPanels()
  createApp(PanelApp).mount('#panel')
  installGeneralToolbarSelection()
}

void boot().catch((error: unknown) => {
  console.error('[ditto] panel bootstrap failed', error)
})
