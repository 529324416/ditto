/**
 * Ditto Link — the in-app address of a Ditto object.
 *
 *   ditto://<module>/<kind>/<id>
 *
 *   ditto://tasks/task/<taskId>
 *   ditto://tasks/project/<projectId>
 *   ditto://notes/file/<workspace-relative path>
 *   ditto://files/file/<fileId>
 *   ditto://files/folder/<folderId>
 *   ditto://scripts/script/<scriptId>
 *
 * A link is workspace-scoped: ids and paths only resolve inside the workspace
 * that created them, so a note imported from another workspace keeps its links
 * but they resolve to nothing (the UI shows a MISSING card). Nothing here
 * navigates on its own — the renderer registry decides what a module + kind
 * means and whether the target still exists.
 *
 * `ditto://` is also the packaged renderer's asset scheme (`ditto://app/...`).
 * The `app` host stays reserved for assets and never parses as a link; the
 * protocol handler refuses every other host so a link can never expose files.
 *
 * Keep this file free of Electron and Node imports: the main process, preload
 * and renderer all share it, and the unit tests run it on plain Node.
 */

export const DITTO_LINK_SCHEME = 'ditto'
export const DITTO_LINK_PREFIX = 'ditto://'
/**
 * Built-in asset host of the packaged renderer. Deliberately absent from
 * `DITTO_LINK_MODULES`, so `ditto://app/...` can never parse as a link.
 */
export const DITTO_LINK_ASSET_HOST = 'app'
/** Whole-link ceiling; notes paths are the only long ids in practice. */
export const DITTO_LINK_MAX_LENGTH = 1024
/** Decoded id ceiling (a notes path counts its separators). */
export const DITTO_LINK_MAX_ID_LENGTH = 512
/** One decoded segment ceiling; notes file names already cap at 120. */
export const DITTO_LINK_MAX_SEGMENT_LENGTH = 255

/** Modules that own link targets today. Future modules append here. */
export const DITTO_LINK_MODULES = ['tasks', 'notes', 'files', 'scripts'] as const
export type DittoLinkModule = (typeof DITTO_LINK_MODULES)[number]

export interface DittoLinkTarget {
  module: DittoLinkModule
  /** Owning module's own vocabulary (`task`, `project`, `file`, `folder`, …). */
  kind: string
  /** Decoded id; a notes path keeps its `/` separators. */
  id: string
}

