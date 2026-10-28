import { computed, reactive } from 'vue'
import { sanitizeSettings, type AppMeta, type AppSettings } from '@shared/settings'
import { THEMES, type ColorMode, type ThemeId } from '@shared/theme'

const STORAGE_KEY = 'ditto:appearance'

export const state = reactive<AppSettings>({
  themeId: 'business',
  mode: 'dark'
})

export const activeTheme = computed(
  () => THEMES.find((theme) => theme.id === state.themeId) ?? THEMES[0]
)

export const isLight = computed(() => state.mode === 'light')

export const appearance = computed(() => ({
  themeId: state.themeId,
  mode: state.mode,
  label: activeTheme.value.label,
  isLight: isLight.value
}))

export const appMeta: AppMeta = (() => {
  try {
    if (window.ditto?.app) return window.ditto.app.meta()
  } catch {
    // Browser preview fallback.
  }
  return { version: '0.1.0', platform: 'browser', electron: 'preview' }
})()

function paint(): void {
  const root = document.documentElement
  root.dataset.theme = state.themeId
  root.dataset.mode = state.mode
  root.style.colorScheme = state.mode
}

function mirrorLocally(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state }))
  } catch {
    // Persistence is best-effort; the app still works without localStorage.
  }
}

function persist(): void {
  mirrorLocally()
  if (window.ditto?.settings) {
    void window.ditto.settings.update({ ...state }).catch(() => undefined)
  }
}

function commit(next: Partial<AppSettings>): void {
  const sanitized = sanitizeSettings({ ...state, ...next })
  state.themeId = sanitized.themeId
  state.mode = sanitized.mode
  paint()
  persist()
}

function withThemeTransition(
  update: () => void,
  origin?: { x: number; y: number }
): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!document.startViewTransition || reduced) {
    update()
    return
  }

  document.documentElement.style.setProperty(
    '--theme-x',
    `${origin?.x ?? window.innerWidth - 72}px`
  )
  document.documentElement.style.setProperty(
    '--theme-y',
    `${origin?.y ?? 28}px`
  )
  document.startViewTransition(update)
}

export async function hydrateAppearance(): Promise<void> {
  const root = document.documentElement
  let initial = sanitizeSettings({
    themeId: root.dataset.theme as ThemeId,
    mode: root.dataset.mode as ColorMode
  })

  if (window.ditto?.settings) {
    try {
      initial = sanitizeSettings(await window.ditto.settings.get())
    } catch {
      initial = sanitizeSettings(initial)
    }
  } else {
    try {
      const cached = localStorage.getItem(STORAGE_KEY)
      if (cached) initial = sanitizeSettings(JSON.parse(cached) as Partial<AppSettings>)
    } catch {
      // Keep bootstrapped values.
    }
  }

  state.themeId = initial.themeId
  state.mode = initial.mode
  paint()
  mirrorLocally()
}

export function setMode(mode: ColorMode, origin?: { x: number; y: number }): void {
  if (mode === state.mode) return
  if (!activeTheme.value.modes.includes(mode)) return
  withThemeTransition(() => commit({ mode }), origin)
}

export function toggleMode(origin?: { x: number; y: number }): void {
  if (activeTheme.value.modes.length < 2) return
  setMode(state.mode === 'dark' ? 'light' : 'dark', origin)
}

export function setTheme(themeId: ThemeId, origin?: { x: number; y: number }): void {
  const theme = THEMES.find((item) => item.id === themeId)
  if (!theme || theme.status !== 'available' || theme.id === state.themeId) return
  withThemeTransition(() => commit({ themeId }), origin)
}

export function useAppearance(): {
  state: AppSettings
  activeTheme: typeof activeTheme
  isLight: typeof isLight
  setMode: typeof setMode
  setTheme: typeof setTheme
  toggleMode: typeof toggleMode
} {
  return {
    state,
    activeTheme,
    isLight,
    setMode,
    setTheme,
    toggleMode
  }
}
