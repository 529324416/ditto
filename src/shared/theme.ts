export const THEME_IDS = [
  'business',
  'industrial',
  'terminal',
  'blackline',
  'thermal',
  'glass',
  'scifi',
  'hangar',
  'retro-futurism',
  'techwear',
  'studio',
  'echo',
  'paper'
] as const
export type ThemeId = (typeof THEME_IDS)[number]

/**
 * Rollback switch for the experimental Hangar skin.
 *
 * Flip this to `false` (or delete the theme entry plus its renderer files) to
 * hide the theme again; `sanitizeSettings` then falls back to Business and a
 * stored `hangar` selection is discarded on next launch.
 */
export const HANGAR_THEME_ENABLED = true

export type ColorMode = 'light' | 'dark'
export type ThemeGeneration = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export interface ThemeDefinition {
  id: ThemeId
  label: string
  caption: string
  status: 'available' | 'reserved'
  modes: ColorMode[]
  generation: ThemeGeneration
}

export const THEMES: readonly ThemeDefinition[] = [
  {
    id: 'business',
    label: 'Business',
    caption: 'Flat / Editorial',
    status: 'available',
    modes: ['dark', 'light'],
    generation: 1
  },
  {
    id: 'industrial',
    label: 'Industrial',
    caption: 'Control / HUD',
    status: 'reserved',
    modes: ['dark'],
    generation: 1
  },
  {
    id: 'terminal',
    label: 'Terminal',
    caption: 'TUI / Retro',
    status: 'reserved',
    modes: ['dark'],
    generation: 1
  },
  {
    id: 'blackline',
    label: 'Blackline',
    caption: 'Vector / Blueprint',
    status: 'reserved',
    modes: ['dark'],
    generation: 2
  },
  {
    id: 'thermal',
    label: 'Thermal',
    caption: 'Print / Manifest',
    status: 'reserved',
    modes: ['dark'],
    generation: 2
  },
  {
    id: 'glass',
    label: 'Glass',
    caption: 'Frost / Depth',
    status: 'reserved',
    modes: ['dark'],
    generation: 2
  },
  {
    id: 'scifi',
    label: 'Sci-Fi',
    caption: 'Access / Signal',
    status: 'available',
    modes: ['dark', 'light'],
    generation: 3
  },
  {
    id: 'hangar',
    label: 'Hangar',
    caption: 'Armor / Sortie',
    status: HANGAR_THEME_ENABLED ? 'available' : 'reserved',
    modes: ['light'],
    generation: 3
  },
  {
    id: 'retro-futurism',
    label: 'Retro-Futurism',
    caption: 'Archive / System',
    status: 'available',
    modes: ['light'],
    generation: 4
  },
  {
    id: 'techwear',
    label: 'Techwear',
    caption: 'Field / Tactical',
    status: 'available',
    modes: ['dark'],
    generation: 5
  },
  {
    id: 'studio',
    label: 'Studio',
    caption: 'Rounded / Flat',
    status: 'available',
    modes: ['dark', 'light'],
    generation: 6
  },
  {
    id: 'echo',
    label: 'Echo',
    caption: 'Signal / Print',
    status: 'available',
    modes: ['dark'],
    generation: 7
  },
  {
    id: 'paper',
    label: 'Paper',
    caption: 'Paper / Drafting',
    status: 'available',
    modes: ['light', 'dark'],
    generation: 8
  }
]

export const AVAILABLE_THEMES = THEMES.filter((theme) => theme.status === 'available')

export const AVAILABLE_THEME_IDS = AVAILABLE_THEMES.map((theme) => theme.id)

export function getThemeDefinition(id: ThemeId): ThemeDefinition {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0]
}

export function themeSupportsMode(id: ThemeId, mode: ColorMode): boolean {
  return getThemeDefinition(id).modes.includes(mode)
}

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value)
}

export function isColorMode(value: unknown): value is ColorMode {
  return value === 'light' || value === 'dark'
}
