import { computed, reactive } from 'vue'
import type { WallpaperState } from '@shared/ipc'
import defaultWallpaper from '@renderer/assets/wallpapers/glass-default.svg'

export const state = reactive({
  dataUrl: null as string | null,
  name: null as string | null,
  loading: false,
  error: ''
})

export const DEFAULT_WALLPAPER_NAME = 'COASTLINE / 01'

export const canChooseWallpaper = computed(() => Boolean(window.ditto?.wallpaper))

export const wallpaperName = computed(() => state.name ?? DEFAULT_WALLPAPER_NAME)

export const hasCustomWallpaper = computed(() => Boolean(state.dataUrl))

export const wallpaperBackground = computed(
  () => `url("${state.dataUrl ?? defaultWallpaper}")`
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
