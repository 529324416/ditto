import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  AiNotesEditResult,
  AiOpenNote,
  AiOpenPdf
} from '../../../../../shared/ai-context'
import {
  isFilesId,
  parseFilesRefPath
} from '../../../../../shared/files'
import {
  isNotesCanvasPath,
  isNotesFilePath,
  isNotesTimelinePath,
  normalizeNotesPath
} from '../../../../../shared/notes'
import {
  parseTimelineDocument,
  serializeTimelineDocument,
  type NotesTimelineDocument,
  type TimelineImportance
} from '../../../../../shared/notes-timeline'
import {
  addTimelineMilestone,
  addTimelineRegion,
  addTimelineTimepin,
  updateTimelineMilestone,
  updateTimelineRegion,
  updateTimelineTimepin,
  removeTimelineMilestone,
  removeTimelineRegion,
  removeTimelineTimepin
} from '../../../../../shared/notes-timeline-edit'
import {
  CANVAS_MAX_EDGES,
  CANVAS_MAX_NODES,
  CANVAS_SIDES,
  createCanvasId,
  parseCanvasDocument,
  sanitizeCanvasDocument,
  serializeCanvasDocument,
  type CanvasEdge,
  type CanvasListRow,
  type CanvasNode,
  type CanvasSide,
  type NotesCanvasDocument
} from '../../../../../shared/notes-canvas'
import {
  appendNotesMarkdownText,
  findNotesMarkdownSection,
  insertNotesMarkdownInSection,
  replaceNotesMarkdownText
} from '../../../../../shared/notes-markdown'
import {
  appendCanvasNodeText,
  replaceCanvasNodeText
} from '../../../../../shared/notes-canvas-text'
import {
  NOTES_COMMENT_CONTEXT_CHARS,
  normalizeNotesCommentPatch,
  type NotesComment,
  type NotesCommentInput,
  type NotesCommentMutation
} from '../../../../../shared/notes-comments'
import {
  DEFAULT_CONTEXT_LENGTH,
  DiffRecordStore,
  MAX_CONTEXT_LENGTH,
  MIN_CONTEXT_LENGTH,
  type DiffNoteReader,
  type DiffResult
} from '../../diff'
import type { DittoToolModule, DittoToolResult } from '../module'

export interface NotesToolNotesHost {
  read(path: string): Promise<{ content: string; mtimeMs: number }>
  write(
    path: string,
    content: string,
    expectedMtimeMs?: number
  ): Promise<{ status: 'saved' | 'conflict' | 'missing' }>
  readComments(path: string): Promise<NotesComment[]>
  addComment(path: string, input: NotesCommentInput): Promise<NotesCommentMutation>
  updateComment(path: string, id: string, patch: unknown): Promise<NotesCommentMutation>
  removeComment(path: string, id: string): Promise<NotesCommentMutation>
}

export interface NotesToolContextHost {
  listOpenNotes(): AiOpenNote[]
  findActive(path: string): { context: { draft: string } } | null
  /** PDF readers currently open; MCP / headless hosts may omit it. */
  listOpenPdfs?: () => AiOpenPdf[]
}

export interface NotesToolEditHost {
  apply(path: string, oldText: string, newText: string): Promise<AiNotesEditResult>
  /** Replaces an entire JSON Canvas document through the active canvas view. */
  applyCanvas(path: string, oldText: string, newText: string): Promise<AiNotesEditResult>
  /** Replaces an entire Timeline document through the active Timeline view. */
  applyTimeline(path: string, oldText: string, newText: string): Promise<AiNotesEditResult>
  /** Replaces the whole Markdown document through the active editor. */
  applyContent?(
    path: string,
    oldText: string,
    newText: string
  ): Promise<AiNotesEditResult>
}

export interface NotesToolFilesHost {
  readBlob(id: string): Promise<{
    file: { id: string; name: string; mime: string; size: number }
    path: string
  }>
}

export interface NotesToolModuleOptions {
  sessionId: string
  workspaceId: string
  userDataPath: string
  notes: NotesToolNotesHost
  context: NotesToolContextHost
  edit: NotesToolEditHost
  files: NotesToolFilesHost
}

const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const VIEWABLE_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif'
])

function isMarkdownPath(path: string): boolean {
  const lower = path.toLowerCase()
  return lower.endsWith('.md') || lower.endsWith('.markdown')
}

function isCanvasPath(path: string): boolean {
  return isNotesCanvasPath(path)
}

function isTimelinePath(path: string): boolean {
  return isNotesTimelinePath(path)
}

function requireMarkdownPath(input: unknown): string {
  const normalized = normalizeNotesPath(input)
  if (!normalized || !isNotesFilePath(normalized) || !isMarkdownPath(normalized)) {
    throw new Error('Expected a Markdown note path relative to the notes folder.')
  }
  return normalized
}

function requireNotePath(input: unknown): string {
  const normalized = normalizeNotesPath(input)
  if (
    !normalized ||
    !isNotesFilePath(normalized) ||
    (!isMarkdownPath(normalized) &&
      !isCanvasPath(normalized) &&
      !isTimelinePath(normalized))
  ) {
    throw new Error(
      'Expected a Markdown note, Canvas or Timeline path relative to the notes folder.'
    )
  }
  return normalized
}

function requireCanvasPath(input: unknown): string {
  const normalized = normalizeNotesPath(input)
  if (!normalized || !isNotesFilePath(normalized) || !isCanvasPath(normalized)) {
    throw new Error('Expected a Canvas path relative to the notes folder.')
  }
  return normalized
}

function requireTimelinePath(input: unknown): string {
  const normalized = normalizeNotesPath(input)
  if (!normalized || !isNotesFilePath(normalized) || !isTimelinePath(normalized)) {
    throw new Error('Expected a Timeline path relative to the notes folder.')
  }
  return normalized
}

function findCommentQuote(
  content: string,
  quote: string,
  occurrence: number
): { prefix: string; suffix: string } {
  let from = 0
  let found = -1
  let seen = 0
  while (from <= content.length) {
    const index = content.indexOf(quote, from)
    if (index < 0) break
    seen += 1
    if (seen === occurrence) {
      found = index
      break
    }
    from = index + Math.max(1, quote.length)
  }
  if (found < 0) {
    throw new Error(
      `quote was not found in the note${occurrence > 1 ? ` at occurrence ${occurrence}` : ''}.`
    )
  }
  return {
    prefix: content.slice(Math.max(0, found - NOTES_COMMENT_CONTEXT_CHARS), found),
    suffix: content.slice(
      found + quote.length,
      found + quote.length + NOTES_COMMENT_CONTEXT_CHARS
    )
  }
}

function parseCanvas(content: string): NotesCanvasDocument {
  const parsed = parseCanvasDocument(content)
  if (parsed.error) throw new Error(parsed.error)
  return parsed.document
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`)
  }
  return value as Record<string, unknown>
}

function nonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} must be a non-empty string.`)
  }
  return value.trim()
}

function optionalString(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new Error(`${label} must be a string.`)
  return value
}

