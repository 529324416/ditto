/**
 * Registers every module's Ditto Link provider.
 *
 * Imported for its side effects by the main renderer bootstrap. Panels never
 * register providers: they forward links to the main window through
 * `window.ditto.links.open`.
 */

import '@renderer/features/todo/ditto-link'
import '@renderer/features/notes/ditto-link'
import '@renderer/features/files/ditto-link'
import '@renderer/features/scripts/ditto-link'
