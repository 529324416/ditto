import {
  findNotesEntry,
  flattenNotesEntries,
  notesDisplayName,
  notesParentPath,
  notesPdfRefPath,
  type NotesEntry,
  type NotesPdfRef
} from '@shared/notes'

export interface NotesWordStats {
  words: number
  characters: number
  lines: number
}

/**
 * Small presentation helpers for the Notes surface. They are pure so the
 * dedicated `test:module -- notes` run can exercise them without Electron.
 */
export function notesWordStats(markdown: string): NotesWordStats {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
  const latinWords = text.match(/[A-Za-z0-9_]+(?:['’-][A-Za-z0-9_]+)*/g)?.length ?? 0
  const cjkCharacters = text.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length ?? 0
  const characters = markdown.length
  const lines = markdown.length === 0 ? 1 : markdown.split(/\r\n|\r|\n/).length
  return { words: latinWords + cjkCharacters, characters, lines }
}

export interface NotesOutlineItem {
  /** Zero-based index among rendered headings (used for WYSIWYG DOM jumps). */
  index: number
  /** One-based source line (used for SOURCE jumps). */
  line: number
  level: 1 | 2 | 3 | 4 | 5 | 6
  text: string
}

function cleanOutlineText(value: string): string {
  return value
    .replace(/!\[([^\]]*)]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\*|__|~~|\*/g, '')
    .trim()
}

/**
 * ATX headings for the floating outline. Fenced code and block math are
 * skipped so placeholder headings inside code samples never appear.
 */
export function notesOutline(markdown: string): NotesOutlineItem[] {
  const items: NotesOutlineItem[] = []
  let fence: string | null = null
  let inMath = false
  let headingIndex = 0
  const lines = markdown.split(/\r\n|\r|\n/)

  for (let position = 0; position < lines.length; position += 1) {
    const line = lines[position] ?? ''
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1]?.[0] === fence[0] &&
        (fenceMatch[1]?.length ?? 0) >= fence.length
      ) {
        fence = null
      }
      continue
    }
    if (fenceMatch) {
      fence = fenceMatch[1] ?? '```'
      continue
    }

    const trimmed = line.trimStart()
    if (trimmed.startsWith('$$')) {
      if (!inMath && trimmed.length > 4 && trimmed.trimEnd().endsWith('$$')) {
        continue
      }
      inMath = !inMath
      continue
    }
    if (inMath) continue

    const match = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line)
    if (!match) continue
    const level = match[1].length as NotesOutlineItem['level']
    const text = cleanOutlineText(match[2] ?? '')
    if (!text) continue
    items.push({
      index: headingIndex,
      line: position + 1,
      level,
      text
    })
    headingIndex += 1
  }
  return items
}

export function notesBreadcrumbs(path: string): { label: string; path: string }[] {
  if (!path) return []
  const segments = path.split('/')
  const result: { label: string; path: string }[] = []
  let current = ''
  for (const segment of segments) {
    current = current ? `${current}/${segment}` : segment
    result.push({ label: notesDisplayName(segment), path: current })
  }
  return result
}

export function notesEntryLabel(entry: NotesEntry): string {
  if (entry.kind === 'pdf') return entry.name
  return entry.kind === 'file' ? notesDisplayName(entry.name) : entry.name
}

export function notesChildrenAt(entries: readonly NotesEntry[], parentPath: string): NotesEntry[] {
  if (!parentPath) return [...entries]
  return findNotesEntry(entries, parentPath)?.children ?? []
}

export function notesDirectoryPaths(entries: readonly NotesEntry[]): string[] {
  return flattenNotesEntries(entries)
    .filter((entry) => entry.kind === 'folder')
    .map((entry) => entry.path)
}

