import { computed, reactive } from 'vue'
import type { WallpaperState } from '@shared/ipc'
import glassWallpaper from '@renderer/assets/wallpapers/glass-default.svg'
import techwearWallpaper from '@renderer/assets/wallpapers/techwear-default.svg'
import { activeTheme } from '@renderer/stores/appearance'

export const state = reactive({
  dataUrl: null as string | null,
  name: null as string | null,
  loading: false,
  error: ''
})

export const DEFAULT_WALLPAPER_NAME = 'COASTLINE / 01'
export const TECHWEAR_WALLPAPER_NAME = 'FIELD / 05'

const DEFAULT_WALLPAPERS: Record<string, string> = {
  glass: glassWallpaper,
  techwear: techwearWallpaper
}

export function defaultWallpaperFor(themeId: string): string {
  return DEFAULT_WALLPAPERS[themeId] ?? glassWallpaper
}

export const canChooseWallpaper = computed(() => Boolean(window.ditto?.wallpaper))

export const wallpaperName = computed(
  () =>
    state.name ??
    (activeTheme.value.id === 'techwear' ? TECHWEAR_WALLPAPER_NAME : DEFAULT_WALLPAPER_NAME)
)

export const hasCustomWallpaper = computed(() => Boolean(state.dataUrl))

export const wallpaperBackground = computed(
  () => `url("${state.dataUrl ?? defaultWallpaperFor(activeTheme.value.id)}")`
)

function apply(next: WallpaperState): void {
  state.dataUrl = next.dataUrl
  state.name = next.name
}

export async function hydrateWallpaper(): Promise<void> {
  if (!window.ditto?.wallpaper || state.loading) return
  state.loading = true
  state.error = ''
  try {
    apply(await window.ditto.wallpaper.get())
  } catch {
    state.error = 'BACKDROP UNAVAILABLE'
  } finally {
    state.loading = false
  }
}

export async function chooseWallpaper(): Promise<void> {
  if (!window.ditto?.wallpaper || state.loading) return
  state.loading = true
  state.error = ''
  try {
    apply(await window.ditto.wallpaper.choose())
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'BACKDROP REJECTED'
  } finally {
    state.loading = false
  }
}

export async function resetWallpaper(): Promise<void> {
  if (!window.ditto?.wallpaper || state.loading) return
  state.loading = true
  state.error = ''
  try {
    apply(await window.ditto.wallpaper.clear())
  } catch {
    state.error = 'RESET FAILED'
  } finally {
    state.loading = false
  }
}

export function useWallpaper(): {
  state: typeof state
  wallpaperName: typeof wallpaperName
  wallpaperBackground: typeof wallpaperBackground
  hasCustomWallpaper: typeof hasCustomWallpaper
  canChooseWallpaper: typeof canChooseWallpaper
  hydrateWallpaper: typeof hydrateWallpaper
  chooseWallpaper: typeof chooseWallpaper
  resetWallpaper: typeof resetWallpaper
} {
  return {
    state,
    wallpaperName,
    wallpaperBackground,
    hasCustomWallpaper,
    canChooseWallpaper,
    hydrateWallpaper,
    chooseWallpaper,
    resetWallpaper
  }
}
