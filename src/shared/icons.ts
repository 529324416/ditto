/**
 * Icon library contract + SVG sanitizer.
 *
 * The pool lives in the tool layer: the main process owns the bundled Lucide
 * catalog and the user library, the renderer only renders sanitized strings.
 * Sanitizing is deliberately strict — icons can be uploaded or AI-generated, so
 * every SVG is treated as untrusted input.
 */

export const MAX_ICON_SVG_BYTES = 128 * 1024
export const MAX_ICON_NAME_LENGTH = 80
export const ICON_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/

export type IconSource = 'builtin' | 'user'

export interface IconMeta {
  id: string
  name: string
  keywords: string[]
  source: IconSource
  createdAt: string | null
  bytes: number
}

export interface IconImportResult {
  canceled?: boolean
  error?: string
  meta?: IconMeta
}

/** Preload bridge surface (`window.ditto.icons`). */
export interface IconLibraryTool {
  list(): Promise<IconMeta[]>
  read(id: string): Promise<string | null>
  readMany(ids: string[]): Promise<Record<string, string>>
  importFile(): Promise<IconImportResult>
  importSvg(svg: string, name?: string): Promise<IconImportResult>
  rename(id: string, name: string): Promise<IconImportResult>
  remove(id: string): Promise<boolean>
}

export type IconSanitizeResult =
  | { ok: true; svg: string; viewBox: string }
  | { ok: false; error: string }

const ALLOWED_TAGS = new Map<string, string>([
  ['svg', 'svg'],
  ['g', 'g'],
  ['path', 'path'],
  ['circle', 'circle'],
  ['ellipse', 'ellipse'],
  ['rect', 'rect'],
  ['line', 'line'],
  ['polyline', 'polyline'],
  ['polygon', 'polygon'],
  ['defs', 'defs'],
  ['lineargradient', 'linearGradient'],
  ['radialgradient', 'radialGradient'],
  ['stop', 'stop'],
  ['use', 'use']
])

const ALLOWED_ATTRS = new Map<string, string>([
  ['viewbox', 'viewBox'],
  ['xmlns', 'xmlns'],
  ['xmlns:xlink', 'xmlns:xlink'],
  ['width', 'width'],
  ['height', 'height'],
  ['id', 'id'],
  ['d', 'd'],
  ['cx', 'cx'],
  ['cy', 'cy'],
  ['r', 'r'],
  ['rx', 'rx'],
  ['ry', 'ry'],
  ['x', 'x'],
  ['y', 'y'],
  ['x1', 'x1'],
  ['y1', 'y1'],
  ['x2', 'x2'],
  ['y2', 'y2'],
  ['points', 'points'],
  ['transform', 'transform'],
  ['pathlength', 'pathLength'],
  ['fill', 'fill'],
  ['fill-opacity', 'fill-opacity'],
  ['fill-rule', 'fill-rule'],
  ['stroke', 'stroke'],
  ['stroke-width', 'stroke-width'],
  ['stroke-linecap', 'stroke-linecap'],
  ['stroke-linejoin', 'stroke-linejoin'],
  ['stroke-miterlimit', 'stroke-miterlimit'],
  ['stroke-dasharray', 'stroke-dasharray'],
  ['stroke-dashoffset', 'stroke-dashoffset'],
  ['stroke-opacity', 'stroke-opacity'],
  ['opacity', 'opacity'],
  ['color', 'color'],
  ['clip-rule', 'clip-rule'],
  ['clip-path', 'clip-path'],
  ['mask', 'mask'],
  ['filter', 'filter'],
  ['vector-effect', 'vector-effect'],
  ['offset', 'offset'],
  ['stop-color', 'stop-color'],
  ['stop-opacity', 'stop-opacity'],
  ['gradientunits', 'gradientUnits'],
  ['gradienttransform', 'gradientTransform'],
  ['spreadmethod', 'spreadMethod'],
  ['fx', 'fx'],
  ['fy', 'fy'],
  ['href', 'href'],
  ['xlink:href', 'xlink:href'],
  ['preserveaspectratio', 'preserveAspectRatio']
])

