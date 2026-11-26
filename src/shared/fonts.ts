/**
 * Machine-level interface font preferences.
 *
 * The UI consumes the theme's `--font-body` / `--font-mono` tokens. A user can
 * override either role with a primary family plus one glyph fallback family;
 * the renderer turns that into a complete CSS stack. Empty primary means "use
 * the theme default", so the setting is purely opt-in.
 */

export type UiFontRole = 'body' | 'mono'

export interface UiFontFamily {
  /** Primary family name; empty means the theme default. */
  font: string
  /** One optional fallback family used before the generic stack. */
  fallback: string
}

export interface UiFontSettings {
  body: UiFontFamily
  mono: UiFontFamily
}

export const UI_FONT_FAMILY_MAX_LENGTH = 80

export const EMPTY_UI_FONTS: UiFontSettings = {
  body: { font: '', fallback: '' },
  mono: { font: '', fallback: '' }
}

const CONTROL_OR_SEPARATOR = /[\u0000-\u001f\u007f<>{};\\,"']/g

/** Keeps a family name safe for a quoted CSS font-family entry. */
export function sanitizeUiFontFamily(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(CONTROL_OR_SEPARATOR, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, UI_FONT_FAMILY_MAX_LENGTH)
}

const BODY_TAIL = ["'Microsoft YaHei UI'", "'Microsoft YaHei'", "'PingFang SC'", 'sans-serif']
const MONO_TAIL = [
  "'Cascadia Mono'",
  "'SFMono-Regular'",
  'Consolas',
  "'Microsoft YaHei UI'",
  "'PingFang SC'",
  'monospace'
]

function quoteFamily(name: string): string {
  return `"${name.replace(/"/g, '')}"`
}

/**
 * Builds the inline CSS value that replaces a theme token. Returns null when the
 * role has no user primary family (the theme token should be left untouched).
 *
 * The chosen family and its fallback come first (per-glyph resolution), then a
 * conservative system tail so a missing glyph never falls back to a generic
 * box. The tail is role-specific but theme-independent on purpose.
 */
export function uiFontStack(
  role: UiFontRole,
  family: UiFontFamily
): string | null {
  const primary = sanitizeUiFontFamily(family.font)
  if (!primary) return null
  const fallback = sanitizeUiFontFamily(family.fallback)
  const names: string[] = []
  for (const name of [primary, fallback]) {
    if (!name) continue
    if (names.some((existing) => existing.toLowerCase() === name.toLowerCase())) continue
    names.push(name)
  }
  const stack = names.map(quoteFamily)
  stack.push(...(role === 'body' ? BODY_TAIL : MONO_TAIL))
  return stack.join(', ')
}

export function hasCustomUiFont(fonts: UiFontSettings, role: UiFontRole): boolean {
  return Boolean(sanitizeUiFontFamily(fonts[role].font))
}
