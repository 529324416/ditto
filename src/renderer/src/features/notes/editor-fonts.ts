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

export function notesFontStack(family: string, fallback: string): string {
  const clean = normalizeNotesFontFamily(family)
  if (!clean) return fallback
  if (GENERIC_FAMILIES.has(clean.toLowerCase())) return `${clean}, ${fallback}`
  return `"${clean}", ${fallback}`
}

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

export function normalizeNotesTabSize(value: unknown): NotesTabSize {
  const size = Number(value)
  return size === 4 || size === 6 ? size : NOTES_TAB_SIZE_DEFAULT
}
