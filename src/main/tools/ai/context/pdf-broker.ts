import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import {
  AI_PDF_MAX_IMAGE_BYTES,
  AI_PDF_MAX_PAGE_CHARS,
  AI_PDF_MAX_PAGES_PER_READ,
  AI_PDF_MAX_TOTAL_CHARS,
  type AiPdfImageResult,
  type AiOpenPdf,
  type AiPdfPageText,
  type AiPdfReadResult,
  type AiPdfRequest
} from '../../../../shared/ai-context'
import { IPC_CHANNELS } from '../../../../shared/ipc'
import type { AiContextBroker } from './broker'

const PDF_TIMEOUT_MS = 20_000

type Pending =
  | {
      kind: 'read'
      requestId: string
      webContentsId: number
      resolve: (result: AiPdfReadResult) => void
      timer: ReturnType<typeof setTimeout>
    }
  | {
      kind: 'image'
      requestId: string
      webContentsId: number
      resolve: (result: AiPdfImageResult) => void
      timer: ReturnType<typeof setTimeout>
    }

function cleanPages(value: unknown): {
  pages: AiPdfPageText[]
  total: number
  truncated: boolean
} {
  if (!Array.isArray(value)) return { pages: [], total: 0, truncated: false }
  const pages: AiPdfPageText[] = []
  let total = 0
  let truncated = false
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const raw = entry as Record<string, unknown>
    const page = Math.floor(Number(raw.page))
    if (!Number.isFinite(page) || page < 1) continue
    let text = typeof raw.text === 'string' ? raw.text : ''
    if (text.length > AI_PDF_MAX_PAGE_CHARS) {
      text = text.slice(0, AI_PDF_MAX_PAGE_CHARS)
      truncated = true
    }
    if (total + text.length > AI_PDF_MAX_TOTAL_CHARS) {
      text = text.slice(0, Math.max(0, AI_PDF_MAX_TOTAL_CHARS - total))
      truncated = true
    }
    total += text.length
    pages.push({ page, text, hasText: raw.hasText !== false && text.trim().length > 0 })
    if (total >= AI_PDF_MAX_TOTAL_CHARS) {
      truncated = true
      break
    }
  }
  return { pages, total, truncated }
}

function cleanSize(value: unknown): number {
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0) return 0
  return Math.floor(numeric)
}

/**
 * Main-to-renderer PDF reads and page renders.
 *
 * The renderer owns the working pdf.js setup (worker, CMaps, packaged asset
 * paths), so text extraction and page capture are requested there instead of
 * loading a second pdf.js in the main process.
 */
export class AiPdfBroker {
  private readonly context: AiContextBroker
  private readonly pending = new Map<string, Pending>()

  constructor(context: AiContextBroker) {
    this.context = context
  }

  /** Open PDF readers, for the `pdf` tool module. */
  listOpenPdfs(): AiOpenPdf[] {
    return this.context.listOpenPdfs()
  }

