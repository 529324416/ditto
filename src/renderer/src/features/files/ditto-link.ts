/**
 * Files provider for Ditto Links.
 *
 * A file jump selects the entry inside its parent folder; a folder jump opens
 * that folder. Media playback stays a content action (`files/ref` nodes and the
 * Media Viewer), so a link always means "show me where this lives".
 */

import type { FilesEntry } from '@shared/files'
import { filesPreviewUrl, findFilesEntry } from './model'
import {
  hydrateFilesStore,
  isFilesStoreHydrated,
  selectEntry,
  setFolder,
  state
} from './store'
import { registerDittoLinkProvider } from '@renderer/tools/ditto-links/registry'
import { ensureModuleRoute } from '@renderer/tools/ditto-links/navigate'
import {
  createDittoIndexEntry,
  registerDittoIndexSource,
  type DittoIndexEntry
} from '@renderer/tools/ditto-links/index'

function entryFor(id: string) {
  return findFilesEntry(state.entries, id)
}

registerDittoLinkProvider({
  module: 'files',
  kinds: ['file', 'folder'],

  title(target) {
    return entryFor(target.id)?.name ?? target.id
  },

  meta(target) {
    const entry = entryFor(target.id)
    const subtitle =
      entry?.kind === 'file'
        ? entry.ext
          ? entry.ext.toUpperCase()
          : 'FILE'
        : entry?.kind === 'folder'
          ? `${entry.children?.length ?? 0} ITEMS`
          : null
    return {
      title: entry?.name ?? target.id,
      subtitle,
      badge: entry?.kind === 'folder' ? 'FOLDER' : 'FILE',
      status: entry ? 'ok' : 'missing',
      thumbnail: entry ? filesPreviewUrl(entry) : null
    }
  },

  async reveal(target) {
    if (!isFilesStoreHydrated() || !entryFor(target.id)) {
      await hydrateFilesStore()
    }
    const entry = entryFor(target.id)
    if (!entry) return false

    await ensureModuleRoute('files')
    if (entry.kind === 'folder') {
      setFolder(entry.id)
    } else {
      // `setFolder` clears the selection, so select after focusing the parent.
      setFolder(entry.parentId)
      selectEntry(entry.id)
    }
    return true
  }
})

function flatten(entries: readonly FilesEntry[]): FilesEntry[] {
  const flat: FilesEntry[] = []
  const walk = (list: readonly FilesEntry[]): void => {
    for (const entry of list) {
      flat.push(entry)
      if (entry.children) walk(entry.children)
    }
  }
  walk(entries)
  return flat
}

registerDittoIndexSource({
  module: 'files',
  hydrate: async () => {
    if (!isFilesStoreHydrated()) await hydrateFilesStore()
  },
  list() {
    return flatten(state.entries)
      .map((entry) =>
        createDittoIndexEntry(
          {
            module: 'files',
            kind: entry.kind === 'folder' ? 'folder' : 'file',
            id: entry.id
          },
          entry.name,
          {
            subtitle: entry.kind === 'folder' ? 'FOLDER' : entry.ext.toUpperCase() || 'FILE',
            badge: entry.kind === 'folder' ? 'FOLDER' : 'FILE'
          }
        )
      )
      .filter((entry): entry is DittoIndexEntry => entry !== null)
  }
})
