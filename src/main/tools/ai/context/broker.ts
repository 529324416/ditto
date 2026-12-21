import type { WebContents } from 'electron'
import {
  AI_CONTEXT_MAX_DRAFT_BYTES,
  AI_CONTEXT_MAX_OPEN_NOTES,
  AI_CONTEXT_MAX_OPEN_PDFS,
  AI_CONTEXT_MAX_PDF_SELECTION_CHARS,
  type AiActiveNoteContext,
  type AiContextUpdate,
  type AiOpenNote,
  type AiOpenPdf,
  type AiPdfSelection
} from '../../../../shared/ai-context'
import { isFilesId } from '../../../../shared/files'
import {
  isNotesFilePath,
  isNotesTimelinePath,
  normalizeNotesPath
} from '../../../../shared/notes'

interface ContextEntry {
  webContents: WebContents
  workspaceId: string
  active: AiActiveNoteContext | null
  openNotes: AiOpenNote[]
  pdfs: AiOpenPdf[]
  updatedAt: number
}

export interface AiActiveContextTarget {
  webContents: WebContents
  context: AiActiveNoteContext
}

function cleanDraft(value: unknown): string {
  if (typeof value !== 'string') return ''
  if (value.length > AI_CONTEXT_MAX_DRAFT_BYTES) {
    return value.slice(0, AI_CONTEXT_MAX_DRAFT_BYTES)
  }
  return value
}

function cleanOpenNotes(value: unknown): AiOpenNote[] {
  if (!Array.isArray(value)) return []
  const notes: AiOpenNote[] = []
  const seen = new Set<string>()
  for (const entry of value) {
    if (notes.length >= AI_CONTEXT_MAX_OPEN_NOTES) break
    if (!entry || typeof entry !== 'object') continue
    const raw = entry as Record<string, unknown>
    const path = normalizeNotesPath(raw.path)
    if (!path || !isNotesFilePath(path) || isNotesTimelinePath(path) || seen.has(path)) continue
    seen.add(path)
    notes.push({
      path,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 200) : path
    })
  }
  return notes
}

function cleanActive(value: unknown): AiActiveNoteContext | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const path = normalizeNotesPath(raw.path)
  if (!path || !isNotesFilePath(path) || isNotesTimelinePath(path)) return null
  const mode =
    raw.mode === 'source' || raw.mode === 'canvas' || raw.mode === 'wysiwyg'
      ? raw.mode
      : 'wysiwyg'
  return {
    path,
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 200)
        : path,
    mode,
    dirty: raw.dirty === true,
    draft: cleanDraft(raw.draft)
  }
}

function clampPage(value: unknown, pageCount: number): number {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 1
  return Math.min(Math.max(1, numeric), pageCount)
}

function cleanPdfSelection(value: unknown, pageCount: number): AiPdfSelection | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const text = typeof raw.text === 'string' ? raw.text.trim() : ''
  if (!text) return null
  const page = clampPage(raw.page, pageCount)
  const pageEnd = clampPage(raw.pageEnd, pageCount)
  return {
    text: text.slice(0, AI_CONTEXT_MAX_PDF_SELECTION_CHARS),
    page: Math.min(page, pageEnd),
    pageEnd: Math.max(page, pageEnd)
  }
}

/** PDF panels published by the reader; a fileId appears once, newest state wins. */
function cleanPdfs(value: unknown): AiOpenPdf[] {
  if (!Array.isArray(value)) return []
  const pdfs: AiOpenPdf[] = []
  const seen = new Set<string>()
  for (const entry of value) {
    if (pdfs.length >= AI_CONTEXT_MAX_OPEN_PDFS) break
    if (!entry || typeof entry !== 'object') continue
    const raw = entry as Record<string, unknown>
    const fileId = typeof raw.fileId === 'string' ? raw.fileId.trim() : ''
    if (!isFilesId(fileId) || seen.has(fileId)) continue
    const pageCount = Math.floor(Number(raw.pageCount))
    if (!Number.isFinite(pageCount) || pageCount < 1) continue
    seen.add(fileId)
    pdfs.push({
      fileId,
      title:
        typeof raw.title === 'string' && raw.title.trim()
          ? raw.title.trim().slice(0, 200)
          : fileId,
      page: clampPage(raw.page, pageCount),
      pageCount,
      updatedAt: Number.isFinite(Number(raw.updatedAt))
        ? Math.floor(Number(raw.updatedAt))
        : Date.now(),
      focused: raw.focused === true,
      selection: cleanPdfSelection(raw.selection, pageCount)
    })
  }
  return pdfs
}

/**
 * Latest Notes editor context per window.
 *
 * The renderer publishes the active note + its draft; AI tools use this instead
 * of reading a possibly stale file. Contexts are workspace-scoped and cleared on
 * a workspace switch.
 */
export class AiContextBroker {
  private readonly entries = new Map<number, ContextEntry>()
  private readonly getWorkspaceId: () => string | null

  constructor(getWorkspaceId: () => string | null) {
    this.getWorkspaceId = getWorkspaceId
  }

