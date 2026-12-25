import { isFilesId } from './files'

/**
 * PDF excerpts are a fenced Markdown block. The first body line is compact JSON
 * metadata; the rest is the selected text verbatim:
 *
 * ```ditto-pdf-excerpt
 * {"fileId":"…","title":"…","pages":[{"page":2,"rect":[0.1,0.2,0.7,0.05]}]}
 * ---
 * selected text
 * ```
 *
 * `rect` is `[x, y, width, height]` normalized to the page viewport, so the
 * locator survives zoom and window-size changes. The reader stores text and
 * formulas as text; binary media is deliberately not representable.
 */
export const PDF_EXCERPT_MARKDOWN_LANGUAGE = 'ditto-pdf-excerpt'

export type PdfExcerptRect = [number, number, number, number]

export interface PdfExcerptPage {
  page: number
  rect: PdfExcerptRect
}

export interface PdfExcerptData {
  fileId: string
  title: string
  pages: PdfExcerptPage[]
  text: string
}

const RECT_PRECISION = 10_000

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value))
}

function round(value: number): number {
  return Math.round(value * RECT_PRECISION) / RECT_PRECISION
}

function readNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || !value.trim()) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Validates and clamps one normalized `[x, y, width, height]` rectangle. */
export function normalizePdfExcerptRect(value: unknown): PdfExcerptRect | null {
  if (!Array.isArray(value) || value.length !== 4) return null
  const x = readNumber(value[0])
  const y = readNumber(value[1])
  const width = readNumber(value[2])
  const height = readNumber(value[3])
  if (x === null || y === null || width === null || height === null) return null
  if (width <= 0 || height <= 0) return null
  const left = round(clamp(x))
  const top = round(clamp(y))
  const right = round(clamp(x + width))
  const bottom = round(clamp(y + height))
  if (right <= left || bottom <= top) return null
  return [left, top, round(right - left), round(bottom - top)]
}

/** Text is normalized enough to stay stable inside Markdown fences. */
export function normalizePdfExcerptText(value: unknown): string {
  return String(value ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function mergeRects(left: PdfExcerptRect, right: PdfExcerptRect): PdfExcerptRect {
  const x = Math.min(left[0], right[0])
  const y = Math.min(left[1], right[1])
  const rightEdge = Math.max(left[0] + left[2], right[0] + right[2])
  const bottomEdge = Math.max(left[1] + left[3], right[1] + right[3])
  return normalizePdfExcerptRect([x, y, rightEdge - x, bottomEdge - y]) ?? left
}

export function sanitizePdfExcerptPages(value: unknown): PdfExcerptPage[] {
  if (!Array.isArray(value)) return []
  const pages = new Map<number, PdfExcerptRect>()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const page = readNumber(record.page)
    if (page === null || !Number.isInteger(page) || page < 1) continue
    const rect = normalizePdfExcerptRect(record.rect)
    if (!rect) continue
    const existing = pages.get(page)
    pages.set(page, existing ? mergeRects(existing, rect) : rect)
  }
  return [...pages.entries()]
    .map(([page, rect]) => ({ page, rect }))
    .sort((left, right) => left.page - right.page)
}

/** Validates a Markdown / clipboard / editor attribute payload. */
export function sanitizePdfExcerptData(input: {
  fileId?: unknown
  title?: unknown
  pages?: unknown
  text?: unknown
}): PdfExcerptData | null {
  if (!isFilesId(input.fileId)) return null
  const pages = sanitizePdfExcerptPages(input.pages)
  if (!pages.length) return null
  const text = normalizePdfExcerptText(input.text)
  if (!text) return null
  const rawTitle = typeof input.title === 'string' ? input.title.trim() : ''
  return {
    fileId: input.fileId,
    title: rawTitle || 'PDF',
    pages,
    text
  }
}

function readMetadata(line: string): { fileId?: unknown; title?: unknown; pages?: unknown } | null {
  try {
    const value: unknown = JSON.parse(line)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    return value as { fileId?: unknown; title?: unknown; pages?: unknown }
  } catch {
    return null
  }
}

export function parsePdfExcerptBody(body: string): PdfExcerptData | null {
  const normalized = String(body ?? '').replace(/\r\n?/g, '\n')
  const firstNewline = normalized.indexOf('\n')
  if (firstNewline < 0) return null
  const metadata = readMetadata(normalized.slice(0, firstNewline))
  if (!metadata) return null
  const rest = normalized.slice(firstNewline + 1)
  const separatorEnd = rest.indexOf('\n')
  if (separatorEnd < 0 || rest.slice(0, separatorEnd) !== '---') return null
  const text = rest.slice(separatorEnd + 1)
  return sanitizePdfExcerptData({
    fileId: metadata.fileId,
    title: metadata.title,
    pages: metadata.pages,
    text
  })
}

function longestBacktickRun(value: string): number {
  let longest = 0
  for (const match of value.matchAll(/`+/g)) {
    longest = Math.max(longest, match[0].length)
  }
  return longest
}

export function renderPdfExcerptMarkdown(data: PdfExcerptData): string {
  const clean = sanitizePdfExcerptData({ ...data })
  if (!clean) return ''
  const metadata = JSON.stringify({
    fileId: clean.fileId,
    title: clean.title,
    pages: clean.pages
  })
  const body = `${metadata}\n---\n${clean.text}`
  const fence = '`'.repeat(Math.max(3, longestBacktickRun(body) + 1))
  return `${fence}${PDF_EXCERPT_MARKDOWN_LANGUAGE}\n${body}\n${fence}`
}
