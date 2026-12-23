import {
  findNotesEntry,
  flattenNotesEntries,
  notesDisplayName,
  notesFileKind,
  notesPdfRefPath,
  type NotesEntry,
  type NotesPdfRef
} from '@shared/notes'
import {
  notesMarkdownCard,
  type NotesCollectionItem,
  type NotesCollectionItemKind,
  type NotesCollectionSource
} from './collection-model'
import {
  NOTES_FAVORITE_TAG,
  notesStatusValue,
  normalizeNotesTags
} from '@shared/notes-tags'
import {
  notesMarkdownBody,
  readNotesFrontmatterTags
} from '@shared/notes-frontmatter'
import { readNotesJsonTags } from '@shared/notes-tags'
import { readNotes } from './repository'
import { openNotesDocumentSnapshot, state as notesState } from './store'
import {
  getCachedNotesCollectionContent,
  setCachedNotesCollectionContent
} from './collection-cache'

function entryKind(entry: NotesEntry): NotesCollectionItemKind {
  if (entry.kind === 'folder') return 'folder'
  if (entry.kind === 'pdf') return 'pdf'
  return notesFileKind(entry.path)
}

async function contentFor(entry: NotesEntry): Promise<string> {
  const snapshot = openNotesDocumentSnapshot(entry.path)
  if (snapshot.open && snapshot.content !== undefined) return snapshot.content
  const cached = getCachedNotesCollectionContent(entry.path)
  if (cached !== null) return cached
  const file = await readNotes(entry.path)
  setCachedNotesCollectionContent(entry.path, file.content)
  return file.content
}

function tagsForContent(path: string, content: string): string[] {
  const kind = notesFileKind(path)
  return kind === 'markdown'
    ? readNotesFrontmatterTags(content)
    : readNotesJsonTags(content)
}

async function itemFromFile(entry: NotesEntry): Promise<NotesCollectionItem> {
  const kind = entryKind(entry)
  if (kind === 'folder') {
    return {
      id: entry.path,
      path: entry.path,
      name: entry.name,
      kind,
      title: entry.name,
      snippet: '',
      tags: [],
      favorite: false,
      status: null,
      updatedAt: entry.updatedAt,
      mtimeMs: entry.mtimeMs
    }
  }
  if (kind === 'pdf') {
    const ref = notesState.pdfRefs.find((item) => notesPdfRefPath(item) === entry.path)
    const tags = normalizeNotesTags(ref?.tags ?? [])
    return {
      id: entry.path,
      path: entry.path,
      name: entry.name,
      kind,
      title: entry.name,
      snippet: '',
      tags,
      favorite: tags.includes(NOTES_FAVORITE_TAG),
      status: tags.map(notesStatusValue).find((value) => value !== null) ?? null,
      updatedAt: entry.updatedAt,
      mtimeMs: entry.mtimeMs,
      fileId: entry.fileId
    }
  }

  let content = ''
  try {
    content = await contentFor(entry)
  } catch {
    content = ''
  }
  const tags = tagsForContent(entry.path, content)
  if (kind === 'markdown') {
    const body = notesMarkdownBody(content)
    const card = notesMarkdownCard(body, notesDisplayName(entry.name))
    return {
      id: entry.path,
      path: entry.path,
      name: entry.name,
      kind,
      title: card.title,
      snippet: card.snippet,
      tags,
      favorite: tags.includes(NOTES_FAVORITE_TAG),
      status: tags.map(notesStatusValue).find((value) => value !== null) ?? null,
      updatedAt: entry.updatedAt,
      mtimeMs: entry.mtimeMs
    }
  }
  return {
    id: entry.path,
    path: entry.path,
    name: entry.name,
    kind,
    title: notesDisplayName(entry.name),
    snippet: '',
    tags,
    favorite: tags.includes(NOTES_FAVORITE_TAG),
    status: tags.map(notesStatusValue).find((value) => value !== null) ?? null,
    updatedAt: entry.updatedAt,
    mtimeMs: entry.mtimeMs
  }
}

function pdfEntries(refs: readonly NotesPdfRef[]): NotesEntry[] {
  return refs.map((ref) => ({
    path: notesPdfRefPath(ref),
    name: ref.name,
    kind: 'pdf' as const,
    updatedAt: '',
    mtimeMs: 0,
    size: 0,
    iconId: ref.iconId,
    fileId: ref.fileId
  }))
}

function allDocumentEntries(): NotesEntry[] {
  const files = flattenNotesEntries(notesState.entries).filter((entry) => entry.kind === 'file')
  return [...files, ...pdfEntries(notesState.pdfRefs)]
}

async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  mapper: (item: T) => Promise<R>
): Promise<R[]> {
  const result: R[] = new Array(items.length)
  let cursor = 0
  const worker = async (): Promise<void> => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      result[index] = await mapper(items[index] as T)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return result
}

async function loadEntries(entries: readonly NotesEntry[]): Promise<NotesCollectionItem[]> {
  return mapLimit(entries, 8, (entry) => itemFromFile(entry))
}

/** Loads one collection (folder scope or tag scope) for the rail. */
export async function loadNotesCollectionItems(
  source: NotesCollectionSource
): Promise<NotesCollectionItem[]> {
  if (source.kind === 'folder') {
    const children =
      source.path === ''
        ? [...notesState.entries]
        : [...(findNotesEntry(notesState.entries, source.path)?.children ?? [])]
    const refEntries = pdfEntries(
      notesState.pdfRefs.filter((ref) => ref.parentPath === source.path)
    )
    const entries = [
      ...children,
      ...refEntries.filter((entry) => !children.some((child) => child.path === entry.path))
    ]
    return loadEntries(entries)
  }

  const items = await loadEntries(allDocumentEntries())
  return items.filter((item) => item.tags.includes(source.tag))
}

/** Loads every document item; used by the tag index. */
export async function loadAllNotesCollectionItems(): Promise<NotesCollectionItem[]> {
  return loadEntries(allDocumentEntries())
}

/** Reads the current tags of one Notes document, open draft first. */
export async function loadNotesTagsForPath(path: string): Promise<string[]> {
  if (path.startsWith('#pdf:')) return []
  const entry = findNotesEntry(notesState.entries, path)
  if (!entry) return []
  return (await itemFromFile(entry)).tags
}