const ID_PATTERN = /^[A-Za-z_][\w.:-]*$/
const VIEW_BOX_PATTERN =
  /^\s*-?\d+(?:\.\d+)?[\s,]+-?\d+(?:\.\d+)?[\s,]+-?\d+(?:\.\d+)?[\s,]+-?\d+(?:\.\d+)?\s*$/
const LOCAL_URL_PATTERN = /url\(\s*#([A-Za-z_][\w.:-]*)\s*\)/g

interface ParsedAttribute {
  name: string
  value: string
}

interface ParsedTag {
  closing: boolean
  selfClosing: boolean
  name: string
  attrs: ParsedAttribute[]
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

function stripPreamble(input: string): string | null {
  let source = input.trim()
  if (source.charCodeAt(0) === 0xfeff) source = source.slice(1)
  for (;;) {
    source = source.trimStart()
    if (source.startsWith('<?xml')) {
      const end = source.indexOf('?>')
      if (end < 0) return null
      source = source.slice(end + 2)
      continue
    }
    if (source.startsWith('<!--')) {
      const end = source.indexOf('-->')
      if (end < 0) return null
      source = source.slice(end + 3)
      continue
    }
    break
  }
  if (source.startsWith('<!')) return null
  return source
}

function readTag(source: string, start: number): { tag: ParsedTag; end: number } | { error: string } {
  let index = start + 1
  let closing = false
  if (source[index] === '/') {
    closing = true
    index += 1
  }
  const nameStart = index
  while (index < source.length && /[A-Za-z0-9:_-]/.test(source[index] ?? '')) index += 1
  const name = source.slice(nameStart, index)
  if (!name) return { error: 'Malformed tag' }

  const attrs: ParsedAttribute[] = []
  for (;;) {
    while (index < source.length && /\s/.test(source[index] ?? '')) index += 1
    if (index >= source.length) return { error: 'Unterminated tag' }
    if (source[index] === '>') {
      index += 1
      return { tag: { closing, selfClosing: false, name, attrs }, end: index }
    }
    if (source[index] === '/' && source[index + 1] === '>') {
      index += 2
      return { tag: { closing, selfClosing: true, name, attrs }, end: index }
    }

    const attrStart = index
    while (index < source.length && /[A-Za-z0-9:_-]/.test(source[index] ?? '')) index += 1
    const attrName = source.slice(attrStart, index)
    if (!attrName) return { error: 'Malformed attribute' }
    while (index < source.length && /\s/.test(source[index] ?? '')) index += 1
    if (source[index] !== '=') return { error: `Attribute "${attrName}" has no value` }
    index += 1
    while (index < source.length && /\s/.test(source[index] ?? '')) index += 1
    const quote = source[index]
    if (quote !== '"' && quote !== "'") return { error: 'Attribute values must be quoted' }
    index += 1
    const valueStart = index
    while (index < source.length && source[index] !== quote) index += 1
    if (index >= source.length) return { error: 'Unterminated attribute value' }
    const value = source.slice(valueStart, index)
    index += 1
    attrs.push({ name: attrName, value })
  }
}

function fail(error: string): IconSanitizeResult {
  return { ok: false, error }
}

function sanitizeValue(canonical: string, value: string): { ok: true; value: string } | { ok: false; error: string } {
  if (value.length > 32_000) return { ok: false, error: `Attribute "${canonical}" is too long` }
  if (/[<>]/.test(value)) return { ok: false, error: `Attribute "${canonical}" contains markup` }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) {
    return { ok: false, error: `Attribute "${canonical}" contains control characters` }
  }
  if (/javascript\s*:/i.test(value)) return { ok: false, error: 'JavaScript URLs are not allowed' }
  if (/expression\s*\(/i.test(value)) return { ok: false, error: 'CSS expressions are not allowed' }
  if (/@import/i.test(value)) return { ok: false, error: 'CSS imports are not allowed' }
  if (/data\s*:/i.test(value)) return { ok: false, error: 'Embedded data URLs are not allowed' }

  if (canonical === 'href' || canonical === 'xlink:href') {
    if (!value.startsWith('#') || !ID_PATTERN.test(value.slice(1))) {
      return { ok: false, error: 'Only local fragment references are allowed' }
    }
  } else if (value.includes('url(')) {
    const remaining = value.replace(LOCAL_URL_PATTERN, '')
    if (remaining.includes('url(')) {
      return { ok: false, error: `Only local url(#id) references are allowed in "${canonical}"` }
    }
  }

  if (canonical === 'id' && !ID_PATTERN.test(value)) {
    return { ok: false, error: `Invalid id "${value}"` }
  }

  return { ok: true, value: value.replace(/"/g, '&quot;') }
}

function sanitizeAttributes(
  tagName: string,
  attrs: ParsedAttribute[],
  ids: Set<string>
): { ok: true; attrs: ParsedAttribute[] } | { ok: false; error: string } {
  const seen = new Set<string>()
  const result: ParsedAttribute[] = []
  for (const attr of attrs) {
    const canonical = ALLOWED_ATTRS.get(attr.name.toLowerCase())
    if (!canonical) return { ok: false, error: `Disallowed attribute "${attr.name}" on <${tagName}>` }
    if (seen.has(canonical)) return { ok: false, error: `Duplicate attribute "${canonical}"` }
    seen.add(canonical)
    const value = sanitizeValue(canonical, attr.value)
    if (!value.ok) return value
    if (canonical === 'id') {
      if (ids.has(value.value)) return { ok: false, error: `Duplicate id "${value.value}"` }
      ids.add(value.value)
    }
    result.push({ name: canonical, value: value.value })
  }
  return { ok: true, attrs: result }
}

function renderTag(tagName: string, attrs: ParsedAttribute[], selfClosing: boolean): string {
  const body = attrs.map((attr) => `${attr.name}="${attr.value}"`).join(' ')
  const head = body.length > 0 ? `<${tagName} ${body}` : `<${tagName}`
  return selfClosing ? `${head}/>` : `${head}>`
}

/**
 * Parses and validates one SVG icon. Rejects anything outside a small SVG
 * subset, requires a viewBox (or numeric width/height), normalizes attribute
 * names and returns a single canonical string.
 */
export function sanitizeIconSvg(input: unknown): IconSanitizeResult {
  if (typeof input !== 'string') return fail('Icon must be an SVG string')
  if (byteLength(input) > MAX_ICON_SVG_BYTES) {
    return fail(`Icon is larger than ${Math.round(MAX_ICON_SVG_BYTES / 1024)} KB`)
  }
  const source = stripPreamble(input)
  if (source === null) return fail('XML declarations, comments and doctypes are not supported')
  if (source.trim().length === 0) return fail('Icon must be an SVG string')
  if (!source.trimStart().startsWith('<')) return fail('Root element must be <svg>')

  const pieces: string[] = []
  const stack: string[] = []
  const ids = new Set<string>()
  let rootAttrs: ParsedAttribute[] | null = null
  let viewBox: string | null = null
  let index = 0
  let depth = 0

  while (index < source.length) {
    if (source[index] === '<') {
      const parsed = readTag(source, index)
      if ('error' in parsed) return fail(parsed.error)
      const { tag } = parsed
      index = parsed.end
      depth += 1
      if (depth > 2048) return fail('Icon has too many elements')

      const canonical = ALLOWED_TAGS.get(tag.name.toLowerCase())
      if (!canonical) return fail(`Disallowed tag <${tag.name}>`)

      if (tag.closing) {
        if (tag.attrs.length > 0) return fail(`Closing tag </${tag.name}> cannot have attributes`)
        const open = stack.pop()
        if (!open || open !== canonical) return fail(`Unbalanced tag </${tag.name}>`)
        if (canonical === 'svg') {
          pieces.push('</svg>')
          continue
        }
        pieces.push(`</${canonical}>`)
        continue
      }

      const sanitized = sanitizeAttributes(canonical, tag.attrs, ids)
      if (!sanitized.ok) return sanitized

      if (canonical === 'svg') {
        if (rootAttrs !== null || stack.length > 0) return fail('Only one root <svg> is allowed')
        rootAttrs = sanitized.attrs
        const rootViewBox = rootAttrs.find((attr) => attr.name === 'viewBox')
        if (rootViewBox && VIEW_BOX_PATTERN.test(rootViewBox.value)) {
          viewBox = rootViewBox.value
        } else {
          const width = Number(rootAttrs.find((attr) => attr.name === 'width')?.value ?? NaN)
          const height = Number(rootAttrs.find((attr) => attr.name === 'height')?.value ?? NaN)
          if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) {
            viewBox = `0 0 ${width} ${height}`
            rootAttrs = rootAttrs.filter((attr) => attr.name !== 'viewBox')
            rootAttrs.push({ name: 'viewBox', value: viewBox })
          } else {
            return fail('SVG needs a viewBox or numeric width and height')
          }
        }
        if (!rootAttrs.some((attr) => attr.name === 'xmlns')) {
          rootAttrs.push({ name: 'xmlns', value: 'http://www.w3.org/2000/svg' })
        }
        pieces.push(renderTag('svg', rootAttrs, tag.selfClosing))
        if (!tag.selfClosing) stack.push('svg')
        continue
      }

      if (rootAttrs === null) return fail('Root element must be <svg>')
      pieces.push(renderTag(canonical, sanitized.attrs, tag.selfClosing))
      if (!tag.selfClosing) stack.push(canonical)
      continue
    }

    const next = source.indexOf('<', index)
    const text = source.slice(index, next === -1 ? source.length : next)
    if (text.trim().length > 0) return fail('Text content is not allowed inside an icon')
    if (next === -1) break
    index = next
  }

  if (stack.length > 0) return fail('Unclosed tags in icon')
  if (rootAttrs === null || viewBox === null) return fail('Root element must be <svg>')

  return { ok: true, svg: pieces.join(''), viewBox }
}

const TINT_ATTR_PATTERN = /\b(fill|stroke|stop-color)="([^"]*)"/g
const TINT_EXEMPT_VALUES = new Set(['none', 'transparent', 'currentcolor', 'inherit'])

/**
 * Makes a single-colour icon follow the surrounding CSS `color`.
 *
 * Icons pasted from other sites often hard-code `fill="#000000"` /
 * `stroke="#000000"`, which cannot be tinted by a tag colour. When every paint in
 * the icon resolves to one colour, that colour is replaced with `currentColor`;
 * genuinely multi-colour icons are left untouched.
 */
export function normalizeIconTint(svg: string): string {
  // Gradients / masks reference paint servers; rewriting their stops would change
  // the artwork, so leave those icons alone.
  if (/url\s*\(/.test(svg)) return svg

  const colors = new Set<string>()
  let colorAttributes = 0
  for (const match of svg.matchAll(TINT_ATTR_PATTERN)) {
    colorAttributes += 1
    const value = (match[2] ?? '').trim().toLowerCase()
    if (!value || TINT_EXEMPT_VALUES.has(value)) continue
    colors.add(value)
  }

  if (colors.size > 1) return svg
  if (colors.size === 0) {
    // No paint at all: SVG's default fill is black, so make it follow the text colour.
    if (colorAttributes > 0) return svg
    return svg.replace('<svg ', '<svg fill="currentColor" ')
  }

  return svg.replace(TINT_ATTR_PATTERN, (match, attr: string, value: string) => {
    const lower = value.trim().toLowerCase()
    return TINT_EXEMPT_VALUES.has(lower) ? match : `${attr}="currentColor"`
  })
}

/** "a-arrow-down" -> "A Arrow Down" */export function iconNameFromId(id: string): string {
  return id
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
}

export function normalizeIconName(value: unknown, fallback = 'Custom icon'): string {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
  return (text || fallback).slice(0, MAX_ICON_NAME_LENGTH)
}

export function iconKeywords(...values: Array<string | null | undefined>): string[] {
  const words = new Set<string>()
  for (const value of values) {
    if (!value) continue
    for (const word of value.toLowerCase().split(/[^a-z0-9]+/)) {
      if (word.length >= 2) words.add(word)
    }
  }
  return [...words]
}
