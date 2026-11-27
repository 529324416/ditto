/**
 * Scripts provider for Ditto Links.
 *
 * The module loads lazily; a jump loads the catalog first, then switches the
 * selection to the target script. Running a script from a link is deliberately
 * not part of the link action.
 */

import { registerDittoLinkProvider } from '@renderer/tools/ditto-links/registry'
import { ensureModuleRoute } from '@renderer/tools/ditto-links/navigate'
import {
  createDittoIndexEntry,
  registerDittoIndexSource,
  type DittoIndexEntry
} from '@renderer/tools/ditto-links/index'
import { loadScripts, selectScript, useScripts } from './store'

const scripts = useScripts()

function entryFor(id: string) {
  return scripts.entries.find((entry) => entry.script.id === id) ?? null
}

registerDittoLinkProvider({
  module: 'scripts',
  kinds: ['script'],

  title(target) {
    return entryFor(target.id)?.script.name ?? target.id
  },

  meta(target) {
    const entry = entryFor(target.id)
    return {
      title: entry?.script.name ?? target.id,
      subtitle: entry ? `${entry.script.engine.toUpperCase()} · ${entry.trust.toUpperCase()}` : null,
      badge: 'SCRIPT',
      status: entry ? 'ok' : 'missing',
      thumbnail: null
    }
  },

  async reveal(target) {
    if (!scripts.loaded) await loadScripts()
    if (!entryFor(target.id)) return false
    await ensureModuleRoute('scripts')
    await selectScript(target.id)
    return true
  }
})

registerDittoIndexSource({
  module: 'scripts',
  hydrate: async () => {
    if (!scripts.loaded) await loadScripts()
  },
  list() {
    return scripts.entries
      .map((entry) =>
        createDittoIndexEntry(
          { module: 'scripts', kind: 'script', id: entry.script.id },
          entry.script.name,
          { subtitle: entry.script.engine.toUpperCase(), badge: 'SCRIPT' }
        )
      )
      .filter((entry): entry is DittoIndexEntry => entry !== null)
  }
})