function optionalNumber(value: unknown, label: string): number | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`)
  }
  return value
}

function isCanvasSide(value: unknown): value is CanvasSide {
  return typeof value === 'string' && (CANVAS_SIDES as readonly string[]).includes(value)
}

function prepareListRows(
  value: unknown,
  existing: readonly CanvasListRow[] = []
): CanvasListRow[] {
  if (!Array.isArray(value)) throw new Error('rows must be an array.')
  const used = new Set<string>()
  const rows: CanvasListRow[] = []
  value.forEach((entry, index) => {
    const raw = asRecord(entry, 'Each list row')
    let id = typeof raw.id === 'string' ? raw.id.trim() : ''
    if (!id) id = existing[index]?.id ?? ''
    while (!id || used.has(id)) id = createCanvasId()
    used.add(id)
    if (raw.text !== undefined && raw.text !== null && typeof raw.text !== 'string') {
      throw new Error('Each list row text must be a string.')
    }
    const textValue = typeof raw.text === 'string' ? raw.text : ''
    if (/\r|\n/.test(textValue)) {
      throw new Error('Each list row text must be a single line.')
    }
    rows.push({ id, text: textValue })
  })
  return rows
}

function validateNodeContentFields(
  node: CanvasNode,
  patch: Record<string, unknown>
): void {
  if (patch.text !== undefined && node.type !== 'text') {
    throw new Error('text is only valid on text nodes.')
  }
  if (patch.rows !== undefined && node.type !== 'list') {
    throw new Error('rows is only valid on list nodes.')
  }
  if (
    (patch.file !== undefined || patch.subpath !== undefined) &&
    node.type !== 'file'
  ) {
    throw new Error('file / subpath are only valid on file nodes.')
  }
  if (patch.label !== undefined && node.type !== 'group') {
    throw new Error('label is only valid on group nodes.')
  }
  if (patch.url !== undefined && node.type !== 'link') {
    throw new Error('url is only valid on link nodes.')
  }
}

function validateEdgeFields(raw: Record<string, unknown>, document: NotesCanvasDocument): void {
  const fromNode = nonEmptyString(raw.fromNode, 'fromNode')
  const toNode = nonEmptyString(raw.toNode, 'toNode')
  const nodeById = new Map(document.nodes.map((node) => [node.id, node]))
  const source = nodeById.get(fromNode)
  const target = nodeById.get(toNode)
  if (!source) throw new Error(`Source node '${fromNode}' does not exist in the canvas.`)
  if (!target) throw new Error(`Target node '${toNode}' does not exist in the canvas.`)

  for (const field of ['fromSide', 'toSide'] as const) {
    const value = raw[field]
    if (value === undefined || value === null || value === '') continue
    if (!isCanvasSide(value)) {
      throw new Error(`${field} must be one of top, right, bottom, left.`)
    }
  }

  if (raw.toEnd !== undefined && raw.toEnd !== null) {
    if (raw.toEnd !== 'none' && raw.toEnd !== 'arrow') {
      throw new Error("toEnd must be 'arrow' or 'none'.")
    }
  }

  if (raw.fromRow !== undefined && raw.fromRow !== null && typeof raw.fromRow !== 'string') {
    throw new Error('fromRow must be a string.')
  }
  const fromRow = typeof raw.fromRow === 'string' ? raw.fromRow.trim() : ''
  if (fromRow) {
    if (source.type !== 'list' || !(source.rows ?? []).some((row) => row.id === fromRow)) {
      throw new Error(`fromRow '${fromRow}' is not a row of the source list node.`)
    }
  }

  for (const field of ['label', 'color'] as const) {
    if (raw[field] !== undefined && raw[field] !== null && typeof raw[field] !== 'string') {
      throw new Error(`${field} must be a string.`)
    }
  }
}

function addCanvasNode(
  document: NotesCanvasDocument,
  params: Record<string, unknown>
): { document: NotesCanvasDocument; node: CanvasNode } {
  if (document.nodes.length >= CANVAS_MAX_NODES) {
    throw new Error('The canvas already has the maximum number of nodes.')
  }
  const raw: Record<string, unknown> = { ...params }
  delete raw.path
  const type = raw.type
  if (
    type !== 'text' &&
    type !== 'list' &&
    type !== 'file' &&
    type !== 'group' &&
    type !== 'link'
  ) {
    throw new Error('type must be one of text, list, file, group, link.')
  }
  if (raw.id !== undefined && typeof raw.id !== 'string') {
    throw new Error('id must be a string.')
  }
  const existingIds = new Set(document.nodes.map((node) => node.id))
  let id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (id.length > 96) throw new Error('id must be at most 96 characters.')
  if (id && existingIds.has(id)) throw new Error(`A node with id '${id}' already exists.`)
  if (!id) {
    do {
      id = createCanvasId()
    } while (existingIds.has(id))
  }
  raw.id = id
  raw.type = type

  for (const field of ['x', 'y', 'width', 'height'] as const) {
    if (raw[field] !== undefined) optionalNumber(raw[field], field)
  }
  if (raw.color !== undefined && raw.color !== null && typeof raw.color !== 'string') {
    throw new Error('color must be a string.')
  }

  if (type === 'text') {
    if (raw.text !== undefined && raw.text !== null && typeof raw.text !== 'string') {
      throw new Error('text must be a string.')
    }
    raw.text = typeof raw.text === 'string' ? raw.text : ''
    delete raw.rows
    delete raw.file
    delete raw.subpath
    delete raw.label
    delete raw.url
  } else if (type === 'list') {
    delete raw.text
    delete raw.file
    delete raw.subpath
    delete raw.label
    delete raw.url
    delete raw.height
    raw.rows =
      raw.rows === undefined
        ? [{ id: createCanvasId(), text: '' }]
        : prepareListRows(raw.rows)
  } else if (type === 'file') {
    if (raw.file !== undefined && raw.file !== null && typeof raw.file !== 'string') {
      throw new Error('file must be a string.')
    }
    if (raw.subpath !== undefined && raw.subpath !== null && typeof raw.subpath !== 'string') {
      throw new Error('subpath must be a string.')
    }
    if (raw.title !== undefined && raw.title !== null && typeof raw.title !== 'string') {
      throw new Error('title must be a string.')
    }
    raw.file = typeof raw.file === 'string' ? raw.file : ''
    delete raw.text
    delete raw.rows
    delete raw.label
    delete raw.url
  } else if (type === 'group') {
    if (raw.label !== undefined && raw.label !== null && typeof raw.label !== 'string') {
      throw new Error('label must be a string.')
    }
    delete raw.text
    delete raw.rows
    delete raw.file
    delete raw.subpath
    delete raw.url
  } else {
    if (raw.url !== undefined && raw.url !== null && typeof raw.url !== 'string') {
      throw new Error('url must be a string.')
    }
    raw.url = typeof raw.url === 'string' ? raw.url : ''
    delete raw.text
    delete raw.rows
    delete raw.file
    delete raw.subpath
    delete raw.label
  }

  const sanitized = sanitizeCanvasDocument({
    nodes: [...document.nodes, raw],
    edges: document.edges,
    ...(document.tags?.length ? { tags: document.tags } : {})
  })
  const node = sanitized.nodes.find((entry) => entry.id === id)
  if (!node || sanitized.nodes.length !== document.nodes.length + 1) {
    throw new Error('The node could not be added; check its id and fields.')
  }
  return { document: sanitized, node }
}

function updateCanvasNode(
  document: NotesCanvasDocument,
  id: string,
  patchInput: unknown
): { document: NotesCanvasDocument; node: CanvasNode } {
  const patch = asRecord(patchInput, 'patch')
  const node = document.nodes.find((entry) => entry.id === id)
  if (!node) throw new Error(`Node '${id}' does not exist in the canvas.`)
  if (patch.id !== undefined && patch.id !== node.id) {
    throw new Error('A node id cannot be changed.')
  }
  if (patch.type !== undefined && patch.type !== node.type) {
    throw new Error('A node type cannot be changed; remove the node and add a new one.')
  }
  validateNodeContentFields(node, patch)
  for (const field of ['x', 'y', 'width', 'height'] as const) {
    if (patch[field] !== undefined) optionalNumber(patch[field], field)
  }
  for (const field of ['text', 'file', 'subpath', 'title', 'label', 'url', 'color'] as const) {
    if (patch[field] !== undefined) optionalString(patch[field], field)
  }

  const raw: Record<string, unknown> = { ...node, ...patch, id: node.id, type: node.type }
  let edges = document.edges
  if (patch.rows !== undefined) {
    const rows = prepareListRows(patch.rows, node.rows ?? [])
    raw.rows = rows
    const kept = new Set(rows.map((row) => row.id))
    const removed = new Set(
      (node.rows ?? []).map((row) => row.id).filter((rowId) => !kept.has(rowId))
    )
    if (removed.size > 0) {
      edges = edges.filter(
        (edge) =>
          !(
            edge.fromNode === node.id &&
            edge.fromRow &&
            removed.has(edge.fromRow)
          )
      )
    }
  }
  if (node.type === 'list') delete raw.height

  const sanitized = sanitizeCanvasDocument({
    nodes: document.nodes.map((entry) => (entry.id === id ? raw : entry)),
    edges,
    ...(document.tags?.length ? { tags: document.tags } : {})
  })
  const updated = sanitized.nodes.find((entry) => entry.id === id)
  if (!updated) throw new Error('The node could not be updated; check its fields.')
  return { document: sanitized, node: updated }
}

function removeCanvasNode(
  document: NotesCanvasDocument,
  id: string
): { document: NotesCanvasDocument; removedEdges: string[] } {
  if (!document.nodes.some((node) => node.id === id)) {
    throw new Error(`Node '${id}' does not exist in the canvas.`)
  }
  const removedEdges = document.edges
    .filter((edge) => edge.fromNode === id || edge.toNode === id)
    .map((edge) => edge.id)
  return {
    document: {
      ...document,
      nodes: document.nodes.filter((node) => node.id !== id),
      edges: document.edges.filter((edge) => edge.fromNode !== id && edge.toNode !== id)
    },
    removedEdges
  }
}

function addCanvasEdge(
  document: NotesCanvasDocument,
  params: Record<string, unknown>
): { document: NotesCanvasDocument; edge: CanvasEdge } {
  if (document.edges.length >= CANVAS_MAX_EDGES) {
    throw new Error('The canvas already has the maximum number of edges.')
  }
  const raw: Record<string, unknown> = { ...params }
  delete raw.path
  if (raw.id !== undefined && typeof raw.id !== 'string') {
    throw new Error('id must be a string.')
  }
  const existingIds = new Set(document.edges.map((edge) => edge.id))
  let id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (id.length > 96) throw new Error('id must be at most 96 characters.')
  if (id && existingIds.has(id)) throw new Error(`An edge with id '${id}' already exists.`)
  if (!id) {
    do {
      id = createCanvasId()
    } while (existingIds.has(id))
  }
  raw.id = id
  validateEdgeFields(raw, document)

  const sanitized = sanitizeCanvasDocument({
    nodes: document.nodes,
    edges: [...document.edges, raw],
    ...(document.tags?.length ? { tags: document.tags } : {})
  })
  const edge = sanitized.edges.find((entry) => entry.id === id)
  if (!edge || sanitized.edges.length !== document.edges.length + 1) {
    throw new Error('The edge could not be added; check its endpoints and fields.')
  }
  return { document: sanitized, edge }
}

function updateCanvasEdge(
  document: NotesCanvasDocument,
  id: string,
  patchInput: unknown
): { document: NotesCanvasDocument; edge: CanvasEdge } {
  const patch = asRecord(patchInput, 'patch')
  const edge = document.edges.find((entry) => entry.id === id)
  if (!edge) throw new Error(`Edge '${id}' does not exist in the canvas.`)
  if (patch.id !== undefined && patch.id !== edge.id) {
    throw new Error('An edge id cannot be changed.')
  }
  const raw: Record<string, unknown> = { ...edge, ...patch, id: edge.id }
  validateEdgeFields(raw, document)

  const sanitized = sanitizeCanvasDocument({
    nodes: document.nodes,
    edges: document.edges.map((entry) => (entry.id === id ? raw : entry)),
    ...(document.tags?.length ? { tags: document.tags } : {})
  })
  const updated = sanitized.edges.find((entry) => entry.id === id)
  if (!updated) throw new Error('The edge could not be updated; check its endpoints and fields.')
  return { document: sanitized, edge: updated }
}

function removeCanvasEdge(
  document: NotesCanvasDocument,
  id: string
): { document: NotesCanvasDocument; edge: CanvasEdge } {
  const edge = document.edges.find((entry) => entry.id === id)
  if (!edge) throw new Error(`Edge '${id}' does not exist in the canvas.`)
  return {
    document: {
      ...document,
      edges: document.edges.filter((entry) => entry.id !== id)
    },
    edge
  }
}

function resultText(result: unknown, success = true, error = ''): string {
  return JSON.stringify({
    result,
    success,
    error_message: error
  })
}

function success(result: unknown): DittoToolResult {
  return { content: [{ type: 'text', text: resultText(result) }] }
}

function failure(message: string): DittoToolResult {
  return { content: [{ type: 'text', text: resultText('', false, message) }] }
}

function safeCacheSegment(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)
  return cleaned || 'session'
}

/**
 * The core Notes tools ported from Lucy (`notes_open`, `notes_read`,
 * `notes_diff`, `notes_replace`), extended with JSON Canvas read / diff and
 * node-level editing.
 *
 * The module is created per AI Session because both the diff cache and the
 * session id are session-scoped. Replacements for the active note go through
 * the renderer editor so they land in the undo stack; other notes are written
 * through the Notes store with an mtime guard.
 */
export function createNotesToolModule(options: NotesToolModuleOptions): DittoToolModule {
  const { notes, context, edit, files } = options
  let diffStorePromise: Promise<DiffRecordStore> | null = null

  const currentContent = async (path: string): Promise<string> => {
    const active = context.findActive(path)
    if (active) return active.context.draft
    const file = await notes.read(path)
    return file.content
  }

  const writeMarkdownContent = async (
    path: string,
    current: string,
    next: string
  ): Promise<void> => {
    if (next === current) return
    if (context.findActive(path)) {
      if (!edit.applyContent) {
        throw new Error('The active editor does not support whole-content edits.')
      }
      const edited = await edit.applyContent(path, current, next)
      if (!edited.ok) throw new Error(edited.error ?? 'The editor rejected the edit.')
      return
    }
    const file = await notes.read(path)
    if (file.content !== current) {
      throw new Error('The note changed on disk; reload it before editing.')
    }
    const written = await notes.write(path, next, file.mtimeMs)
    if (written.status === 'conflict') {
      throw new Error('The note changed on disk; reload it before editing.')
    }
    if (written.status === 'missing') {
      throw new Error('The note no longer exists on disk.')
    }
  }

  const loadCanvasSource = async (path: string): Promise<{
    content: string
    document: NotesCanvasDocument
    mtimeMs: number | null
  }> => {
    const active = context.findActive(path)
    if (active) {
      const content = active.context.draft
      return { content, document: parseCanvas(content), mtimeMs: null }
    }
    const file = await notes.read(path)
    return { content: file.content, document: parseCanvas(file.content), mtimeMs: file.mtimeMs }
  }

  const writeCanvasEdit = async (
    path: string,
    source: { content: string; mtimeMs: number | null },
    document: NotesCanvasDocument
  ): Promise<void> => {
    const next = serializeCanvasDocument(document)
    if (next === source.content) return
    if (source.mtimeMs === null) {
      const edited = await edit.applyCanvas(path, source.content, next)
      if (!edited.ok) throw new Error(edited.error ?? 'The canvas editor rejected the edit.')
      return
    }
    const written = await notes.write(path, next, source.mtimeMs)
    if (written.status === 'conflict') {
      throw new Error('The canvas changed on disk; reload it before editing.')
    }
    if (written.status === 'missing') {
      throw new Error('The canvas no longer exists on disk.')
    }
  }

  const loadTimelineSource = async (path: string): Promise<{
    content: string
    document: NotesTimelineDocument
    mtimeMs: number | null
  }> => {
    const active = context.findActive(path)
    if (active) {
      const content = active.context.draft
      const parsed = parseTimelineDocument(content)
      if (parsed.error) throw new Error(parsed.error)
      return { content, document: parsed.document, mtimeMs: null }
    }
    const file = await notes.read(path)
    const parsed = parseTimelineDocument(file.content)
    if (parsed.error) throw new Error(parsed.error)
    return {
      content: file.content,
      document: parsed.document,
      mtimeMs: file.mtimeMs
    }
  }

  const writeTimelineEdit = async (
    path: string,
    source: { content: string; mtimeMs: number | null },
    document: NotesTimelineDocument
  ): Promise<void> => {
    const next = serializeTimelineDocument(document)
    if (next === source.content) return
    if (source.mtimeMs === null) {
      const edited = await edit.applyTimeline(path, source.content, next)
      if (!edited.ok) {
        throw new Error(edited.error ?? 'The timeline editor rejected the edit.')
      }
      return
    }
    const written = await notes.write(path, next, source.mtimeMs)
    if (written.status === 'conflict') {
      throw new Error('The timeline changed on disk; reload it before editing.')
    }
    if (written.status === 'missing') {
      throw new Error('The timeline no longer exists on disk.')
    }
  }

  const reader: DiffNoteReader = {
    read: async (path) => {
      const lower = path.toLowerCase()
      return {
        content: await currentContent(path),
        extension: isCanvasPath(path)
          ? 'canvas'
          : isTimelinePath(path)
            ? 'timeline'
            : lower.endsWith('.markdown')
              ? 'markdown'
              : 'md'
      }
    },
    exists: async (path) => {
      if (context.findActive(path)) return true
      try {
        await notes.read(path)
        return true
      } catch {
        return false
      }
    }
  }

  const getDiffStore = (): Promise<DiffRecordStore> => {
    if (!diffStorePromise) {
      diffStorePromise = DiffRecordStore.open({
        sessionId: options.sessionId,
        filePath: join(
          options.userDataPath,
          'ai',
          'cache',
          'diffs',
          safeCacheSegment(options.workspaceId),
          `${safeCacheSegment(options.sessionId)}.json`
        ),
        reader
      })
    }
    return diffStorePromise
  }

  return {
    id: 'notes',
    description:
      'Read Markdown notes, JSON Canvas files and Ditto Timeline files; edit Markdown and JSON Canvas, add / update / remove Timeline records, and add / update / remove Markdown comments.',
    tools: [
      {
        definition: {
          name: 'open',
          description:
            'Get the Markdown notes, Canvas files, Timeline files and PDFs currently open in Ditto. Returns an object with ' +
            "{'result':{'notes':[{'name':string,'path':string}],'pdfs':[{'title':string,'fileId':string,'page':number,'pageCount':number,'selection':boolean}]},'success':boolean,'error_message':string}. " +
            'The current active note and the external draft window (when open) are included. ' +
            'Use `notes_read` with a returned path to read the note, then `notes_diff` to ' +
            'track what changed. For a PDF entry, use `pdf_read` with its fileId (or no ' +
            'arguments for the PDF being read) and `pdf_view_page` for the page image.',
          inputSchema: { type: 'object', properties: {}, required: [] },
          annotations: { readOnlyHint: true, idempotentHint: true }
        },
        handle: () => {
          const notesList = context
            .listOpenNotes()
            .filter(
              (note) =>
                isMarkdownPath(note.path) ||
                isCanvasPath(note.path) ||
                isTimelinePath(note.path)
            )
            .map((note) => ({ name: note.name, path: note.path }))
          const pdfs = (context.listOpenPdfs?.() ?? []).map((pdf) => ({
            title: pdf.title,
            fileId: pdf.fileId,
            page: pdf.page,
            pageCount: pdf.pageCount,
            selection: Boolean(pdf.selection)
          }))
          return success({ notes: notesList, pdfs })
        }
      },
      {
        definition: {
          name: 'read',
          description:
            'Read a Markdown note, .canvas file or .timeline file by its path, relative to the notes folder. ' +
            'For Markdown, content is the note text. For a Canvas, content is the parsed ' +
            'JSON Canvas document with every node type and edge, including layout fields. ' +
            'For a Timeline, content is the parsed Timeline document with milestones, regions ' +
            'and time pins (ids, dates, titles, descriptions and importance). ' +
            'For Markdown, the result also includes `comments`: every plain-text annotation ' +
            'attached to the note (id, body, quote, prefix, suffix, resolved, createdAt, ' +
            'updatedAt). Comments are stored separately from the note text and are not part ' +
            'of revisionId or notes_diff. ' +
            'A file node with a notes-relative .md / .canvas `file` is a document reference ' +
            '(its `title` and `file` path are returned); a file node with a `files/ref/...` ' +
            'image is returned by its reference so it can be read with `notes_view_image`. ' +
            'Returns {"content":string|object,"revisionId":string} wrapped in the standard ' +
            "{result,success,error_message} envelope. Keep `revisionId` and pass it to " +
            "`notes_diff` to see what changed since this read. The active unsaved editor " +
            "draft is used when the note, canvas or timeline is open. Use the canvas edit tools " +
            "(`notes_canvas_*`) to change a Canvas. Timeline records can be appended with the " +
            "`timeline_add_milestone` / `timeline_add_region` / `timeline_add_timepin` tools; " +
            "the `timeline_update_*` tools overwrite fields of existing records, and the " +
            "`timeline_remove_*` tools delete them.",
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The note path relative to the notes folder.' }
            },
            required: ['path']
          },
          annotations: { readOnlyHint: true }
        },
        handle: async (params) => {
          try {
            const path = requireNotePath(params.path)
            const content = await currentContent(path)
            if (isCanvasPath(path)) {
              const document = parseCanvas(content)
              const store = await getDiffStore()
              const existing = store.queryLatestRevisionId(path, content)
              const revisionId = existing ?? (await store.checkpoint(path))
              return success({ content: document, revisionId })
            }
            if (isTimelinePath(path)) {
              const parsed = parseTimelineDocument(content)
              if (parsed.error) throw new Error(parsed.error)
              const store = await getDiffStore()
              const existing = store.queryLatestRevisionId(path, content)
              const revisionId = existing ?? (await store.checkpoint(path))
              return success({ content: parsed.document, revisionId })
            }
            const store = await getDiffStore()
            const existing = store.queryLatestRevisionId(path, content)
            const revisionId = existing ?? (await store.checkpoint(path))
            const comments = await notes.readComments(path)
            return success({ content, revisionId, comments })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not read the note.')
          }
        }
      },
      {
        definition: {
          name: 'read_section',
          description:
            'Read one Markdown section by heading. The section starts at the heading line and ' +
            'runs through all nested sub-headings until the next heading of the same or a higher ' +
            'level (or the end of the file). ATX headings inside fenced code and block math are ' +
            'ignored. `level` (1–6) disambiguates headings with the same text. Returns ' +
            '{"path","heading":{"line","level","text"},"startLine","endLine","content",' +
            '"revisionId","comments"} ' +
            'in the standard {result,success,error_message} envelope. Keep `revisionId` for ' +
            '`notes_diff`. The active editor draft is used when the note is open.',
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'The Markdown note path relative to the notes folder.'
              },
              heading: {
                type: 'string',
                description: 'Heading text (without the leading # markers).'
              },
              level: {
                type: 'number',
                description: 'Optional heading level 1–6 used to disambiguate duplicate text.'
              }
            },
            required: ['path', 'heading']
          },
          annotations: { readOnlyHint: true, idempotentHint: true }
        },
        handle: async (params) => {
          try {
            const path = requireMarkdownPath(params.path)
            const heading =
              typeof params.heading === 'string' ? params.heading.trim() : ''
            if (!heading) return failure('heading is required.')
            let level: 1 | 2 | 3 | 4 | 5 | 6 | undefined
            if (params.level !== undefined) {
              if (
                typeof params.level !== 'number' ||
                !Number.isInteger(params.level) ||
                params.level < 1 ||
                params.level > 6
              ) {
                return failure('level must be an integer from 1 to 6.')
              }
              level = params.level as 1 | 2 | 3 | 4 | 5 | 6
            }
            const content = await currentContent(path)
            const lookup = findNotesMarkdownSection(content, heading, level)
            if (lookup.status === 'not-found') {
              return failure(`Heading not found: ${heading}`)
            }
            if (lookup.status === 'ambiguous') {
              const candidates = lookup.candidates
                .map((candidate) => `line ${candidate.line} (h${candidate.level})`)
                .join(', ')
              return failure(
                `Multiple headings match "${heading}"; pass level. Candidates: ${candidates}.`
              )
            }
            const { section } = lookup
            const store = await getDiffStore()
            const existing = store.queryLatestRevisionId(path, content)
            const revisionId = existing ?? (await store.checkpoint(path))
            const comments = await notes.readComments(path)
            return success({
              path,
              heading: {
                line: section.heading.line,
                level: section.heading.level,
                text: section.heading.text
              },
              startLine: section.startLine,
              endLine: section.endLine,
              content: section.content,
              revisionId,
              comments
            })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not read the Markdown section.'
            )
          }
        }
      },
      {
        definition: {
          name: 'diff',
          description:
            'Get the changes between an old revision and the current note, Canvas or Timeline. ' +
            "Pass the `revisionId` returned by `notes_read` and the same `path`. For Markdown " +
            "returns {'changes':Hunk[],'from':string,'to':string}; for a Canvas changes are " +
            'grouped by node (`nodeId`) and line numbers are relative to that node text, with ' +
            "`structural` listing node/edge additions, removals and field updates. Layout / " +
            'styling changes (position, size, colour, background) are not reported; list rows ' +
            'are diffed as lines of their list node. Use `context` to include the unchanged ' +
            'lines around each change (default off; `contextLength` is the total before + ' +
            'after budget, default 48, clamped to 32–128). A trailing-newline-only difference ' +
            'is not reported. For a Timeline, `structural` lists milestone / region / timepin ' +
            'additions, removals and changed fields; text content is not line-diffed.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The note path relative to the notes folder.' },
              revisionId: { type: 'string', description: 'The old revision id from notes_read.' },
              context: {
                type: 'boolean',
                description: 'Include unchanged lines around each change. Default false.'
              },
              contextLength: {
                type: 'number',
                description: 'Total context lines per change; clamped to 32–128.'
              }
            },
            required: ['path', 'revisionId']
          },
          annotations: { readOnlyHint: true }
        },
        handle: async (params) => {
          try {
            const path = requireNotePath(params.path)
            const revisionId = typeof params.revisionId === 'string' ? params.revisionId : ''
            if (!revisionId) return failure('revisionId is required.')
            if (params.context !== undefined && typeof params.context !== 'boolean') {
              return failure('context must be a boolean.')
            }
            let contextLength = DEFAULT_CONTEXT_LENGTH
            if (params.context === true && params.contextLength !== undefined) {
              if (
                typeof params.contextLength !== 'number' ||
                !Number.isFinite(params.contextLength)
              ) {
                return failure('contextLength must be a number.')
              }
              contextLength = Math.min(
                MAX_CONTEXT_LENGTH,
                Math.max(MIN_CONTEXT_LENGTH, Math.round(params.contextLength))
              )
            }
            const store = await getDiffStore()
            const result: DiffResult = await store.getChanges(
              path,
              revisionId,
              params.context === true ? { context: true, contextLength } : undefined
            )
            return success(result)
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not read changes.')
          }
        }
      },
      {
        definition: {
          name: 'canvas_add_node',
          description:
            'Add a node to a .canvas file. Read the canvas with notes_read first. `type` is ' +
            'text / list / file / group / link; geometry and color are optional. For list ' +
            'nodes pass rows as {id?, text}; existing row ids are preserved, new rows get ' +
            'generated ids returned in `rowIds`. A file node with a notes-relative .md / ' +
            '.canvas `file` is a document reference (optional `title`); a files/ref/... image ' +
            '`file` renders as an image card. Returns {id,rowIds?} in the standard ' +
            'envelope. The edit is one undo step when the canvas is open.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Canvas path relative to the notes folder.' },
              type: {
                type: 'string',
                enum: ['text', 'list', 'file', 'group', 'link'],
                description: 'Node type.'
              },
              id: {
                type: 'string',
                description: 'Optional node id; generated when omitted.'
              },
              x: { type: 'number', description: 'World x coordinate.' },
              y: { type: 'number', description: 'World y coordinate.' },
              width: { type: 'number', description: 'Node width (40–4000).' },
              height: { type: 'number', description: 'Node height for text/file/group/link nodes.' },
              text: { type: 'string', description: 'Markdown text for text nodes.' },
              rows: {
                type: 'array',
                description: 'List rows: {id?, text}. Preserve existing row ids when editing.',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    text: { type: 'string' }
                  },
                  required: ['text']
                }
              },
              file: {
                type: 'string',
                description:
                  'Notes-relative .md / .canvas path for a document reference, or a files/ref/... image reference.'
              },
              subpath: { type: 'string', description: 'Optional subpath for file nodes.' },
              title: {
                type: 'string',
                description: 'Optional display title for a document reference file node.'
              },
              label: { type: 'string', description: 'Label for group nodes.' },
              url: { type: 'string', description: 'URL for link nodes.' },
              color: { type: 'string', description: 'Optional node color.' },
              background: { type: 'string', description: 'Optional group background.' },
              backgroundStyle: { type: 'string', description: 'Optional group background style.' }
            },
            required: ['path', 'type']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireCanvasPath(params.path)
            const source = await loadCanvasSource(path)
            const result = addCanvasNode(source.document, params)
            await writeCanvasEdit(path, source, result.document)
            return success({
              id: result.node.id,
              ...(result.node.type === 'list'
                ? { rowIds: (result.node.rows ?? []).map((row) => row.id) }
                : {})
            })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not add the canvas node.')
          }
        }
      },
      {
        definition: {
          name: 'canvas_update_node',
          description:
            'Update fields on an existing canvas node by id. Pass only changed fields in ' +
            '`patch`: text for text nodes; rows (with existing row ids) for list nodes; ' +
            'file / subpath / title for file nodes; label for group nodes; url for link nodes; plus ' +
            'geometry and color. Type and id cannot be changed (remove and add instead). ' +
            'Returns {id,rowIds?}; the edit is one undo step when the canvas is open.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Canvas path relative to the notes folder.' },
              id: { type: 'string', description: 'The node id to update.' },
              patch: {
                type: 'object',
                additionalProperties: true,
                description:
                  'Partial node fields: text, rows, file, subpath, title, label, url, x, y, width, height, color, background, backgroundStyle; extra JSON Canvas fields are preserved.'
              }
            },
            required: ['path', 'id', 'patch']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireCanvasPath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadCanvasSource(path)
            const result = updateCanvasNode(source.document, id, params.patch)
            await writeCanvasEdit(path, source, result.document)
            return success({
              id: result.node.id,
              ...(result.node.type === 'list'
                ? { rowIds: (result.node.rows ?? []).map((row) => row.id) }
                : {})
            })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not update the canvas node.'
            )
          }
        }
      },
      {
        definition: {
          name: 'canvas_remove_node',
          description:
            'Remove a canvas node by id together with every edge touching it. Returns ' +
            '{id,removedEdgeIds}. The edit is one undo step when the canvas is open.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Canvas path relative to the notes folder.' },
              id: { type: 'string', description: 'The node id to remove.' }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireCanvasPath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadCanvasSource(path)
            const result = removeCanvasNode(source.document, id)
            await writeCanvasEdit(path, source, result.document)
            return success({ id, removedEdgeIds: result.removedEdges })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not remove the canvas node.'
            )
          }
        }
      },
      {
        definition: {
          name: 'canvas_add_edge',
          description:
            'Add an edge between two existing canvas nodes. `fromRow` optionally anchors ' +
            'the edge to a list row; sides are top / right / bottom / left; `toEnd` is ' +
            'arrow (default) or none. Returns {id}. The edit is one undo step when the ' +
            'canvas is open.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Canvas path relative to the notes folder.' },
              id: { type: 'string', description: 'Optional edge id; generated when omitted.' },
              fromNode: { type: 'string', description: 'Source node id.' },
              toNode: { type: 'string', description: 'Target node id.' },
              fromSide: { type: 'string', enum: ['top', 'right', 'bottom', 'left'] },
              toSide: { type: 'string', enum: ['top', 'right', 'bottom', 'left'] },
              fromRow: { type: 'string', description: 'List row id on the source node.' },
              toEnd: { type: 'string', enum: ['arrow', 'none'] },
              label: { type: 'string' },
              color: { type: 'string' }
            },
            required: ['path', 'fromNode', 'toNode']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireCanvasPath(params.path)
            const source = await loadCanvasSource(path)
            const result = addCanvasEdge(source.document, params)
            await writeCanvasEdit(path, source, result.document)
            return success({ id: result.edge.id })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not add the canvas edge.')
          }
        }
      },
      {
        definition: {
          name: 'canvas_update_edge',
          description:
            'Update an existing edge by id. Pass only changed fields in `patch`: fromNode, ' +
            'toNode, fromSide, toSide, fromRow, toEnd, label or color. Use null or an empty ' +
            'string to clear an optional field. Returns {id}; the edit is one undo step when ' +
            'the canvas is open.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Canvas path relative to the notes folder.' },
              id: { type: 'string', description: 'The edge id to update.' },
              patch: {
                type: 'object',
                additionalProperties: true,
                description:
                  'Partial edge fields: fromNode, toNode, fromSide, toSide, fromRow, toEnd, label, color.'
              }
            },
            required: ['path', 'id', 'patch']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireCanvasPath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadCanvasSource(path)
            const result = updateCanvasEdge(source.document, id, params.patch)
            await writeCanvasEdit(path, source, result.document)
            return success({ id: result.edge.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not update the canvas edge.'
            )
          }
        }
      },
      {
        definition: {
          name: 'canvas_remove_edge',
          description:
            'Remove a canvas edge by id. Returns {id}. The edit is one undo step when the ' +
            'canvas is open.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Canvas path relative to the notes folder.' },
              id: { type: 'string', description: 'The edge id to remove.' }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireCanvasPath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadCanvasSource(path)
            const result = removeCanvasEdge(source.document, id)
            await writeCanvasEdit(path, source, result.document)
            return success({ id: result.edge.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not remove the canvas edge.'
            )
          }
        }
      },
      {
        definition: {
          name: 'replace',
          description:
            'Replace literal occurrences of `old` with `new` in a Markdown note. ' +
            '`maxReplacements` controls how many non-overlapping matches are replaced: ' +
            '0 replaces all, 1 replaces the first match (default), and a positive N ' +
            'replaces the first N matches. Use it after reading the note or its diff. ' +
            'The change is applied through the active editor when the note is open and ' +
            'is one undo step; otherwise an mtime-guarded disk write is used. Returns ' +
            '{"path","replacedCount"} in the standard {result,success,error_message} ' +
            'envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The note path relative to the notes folder.' },
              old: { type: 'string', description: 'The exact text to replace.' },
              new: { type: 'string', description: 'The replacement text.' },
              maxReplacements: {
                type: 'number',
                minimum: 0,
                description: '0 = replace all; 1 = first match (default); N = first N matches.'
              }
            },
            required: ['path', 'old', 'new']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireMarkdownPath(params.path)
            const oldText = typeof params.old === 'string' ? params.old : ''
            const newText = typeof params.new === 'string' ? params.new : ''
            if (!oldText) return failure('old is required.')
            if (typeof params.new !== 'string') return failure('new must be a string.')
            let maxReplacements = 1
            if (params.maxReplacements !== undefined) {
              if (
                typeof params.maxReplacements !== 'number' ||
                !Number.isInteger(params.maxReplacements) ||
                params.maxReplacements < 0
              ) {
                return failure('maxReplacements must be a non-negative integer.')
              }
              maxReplacements = params.maxReplacements
            }
            if (maxReplacements === 1 && context.findActive(path)) {
              const edited = await edit.apply(path, oldText, newText)
              if (!edited.ok) return failure(edited.error ?? 'The editor rejected the edit.')
              return success({ path, replacedCount: 1 })
            }
            const current = await currentContent(path)
            const replaced = replaceNotesMarkdownText(
              current,
              oldText,
              newText,
              maxReplacements
            )
            if (replaced.replacedCount === 0) {
              return failure('old text was not found in the note.')
            }
            await writeMarkdownContent(path, current, replaced.content)
            return success({ path, replacedCount: replaced.replacedCount })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not edit the note.')
          }
        }
      },
      {
        definition: {
          name: 'append',
          description:
            'Append text to the end of a Markdown note. A line break is inserted when ' +
            'the current content does not already end with one. The active note is ' +
            'updated through its editor as one undo step; a closed note uses an ' +
            'mtime-guarded disk write. Returns {"path","changed"} in the standard ' +
            '{result,success,error_message} envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The note path relative to the notes folder.' },
              text: { type: 'string', description: 'The non-empty text to append.' }
            },
            required: ['path', 'text']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireMarkdownPath(params.path)
            if (typeof params.text !== 'string' || !params.text) {
              return failure('text must be a non-empty string.')
            }
            const current = await currentContent(path)
            const next = appendNotesMarkdownText(current, params.text)
            await writeMarkdownContent(path, current, next)
            return success({ path, changed: next !== current })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not append to the note.')
          }
        }
      },
      {
        definition: {
          name: 'insert_section_end',
          description:
            'Insert text at the end of a Markdown section selected by heading, before ' +
            'the next heading of the same or a higher level (or at EOF). Nested ' +
            'sub-headings are included in the section. The inserted text is separated ' +
            'from surrounding content by one blank line. `level` (1–6) disambiguates ' +
            'duplicate heading text. Uses the active editor when the note is open, ' +
            'otherwise an mtime-guarded disk write. Returns {"path","changed"} in the ' +
            'standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The note path relative to the notes folder.' },
              heading: { type: 'string', description: 'Heading text without # markers.' },
              level: {
                type: 'number',
                description: 'Optional heading level 1–6 to disambiguate duplicate text.'
              },
              text: { type: 'string', description: 'The non-empty text to insert.' }
            },
            required: ['path', 'heading', 'text']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireMarkdownPath(params.path)
            const heading = typeof params.heading === 'string' ? params.heading.trim() : ''
            if (!heading) return failure('heading is required.')
            if (typeof params.text !== 'string' || !params.text) {
              return failure('text must be a non-empty string.')
            }
            let level: 1 | 2 | 3 | 4 | 5 | 6 | undefined
            if (params.level !== undefined) {
              if (
                typeof params.level !== 'number' ||
                !Number.isInteger(params.level) ||
                params.level < 1 ||
                params.level > 6
              ) {
                return failure('level must be an integer from 1 to 6.')
              }
              level = params.level as 1 | 2 | 3 | 4 | 5 | 6
            }
            const current = await currentContent(path)
            const lookup = findNotesMarkdownSection(current, heading, level)
            if (lookup.status === 'not-found') {
              return failure(`Heading not found: ${heading}`)
            }
            if (lookup.status === 'ambiguous') {
              const candidates = lookup.candidates
                .map((candidate) => `line ${candidate.line} (h${candidate.level})`)
                .join(', ')
              return failure(
                `Multiple headings match "${heading}"; pass level. Candidates: ${candidates}.`
              )
            }
            const next = insertNotesMarkdownInSection(
              current,
              lookup.section,
              params.text
            )
            if (next === current) {
              return failure('text is empty after normalizing blank lines.')
            }
            await writeMarkdownContent(path, current, next)
            return success({ path, changed: true })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not insert into the note.'
            )
          }
        }
      },
      {
        definition: {
          name: 'canvas_replace_node_text',
          description:
            'Replace the text of a Canvas text node, or replace a list node rows with ' +
            'one row per line of `text`. Existing list row ids are preserved by position ' +
            'where possible; edges anchored to removed rows are dropped. Text / list ' +
            'nodes only. Geometry and other fields stay unchanged. Returns ' +
            '{"id","type","changed","rowIds"?} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Canvas path relative to the notes folder.' },
              nodeId: { type: 'string', description: 'The target node id.' },
              text: { type: 'string', description: 'The replacement text (empty clears it).' }
            },
            required: ['path', 'nodeId', 'text']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireCanvasPath(params.path)
            const nodeId = nonEmptyString(params.nodeId, 'nodeId')
            if (typeof params.text !== 'string') return failure('text must be a string.')
            const source = await loadCanvasSource(path)
            const result = replaceCanvasNodeText(source.document, nodeId, params.text)
            const next = serializeCanvasDocument(result.document)
            await writeCanvasEdit(path, source, result.document)
            return success({
              id: result.node.id,
              type: result.node.type,
              changed: next !== source.content,
              ...(result.node.type === 'list'
                ? { rowIds: (result.node.rows ?? []).map((row) => row.id) }
                : {})
            })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not replace the canvas node text.'
            )
          }
        }
      },
      {
        definition: {
          name: 'canvas_append_node_text',
          description:
            'Append text to a Canvas text node, or append one new list row per line of ' +
            '`text` to a list node. Text / list nodes only. Geometry and existing rows ' +
            'stay unchanged. Returns {"id","type","changed","addedRowIds"?} in the ' +
            'standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Canvas path relative to the notes folder.' },
              nodeId: { type: 'string', description: 'The target node id.' },
              text: { type: 'string', description: 'The non-empty text to append.' }
            },
            required: ['path', 'nodeId', 'text']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireCanvasPath(params.path)
            const nodeId = nonEmptyString(params.nodeId, 'nodeId')
            if (typeof params.text !== 'string' || !params.text) {
              return failure('text must be a non-empty string.')
            }
            const source = await loadCanvasSource(path)
            const result = appendCanvasNodeText(source.document, nodeId, params.text)
            const next = serializeCanvasDocument(result.document)
            await writeCanvasEdit(path, source, result.document)
            return success({
              id: result.node.id,
              type: result.node.type,
              changed: next !== source.content,
              ...(result.addedRowIds ? { addedRowIds: result.addedRowIds } : {})
            })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not append to the canvas node text.'
            )
          }
        }
      },
      {
        definition: {
          name: 'timeline_add_milestone',
          description:
            'Add a milestone node to a .timeline file. `date` is YYYY-MM-DD; `title` ' +
            'is required; `description` is optional; `importance` is optional ' +
            '("important" or "secondary"). The edit goes through the active Timeline ' +
            'view when open, otherwise the file is written with an mtime guard. ' +
            'Returns {"id"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Timeline path relative to the notes folder.' },
              date: { type: 'string', description: 'Milestone date, YYYY-MM-DD.' },
              title: { type: 'string', description: 'Milestone title (required).' },
              description: { type: 'string', description: 'Optional milestone description.' },
              importance: {
                type: 'string',
                enum: ['important', 'secondary'],
                description: 'Optional emphasis level.'
              }
            },
            required: ['path', 'date', 'title']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireTimelinePath(params.path)
            const source = await loadTimelineSource(path)
            const result = addTimelineMilestone(source.document, {
              date: params.date as string,
              title: params.title as string,
              description: params.description as string | undefined,
              importance: params.importance as TimelineImportance | null | undefined
            })
            await writeTimelineEdit(path, source, result.document)
            return success({ id: result.node.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not add the milestone.'
            )
          }
        }
      },
      {
        definition: {
          name: 'timeline_add_region',
          description:
            'Add a date-range region to a .timeline file. `start` and `end` are ' +
            'YYYY-MM-DD and start must not be after end; `title` is required and ' +
            '`description` is optional. The edit goes through the active Timeline ' +
            'view when open, otherwise the file is written with an mtime guard. ' +
            'Returns {"id"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Timeline path relative to the notes folder.' },
              start: { type: 'string', description: 'Region start date, YYYY-MM-DD.' },
              end: { type: 'string', description: 'Region end date, YYYY-MM-DD.' },
              title: { type: 'string', description: 'Region title (required).' },
              description: { type: 'string', description: 'Optional region description.' }
            },
            required: ['path', 'start', 'end', 'title']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireTimelinePath(params.path)
            const source = await loadTimelineSource(path)
            const result = addTimelineRegion(source.document, {
              start: params.start as string,
              end: params.end as string,
              title: params.title as string,
              description: params.description as string | undefined
            })
            await writeTimelineEdit(path, source, result.document)
            return success({ id: result.region.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not add the region.'
            )
          }
        }
      },
      {
        definition: {
          name: 'timeline_add_timepin',
          description:
            'Add a time pin (a manual time / event marker such as "现在", "过年" ' +
            'or "元旦节") to a .timeline file. `date` is YYYY-MM-DD and `title` is ' +
            'required. The edit goes through the active Timeline view when open, ' +
            'otherwise the file is written with an mtime guard. Returns {"id"} in ' +
            'the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Timeline path relative to the notes folder.' },
              date: { type: 'string', description: 'Time pin date, YYYY-MM-DD.' },
              title: { type: 'string', description: 'Time pin title (required).' }
            },
            required: ['path', 'date', 'title']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireTimelinePath(params.path)
            const source = await loadTimelineSource(path)
            const result = addTimelineTimepin(source.document, {
              date: params.date as string,
              title: params.title as string
            })
            await writeTimelineEdit(path, source, result.document)
            return success({ id: result.pin.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not add the time pin.'
            )
          }
        }
      },
      {
        definition: {
          name: 'timeline_update_milestone',
          description:
            'Update an existing Timeline milestone by id. Pass the fields to overwrite: ' +
            '`date`, `title`, `description` or `importance` ("important", "secondary", or ' +
            '"none" to clear). Omitted fields stay unchanged. The edit goes through the ' +
            'active Timeline view when open, otherwise the file is written with an mtime ' +
            'guard. Returns {"id"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Timeline path relative to the notes folder.' },
              id: { type: 'string', description: 'The milestone id to update.' },
              date: { type: 'string', description: 'New milestone date, YYYY-MM-DD.' },
              title: { type: 'string', description: 'New non-empty milestone title.' },
              description: { type: 'string', description: 'New milestone description; empty clears it.' },
              importance: {
                type: 'string',
                enum: ['important', 'secondary', 'none'],
                description: 'New emphasis level; "none" clears it.'
              }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireTimelinePath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadTimelineSource(path)
            const result = updateTimelineMilestone(source.document, id, {
              ...(params.date !== undefined
                ? { date: params.date as string }
                : {}),
              ...(params.title !== undefined
                ? { title: params.title as string }
                : {}),
              ...(params.description !== undefined
                ? { description: params.description as string }
                : {}),
              ...(params.importance !== undefined
                ? {
                    importance: params.importance as
                      | TimelineImportance
                      | 'none'
                      | null
                  }
                : {})
            })
            await writeTimelineEdit(path, source, result.document)
            return success({ id: result.node.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not update the milestone.'
            )
          }
        }
      },
      {
        definition: {
          name: 'timeline_update_region',
          description:
            'Update an existing Timeline region by id. Pass the fields to overwrite: ' +
            '`start`, `end`, `title` or `description`. Omitted fields stay unchanged; the ' +
            'resulting start must not be after end. The edit goes through the active ' +
            'Timeline view when open, otherwise the file is written with an mtime guard. ' +
            'Returns {"id"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Timeline path relative to the notes folder.' },
              id: { type: 'string', description: 'The region id to update.' },
              start: { type: 'string', description: 'New region start date, YYYY-MM-DD.' },
              end: { type: 'string', description: 'New region end date, YYYY-MM-DD.' },
              title: { type: 'string', description: 'New non-empty region title.' },
              description: { type: 'string', description: 'New region description; empty clears it.' }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireTimelinePath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadTimelineSource(path)
            const result = updateTimelineRegion(source.document, id, {
              ...(params.start !== undefined
                ? { start: params.start as string }
                : {}),
              ...(params.end !== undefined ? { end: params.end as string } : {}),
              ...(params.title !== undefined
                ? { title: params.title as string }
                : {}),
              ...(params.description !== undefined
                ? { description: params.description as string }
                : {})
            })
            await writeTimelineEdit(path, source, result.document)
            return success({ id: result.region.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not update the region.'
            )
          }
        }
      },
      {
        definition: {
          name: 'timeline_update_timepin',
          description:
            'Update an existing Timeline time pin by id. Pass the fields to overwrite: ' +
            '`date` or `title`. Omitted fields stay unchanged. The edit goes through the ' +
            'active Timeline view when open, otherwise the file is written with an mtime ' +
            'guard. Returns {"id"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Timeline path relative to the notes folder.' },
              id: { type: 'string', description: 'The time pin id to update.' },
              date: { type: 'string', description: 'New time pin date, YYYY-MM-DD.' },
              title: { type: 'string', description: 'New non-empty time pin title.' }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireTimelinePath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadTimelineSource(path)
            const result = updateTimelineTimepin(source.document, id, {
              ...(params.date !== undefined
                ? { date: params.date as string }
                : {}),
              ...(params.title !== undefined
                ? { title: params.title as string }
                : {})
            })
            await writeTimelineEdit(path, source, result.document)
            return success({ id: result.pin.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not update the time pin.'
            )
          }
        }
      },
      {
        definition: {
          name: 'timeline_remove_milestone',
          description:
            'Remove a milestone from a .timeline file by id. The edit goes through the ' +
            'active Timeline view when open, otherwise the file is written with an mtime ' +
            'guard. Returns {"id"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Timeline path relative to the notes folder.' },
              id: { type: 'string', description: 'The milestone id to remove.' }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireTimelinePath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadTimelineSource(path)
            const result = removeTimelineMilestone(source.document, id)
            await writeTimelineEdit(path, source, result.document)
            return success({ id: result.node.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not remove the milestone.'
            )
          }
        }
      },
      {
        definition: {
          name: 'timeline_remove_region',
          description:
            'Remove a region from a .timeline file by id. The edit goes through the ' +
            'active Timeline view when open, otherwise the file is written with an mtime ' +
            'guard. Returns {"id"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Timeline path relative to the notes folder.' },
              id: { type: 'string', description: 'The region id to remove.' }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireTimelinePath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadTimelineSource(path)
            const result = removeTimelineRegion(source.document, id)
            await writeTimelineEdit(path, source, result.document)
            return success({ id: result.region.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not remove the region.'
            )
          }
        }
      },
      {
        definition: {
          name: 'timeline_remove_timepin',
          description:
            'Remove a time pin from a .timeline file by id. The edit goes through the ' +
            'active Timeline view when open, otherwise the file is written with an mtime ' +
            'guard. Returns {"id"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Timeline path relative to the notes folder.' },
              id: { type: 'string', description: 'The time pin id to remove.' }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireTimelinePath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const source = await loadTimelineSource(path)
            const result = removeTimelineTimepin(source.document, id)
            await writeTimelineEdit(path, source, result.document)
            return success({ id: result.pin.id })
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not remove the time pin.'
            )
          }
        }
      },
      {
        definition: {
          name: 'comment_add',
          description:
            'Add a plain-text annotation to a Markdown note. `quote` must appear verbatim ' +
            'in the note as visible text (without Markdown markers where possible) and ' +
            'selects the text the comment is attached to; `occurrence` ' +
            '(1-based) disambiguates repeated quotes. `body` is the comment text. ' +
            'Comments live in a hidden sidecar, not in the Markdown. Returns ' +
            '{"id","comment"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Markdown path relative to the notes folder.' },
              quote: { type: 'string', description: 'Selected text that must appear in the note.' },
              body: { type: 'string', description: 'Plain-text comment body.' },
              occurrence: {
                type: 'number',
                description: 'Optional 1-based occurrence of quote when it appears more than once.'
              }
            },
            required: ['path', 'quote', 'body']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireMarkdownPath(params.path)
            const quote = nonEmptyString(params.quote, 'quote')
            const body = nonEmptyString(params.body, 'body')
            let occurrence = 1
            if (params.occurrence !== undefined) {
              if (
                typeof params.occurrence !== 'number' ||
                !Number.isInteger(params.occurrence) ||
                params.occurrence < 1
              ) {
                return failure('occurrence must be a positive integer.')
              }
              occurrence = params.occurrence
            }
            const content = await currentContent(path)
            const context = findCommentQuote(content, quote, occurrence)
            const result = await notes.addComment(path, { quote, body, ...context })
            if (!result.comment) throw new Error('The comment could not be added.')
            return success({ id: result.comment.id, comment: result.comment })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not add the comment.')
          }
        }
      },
      {
        definition: {
          name: 'comment_update',
          description:
            'Edit a comment on a Markdown note by id. Provide `body` to change its plain ' +
            'text and/or `resolved` to mark it resolved or unresolved. Anchors cannot be ' +
            'changed with this tool. Returns {"id","comment"} in the standard envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Markdown path relative to the notes folder.' },
              id: { type: 'string', description: 'The comment id.' },
              body: { type: 'string', description: 'Replacement plain-text comment body.' },
              resolved: { type: 'boolean', description: 'Mark the comment resolved or unresolved.' }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireMarkdownPath(params.path)
            const id = nonEmptyString(params.id, 'id')
            const patch: Record<string, unknown> = {}
            if (params.body !== undefined) patch.body = params.body
            if (params.resolved !== undefined) patch.resolved = params.resolved
            const normalized = normalizeNotesCommentPatch(patch)
            const result = await notes.updateComment(path, id, normalized)
            if (!result.comment) throw new Error('Comment not found.')
            return success({ id: result.comment.id, comment: result.comment })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not update the comment.')
          }
        }
      },
      {
        definition: {
          name: 'comment_remove',
          description:
            'Remove a comment from a Markdown note by id. Returns {"id"} in the standard ' +
            'envelope. This does not edit the Markdown text.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The Markdown path relative to the notes folder.' },
              id: { type: 'string', description: 'The comment id.' }
            },
            required: ['path', 'id']
          },
          annotations: {
            destructiveHint: true,
            requiresApproval: true,
            idempotentHint: false
          }
        },
        handle: async (params) => {
          try {
            const path = requireMarkdownPath(params.path)
            const id = nonEmptyString(params.id, 'id')
            await notes.removeComment(path, id)
            return success({ id })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not remove the comment.')
          }
        }
      },
      {
        definition: {
          name: 'view_image',
          description:
            'Read an image referenced as `files/ref/<fileId>.<ext>` in a note or Canvas ' +
            'file node and return the image bytes as a tool attachment. Use this when the ' +
            "user asks about an image and `notes_read` returned a `files/ref/...` path. The selected model " +
            'must support image input; text-only models will receive a media placeholder. ' +
            'Returns the standard {result,success,error_message} envelope and attaches the ' +
            'image to this tool result.',
          inputSchema: {
            type: 'object',
            properties: {
              ref: {
                type: 'string',
                description: 'The files/ref path shown in the note, or a bare Files file id.'
              }
            },
            required: ['ref']
          },
          annotations: { readOnlyHint: true, idempotentHint: true }
        },
        handle: async (params) => {
          try {
            const value = typeof params.ref === 'string' ? params.ref.trim() : ''
            const id = parseFilesRefPath(value) ?? (isFilesId(value) ? value : null)
            if (!id) {
              return failure('ref must be a files/ref/<fileId> path or a Files file id.')
            }

            const blob = await files.readBlob(id)
            if (!VIEWABLE_IMAGE_MIME.has(blob.file.mime.toLowerCase())) {
              return failure(
                'The selected Files entry is not a supported raster image (PNG, JPEG, WebP or GIF).'
              )
            }
            if (blob.file.size > MAX_IMAGE_BYTES) {
              return failure('The image is larger than the 20 MB AI attachment limit.')
            }
            const data = await readFile(blob.path)
            const meta = {
              id: blob.file.id,
              name: blob.file.name,
              mimeType: blob.file.mime,
              size: blob.file.size
            }
            return {
              content: [{ type: 'text', text: resultText(meta) }],
              structuredContent: meta,
              attachments: [
                {
                  kind: 'bytes',
                  data: new Uint8Array(data),
                  name: blob.file.name,
                  mimeType: blob.file.mime,
                  origin: 'tool'
                }
              ]
            }
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not read the image.')
          }
        }
      }
    ]
  }
}
