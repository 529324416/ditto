/** Plain text rebuilt from pdf.js `getTextContent()` items. */

interface PdfTextItemLike {
  str?: unknown
  hasEOL?: unknown
  transform?: unknown
  width?: unknown
  height?: unknown
}

const CJK_CHARACTER =
  /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f\uac00-\ud7af]/

function itemText(item: PdfTextItemLike): string {
  return typeof item.str === 'string' ? item.str : ''
}

function itemTransform(item: PdfTextItemLike): number[] | null {
  return Array.isArray(item.transform) &&
    item.transform.length >= 6 &&
    item.transform.every((value) => typeof value === 'number')
    ? (item.transform as number[])
    : null
}

function itemSize(item: PdfTextItemLike): number {
  const transform = itemTransform(item)
  const scale = transform ? Math.hypot(transform[2] ?? 0, transform[3] ?? 0) : 0
  if (scale > 0) return scale
  if (typeof item.height === 'number' && item.height > 0) return item.height
  return 0
}

function isCjk(value: string): boolean {
  return CJK_CHARACTER.test(value)
}

/**
 * Rebuilds readable text from pdf.js text items.
 *
 * A naive `join(' ')` inserts spaces between every CJK glyph: pdf.js often emits
 * one item per character for Chinese pages. This keeps CJK runs tight, uses the
 * baseline delta for line breaks, and only inserts a space for Latin items that
 * are clearly separated on the same line.
 */
export function joinPdfTextItems(items: readonly unknown[]): {
  text: string
  hasText: boolean
} {
  let text = ''
  let previous: PdfTextItemLike | null = null

  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as PdfTextItemLike
    const value = itemText(item)
    if (value) {
      const transform = itemTransform(item)
      const x = transform?.[4] ?? 0
      const y = transform?.[5] ?? 0
      const size = itemSize(item) || 10

      if (previous && value.trim() && !text.endsWith('\n')) {
        const previousTransform = itemTransform(previous)
        const previousX = previousTransform?.[4] ?? 0
        const previousY = previousTransform?.[5] ?? 0
        const previousWidth =
          typeof previous.width === 'number' && previous.width > 0 ? previous.width : 0
        const previousSize = itemSize(previous) || size
        const lineHeight = Math.max(size, previousSize, 1)

        if (Math.abs(y - previousY) > lineHeight * 0.5) {
          text += '\n'
        } else {
          const gap = x - (previousX + previousWidth)
          const last = text.slice(-1)
          const first = value.charAt(0)
          if (gap > lineHeight * 0.3 && !isCjk(last) && !isCjk(first)) text += ' '
        }
      }

      text += value
    }

    if (item.hasEOL === true && !text.endsWith('\n')) text += '\n'
    if (value) previous = item
  }

  const normalized = text
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { text: normalized, hasText: normalized.length >= 24 }
}
