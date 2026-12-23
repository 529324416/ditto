/**
 * Notes provider for Ditto Links.
 *
 * A Notes id is the workspace-relative path, so a link breaks when the file is
 * renamed or moved — the v1 trade-off recorded in TODO.md. Loading the module
 * lazily is required: the Notes store only touches disk when the module (or a
 * link) needs it.
 */

import {
  findNotesEntry,
  flattenNotesEntries,
  isNotesCanvasPath,
  isNotesTimelinePath,
  notesBaseName,
  notesParentPath
} from '@shared/notes'
import { parseCanvasDocument } from '@shared/notes-canvas'
import { parseTimelineDocument } from '@shared/notes-timeline'
import { registerDittoLinkProvider } from '@renderer/tools/ditto-links/registry'
import type { DittoLinkTarget } from '@shared/ditto-link'
import { ensureModuleRoute } from '@renderer/tools/ditto-links/navigate'
import {
  createDittoIndexEntry,
  registerDittoIndexSource,
  type DittoIndexEntry
} from '@renderer/tools/ditto-links/index'
import { hydrateNotesStore, isNotesStoreHydrated, openNote, state } from './store'
import { readNotes } from './repository'

const PREVIEW_LENGTH = 200

/** Flatten Markdown to a single readable line for the card body. */
function markdownPreviewText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Summarise a Canvas by its card text so a document reference stays readable. */
function canvasPreviewText(source: string): string {
  const { document } = parseCanvasDocument(source)
  return document.nodes
    .map((node) => {
      if (node.type === 'text') return node.text ?? ''
      if (node.type === 'list') {
        return (node.rows ?? []).map((row) => row.text).join(' ')
      }
      if (node.type === 'file') return node.title || node.file || ''
      if (node.type === 'group') return node.label || ''
      if (node.type === 'link') return node.url || ''
      return ''
    })
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Summarise a Timeline by its milestone, region and timepin text. */
function timelinePreviewText(source: string): string {
  const { document } = parseTimelineDocument(source)
  const parts: string[] = []
  for (const entry of [...document.nodes, ...document.regions, ...document.pins]) {
    if (entry.title) parts.push(entry.title)
    if ('description' in entry && typeof entry.description === 'string' && entry.description) {
      parts.push(entry.description)
    }
  }
  return parts
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

async function loadPreview(target: DittoLinkTarget): Promise<string | null> {
  try {
    // The open note may have unsaved text; prefer the live draft.
    const content =
      state.activePath === target.id ? state.draft : (await readNotes(target.id)).content
    const text = isNotesCanvasPath(target.id)
      ? canvasPreviewText(content)
      : isNotesTimelinePath(target.id)
        ? timelinePreviewText(content)
        : markdownPreviewText(content)
    if (!text) return null
    return text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text
  } catch {
    return null
  }
}

registerDittoLinkProvider({
  module: 'notes',
  kinds: ['file'],

  title(target) {
    return notesBaseName(target.id) || target.id
  },

  meta(target) {
    const entry = findNotesEntry(state.entries, target.id)
    return {
      title: notesBaseName(target.id) || target.id,
      subtitle: notesParentPath(target.id) || 'ROOT',
      badge: 'NOTE',
      status: entry?.kind === 'file' ? 'ok' : 'missing',
      thumbnail: null
    }
  },

  async reveal(target) {
    if (!isNotesStoreHydrated()) await hydrateNotesStore()
    const entry = findNotesEntry(state.entries, target.id)
    if (!entry || entry.kind !== 'file') return false
    await ensureModuleRoute('notes')
    return openNote(target.id)
  },

  loadPreview
})

registerDittoIndexSource({
  module: 'notes',
  hydrate: async () => {
    if (!isNotesStoreHydrated()) await hydrateNotesStore()
  },
  list() {
    return flattenNotesEntries(state.entries)
      .filter((entry) => entry.kind === 'file')
      .map((entry) =>
        createDittoIndexEntry(
          { module: 'notes', kind: 'file', id: entry.path },
          notesBaseName(entry.path),
          { subtitle: notesParentPath(entry.path) || 'ROOT', badge: 'NOTE' }
        )
      )
      .filter((entry): entry is DittoIndexEntry => entry !== null)
  }
})
