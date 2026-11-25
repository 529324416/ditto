import { marked, Renderer } from 'marked'
import { sanitizeExternalUrl } from '@shared/links'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const renderer = new Renderer()

// Raw HTML from the model is rendered as text; only marked's own tags survive.
renderer.html = ({ text }) => escapeHtml(text)

renderer.link = function (this: Renderer, { href, tokens }) {
  const label = this.parser.parseInline(tokens)
  const safe = sanitizeExternalUrl(href)
  if (!safe) return label
  return `<a href="${escapeHtml(safe)}" data-external="1" rel="noreferrer noopener">${label}</a>`
}

renderer.image = ({ text }) => `<span class="ai-md-image-alt">[image: ${escapeHtml(text || 'untitled')}]</span>`

marked.setOptions({ gfm: true, breaks: true })

/** Renders assistant Markdown without allowing raw HTML or unsafe URLs. */
export function renderAssistantMarkdown(markdown: string): string {
  const rendered = marked.parse(markdown, { renderer, async: false })
  return typeof rendered === 'string' ? rendered : ''
}
