/**
 * Session-wide system font catalogue for the Notes font picker.
 *
 * The catalogue is read **once per app run**: the main process caches the OS
 * font table at startup, and this module keeps the renderer-side promise so the
 * settings modal never re-reads it while opening or typing. A family installed
 * after launch shows up after restarting Ditto, which keeps the picker instant.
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
