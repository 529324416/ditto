import { join } from 'node:path'
import type {
  DittoCliNoteAppendParams,
  DittoCliNoteCanvasAddParams,
  DittoCliNoteCanvasNodeResult,
  DittoCliNoteCanvasNodeTextParams,
  DittoCliNoteDiffParams,
  DittoCliNoteDiffResult,
  DittoCliNoteInsertParams,
  DittoCliNotePathParams,
  DittoCliNoteReadResult,
  DittoCliNoteReplaceParams,
  DittoCliNoteReplaceResult,
  DittoCliNoteSectionParams,
  DittoCliNoteSectionResult,
  DittoCliNoteSource,
  DittoCliNoteTimelineAddResult,
  DittoCliNoteTimelineMilestoneParams,
  DittoCliNoteTimelineMilestoneUpdateParams,
  DittoCliNoteTimelineRegionParams,
  DittoCliNoteTimelineRegionUpdateParams,
  DittoCliNoteTimelineRemoveParams,
  DittoCliNoteTimelineTimepinParams,
  DittoCliNoteTimelineTimepinUpdateParams,
  DittoCliNoteTextEditResult
} from '../../../shared/cli'
import {
  appendNotesMarkdownText,
  findNotesMarkdownSection,
  insertNotesMarkdownInSection,
  replaceNotesMarkdownText
} from '../../../shared/notes-markdown'
import {
  isNotesFilePath,
  normalizeNotesPath
} from '../../../shared/notes'
import {
  parseCanvasDocument,
  serializeCanvasDocument
} from '../../../shared/notes-canvas'
import {
  parseTimelineDocument,
  serializeTimelineDocument
} from '../../../shared/notes-timeline'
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
} from '../../../shared/notes-timeline-edit'
import {
  addCanvasTextNode,
  appendCanvasNodeText,
  replaceCanvasNodeText
} from '../../../shared/notes-canvas-text'
import {
  DEFAULT_CONTEXT_LENGTH,
  DiffRecordStore,
  MAX_CONTEXT_LENGTH,
  MIN_CONTEXT_LENGTH,
  type DiffNoteReader,
  type DiffReadOptions
} from '../ai/diff'
import { DittoCliError } from './errors'
import type { CliNotesBroker } from './notes-broker'

type NoteKind = 'markdown' | 'canvas' | 'timeline'
type NoteOrigin = 'active' | 'panel' | 'disk'

interface ResolvedNoteContent {
  content: string
  source: DittoCliNoteSource
  origin: NoteOrigin
}

export interface NotesCliNotesHost {
  read(path: string): Promise<{ content: string; mtimeMs: number }>
  write(
    path: string,
    content: string,
    expectedMtimeMs?: number
  ): Promise<{ status: 'saved' | 'conflict' | 'missing' }>
}

export interface NotesCliActiveEditResult {
  ok: boolean
  error?: string
}

export interface NotesCliServiceOptions {
  userDataPath: string
  getWorkspaceId: () => string | null
  notes: NotesCliNotesHost
  openDrafts: CliNotesBroker
  findActiveDraft: (path: string) => string | null
  applyActiveContent?: (
    path: string,
    oldText: string,
    newText: string
  ) => Promise<NotesCliActiveEditResult>
  applyActiveCanvas?: (
    path: string,
    oldText: string,
    newText: string
  ) => Promise<NotesCliActiveEditResult>
  applyActiveTimeline?: (
    path: string,
    oldText: string,
    newText: string
  ) => Promise<NotesCliActiveEditResult>
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function invalidParams(error: unknown): DittoCliError {
  return error instanceof DittoCliError
    ? error
    : new DittoCliError('INVALID_PARAMS', errorMessage(error))
}

function safeCacheSegment(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80)
  return cleaned || 'workspace'
}

function requireNotePath(input: unknown, kind: NoteKind): string {
  const normalized = normalizeNotesPath(input)
  if (!normalized || !isNotesFilePath(normalized)) {
    throw new DittoCliError(
      'INVALID_PARAMS',
      'Expected a note path relative to the notes folder.'
    )
  }
  const lower = normalized.toLowerCase()
  if (kind === 'canvas') {
    if (!lower.endsWith('.canvas')) {
      throw new DittoCliError('INVALID_PARAMS', 'Expected a .canvas path.')
    }
  } else if (kind === 'timeline') {
    if (!lower.endsWith('.timeline')) {
      throw new DittoCliError('INVALID_PARAMS', 'Expected a .timeline path.')
    }
  } else if (!lower.endsWith('.md') && !lower.endsWith('.markdown')) {
    throw new DittoCliError('INVALID_PARAMS', 'Expected a Markdown note path.')
  }
  return normalized
}

