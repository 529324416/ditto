/**
 * Session-wide system font catalogue shared by the UI / Notes font pickers.
 *
 * The catalogue is read **once per app run**: the main process caches the OS
 * font table at startup, and this module keeps the renderer-side promise so a
 * picker never re-reads it while opening or typing. A family installed after
 * launch shows up after restarting Ditto, which keeps the picker instant.
 */
let fontsPromise: Promise<string[]> | null = null

export function loadSystemFonts(): Promise<string[]> {
  if (!fontsPromise) {
    fontsPromise = (window.ditto?.fonts.list() ?? Promise.resolve([]))
      .then((fonts) => fonts.filter((name) => Boolean(name && name.trim())))
      .catch(() => [])
  }
  return fontsPromise
}

/**
 * Case-insensitive substring match used by the font picker. Families that start
 * with the query rank first, then alphabetical; the installed list is already
 * sorted, so an empty query returns it unchanged.
 */
export function filterFontFamilies(options: readonly string[], query: string): string[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return [...options]
  const matches = options.filter((name) => name.toLowerCase().includes(needle))
  return matches.sort((a, b) => {
    const aStart = a.toLowerCase().startsWith(needle) ? 0 : 1
    const bStart = b.toLowerCase().startsWith(needle) ? 0 : 1
    if (aStart !== bStart) return aStart - bStart
    return a.localeCompare(b)
  })
}
