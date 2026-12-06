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
  isNotesFilePath,
  normalizeNotesPath
} from '../../../../../shared/notes'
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
}

export interface NotesToolContextHost {
  listOpenNotes(): AiOpenNote[]
  findActive(path: string): { context: { draft: string } } | null
  /** PDF readers currently open; MCP / headless hosts may omit it. */
  listOpenPdfs?: () => AiOpenPdf[]
}

export interface NotesToolEditHost {
  apply(path: string, oldText: string, newText: string): Promise<AiNotesEditResult>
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

function requireMarkdownPath(input: unknown): string {
  const normalized = normalizeNotesPath(input)
  if (!normalized || !isNotesFilePath(normalized) || !isMarkdownPath(normalized)) {
    throw new Error('Expected a Markdown note path relative to the notes folder.')
  }
  return normalized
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
 * The four core Notes tools ported from Lucy:
 * `notes_open`, `notes_read`, `notes_diff`, `notes_replace`.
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

  const reader: DiffNoteReader = {
    read: async (path) => ({
      content: await currentContent(path),
      extension: path.toLowerCase().endsWith('.markdown') ? 'markdown' : 'md'
    }),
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
    description: 'Read and edit the current Notes workspace.',
    tools: [
      {
        definition: {
          name: 'open',
          description:
            'Get the Markdown notes and PDFs currently open in Ditto. Returns an object with ' +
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
            .filter((note) => isMarkdownPath(note.path))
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
            'Read a Markdown note by its path, relative to the notes folder. Returns ' +
            "{'content':string,'revisionId':string} wrapped in the standard " +
            "{result,success,error_message} envelope. Keep `revisionId` and pass it to " +
            "`notes_diff` to see what changed since this read. The active unsaved editor " +
            "draft is used when the note is open.",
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
            const path = requireMarkdownPath(params.path)
            const content = await currentContent(path)
            const store = await getDiffStore()
            const existing = store.queryLatestRevisionId(path, content)
            const revisionId = existing ?? (await store.checkpoint(path))
            return success({ content, revisionId })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not read the note.')
          }
        }
      },
      {
        definition: {
          name: 'diff',
          description:
            'Get the line-level changes between an old revision and the current note. ' +
            "Pass the `revisionId` returned by `notes_read` and the same `path`. Returns " +
            "{'changes':Hunk[],'from':string,'to':string}. Use `context` to include the " +
            'unchanged lines around each change (default off; `contextLength` is the total ' +
            'before + after budget, default 48, clamped to 32–128). Only Markdown notes are ' +
            'supported. A trailing-newline-only difference is not reported.',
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
            const path = requireMarkdownPath(params.path)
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
          name: 'replace',
          description:
            'Replace the first occurrence of `old` with `new` in a Markdown note. This is ' +
            'the editing tool: use it after reading the note or its diff. The replacement ' +
            'is applied through the active editor when the note is open, so it can be ' +
            'undone with Ctrl/Cmd+Z. For a closed note an mtime-guarded disk write is used. ' +
            'Returns the standard {result,success,error_message} envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              path: { type: 'string', description: 'The note path relative to the notes folder.' },
              old: { type: 'string', description: 'The exact text to replace.' },
              new: { type: 'string', description: 'The replacement text.' }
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

            const current = await currentContent(path)
            if (!current.includes(oldText)) {
              return failure('old text was not found in the note.')
            }

            if (context.findActive(path)) {
              const edited = await edit.apply(path, oldText, newText)
              if (!edited.ok) return failure(edited.error ?? 'The editor rejected the edit.')
              return success('')
            }

            const file = await notes.read(path)
            const updated = file.content.replace(oldText, newText)
            const written = await notes.write(path, updated, file.mtimeMs)
            if (written.status === 'conflict') {
              return failure('The note changed on disk; reload it before editing.')
            }
            if (written.status === 'missing') {
              return failure('The note no longer exists on disk.')
            }
            return success('')
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not edit the note.')
          }
        }
      },
      {
        definition: {
          name: 'view_image',
          description:
            'Read an image referenced as `files/ref/<fileId>.<ext>` in a note and return ' +
            'the image bytes as a tool attachment. Use this when the user asks about an ' +
            "image and `notes_read` returned a `files/ref/...` path. The selected model " +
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