function requireHeading(input: unknown): string {
  if (typeof input !== 'string' || !input.trim()) {
    throw new DittoCliError('INVALID_PARAMS', 'heading must be a non-empty string.')
  }
  return input.trim()
}

function requireText(input: unknown, label: string, allowEmpty = false): string {
  if (typeof input !== 'string' || (!allowEmpty && !input)) {
    throw new DittoCliError(
      'INVALID_PARAMS',
      allowEmpty ? `${label} must be a string.` : `${label} must be a non-empty string.`
    )
  }
  return input
}

function optionalLevel(value: unknown): 1 | 2 | 3 | 4 | 5 | 6 | undefined {
  if (value === undefined) return undefined
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 6
  ) {
    throw new DittoCliError('INVALID_PARAMS', 'level must be an integer from 1 to 6.')
  }
  return value as 1 | 2 | 3 | 4 | 5 | 6
}

function requireRevisionId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new DittoCliError('INVALID_PARAMS', 'revisionId is required.')
  }
  return value.trim()
}

function contextOptions(params: DittoCliNoteDiffParams): DiffReadOptions | undefined {
  if (params.context !== true) return undefined
  let contextLength = DEFAULT_CONTEXT_LENGTH
  if (params.contextLength !== undefined) {
    if (typeof params.contextLength !== 'number' || !Number.isFinite(params.contextLength)) {
      throw new DittoCliError('INVALID_PARAMS', 'contextLength must be a number.')
    }
    contextLength = Math.min(
      MAX_CONTEXT_LENGTH,
      Math.max(MIN_CONTEXT_LENGTH, Math.round(params.contextLength))
    )
  }
  return { context: true, contextLength }
}

function sectionError(lookup: ReturnType<typeof findNotesMarkdownSection>, heading: string): void {
  if (lookup.status === 'not-found') {
    throw new DittoCliError('NOT_FOUND', `Heading not found: ${heading}`, 404)
  }
  if (lookup.status === 'ambiguous') {
    throw new DittoCliError(
      'INVALID_PARAMS',
      `Multiple headings match "${heading}"; pass level to disambiguate.`,
      400,
      {
        candidates: lookup.candidates.map((candidate) => ({
          line: candidate.line,
          level: candidate.level,
          text: candidate.text
        }))
      }
    )
  }
}

/**
 * Notes operations for the CLI.
 *
 * Content always prefers the active editor draft in any Ditto window, then an
 * open Notes panel document, then the file on disk. Edits use the active editor
 * when possible, otherwise the open-document renderer bridge, then an
 * mtime-guarded disk write. Diff revisions use the machine-local cache under a
 * stable `cli` session id.
 */
