import type {
  AiOpenPdf,
  AiPdfImageResult,
  AiPdfReadResult
} from '../../../../../shared/ai-context'
import type { DittoToolModule, DittoToolResult } from '../module'

export interface PdfToolHost {
  listOpenPdfs(): AiOpenPdf[]
  readPages(fileId: string, page: number, pages: number): Promise<AiPdfReadResult>
  renderPage(fileId: string, page: number, maxSize: number): Promise<AiPdfImageResult>
}

const DEFAULT_IMAGE_EDGE = 1600
/** Below this the page is treated as text-sparse; the next page is added. */
const SPARSE_PAGE_CHARS = 200
const MAX_PAGES = 4

function resultText(result: unknown, success = true, error = ''): string {
  return JSON.stringify({ result, success, error_message: error })
}

function success(result: unknown): DittoToolResult {
  return { content: [{ type: 'text', text: resultText(result) }] }
}

function failure(message: string): DittoToolResult {
  return { content: [{ type: 'text', text: resultText('', false, message) }] }
}

function positiveInteger(value: unknown): number | null {
  const numeric = Number(value)
  return Number.isFinite(numeric) && numeric >= 1 ? Math.floor(numeric) : null
}

function pickPdf(pdfs: readonly AiOpenPdf[], fileId: unknown): AiOpenPdf | null {
  const requested = typeof fileId === 'string' ? fileId.trim() : ''
  if (requested) return pdfs.find((pdf) => pdf.fileId === requested) ?? null
  return pdfs[0] ?? null
}

/**
 * PDF tools for the live AI session.
 *
 * Page text and page images are produced by the renderer (pdf.js + CMaps), so
 * these tools only resolve the target document/page and call the PDF broker.
 * A selection highlighted in the reader is returned with the page text: it is
 * the most precise answer to "what part am I reading".
 */
export function createPdfToolModule(options: {
  context: { listOpenPdfs(): AiOpenPdf[] }
  pdf: PdfToolHost
}): DittoToolModule {
  const { context, pdf } = options

  return {
    id: 'pdf',
    description: 'Read the PDF pages the user is viewing in Ditto Notes.',
    tools: [
      {
        definition: {
          name: 'read',
          description:
            'Read the PDF page the user is looking at, or a page range of a specific PDF. ' +
            'Call it with no arguments to read the current page of the PDF the user is ' +
            'reading. The result includes `selection` when the user highlighted text in the ' +
            'viewer: treat that selection as the main subject of the question. `pages` lists ' +
            "the requested pages with their text; `scanned: true` means the page has no " +
            'text layer (a scan), so use pdf_view_page to look at it instead. Returns the ' +
            'standard {result,success,error_message} envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              fileId: {
                type: 'string',
                description:
                  'Files id of the PDF from notes_open. Omit for the PDF the user is reading now.'
              },
              page: {
                type: 'number',
                description: '1-based first page. Omit for the current page of that PDF.'
              },
              pages: {
                type: 'number',
                description: 'How many pages to read, 1-4. Default 1.'
              }
            },
            required: []
          },
          annotations: { readOnlyHint: true, idempotentHint: true }
        },
        handle: async (params) => {
          try {
            const pdfs = context.listOpenPdfs()
            const target = pickPdf(pdfs, params.fileId)
            if (!target) {
              return failure(
                typeof params.fileId === 'string' && params.fileId.trim()
                  ? 'That PDF is not open in a Notes panel.'
                  : 'No PDF is open in Ditto. Open a PDF in Notes first, then ask again.'
              )
            }
            const requestedPage = positiveInteger(params.page)
            const page = requestedPage ?? target.page
            const requestedPages = positiveInteger(params.pages)
            const count = requestedPages
              ? Math.min(MAX_PAGES, requestedPages)
              : 1

            const primary = await pdf.readPages(target.fileId, page, count)
            if (!primary.ok) return failure(primary.error ?? 'Could not read the PDF page.')

            const pages = [...(primary.pages ?? [])]
            const first = pages[0]
            // "Nearby pages": a sparse first page is usually a scan or a figure;
            // pull one more page so the model is not left with an empty result.
            if (
              first &&
              !requestedPages &&
              first.text.trim().length < SPARSE_PAGE_CHARS &&
              page + 1 <= (primary.pageCount ?? target.pageCount)
            ) {
              const follow = await pdf.readPages(target.fileId, page + 1, 1)
              const extra = follow.pages?.find((item) => item.page === page + 1)
              if (extra) pages.push(extra)
            }

            return success({
              fileId: target.fileId,
              title: target.title,
              page: first?.page ?? page,
              pageCount: primary.pageCount ?? target.pageCount,
              pages,
              selection: target.selection,
              scanned: primary.scanned === true,
              truncated: primary.truncated === true
            })
          } catch (error) {
            return failure(error instanceof Error ? error.message : 'Could not read the PDF.')
          }
        }
      },
      {
        definition: {
          name: 'view_page',
          description:
            'Render the page the user is looking at (or a specific page) to an image and ' +
            'attach it to this tool result. Use it when the page has no text layer ' +
            '(`scanned: true` from pdf_read) or when the question is about a figure, chart or ' +
            'formula layout. The selected model must support image input; text-only models ' +
            'receive the usual media placeholder. Returns the standard ' +
            '{result,success,error_message} envelope.',
          inputSchema: {
            type: 'object',
            properties: {
              fileId: {
                type: 'string',
                description: 'Files id of the PDF from notes_open. Omit for the current PDF.'
              },
              page: {
                type: 'number',
                description: '1-based page. Omit for the current page of that PDF.'
              }
            },
            required: []
          },
          annotations: { readOnlyHint: true, idempotentHint: true }
        },
        handle: async (params) => {
          try {
            const pdfs = context.listOpenPdfs()
            const target = pickPdf(pdfs, params.fileId)
            if (!target) {
              return failure(
                typeof params.fileId === 'string' && params.fileId.trim()
                  ? 'That PDF is not open in a Notes panel.'
                  : 'No PDF is open in Ditto. Open a PDF in Notes first, then ask again.'
              )
            }
            const page = positiveInteger(params.page) ?? target.page
            const rendered = await pdf.renderPage(
              target.fileId,
              page,
              DEFAULT_IMAGE_EDGE
            )
            if (!rendered.ok || !rendered.data) {
              return failure(rendered.error ?? 'Could not render the PDF page.')
            }
            const meta = {
              fileId: target.fileId,
              title: target.title,
              page,
              mimeType: rendered.mimeType ?? 'image/jpeg',
              size: rendered.data.byteLength
            }
            return {
              content: [{ type: 'text', text: resultText(meta) }],
              structuredContent: meta,
              attachments: [
                {
                  kind: 'bytes',
                  data: rendered.data,
                  name: rendered.name ?? `page-${page}.jpg`,
                  mimeType: rendered.mimeType ?? 'image/jpeg',
                  origin: 'tool'
                }
              ]
            }
          } catch (error) {
            return failure(
              error instanceof Error ? error.message : 'Could not render the PDF page.'
            )
          }
        }
      }
    ]
  }
}
