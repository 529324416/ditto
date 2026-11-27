/**
 * Notes text colour brightness.
 *
 * The slider is a contrast control, not an opacity control: the renderer keeps
 * each text colour's hue and saturation and shifts its HSL lightness. The
 * endpoint mapping follows the product rule: dark themes go from 20% (0) to 80%
 * (100) lightness, light themes reverse it (80% → 20%), so pure white / black is
 * never used. The shift is relative to the theme's own `--text` lightness, which
 * preserves the `--text` / `--text-soft` / `--text-muted` / `--text-faint`
 * hierarchy instead of flattening every token to one colour.
 */

const FALLBACK_DARK_LIGHTNESS = 92
const FALLBACK_LIGHT_LIGHTNESS = 10
const DARK_MIN_LIGHTNESS = 20
const DARK_MAX_LIGHTNESS = 80
const LIGHT_MIN_LIGHTNESS = 20
const LIGHT_MAX_LIGHTNESS = 80

function lightnessFromChannels(red: number, green: number, blue: number): number {
  const max = Math.max(red, green, blue)
  const min = Math.min(red, green, blue)
  return ((max + min) / 2 / 255) * 100
}

function parseColorLightness(color: string): number | null {
  const rgb = color.match(
    /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i
  )
  if (rgb) {
    return lightnessFromChannels(Number(rgb[1]), Number(rgb[2]), Number(rgb[3]))
  }

  // Chromium may serialise wide-gamut colours as `color(srgb r g b)`.
  const srgb = color.match(
    /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i
  )
  if (srgb) {
    return lightnessFromChannels(
      Number(srgb[1]) * 255,
      Number(srgb[2]) * 255,
      Number(srgb[3]) * 255
    )
  }

  return null
}

/** Lightness (0–100) of the theme's base body text colour. */
export function themeTextLightness(isLight: boolean): number {
  const fallback = isLight ? FALLBACK_LIGHT_LIGHTNESS : FALLBACK_DARK_LIGHTNESS
  try {
    const color = getComputedStyle(document.body).color
    return parseColorLightness(color) ?? fallback
  } catch {
    return fallback
  }
}

/**
 * HSL lightness delta applied to every Notes text token. The base text token
 * lands on the configured endpoint; the other text tokens move by the same
 * amount, so their original contrast hierarchy is preserved.
 *
 * `baseLightness` lets callers pass a value read at a safe moment (after the
 * theme actually painted) instead of re-reading `document.body` during the
 * render that follows a theme change, which can still show the old theme.
 */
export function textLightnessShift(
  percent: number,
  isLight: boolean,
  baseLightness?: number
): number {
  const clamped = Math.min(100, Math.max(0, Math.round(percent)))
  const target = isLight
    ? LIGHT_MAX_LIGHTNESS - ((LIGHT_MAX_LIGHTNESS - LIGHT_MIN_LIGHTNESS) * clamped) / 100
    : DARK_MIN_LIGHTNESS + ((DARK_MAX_LIGHTNESS - DARK_MIN_LIGHTNESS) * clamped) / 100
  const base =
    typeof baseLightness === 'number' && Number.isFinite(baseLightness)
      ? baseLightness
      : themeTextLightness(isLight)
  return Math.round((target - base) * 100) / 100
}
