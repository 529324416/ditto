/**
 * Notes document tags.
 *
 * Normal tags are plain tokens (for example `prompt`, `code` or
 * `model:qwen-image`). System tags keep a reserved, collision-proof prefix and
 * are stored in the same tag list so favourites and status use the same data
 * path as every other tag.
 */

export const NOTES_SYSTEM_TAG_PREFIX = '___systag___'
export const NOTES_FAVORITE_TAG = '___systag___fav'
export const NOTES_STATUS_TAG_PREFIX = '___systag___status:'
export const NOTES_MAX_TAG_LENGTH = 120

const INVALID_TAG_CHARS = /[\s,#\u0000-\u001f\u007f]/

/** Normalizes one stored tag. A leading `#` is accepted and removed. */
export function normalizeNotesTag(value: unknown): string | null {
  if (typeof value !== 'string') return null
  let tag = value.trim()
  if (tag.startsWith('#')) tag = tag.slice(1).trim()
  if (!tag || tag.length > NOTES_MAX_TAG_LENGTH) return null
  if (INVALID_TAG_CHARS.test(tag)) return null
  return tag
}

/** Normalizes a tag the user typed through a normal-tag editor. */
export function normalizeNotesUserTag(value: unknown): string | null {
  const tag = normalizeNotesTag(value)
  if (!tag || isNotesSystemTag(tag)) return null
  return tag
}

/** Accepts an array (or a comma/whitespace separated string) of tags. */
export function normalizeNotesTags(value: unknown): string[] {
  const raw =
    typeof value === 'string'
      ? value.split(/[\s,]+/)
      : Array.isArray(value)
        ? value
        : []
  const result: string[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const tag = normalizeNotesTag(item)
    if (!tag || seen.has(tag)) continue
    seen.add(tag)
    result.push(tag)
  }
  return result
}

export function isNotesSystemTag(tag: string): boolean {
  return tag.startsWith(NOTES_SYSTEM_TAG_PREFIX)
}

export function isNotesFavoriteTag(tag: string): boolean {
  return tag === NOTES_FAVORITE_TAG
}

export function notesStatusValue(tag: string): string | null {
  if (!tag.startsWith(NOTES_STATUS_TAG_PREFIX)) return null
  const value = tag.slice(NOTES_STATUS_TAG_PREFIX.length)
  return value && normalizeNotesTag(value) === value ? value : null
}

export function isNotesStatusTag(tag: string): boolean {
  return notesStatusValue(tag) !== null
}

export function makeNotesStatusTag(value: unknown): string | null {
  const normalized = normalizeNotesTag(value)
  if (!normalized || normalized.startsWith(NOTES_SYSTEM_TAG_PREFIX)) return null
  return `${NOTES_STATUS_TAG_PREFIX}${normalized}`
}

export function notesUserTags(tags: readonly string[]): string[] {
  return tags.filter((tag) => !isNotesSystemTag(tag))
}

export function notesSystemTags(tags: readonly string[]): string[] {
  return tags.filter((tag) => isNotesSystemTag(tag))
}

export function addNotesTag(tags: readonly string[], tag: unknown): string[] {
  const normalized = normalizeNotesTag(tag)
  if (!normalized || tags.includes(normalized)) return [...tags]
  return [...tags, normalized]
}

export function removeNotesTag(tags: readonly string[], tag: unknown): string[] {
  const normalized = normalizeNotesTag(tag)
  if (!normalized) return [...tags]
  return tags.filter((item) => item !== normalized)
}

export function toggleNotesTag(
  tags: readonly string[],
  tag: unknown,
  enabled?: boolean
): string[] {
  const normalized = normalizeNotesTag(tag)
  if (!normalized) return [...tags]
  const has = tags.includes(normalized)
  const shouldAdd = enabled ?? !has
  if (shouldAdd && !has) return [...tags, normalized]
  if (!shouldAdd && has) return tags.filter((item) => item !== normalized)
  return [...tags]
}

export function setNotesFavoriteTag(
  tags: readonly string[],
  favorite: boolean
): string[] {
  return toggleNotesTag(tags, NOTES_FAVORITE_TAG, favorite)
}

export function setNotesStatusTag(
  tags: readonly string[],
  value: unknown
): string[] {
  const withoutStatus = tags.filter((tag) => !tag.startsWith(NOTES_STATUS_TAG_PREFIX))
  if (value === null || value === undefined || String(value).trim() === '') {
    return withoutStatus
  }
  const next = makeNotesStatusTag(value)
  return next ? [...withoutStatus, next] : withoutStatus
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Reads the `tags` array from a Canvas / Timeline JSON text. */
export function readNotesJsonTags(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return []
    return normalizeNotesTags(parsed.tags)
  } catch {
    return []
  }
}

/**
 * Writes the `tags` array into a JSON document while keeping every other
 * field intact. Invalid JSON is returned unchanged so the caller cannot
 * silently destroy an unparsable file.
 */
export function writeNotesJsonTags(raw: string, tags: readonly string[]): string {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return raw
  }
  if (!isRecord(parsed)) return raw
  const normalized = normalizeNotesTags(tags)
  if (normalized.length > 0) parsed.tags = normalized
  else delete parsed.tags
  return `${JSON.stringify(parsed, null, 2)}\n`
}