  update(webContents: WebContents, input: unknown): void {
    if (!input || typeof input !== 'object') return
    const raw = input as Record<string, unknown>
    const workspaceId =
      typeof raw.workspaceId === 'string' ? raw.workspaceId.trim().slice(0, 100) : ''
    if (!workspaceId) return
    if (webContents.isDestroyed()) return

    const active = cleanActive(raw.active)
    const openNotes = cleanOpenNotes(raw.openNotes)
    if (active && !openNotes.some((note) => note.path === active.path)) {
      openNotes.unshift({ path: active.path, name: active.name })
    }

    this.entries.set(webContents.id, {
      webContents,
      workspaceId,
      active,
      openNotes,
      pdfs: cleanPdfs(raw.pdfs),
      updatedAt: Date.now()
    })
  }

  clearWindow(id: number): void {
    this.entries.delete(id)
  }

  clearAll(): void {
    this.entries.clear()
  }

  listOpenNotes(): AiOpenNote[] {
    const workspaceId = this.getWorkspaceId()
    const seen = new Set<string>()
    const notes: AiOpenNote[] = []
    for (const entry of this.entries.values()) {
      if (entry.webContents.isDestroyed()) continue
      if (workspaceId && entry.workspaceId !== workspaceId) continue
      for (const note of entry.openNotes) {
        if (seen.has(note.path)) continue
        seen.add(note.path)
        notes.push({ ...note })
      }
    }
    return notes.slice(0, AI_CONTEXT_MAX_OPEN_NOTES)
  }

  findActive(path: string): AiActiveContextTarget | null {
    const normalized = normalizeNotesPath(path)
    if (!normalized) return null
    const workspaceId = this.getWorkspaceId()
    let latest: ContextEntry | null = null
    for (const entry of this.entries.values()) {
      if (workspaceId && entry.workspaceId !== workspaceId) continue
      if (!entry.active || entry.active.path !== normalized) continue
      if (entry.webContents.isDestroyed()) continue
      if (!latest || entry.updatedAt > latest.updatedAt) latest = entry
    }
    return latest?.active
      ? { webContents: latest.webContents, context: { ...latest.active } }
      : null
  }

  findLatestActive(): AiActiveContextTarget | null {
    const workspaceId = this.getWorkspaceId()
    let latest: ContextEntry | null = null
    for (const entry of this.entries.values()) {
      if (entry.webContents.isDestroyed()) continue
      if (workspaceId && entry.workspaceId !== workspaceId) continue
      if (!entry.active) continue
      if (!latest || entry.updatedAt > latest.updatedAt) latest = entry
    }
    return latest?.active
      ? { webContents: latest.webContents, context: { ...latest.active } }
      : null
  }

  /** Every PDF the reader has open, focused first and newest first. */
  listOpenPdfs(): AiOpenPdf[] {
    const workspaceId = this.getWorkspaceId()
    const byFileId = new Map<string, AiOpenPdf>()
    for (const entry of this.entries.values()) {
      if (entry.webContents.isDestroyed()) continue
      if (workspaceId && entry.workspaceId !== workspaceId) continue
      for (const pdf of entry.pdfs) {
        const current = byFileId.get(pdf.fileId)
        if (
          !current ||
          pdf.updatedAt > current.updatedAt ||
          (pdf.focused && !current.focused)
        ) {
          byFileId.set(pdf.fileId, { ...pdf })
        }
      }
    }
    return [...byFileId.values()]
      .sort(
        (a, b) =>
          Number(b.focused) - Number(a.focused) ||
          b.updatedAt - a.updatedAt ||
          a.title.localeCompare(b.title)
      )
      .slice(0, AI_CONTEXT_MAX_OPEN_PDFS)
  }

  /**
   * The window that can answer a PDF request. The window that reported the
   * document wins; otherwise the most recent context window is used, because its
   * renderer can open any Files blob on demand.
   */
  pdfWindow(fileId?: string | null): WebContents | null {
    const workspaceId = this.getWorkspaceId()
    let matched: { webContents: WebContents; at: number } | null = null
    let fallback: { webContents: WebContents; at: number } | null = null
    for (const entry of this.entries.values()) {
      if (entry.webContents.isDestroyed()) continue
      if (workspaceId && entry.workspaceId !== workspaceId) continue
      const pdf = fileId ? entry.pdfs.find((item) => item.fileId === fileId) : undefined
      if (pdf && (!matched || pdf.updatedAt > matched.at)) {
        matched = { webContents: entry.webContents, at: pdf.updatedAt }
      }
      if (!fallback || entry.updatedAt > fallback.at) {
        fallback = { webContents: entry.webContents, at: entry.updatedAt }
      }
    }
    return (matched ?? fallback)?.webContents ?? null
  }

  patchDraft(webContentsId: number, path: string, content: string): void {
    const entry = this.entries.get(webContentsId)
    if (!entry?.active || entry.active.path !== path) return
    entry.active = { ...entry.active, dirty: true, draft: cleanDraft(content) }
    entry.updatedAt = Date.now()
  }
}
