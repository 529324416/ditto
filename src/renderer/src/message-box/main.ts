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
import { getThemeDefinition, type ColorMode, type ThemeId } from '@shared/theme'
import { hydrateAppearance } from '@renderer/stores/appearance'
import { hydrateStudioColors } from '@renderer/stores/studio-colors'
import MessageBoxApp from './MessageBoxApp.vue'
import '@renderer/message-box/message-box.css'

async function boot(): Promise<void> {
  await hydrateAppearance()
  hydrateStudioColors()

  const id = new URLSearchParams(window.location.search).get('box') ?? ''
  const record = id ? await window.ditto?.messageBox.get(id) : null
  if (!record) {
    const host = document.getElementById('message-box')
    if (host) host.textContent = 'Message box could not be loaded.'
    if (id) void window.ditto?.messageBox.dismiss(id)
    return
  }

  const settings = await window.ditto?.settings.get()
  const themeId: ThemeId =
    record.appearance.baseTheme === 'app'
      ? (settings?.themeId ?? 'business')
      : record.appearance.baseTheme
  const requestedMode: ColorMode =
    record.appearance.baseMode === 'auto'
      ? (settings?.mode ?? 'dark')
      : record.appearance.baseMode
  const theme = getThemeDefinition(themeId)
  const mode = theme.modes.includes(requestedMode) ? requestedMode : theme.modes[0]
  const root = document.documentElement
  root.dataset.theme = themeId
  root.dataset.mode = mode
  root.style.colorScheme = mode

  createApp(MessageBoxApp, { record }).mount('#message-box')
}

void boot().catch((error: unknown) => {
  console.error('[ditto] message box bootstrap failed', error)
  const host = document.getElementById('message-box')
  if (host) host.textContent = 'Message box could not be loaded.'
})
