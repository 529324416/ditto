import { marked, Renderer } from 'marked'
import katex from 'katex'
import 'katex/dist/katex.min.css'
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

interface MathToken {
  token: string
  html: string
  block: boolean
}

const MATH_CACHE_LIMIT = 500
const mathCache = new Map<string, string>()

function renderMath(latex: string, displayMode: boolean): string {
  const key = `${displayMode ? 'd' : 'i'}\u0000${latex}`
  const cached = mathCache.get(key)
  if (cached !== undefined) return cached
  let html: string
  try {
    html = katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false
    })
  } catch {
    html = `<span class="ai-md-math-error">${escapeHtml(latex)}</span>`
  }
  if (mathCache.size >= MATH_CACHE_LIMIT) {
    const oldest = mathCache.keys().next()
    if (!oldest.done) mathCache.delete(oldest.value)
  }
  mathCache.set(key, html)
  return html
}

/**
 * Replaces fenced blocks and inline code spans with inert tokens so the math
 * scanner cannot touch them; `restore` puts the original Markdown back before
 * `marked` runs. Tokens are alphanumeric so `marked` never rewrites them.
 */
function protectCode(markdown: string, stamp: string): {
  text: string
  restore: Map<string, string>
} {
  const restore = new Map<string, string>()
  let output = ''
  let index = 0
  let lineStart = true
  let sequence = 0

  const stash = (value: string): string => {
    const token = `${stamp}C${sequence}`
    sequence += 1
    restore.set(token, value)
    return token
  }

  while (index < markdown.length) {
    if (lineStart) {
      const fence = /^ {0,3}(`{3,}|~{3,})[^\n]*/.exec(markdown.slice(index))
      if (fence) {
        const marker = fence[1]
        const fenceChar = marker[0] === '`' ? '`' : '~'
        const closing = new RegExp(`^ {0,3}${fenceChar}{${marker.length},}[ \\t]*$`, 'm')
        const bodyStart = index + fence[0].length
        const close = closing.exec(markdown.slice(bodyStart))
        if (close) {
          const end = bodyStart + close.index + close[0].length
          output += stash(markdown.slice(index, end))
          index = end
          lineStart = false
          continue
        }
        // An unclosed fence (usually a streaming answer) stays code to the end.
        output += stash(markdown.slice(index))
        index = markdown.length
        break
      }
    }

    const character = markdown[index]
    if (character === '`') {
      let run = 1
      while (markdown[index + run] === '`') run += 1
      const closer = '`'.repeat(run)
      const close = markdown.indexOf(closer, index + run)
      if (close !== -1) {
        output += stash(markdown.slice(index, close + run))
        index = close + run
        lineStart = false
        continue
      }
      output += closer
      index += run
      lineStart = false
      continue
    }

    output += character
    index += 1
    lineStart = character === '\n'
  }

  return { text: output, restore }
}

/** Finds the closing `$` for an inline formula, skipping escaped dollars. */
function closeInlineDollar(text: string, start: number): number {
  let cursor = start
  while (cursor < text.length) {
    const character = text[cursor]
    if (character === '\\') {
      cursor += 2
      continue
    }
    if (character === '$') {
      const latex = text.slice(start, cursor)
      if (!latex.trim() || /\s$/.test(latex)) {
        cursor += 1
        continue
      }
      const after = text[cursor + 1]
      // `$5 and $10` style currency: a closing dollar followed by a digit is
      // not a formula terminator.
      if (after !== undefined && /\d/.test(after)) {
        cursor += 1
        continue
      }
      return cursor
    }
    if (character === '\n' && text[cursor + 1] === '\n') return -1
    cursor += 1
  }
  return -1
}

/**
 * Finds math outside code and replaces it with tokens. Inline `$...$` and
 * `\(...\)` render inline; `$$...$$` and `\[...\]` render as display math.
 */
function replaceMath(text: string, tokens: MathToken[], stamp: string): string {
  let output = ''
  let index = 0

  const add = (latex: string, block: boolean): string => {
    const token = `${stamp}M${tokens.length}`
    tokens.push({ token, html: renderMath(latex.trim(), block), block })
    return token
  }

  while (index < text.length) {
    const character = text[index]
    if (character === '\\') {
      const next = text[index + 1]
      if (next === '(' || next === '[') {
        const close = next === '(' ? '\\)' : '\\]'
        const end = text.indexOf(close, index + 2)
        if (end > index + 2) {
          output += add(text.slice(index + 2, end), next === '[')
          index = end + 2
          continue
        }
      }
      output += character
      if (next !== undefined) output += next
      index += next === undefined ? 1 : 2
      continue
    }

    if (character === '$') {
      if (text[index + 1] === '$') {
        const end = text.indexOf('$$', index + 2)
        if (end > index + 2) {
          output += add(text.slice(index + 2, end), true)
          index = end + 2
          continue
        }
        output += '$$'
        index += 2
        continue
      }
      const next = text[index + 1]
      if (next !== undefined && !/\s/.test(next)) {
        const end = closeInlineDollar(text, index + 1)
        if (end !== -1) {
          output += add(text.slice(index + 1, end), false)
          index = end + 1
          continue
        }
      }
      output += character
      index += 1
      continue
    }

    output += character
    index += 1
  }

  return output
}

/** Renders assistant Markdown without allowing raw HTML or unsafe URLs. */
export function renderAssistantMarkdown(markdown: string): string {
  if (!markdown) return ''
  const stamp = `DITTO${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
  const { text, restore } = protectCode(markdown, stamp)
  const tokens: MathToken[] = []
  let prepared = replaceMath(text, tokens, stamp)
  if (restore.size) {
    // Replace by pattern, not token-by-token: `…C1` is a prefix of `…C10`, so
    // ordered `split(token).join(...)` would corrupt the two-digit entries.
    prepared = prepared.replace(
      new RegExp(`${stamp}C\\d+`, 'g'),
      (match) => restore.get(match) ?? match
    )
  }

  const rendered = marked.parse(prepared, { renderer, async: false })
  let html = typeof rendered === 'string' ? rendered : ''
  for (const token of tokens) {
    if (!token.block) continue
    html = html.replace(new RegExp(`<p>\\s*${token.token}\\s*</p>`, 'g'), token.html)
  }
  if (tokens.length) {
    const byToken = new Map(tokens.map((token) => [token.token, token.html]))
    html = html.replace(
      new RegExp(`${stamp}M\\d+`, 'g'),
      (match) => byToken.get(match) ?? match
    )
  }
  return html
}