  async readPages(fileId: string, page: number, pages: number): Promise<AiPdfReadResult> {
    const requestId = randomUUID()
    const target = this.context.pdfWindow(fileId)
    if (!target) {
      return {
        requestId,
        kind: 'read',
        ok: false,
        error: 'No Ditto window can read PDF pages right now. Open the PDF in Notes first.'
      }
    }
    const request: AiPdfRequest = {
      requestId,
      kind: 'read',
      fileId,
      page: Math.max(1, Math.floor(Number(page) || 1)),
      pages: Math.min(
        AI_PDF_MAX_PAGES_PER_READ,
        Math.max(1, Math.floor(Number(pages) || 1))
      )
    }
    return await new Promise<AiPdfReadResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        resolve({
          requestId,
          kind: 'read',
          ok: false,
          error: 'The PDF reader did not respond in time.'
        })
      }, PDF_TIMEOUT_MS)
      this.pending.set(requestId, {
        kind: 'read',
        requestId,
        webContentsId: target.id,
        resolve,
        timer
      })
      try {
        target.send(IPC_CHANNELS.aiPdfRequest, request)
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(requestId)
        resolve({
          requestId,
          kind: 'read',
          ok: false,
          error: error instanceof Error ? error.message : 'Could not reach the PDF reader.'
        })
      }
    })
  }

  async renderPage(fileId: string, page: number, maxSize: number): Promise<AiPdfImageResult> {
    const requestId = randomUUID()
    const target = this.context.pdfWindow(fileId)
    if (!target) {
      return {
        requestId,
        kind: 'image',
        ok: false,
        error: 'No Ditto window can render PDF pages right now. Open the PDF in Notes first.'
      }
    }
    const request: AiPdfRequest = {
      requestId,
      kind: 'image',
      fileId,
      page: Math.max(1, Math.floor(Number(page) || 1)),
      maxSize: Math.min(2400, Math.max(600, Math.floor(Number(maxSize) || 1600)))
    }
    return await new Promise<AiPdfImageResult>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        resolve({
          requestId,
          kind: 'image',
          ok: false,
          error: 'The PDF reader did not respond in time.'
        })
      }, PDF_TIMEOUT_MS)
      this.pending.set(requestId, {
        kind: 'image',
        requestId,
        webContentsId: target.id,
        resolve,
        timer
      })
      try {
        target.send(IPC_CHANNELS.aiPdfRequest, request)
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(requestId)
        resolve({
          requestId,
          kind: 'image',
          ok: false,
          error: error instanceof Error ? error.message : 'Could not reach the PDF reader.'
        })
      }
    })
  }

  handleResult(sender: WebContents, input: unknown): void {
    if (!input || typeof input !== 'object') return
    const raw = input as Record<string, unknown>
    const requestId = typeof raw.requestId === 'string' ? raw.requestId : ''
    const pending = this.pending.get(requestId)
    if (!pending || pending.webContentsId !== sender.id) return

    clearTimeout(pending.timer)
    this.pending.delete(requestId)
    const ok = raw.ok === true
    const error =
      typeof raw.error === 'string' && raw.error.trim()
        ? raw.error.trim().slice(0, 600)
        : undefined

    if (pending.kind === 'read') {
      if (!ok) {
        pending.resolve({ requestId, kind: 'read', ok: false, error })
        return
      }
      const cleaned = cleanPages(raw.pages)
      pending.resolve({
        requestId,
        kind: 'read',
        ok: cleaned.pages.length > 0,
        error: cleaned.pages.length ? undefined : 'The PDF reader returned no pages.',
        title: typeof raw.title === 'string' ? raw.title.slice(0, 200) : undefined,
        pageCount: cleanSize(raw.pageCount),
        pages: cleaned.pages,
        scanned: raw.scanned === true,
        truncated: raw.truncated === true || cleaned.truncated
      })
      return
    }

    if (!ok) {
      pending.resolve({ requestId, kind: 'image', ok: false, error })
      return
    }
    const data = raw.data instanceof Uint8Array ? raw.data : null
    if (!data || data.byteLength === 0) {
      pending.resolve({
        requestId,
        kind: 'image',
        ok: false,
        error: 'The PDF reader returned an empty image.'
      })
      return
    }
    if (data.byteLength > AI_PDF_MAX_IMAGE_BYTES) {
      pending.resolve({
        requestId,
        kind: 'image',
        ok: false,
        error: 'The rendered page exceeded the image attachment limit.'
      })
      return
    }
    const mimeType = typeof raw.mimeType === 'string' ? raw.mimeType : 'image/jpeg'
    pending.resolve({
      requestId,
      kind: 'image',
      ok: true,
      data,
      mimeType: mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
      name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : 'pdf-page.jpg'
    })
  }

  cancelAll(message = 'The PDF context changed.'): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      if (pending.kind === 'read') {
        pending.resolve({
          requestId: pending.requestId,
          kind: 'read',
          ok: false,
          error: message
        })
      } else {
        pending.resolve({
          requestId: pending.requestId,
          kind: 'image',
          ok: false,
          error: message
        })
      }
    }
    this.pending.clear()
  }
}
