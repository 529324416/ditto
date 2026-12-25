import { mergeAttributes, Node } from '@tiptap/core'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import {
  PDF_EXCERPT_MARKDOWN_LANGUAGE,
  parsePdfExcerptBody,
  renderPdfExcerptMarkdown,
  sanitizePdfExcerptData,
  type PdfExcerptData
} from '@shared/notes-pdf-excerpt'
import NotesPdfExcerpt from '../NotesPdfExcerpt.vue'

function readData(attrs: Record<string, unknown>): PdfExcerptData | null {
  return sanitizePdfExcerptData({
    fileId: attrs.fileId,
    title: attrs.title,
    pages: attrs.pages,
    text: attrs.text
  })
}

function metadataAttr(data: PdfExcerptData): string {
  return JSON.stringify({
    fileId: data.fileId,
    title: data.title,
    pages: data.pages
  })
}

/**
 * A read-only PDF source excerpt stored as a `ditto-pdf-excerpt` fence. The
 * body keeps one compact metadata line followed by the selected text, so the
 * text stays readable in SOURCE and search while the WYSIWYG node renders the
 * card. The image bounds live in the metadata and drive the locate highlight.
 */
export const PdfExcerpt = Node.create({
  name: 'pdfExcerpt',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,
  priority: 1270,

  addAttributes() {
    return {
      fileId: { default: null, rendered: false },
      title: { default: null, rendered: false },
      pages: { default: [], rendered: false },
      text: { default: null, rendered: false }
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-pdf-excerpt]',
        getAttrs: (element) => {
          try {
            const metadata: unknown = JSON.parse(
              element.getAttribute('data-pdf-excerpt') ?? ''
            )
            if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
              return false
            }
            const data = sanitizePdfExcerptData({
              ...(metadata as Record<string, unknown>),
              text: element.textContent ?? ''
            })
            return data ?? false
          } catch {
            return false
          }
        }
      }
    ]
  },

  renderHTML({ node, HTMLAttributes }) {
    const data = readData(node.attrs ?? {})
    if (!data) {
      return ['div', { class: 'notes-pdf-excerpt is-invalid' }]
    }
    return [
      'div',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        class: 'notes-pdf-excerpt is-static',
        'data-pdf-excerpt': metadataAttr(data)
      }),
      data.text
    ]
  },

  parseMarkdown(token) {
    if (token.type !== 'code' || token.lang !== PDF_EXCERPT_MARKDOWN_LANGUAGE) {
      return []
    }
    const data = parsePdfExcerptBody(String(token.text ?? ''))
    return data ? { type: 'pdfExcerpt', attrs: data } : []
  },

  renderMarkdown(node) {
    const data = readData(node.attrs ?? {})
    return data ? renderPdfExcerptMarkdown(data) : ''
  },

  renderText({ node }) {
    return readData(node.attrs ?? {})?.text ?? ''
  },

  markdownTokenName: 'code',

  addNodeView() {
    return VueNodeViewRenderer(NotesPdfExcerpt)
  }
})
