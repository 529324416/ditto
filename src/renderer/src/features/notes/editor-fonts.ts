/**
 * Notes editor typography preferences.
 *
 * Font names are stored as plain family names and resolved to a CSS stack at
 * render time; empty means "use the theme default". The system font list comes
 * from the main process, so the picker is not limited to a fixed shortlist.
 */

export type NotesTabSize = 2 | 4 | 6

export const NOTES_THEME_FONT = ''
export const NOTES_FONT_SIZE_MIN = 12
export const NOTES_FONT_SIZE_MAX = 24
export const NOTES_FONT_SIZE_DEFAULT = 15
export const NOTES_TEXT_BRIGHTNESS_MIN = 30
export const NOTES_TEXT_BRIGHTNESS_MAX = 100
export const NOTES_TEXT_BRIGHTNESS_DEFAULT = 100
export const NOTES_COLOR_BRIGHTNESS_MIN = 0
export const NOTES_COLOR_BRIGHTNESS_MAX = 100
export const NOTES_COLOR_BRIGHTNESS_DEFAULT = 100
export const NOTES_TAB_SIZES: readonly NotesTabSize[] = [2, 4, 6]
export const NOTES_TAB_SIZE_DEFAULT: NotesTabSize = 2

export const NOTES_BODY_FONT_SUGGESTIONS = [
  'Space Grotesk',
  'Chakra Petch',
  'Inter',
  'Georgia',
  'Segoe UI',
  'Microsoft YaHei',
  'PingFang SC'
] as const

export const NOTES_CODE_FONT_SUGGESTIONS = [
  'IBM Plex Mono',
  'Cascadia Code',
  'Cascadia Mono',
  'Consolas',
  'JetBrains Mono',
  'Fira Code',
  'Courier New'
] as const

const LEGACY_FONT_IDS: Record<string, string> = {
  theme: '',
  'space-grotesk': 'Space Grotesk',
  'chakra-petch': 'Chakra Petch',
  system: 'system-ui',
  serif: 'serif',
  'ibm-plex-mono': 'IBM Plex Mono',
  cascadia: 'Cascadia Code',
  consolas: 'Consolas',
  jetbrains: 'JetBrains Mono',
  'ui-monospace': 'ui-monospace'
}

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded'
])

export function normalizeNotesFontFamily(value: unknown): string {
  if (typeof value !== 'string') return NOTES_THEME_FONT
  const mapped = LEGACY_FONT_IDS[value.trim().toLowerCase()] ?? value
  return mapped
    .replace(/[\u0000-\u001f\u007f<>{};\\]/g, '')
    .replace(/["']/g, '')
    .trim()
    .slice(0, 80)
}

/**
 * Default per-glyph fallback family for the body and code fonts. A CSS family
 * list is resolved per character, so a Latin-only pick (for example a code font)
 * still renders CJK with a readable face instead of a missing-glyph box.
 *
 * Order is: chosen family → that role's fallback → the theme stack (whose
 * generic family stays last). Body and code each own their fallback slot.
 */
export const NOTES_FONT_FALLBACK_DEFAULT = 'Microsoft YaHei UI'

/**
 * Legacy shape: the short-lived shared two-slot chain. Kept only so a stored
 * `fontFallbacks` array can be migrated into the per-role fields.
 */
export const NOTES_LEGACY_FALLBACK_COUNT = 2

export function normalizeNotesFontFallbacks(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : []
  const fallbacks: string[] = []
  for (const entry of raw) {
    if (fallbacks.length >= NOTES_LEGACY_FALLBACK_COUNT) break
    const family = normalizeNotesFontFamily(entry)
    if (family) fallbacks.push(family)
  }
  return fallbacks
}

export function notesFontStack(
  family: string,
  fallback: string,
  glyphFallback = ''
): string {
  const clean = normalizeNotesFontFamily(family)
  if (!clean) return fallback
  const chain = [clean, normalizeNotesFontFamily(glyphFallback)]
    .filter(Boolean)
    .filter(
      (name, index, all) =>
        all.findIndex((item) => item.toLowerCase() === name.toLowerCase()) === index
    )
  const stack = chain.map((name) =>
    GENERIC_FAMILIES.has(name.toLowerCase()) ? name : `"${name}"`
  )
  return [...stack, fallback].join(', ')
}

/**
 * Case-insensitive substring match used by the font picker. Families that start
 * with the query rank first, then alphabetical; the installed list is already
 * sorted, so an empty query returns it unchanged.
 */
export { filterFontFamilies } from '@renderer/tools/fonts'

export function clampNotesFontSize(value: unknown): number {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return NOTES_FONT_SIZE_DEFAULT
  }
  if (value === '') return NOTES_FONT_SIZE_DEFAULT
  const size = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(size)) return NOTES_FONT_SIZE_DEFAULT
  return Math.min(
    NOTES_FONT_SIZE_MAX,
    Math.max(NOTES_FONT_SIZE_MIN, Math.round(size))
  )
}

/**
 * Editor text opacity, expressed as an integer percentage. 100% is the theme's
 * normal text brightness; lower values blend the text toward the surface behind
 * it, which dims note content in both light and dark themes without touching
 * images or media.
 */
export function clampNotesTextBrightness(value: unknown): number {
  if (value === null || value === undefined || value === '') {
    return NOTES_TEXT_BRIGHTNESS_DEFAULT
  }
  const brightness = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(brightness)) return NOTES_TEXT_BRIGHTNESS_DEFAULT
  return Math.min(
    NOTES_TEXT_BRIGHTNESS_MAX,
    Math.max(NOTES_TEXT_BRIGHTNESS_MIN, Math.round(brightness))
  )
}

/**
 * Text-colour brightness (HSL lightness), 0–100. The renderer maps it to the
 * 20–80% lightness window; 50 is the middle of that window, 100 the brightest.
 */
export function clampNotesColorBrightness(value: unknown): number {
  if (value === null || value === undefined || value === '') {
    return NOTES_COLOR_BRIGHTNESS_DEFAULT
  }
  const brightness = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(brightness)) return NOTES_COLOR_BRIGHTNESS_DEFAULT
  return Math.min(
    NOTES_COLOR_BRIGHTNESS_MAX,
    Math.max(NOTES_COLOR_BRIGHTNESS_MIN, Math.round(brightness))
  )
}

export function normalizeNotesTabSize(value: unknown): NotesTabSize {
  const size = Number(value)
  return size === 4 || size === 6 ? size : NOTES_TAB_SIZE_DEFAULT
}