/** `Untitled`, `Untitled 2`, ... within one folder. */
export function uniqueNotesName(
  entries: readonly NotesEntry[],
  parentPath: string,
  baseName: string,
  kind: 'file' | 'folder'
): string {
  const siblings = notesChildrenAt(entries, parentPath)
  const used = new Set(
    siblings.map((entry) =>
      (entry.kind === 'file' ? notesDisplayName(entry.name) : entry.name).toLocaleLowerCase()
    )
  )
  const base = baseName.trim() || 'Untitled'
  if (!used.has(base.toLocaleLowerCase())) return base
  let index = 2
  while (used.has(`${base} ${index}`.toLocaleLowerCase())) index += 1
  return `${base} ${index}`
}

export function notesFileCount(entries: readonly NotesEntry[]): number {
  return flattenNotesEntries(entries).filter((entry) => entry.kind === 'file').length
}

export function notesActiveParent(path: string | null): string {
  return path ? notesParentPath(path) : ''
}

/** Builds the virtual tree entry that renders a Files PDF reference. */
export function notesPdfRefEntry(ref: NotesPdfRef): NotesEntry {
  return {
    path: notesPdfRefPath(ref),
    name: ref.name,
    kind: 'pdf',
    updatedAt: '',
    mtimeMs: 0,
    size: 0,
    iconId: ref.iconId,
    fileId: ref.fileId
  }
}

/**
 * Merges PDF references into the real tree. A reference whose parent folder no
 * longer exists falls back to the root so it can never become invisible. Real
 * entries keep their identity; only the arrays along the affected branches are
 * copied.
 */
export function mergeNotesPdfRefs(
  entries: readonly NotesEntry[],
  refs: readonly NotesPdfRef[]
): NotesEntry[] {
  if (!refs.length) return entries as NotesEntry[]
  const folders = new Set(
    flattenNotesEntries(entries)
      .filter((entry) => entry.kind === 'folder')
      .map((entry) => entry.path)
  )
  const byParent = new Map<string, NotesEntry[]>()
  for (const ref of refs) {
    const parent = folders.has(ref.parentPath) ? ref.parentPath : ''
    const bucket = byParent.get(parent)
    const entry = notesPdfRefEntry(ref)
    if (bucket) bucket.push(entry)
    else byParent.set(parent, [entry])
  }

  const merge = (list: readonly NotesEntry[], parentPath: string): NotesEntry[] => {
    const refsHere = byParent.get(parentPath) ?? []
    const merged = list.map((entry) =>
      entry.kind === 'folder'
        ? { ...entry, children: merge(entry.children ?? [], entry.path) }
        : entry
    )
    if (!refsHere.length) return merged
    const result = [...merged, ...refsHere]
    result.sort((a, b) => {
      if (a.kind !== b.kind) {
        if (a.kind === 'folder') return -1
        if (b.kind === 'folder') return 1
      }
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    })
    return result
  }

  return merge(entries, '')
}

/* ----- panel drag payload -------------------------------------------------- */

/** MIME a file-tree row writes when dragged onto a panel title bar. */
export const NOTES_PANEL_DRAG_MIME = 'application/x-ditto-notes-panel'

export interface NotesPanelDragPayload {
  kind: 'note' | 'pdf'
  /** Notes-relative path; empty for a PDF. */
  path: string
  /** Files blob id; null for a note. */
  fileId: string | null
  title: string
}

/**
 * Parses the payload a file-tree row puts on the drag. Folder rows leave it
 * empty and malformed JSON is ignored, so a title bar can accept only real
 * documents without knowing the tree's internal drag state.
 */
export function parseNotesPanelDrag(
  raw: string | null | undefined
): NotesPanelDragPayload | null {
  if (!raw) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const title = typeof record.title === 'string' ? record.title : ''
  if (record.kind === 'pdf') {
    const fileId = typeof record.fileId === 'string' ? record.fileId : ''
    if (!fileId) return null
    return { kind: 'pdf', path: '', fileId, title: title || 'PDF' }
  }
  const path = typeof record.path === 'string' ? record.path : ''
  if (!path) return null
  return { kind: 'note', path, fileId: null, title: title || path }
}
