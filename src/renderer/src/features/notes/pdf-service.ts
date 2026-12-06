import * as pdfjs from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {
  AI_PDF_MAX_IMAGE_EDGE,
  AI_PDF_MAX_PAGE_CHARS,
  AI_PDF_MAX_TOTAL_CHARS,
  type AiPdfImageRequest,
  type AiPdfImageResult,
  type AiPdfPageText,
  type AiPdfReadRequest,
  type AiPdfReadResult
} from '@shared/ai-context'
import { pdfAssetBase } from './pdf-assets'
import { joinPdfTextItems } from './pdf-text'

pdfjs.GlobalWorkerOptions.workerSrc = new URL(workerSrc, import.meta.url).href

const MAX_CACHED_DOCUMENTS = 3
const documents = new Map<string, Promise<pdfjs.PDFDocumentProxy>>()

/**
 * One shared pdf.js document per Files blob for the AI tools. PDF panels keep
 * their own proxy for rendering; this cache stays small so a question about a
 * PDF that is not open does not keep the whole file in memory.
 */
function loadDocument(fileId: string): Promise<pdfjs.PDFDocumentProxy> {
  const cached = documents.get(fileId)
  if (cached) return cached

  const promise = pdfjs
    .getDocument({
      url: `ditto-file://asset/${fileId}`,
      cMapUrl: `${pdfAssetBase()}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${pdfAssetBase()}standard_fonts/`
    })
    .promise

  documents.set(fileId, promise)
  promise
    .then(() => {
      while (documents.size > MAX_CACHED_DOCUMENTS) {
        const oldest = documents.keys().next().value
        if (!oldest || oldest === fileId) break
        const stale = documents.get(oldest)
        documents.delete(oldest)
        void stale
          ?.then((document) => document.destroy())
          .catch(() => undefined)
      }
    })
    .catch(() => {
      if (documents.get(fileId) === promise) documents.delete(fileId)
    })
  return promise
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Could not read the PDF.'
}

/** Extracts plain text for a small page range, capped for the model. */
export async function readPdfPages(request: AiPdfReadRequest): Promise<AiPdfReadResult> {
  try {
    const pdf = await loadDocument(request.fileId)
    const pageCount = pdf.numPages
    const first = Math.min(Math.max(1, Math.floor(request.page)), pageCount)
    const count = Math.min(
      Math.max(1, Math.floor(request.pages)),
      pageCount - first + 1
    )
    const pages: AiPdfPageText[] = []
    let scanned = false
    let truncated = false
    let total = 0

    for (let index = 0; index < count; index += 1) {
      const number = first + index
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      const joined = joinPdfTextItems(content.items)
      if (!joined.hasText) scanned = true
      let text = joined.text
      if (text.length > AI_PDF_MAX_PAGE_CHARS) {
        text = text.slice(0, AI_PDF_MAX_PAGE_CHARS)
        truncated = true
      }
      if (total + text.length > AI_PDF_MAX_TOTAL_CHARS) {
        text = text.slice(0, Math.max(0, AI_PDF_MAX_TOTAL_CHARS - total))
        truncated = true
      }
      total += text.length
      pages.push({ page: number, text, hasText: joined.hasText })
      if (total >= AI_PDF_MAX_TOTAL_CHARS) {
        truncated = true
        break
      }
    }

    let title = ''
    try {
      const meta = await pdf.getMetadata()
      const info = meta?.info as { Title?: unknown } | undefined
      if (info && typeof info.Title === 'string') title = info.Title.trim()
    } catch {
      // Metadata is optional; the caller falls back to the panel title.
    }

    return {
      requestId: request.requestId,
      kind: 'read',
      ok: pages.length > 0,
      error: pages.length ? undefined : 'The PDF has no readable pages.',
      title: title.slice(0, 200),
      pageCount,
      pages,
      scanned,
      truncated
    }
  } catch (error) {
    return {
      requestId: request.requestId,
      kind: 'read',
      ok: false,
      error: errorMessage(error)
    }
  }
}

/** Renders one page to JPEG for vision models and scanned pages. */
export async function renderPdfPage(
  request: AiPdfImageRequest
): Promise<AiPdfImageResult> {
  try {
    const pdf = await loadDocument(request.fileId)
    const number = Math.min(Math.max(1, Math.floor(request.page)), pdf.numPages)
    const page = await pdf.getPage(number)
    const base = page.getViewport({ scale: 1 })
    const edge = Math.min(
      AI_PDF_MAX_IMAGE_EDGE,
      Math.max(600, Math.floor(request.maxSize) || 1600)
    )
    const scale = Math.min(4, edge / Math.max(1, base.width, base.height))
    const viewport = page.getViewport({ scale })

    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))
    const context = canvas.getContext('2d')
    if (!context) {
      return {
        requestId: request.requestId,
        kind: 'image',
        ok: false,
        error: 'The canvas is unavailable.'
      }
    }
    // A white base keeps JPEG pages readable when the PDF draws no background.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: context, viewport }).promise

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.85)
    })
    if (!blob) {
      return {
        requestId: request.requestId,
        kind: 'image',
        ok: false,
        error: 'Could not encode the page image.'
      }
    }
    return {
      requestId: request.requestId,
      kind: 'image',
      ok: true,
      data: new Uint8Array(await blob.arrayBuffer()),
      mimeType: 'image/jpeg',
      name: `page-${number}.jpg`
    }
  } catch (error) {
    return {
      requestId: request.requestId,
      kind: 'image',
      ok: false,
      error: errorMessage(error)
    }
  }
}