export class NotesCliService {
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly options: NotesCliServiceOptions) {}

  execute(command: string, params: Record<string, unknown>): Promise<unknown> {
    const workspaceId = this.options.getWorkspaceId()
    if (!workspaceId) {
      return Promise.reject(
        new DittoCliError('NO_WORKSPACE', 'No workspace is open in Ditto.', 409)
      )
    }
    const run = this.queue.then(() => this.run(command, params, workspaceId))
    this.queue = run.then(
      () => undefined,
      () => undefined
    )
    return run
  }

  dispose(): void {
    this.options.openDrafts.cancelAll('The Local Server stopped.')
  }

  private async run(
    command: string,
    params: Record<string, unknown>,
    workspaceId: string
  ): Promise<unknown> {
    if (!workspaceId || this.options.getWorkspaceId() !== workspaceId) {
      throw new DittoCliError(
        'WORKSPACE_CHANGED',
        'The open workspace changed before the Notes command could run.',
        409
      )
    }
    switch (command) {
      case 'note.md.read':
        return await this.readMarkdown(params as unknown as DittoCliNotePathParams, workspaceId)
      case 'note.canvas.read':
        return await this.readCanvas(params as unknown as DittoCliNotePathParams, workspaceId)
      case 'note.timeline.read':
        return await this.readTimeline(params as unknown as DittoCliNotePathParams, workspaceId)
      case 'note.md.diff':
        return await this.diff(
          params as unknown as DittoCliNoteDiffParams,
          'markdown',
          workspaceId
        )
      case 'note.canvas.diff':
        return await this.diff(
          params as unknown as DittoCliNoteDiffParams,
          'canvas',
          workspaceId
        )
      case 'note.timeline.diff':
        return await this.diff(
          params as unknown as DittoCliNoteDiffParams,
          'timeline',
          workspaceId
        )
      case 'note.md.section':
        return await this.readSection(
          params as unknown as DittoCliNoteSectionParams,
          workspaceId
        )
      case 'note.md.replace':
        return await this.replaceMarkdown(
          params as unknown as DittoCliNoteReplaceParams,
          workspaceId
        )
      case 'note.md.append':
        return await this.appendMarkdown(
          params as unknown as DittoCliNoteAppendParams,
          workspaceId
        )
      case 'note.md.insert':
        return await this.insertMarkdown(
          params as unknown as DittoCliNoteInsertParams,
          workspaceId
        )
      case 'note.canvas.addNode':
        return await this.addCanvasNode(
          params as unknown as DittoCliNoteCanvasAddParams,
          workspaceId
        )
      case 'note.canvas.replaceNodeText':
        return await this.replaceCanvasNodeText(
          params as unknown as DittoCliNoteCanvasNodeTextParams,
          workspaceId
        )
      case 'note.canvas.appendNodeText':
        return await this.appendCanvasNodeText(
          params as unknown as DittoCliNoteCanvasNodeTextParams,
          workspaceId
        )
      case 'note.timeline.addMilestone':
        return await this.addTimelineMilestone(
          params as unknown as DittoCliNoteTimelineMilestoneParams,
          workspaceId
        )
      case 'note.timeline.addRegion':
        return await this.addTimelineRegion(
          params as unknown as DittoCliNoteTimelineRegionParams,
          workspaceId
        )
      case 'note.timeline.addTimepin':
        return await this.addTimelineTimepin(
          params as unknown as DittoCliNoteTimelineTimepinParams,
          workspaceId
        )
      case 'note.timeline.updateMilestone':
        return await this.updateTimelineMilestone(
          params as unknown as DittoCliNoteTimelineMilestoneUpdateParams,
          workspaceId
        )
      case 'note.timeline.updateRegion':
        return await this.updateTimelineRegion(
          params as unknown as DittoCliNoteTimelineRegionUpdateParams,
          workspaceId
        )
      case 'note.timeline.updateTimepin':
        return await this.updateTimelineTimepin(
          params as unknown as DittoCliNoteTimelineTimepinUpdateParams,
          workspaceId
        )
      case 'note.timeline.removeMilestone':
        return await this.removeTimelineMilestone(
          params as unknown as DittoCliNoteTimelineRemoveParams,
          workspaceId
        )
      case 'note.timeline.removeRegion':
        return await this.removeTimelineRegion(
          params as unknown as DittoCliNoteTimelineRemoveParams,
          workspaceId
        )
      case 'note.timeline.removeTimepin':
        return await this.removeTimelineTimepin(
          params as unknown as DittoCliNoteTimelineRemoveParams,
          workspaceId
        )
      default:
        throw new DittoCliError('UNKNOWN_COMMAND', `Unknown Notes command: ${command}`, 404)
    }
  }

  private async currentContent(path: string): Promise<ResolvedNoteContent> {
    const activeDraft = this.options.findActiveDraft(path)
    if (typeof activeDraft === 'string') {
      return { content: activeDraft, source: 'open', origin: 'active' }
    }
    const snapshot = await this.options.openDrafts.readOpen(path)
    if (snapshot.open && typeof snapshot.content === 'string') {
      return { content: snapshot.content, source: 'open', origin: 'panel' }
    }
    try {
      const file = await this.options.notes.read(path)
      return { content: file.content, source: 'disk', origin: 'disk' }
    } catch (error) {
      throw new DittoCliError('NOT_FOUND', errorMessage(error), 404)
    }
  }

  private async applyActive(
    path: string,
    current: string,
    next: string,
    kind: NoteKind
  ): Promise<void> {
    const apply =
      kind === 'canvas'
        ? this.options.applyActiveCanvas
        : kind === 'timeline'
          ? this.options.applyActiveTimeline
          : this.options.applyActiveContent
    if (!apply) {
      throw new DittoCliError(
        'RENDERER_UNAVAILABLE',
        'The active note editor is not available for edits.',
        503
      )
    }
    const result = await apply(path, current, next)
    if (!result.ok) {
      throw new DittoCliError(
        'CONFLICT',
        result.error ?? 'The active editor rejected the edit.',
        409
      )
    }
  }

  private async writeDisk(path: string, current: string, next: string): Promise<void> {
    let file: { content: string; mtimeMs: number }
    try {
      file = await this.options.notes.read(path)
    } catch (error) {
      throw new DittoCliError('NOT_FOUND', errorMessage(error), 404)
    }
    if (file.content !== current) {
      throw new DittoCliError(
        'CONFLICT',
        'The note changed on disk while the command was running.',
        409
      )
    }
    const written = await this.options.notes.write(path, next, file.mtimeMs)
    if (written.status === 'conflict') {
      throw new DittoCliError('CONFLICT', 'The note changed on disk; reload it before editing.', 409)
    }
    if (written.status === 'missing') {
      throw new DittoCliError('NOT_FOUND', 'The note no longer exists on disk.', 404)
    }
  }

  private async applyContent(
    path: string,
    current: string,
    next: string,
    origin: NoteOrigin,
    kind: NoteKind
  ): Promise<void> {
    if (next === current) return
    if (origin === 'active') {
      await this.applyActive(path, current, next, kind)
      return
    }
    const snapshot = await this.options.openDrafts.applyOpen(path, current, next)
    if (snapshot.ok) return
    if (snapshot.reason === 'not-open') {
      const activeNow = this.options.findActiveDraft(path)
      if (typeof activeNow === 'string') {
        if (activeNow !== current) {
          throw new DittoCliError(
            'CONFLICT',
            'The note changed while the command was running; read it again before editing.',
            409
          )
        }
        await this.applyActive(path, current, next, kind)
        return
      }
      await this.writeDisk(path, current, next)
      return
    }
    if (snapshot.reason === 'missing') {
      throw new DittoCliError('NOT_FOUND', 'The note no longer exists in disk or in Ditto.', 404)
    }
    if (snapshot.reason === 'conflict' || snapshot.reason === 'changed') {
      throw new DittoCliError(
        'CONFLICT',
        'The open note changed while the command was running; read it again before editing.',
        409
      )
    }
    if (snapshot.reason === 'save-failed') {
      throw new DittoCliError('SAVE_FAILED', 'The open note could not be saved.', 500)
    }
    throw new DittoCliError('CONFLICT', 'The note could not be updated.', 409)
  }

  private async openDiffStore(workspaceId: string): Promise<DiffRecordStore> {
    const reader: DiffNoteReader = {
      read: async (path) => {
        const normalized = normalizeNotesPath(path)
        if (!normalized) throw new Error('Invalid notes path.')
        const { content } = await this.currentContent(normalized)
        const lower = normalized.toLowerCase()
        return {
          content,
          extension: lower.endsWith('.canvas')
            ? 'canvas'
            : lower.endsWith('.timeline')
              ? 'timeline'
              : lower.endsWith('.markdown')
                ? 'markdown'
                : 'md'
        }
      },
      exists: async (path) => {
        const normalized = normalizeNotesPath(path)
        if (!normalized) return false
        if (typeof this.options.findActiveDraft(normalized) === 'string') return true
        try {
          const snapshot = await this.options.openDrafts.readOpen(normalized)
          if (snapshot.open) return true
        } catch {
          // Fall through to the disk check.
        }
        try {
          await this.options.notes.read(normalized)
          return true
        } catch {
          return false
        }
      }
    }
    return DiffRecordStore.open({
      sessionId: 'cli',
      filePath: join(
        this.options.userDataPath,
        'ai',
        'cache',
        'diffs',
        safeCacheSegment(workspaceId),
        'cli.json'
      ),
      reader
    })
  }

  private async revisionFor(
    store: DiffRecordStore,
    path: string,
    content: string
  ): Promise<string> {
    const existing = store.queryLatestRevisionId(path, content)
    return existing ?? (await store.checkpoint(path))
  }

  private async revisionAfter(
    workspaceId: string,
    path: string,
    content: string
  ): Promise<string> {
    const store = await this.openDiffStore(workspaceId)
    return await this.revisionFor(store, path, content)
  }

  private async readMarkdown(
    params: DittoCliNotePathParams,
    workspaceId: string
  ): Promise<DittoCliNoteReadResult> {
    const path = requireNotePath(params.path, 'markdown')
    const { content, source } = await this.currentContent(path)
    const store = await this.openDiffStore(workspaceId)
    const revisionId = await this.revisionFor(store, path, content)
    return { path, kind: 'markdown', content, revisionId, source }
  }

  private async readCanvas(
    params: DittoCliNotePathParams,
    workspaceId: string
  ): Promise<DittoCliNoteReadResult> {
    const path = requireNotePath(params.path, 'canvas')
    const { content, source } = await this.currentContent(path)
    const parsed = parseCanvasDocument(content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    const store = await this.openDiffStore(workspaceId)
    const revisionId = await this.revisionFor(store, path, content)
    return {
      path,
      kind: 'canvas',
      content: parsed.document,
      revisionId,
      source
    }
  }

  private async readTimeline(
    params: DittoCliNotePathParams,
    workspaceId: string
  ): Promise<DittoCliNoteReadResult> {
    const path = requireNotePath(params.path, 'timeline')
    const { content, source } = await this.currentContent(path)
    const parsed = parseTimelineDocument(content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    const store = await this.openDiffStore(workspaceId)
    const revisionId = await this.revisionFor(store, path, content)
    return {
      path,
      kind: 'timeline',
      content: parsed.document,
      revisionId,
      source
    }
  }

  private async diff(
    params: DittoCliNoteDiffParams,
    kind: NoteKind,
    workspaceId: string
  ): Promise<DittoCliNoteDiffResult> {
    const path = requireNotePath(params.path, kind)
    const revisionId = requireRevisionId(params.revisionId)
    const store = await this.openDiffStore(workspaceId)
    try {
      const result = await store.getChanges(path, revisionId, contextOptions(params))
      return {
        path,
        changes: result.changes,
        ...(result.structural ? { structural: result.structural } : {}),
        from: result.from,
        to: result.to
      }
    } catch (error) {
      const message = errorMessage(error)
      if (/does not exist/i.test(message)) {
        throw new DittoCliError('NOT_FOUND', message, 404)
      }
      throw new DittoCliError('INVALID_PARAMS', message)
    }
  }

  private async readSection(
    params: DittoCliNoteSectionParams,
    workspaceId: string
  ): Promise<DittoCliNoteSectionResult> {
    const path = requireNotePath(params.path, 'markdown')
    const headingText = requireHeading(params.heading)
    const level = optionalLevel(params.level)
    const { content, source } = await this.currentContent(path)
    const lookup = findNotesMarkdownSection(content, headingText, level)
    sectionError(lookup, headingText)
    if (lookup.status !== 'found') {
      throw new DittoCliError('INVALID_PARAMS', 'Could not resolve the Markdown section.')
    }
    const { section } = lookup
    const store = await this.openDiffStore(workspaceId)
    const revisionId = await this.revisionFor(store, path, content)
    return {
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
      source
    }
  }

  private async replaceMarkdown(
    params: DittoCliNoteReplaceParams,
    workspaceId: string
  ): Promise<DittoCliNoteReplaceResult> {
    const path = requireNotePath(params.path, 'markdown')
    if (typeof params.old !== 'string' || !params.old) {
      throw new DittoCliError('INVALID_PARAMS', 'old must be a non-empty string.')
    }
    if (typeof params.new !== 'string') {
      throw new DittoCliError('INVALID_PARAMS', 'new must be a string.')
    }
    let maxReplacements = 1
    if (params.maxReplacements !== undefined) {
      if (
        typeof params.maxReplacements !== 'number' ||
        !Number.isInteger(params.maxReplacements) ||
        params.maxReplacements < 0
      ) {
        throw new DittoCliError(
          'INVALID_PARAMS',
          'maxReplacements must be a non-negative integer.'
        )
      }
      maxReplacements = params.maxReplacements
    }
    const current = await this.currentContent(path)
    const replaced = replaceNotesMarkdownText(
      current.content,
      params.old,
      params.new,
      maxReplacements
    )
    if (replaced.replacedCount === 0) {
      throw new DittoCliError('NOT_FOUND', 'old text was not found in the note.', 404)
    }
    const changed = replaced.content !== current.content
    await this.applyContent(
      path,
      current.content,
      replaced.content,
      current.origin,
      'markdown'
    )
    const revisionId = await this.revisionAfter(workspaceId, path, replaced.content)
    return {
      path,
      changed,
      replacedCount: replaced.replacedCount,
      revisionId
    }
  }

  private async appendMarkdown(
    params: DittoCliNoteAppendParams,
    workspaceId: string
  ): Promise<DittoCliNoteTextEditResult> {
    const path = requireNotePath(params.path, 'markdown')
    const text = requireText(params.text, 'text')
    const current = await this.currentContent(path)
    const next = appendNotesMarkdownText(current.content, text)
    await this.applyContent(path, current.content, next, current.origin, 'markdown')
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, changed: next !== current.content, revisionId }
  }

  private async insertMarkdown(
    params: DittoCliNoteInsertParams,
    workspaceId: string
  ): Promise<DittoCliNoteTextEditResult> {
    const path = requireNotePath(params.path, 'markdown')
    const headingText = requireHeading(params.heading)
    const text = requireText(params.text, 'text')
    const level = optionalLevel(params.level)
    const current = await this.currentContent(path)
    const lookup = findNotesMarkdownSection(current.content, headingText, level)
    sectionError(lookup, headingText)
    if (lookup.status !== 'found') {
      throw new DittoCliError('INVALID_PARAMS', 'Could not resolve the Markdown section.')
    }
    const next = insertNotesMarkdownInSection(current.content, lookup.section, text)
    if (next === current.content) {
      throw new DittoCliError('INVALID_PARAMS', 'text contains only blank lines.')
    }
    await this.applyContent(path, current.content, next, current.origin, 'markdown')
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, changed: true, revisionId }
  }

  private async addCanvasNode(
    params: DittoCliNoteCanvasAddParams,
    workspaceId: string
  ): Promise<DittoCliNoteCanvasNodeResult> {
    const path = requireNotePath(params.path, 'canvas')
    const text = requireText(params.text, 'text', true)
    if (
      params.type !== undefined &&
      params.type !== 'text' &&
      params.type !== 'list'
    ) {
      throw new DittoCliError('INVALID_PARAMS', 'type must be text or list.')
    }
    if (params.id !== undefined && typeof params.id !== 'string') {
      throw new DittoCliError('INVALID_PARAMS', 'id must be a string.')
    }
    if (params.color !== undefined && typeof params.color !== 'string') {
      throw new DittoCliError('INVALID_PARAMS', 'color must be a string.')
    }
    for (const field of ['x', 'y', 'width', 'height'] as const) {
      if (params[field] !== undefined && (typeof params[field] !== 'number' || !Number.isFinite(params[field]))) {
        throw new DittoCliError('INVALID_PARAMS', `${field} must be a finite number.`)
      }
    }
    const current = await this.currentContent(path)
    const parsed = parseCanvasDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = addCanvasTextNode(parsed.document, {
        type: params.type,
        text,
        id: params.id,
        x: params.x,
        y: params.y,
        width: params.width,
        height: params.height,
        color: params.color
      })
    } catch (error) {
      throw invalidParams(error)
    }
    const before = serializeCanvasDocument(parsed.document)
    const after = serializeCanvasDocument(result.document)
    const changed = before !== after
    if (changed) {
      await this.applyContent(path, current.content, after, current.origin, 'canvas')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, after)
    return {
      path,
      nodeId: result.node.id,
      nodeType: result.node.type,
      changed,
      ...(result.node.type === 'list'
        ? { rowIds: (result.node.rows ?? []).map((row) => row.id) }
        : {}),
      revisionId
    }
  }

  private async replaceCanvasNodeText(
    params: DittoCliNoteCanvasNodeTextParams,
    workspaceId: string
  ): Promise<DittoCliNoteCanvasNodeResult> {
    const path = requireNotePath(params.path, 'canvas')
    if (typeof params.nodeId !== 'string' || !params.nodeId.trim()) {
      throw new DittoCliError('INVALID_PARAMS', 'nodeId must be a non-empty string.')
    }
    const text = requireText(params.text, 'text', true)
    const current = await this.currentContent(path)
    const parsed = parseCanvasDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = replaceCanvasNodeText(parsed.document, params.nodeId.trim(), text)
    } catch (error) {
      throw invalidParams(error)
    }
    const before = serializeCanvasDocument(parsed.document)
    const after = serializeCanvasDocument(result.document)
    const changed = before !== after
    if (changed) {
      await this.applyContent(path, current.content, after, current.origin, 'canvas')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, after)
    return {
      path,
      nodeId: result.node.id,
      nodeType: result.node.type,
      changed,
      ...(result.node.type === 'list'
        ? { rowIds: (result.node.rows ?? []).map((row) => row.id) }
        : {}),
      revisionId
    }
  }

  private async appendCanvasNodeText(
    params: DittoCliNoteCanvasNodeTextParams,
    workspaceId: string
  ): Promise<DittoCliNoteCanvasNodeResult> {
    const path = requireNotePath(params.path, 'canvas')
    if (typeof params.nodeId !== 'string' || !params.nodeId.trim()) {
      throw new DittoCliError('INVALID_PARAMS', 'nodeId must be a non-empty string.')
    }
    const text = requireText(params.text, 'text')
    const current = await this.currentContent(path)
    const parsed = parseCanvasDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = appendCanvasNodeText(parsed.document, params.nodeId.trim(), text)
    } catch (error) {
      throw invalidParams(error)
    }
    const before = serializeCanvasDocument(parsed.document)
    const after = serializeCanvasDocument(result.document)
    const changed = before !== after
    if (changed) {
      await this.applyContent(path, current.content, after, current.origin, 'canvas')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, after)
    return {
      path,
      nodeId: result.node.id,
      nodeType: result.node.type,
      changed,
      ...(result.addedRowIds ? { rowIds: result.addedRowIds } : {}),
      revisionId
    }
  }

  private async addTimelineMilestone(
    params: DittoCliNoteTimelineMilestoneParams,
    workspaceId: string
  ): Promise<DittoCliNoteTimelineAddResult> {
    const path = requireNotePath(params.path, 'timeline')
    const current = await this.currentContent(path)
    const parsed = parseTimelineDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = addTimelineMilestone(parsed.document, {
        date: params.date,
        title: params.title,
        description: params.description,
        importance: params.importance
      })
    } catch (error) {
      throw invalidParams(error)
    }
    const next = serializeTimelineDocument(result.document)
    if (next !== current.content) {
      await this.applyContent(path, current.content, next, current.origin, 'timeline')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, id: result.node.id, revisionId }
  }

  private async addTimelineRegion(
    params: DittoCliNoteTimelineRegionParams,
    workspaceId: string
  ): Promise<DittoCliNoteTimelineAddResult> {
    const path = requireNotePath(params.path, 'timeline')
    const current = await this.currentContent(path)
    const parsed = parseTimelineDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = addTimelineRegion(parsed.document, {
        start: params.start,
        end: params.end,
        title: params.title,
        description: params.description
      })
    } catch (error) {
      throw invalidParams(error)
    }
    const next = serializeTimelineDocument(result.document)
    if (next !== current.content) {
      await this.applyContent(path, current.content, next, current.origin, 'timeline')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, id: result.region.id, revisionId }
  }

  private async addTimelineTimepin(
    params: DittoCliNoteTimelineTimepinParams,
    workspaceId: string
  ): Promise<DittoCliNoteTimelineAddResult> {
    const path = requireNotePath(params.path, 'timeline')
    const current = await this.currentContent(path)
    const parsed = parseTimelineDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = addTimelineTimepin(parsed.document, {
        date: params.date,
        title: params.title
      })
    } catch (error) {
      throw invalidParams(error)
    }
    const next = serializeTimelineDocument(result.document)
    if (next !== current.content) {
      await this.applyContent(path, current.content, next, current.origin, 'timeline')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, id: result.pin.id, revisionId }
  }

  private async updateTimelineMilestone(
    params: DittoCliNoteTimelineMilestoneUpdateParams,
    workspaceId: string
  ): Promise<DittoCliNoteTimelineAddResult> {
    const path = requireNotePath(params.path, 'timeline')
    const current = await this.currentContent(path)
    const parsed = parseTimelineDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = updateTimelineMilestone(parsed.document, params.id, {
        ...(params.date !== undefined ? { date: params.date } : {}),
        ...(params.title !== undefined ? { title: params.title } : {}),
        ...(params.description !== undefined
          ? { description: params.description }
          : {}),
        ...(params.importance !== undefined
          ? { importance: params.importance }
          : {})
      })
    } catch (error) {
      throw invalidParams(error)
    }
    const next = serializeTimelineDocument(result.document)
    if (next !== current.content) {
      await this.applyContent(path, current.content, next, current.origin, 'timeline')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, id: result.node.id, revisionId }
  }

  private async updateTimelineRegion(
    params: DittoCliNoteTimelineRegionUpdateParams,
    workspaceId: string
  ): Promise<DittoCliNoteTimelineAddResult> {
    const path = requireNotePath(params.path, 'timeline')
    const current = await this.currentContent(path)
    const parsed = parseTimelineDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = updateTimelineRegion(parsed.document, params.id, {
        ...(params.start !== undefined ? { start: params.start } : {}),
        ...(params.end !== undefined ? { end: params.end } : {}),
        ...(params.title !== undefined ? { title: params.title } : {}),
        ...(params.description !== undefined
          ? { description: params.description }
          : {})
      })
    } catch (error) {
      throw invalidParams(error)
    }
    const next = serializeTimelineDocument(result.document)
    if (next !== current.content) {
      await this.applyContent(path, current.content, next, current.origin, 'timeline')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, id: result.region.id, revisionId }
  }

  private async updateTimelineTimepin(
    params: DittoCliNoteTimelineTimepinUpdateParams,
    workspaceId: string
  ): Promise<DittoCliNoteTimelineAddResult> {
    const path = requireNotePath(params.path, 'timeline')
    const current = await this.currentContent(path)
    const parsed = parseTimelineDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = updateTimelineTimepin(parsed.document, params.id, {
        ...(params.date !== undefined ? { date: params.date } : {}),
        ...(params.title !== undefined ? { title: params.title } : {})
      })
    } catch (error) {
      throw invalidParams(error)
    }
    const next = serializeTimelineDocument(result.document)
    if (next !== current.content) {
      await this.applyContent(path, current.content, next, current.origin, 'timeline')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, id: result.pin.id, revisionId }
  }

  private async removeTimelineMilestone(
    params: DittoCliNoteTimelineRemoveParams,
    workspaceId: string
  ): Promise<DittoCliNoteTimelineAddResult> {
    const path = requireNotePath(params.path, 'timeline')
    const current = await this.currentContent(path)
    const parsed = parseTimelineDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = removeTimelineMilestone(parsed.document, params.id)
    } catch (error) {
      throw invalidParams(error)
    }
    const next = serializeTimelineDocument(result.document)
    if (next !== current.content) {
      await this.applyContent(path, current.content, next, current.origin, 'timeline')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, id: result.node.id, revisionId }
  }

  private async removeTimelineRegion(
    params: DittoCliNoteTimelineRemoveParams,
    workspaceId: string
  ): Promise<DittoCliNoteTimelineAddResult> {
    const path = requireNotePath(params.path, 'timeline')
    const current = await this.currentContent(path)
    const parsed = parseTimelineDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = removeTimelineRegion(parsed.document, params.id)
    } catch (error) {
      throw invalidParams(error)
    }
    const next = serializeTimelineDocument(result.document)
    if (next !== current.content) {
      await this.applyContent(path, current.content, next, current.origin, 'timeline')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, id: result.region.id, revisionId }
  }

  private async removeTimelineTimepin(
    params: DittoCliNoteTimelineRemoveParams,
    workspaceId: string
  ): Promise<DittoCliNoteTimelineAddResult> {
    const path = requireNotePath(params.path, 'timeline')
    const current = await this.currentContent(path)
    const parsed = parseTimelineDocument(current.content)
    if (parsed.error) {
      throw new DittoCliError('INVALID_PARAMS', parsed.error)
    }
    let result
    try {
      result = removeTimelineTimepin(parsed.document, params.id)
    } catch (error) {
      throw invalidParams(error)
    }
    const next = serializeTimelineDocument(result.document)
    if (next !== current.content) {
      await this.applyContent(path, current.content, next, current.origin, 'timeline')
    }
    const revisionId = await this.revisionAfter(workspaceId, path, next)
    return { path, id: result.pin.id, revisionId }
  }
}