/** Module and kind share one flat, lowercase vocabulary. */
const NAME_PATTERN = /^[a-z][a-z0-9-]{0,31}$/
/** Characters allowed inside a raw (still percent-encoded) segment. */
const RAW_SEGMENT_PATTERN = /^[A-Za-z0-9\-._~%!$&'()*+,;=:@]+$/
/** Characters `encodeURIComponent` leaves alone that Markdown / prose does not. */
const EXTRA_ESCAPES = /[!'()*]/g
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/

/** Trailing punctuation stripped by `extractDittoLinks`, never by `parseDittoLink`. */
const TRAILING_PUNCTUATION = /[.,;:!?。，、；：！？]+$/

export function isDittoLinkModule(value: unknown): value is DittoLinkModule {
  return typeof value === 'string' && (DITTO_LINK_MODULES as readonly string[]).includes(value)
}

/**
 * Canonical percent-encoding for one id segment. Parentheses must be escaped:
 * the stored form is a Markdown link destination, and a raw `)` would end it
 * early (`[note](ditto://notes/file/a(1).md)`). Upper-case hex keeps equal
 * links byte-identical, which `decodeSegment` enforces on the way back in.
 */
function encodeSegment(value: string): string {
  return encodeURIComponent(value).replace(
    EXTRA_ESCAPES,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  )
}

function isSafeDecodedSegment(value: string): boolean {
  if (!value || value.length > DITTO_LINK_MAX_SEGMENT_LENGTH) return false
  if (value === '.' || value === '..') return false
  if (CONTROL_CHARACTERS.test(value)) return false
  // `/` and `\` are separators: a decoded one would make the id ambiguous.
  return !value.includes('/') && !value.includes('\\')
}

function decodeSegment(raw: string): string | null {
  if (!RAW_SEGMENT_PATTERN.test(raw)) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return null
  }
  if (!isSafeDecodedSegment(decoded)) return null
  // Only the canonical spelling is accepted, so `%2f`, `%2F` and `%252F`
  // cannot produce three ids for what looks like one link.
  return encodeSegment(decoded) === raw ? decoded : null
}

/**
 * Parses and normalizes a Ditto Link. Returns null for anything that is not a
 * well-formed, canonical, known-module link — including asset URLs such as
 * `ditto://app/index.html`.
 */
export function parseDittoLink(value: unknown): DittoLinkTarget | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw || raw.length > DITTO_LINK_MAX_LENGTH) return null
  if (!/^ditto:\/\//i.test(raw)) return null

  const segments = raw.slice(DITTO_LINK_PREFIX.length).split('/')
  if (segments.length < 3) return null

  const module = segments[0].toLowerCase()
  if (!isDittoLinkModule(module)) return null

  const kind = segments[1].toLowerCase()
  if (!NAME_PATTERN.test(kind)) return null

  const idSegments: string[] = []
  for (const segment of segments.slice(2)) {
    const decoded = decodeSegment(segment)
    if (!decoded) return null
    idSegments.push(decoded)
  }

  const id = idSegments.join('/')
  if (!id || id.length > DITTO_LINK_MAX_ID_LENGTH) return null

  return { module, kind, id }
}

/** Serializes a target back to its canonical stored form, or null if invalid. */
export function formatDittoLink(target: DittoLinkTarget | null | undefined): string | null {
  if (!target) return null
  const { module, kind, id } = target
  if (!isDittoLinkModule(module)) return null
  if (!NAME_PATTERN.test(kind)) return null
  if (typeof id !== 'string' || !id || id.length > DITTO_LINK_MAX_ID_LENGTH) return null

  const encoded: string[] = []
  for (const segment of id.split('/')) {
    if (!isSafeDecodedSegment(segment)) return null
    encoded.push(encodeSegment(segment))
  }

  const link = `${DITTO_LINK_PREFIX}${module}/${kind}/${encoded.join('/')}`
  return link.length <= DITTO_LINK_MAX_LENGTH ? link : null
}

export function isDittoLink(value: unknown): value is string {
  return parseDittoLink(value) !== null
}

/**
 * Canonical string for equality / dedupe. Two spellings of the same target
 * (`ditto://tasks/task/ABC` and `ditto://tasks/task/abc`) are different ids,
 * but re-encoded escapes are folded.
 */
export function dittoLinkKey(
  value: string | DittoLinkTarget | null | undefined
): string | null {
  const target = typeof value === 'string' ? parseDittoLink(value) : value ?? null
  return formatDittoLink(target)
}

/** Candidate scan; encoded ids never contain spaces or brackets. A scheme
 * prefix must not be glued to a URL path (`https://x/ditto://…` is not a link). */
const LINK_CANDIDATE = /(?<![A-Za-z0-9/._-])ditto:\/\/[^\s<>"'`()[\]{}]+/gi

/**
 * Every distinct Ditto Link mentioned in a Markdown / plain-text body, in
 * first-seen order. Fenced `ditto-card` blocks are included on purpose: a card
 * is a link. Backlink scanning is the first consumer.
 */
export function extractDittoLinks(text: unknown): DittoLinkTarget[] {
  if (typeof text !== 'string' || !text) return []
  const result: DittoLinkTarget[] = []
  const seen = new Set<string>()

  for (const match of text.matchAll(LINK_CANDIDATE)) {
    const target = parseDittoLink(match[0].replace(TRAILING_PUNCTUATION, ''))
    if (!target) continue
    const key = formatDittoLink(target)
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(target)
  }
  return result
}
