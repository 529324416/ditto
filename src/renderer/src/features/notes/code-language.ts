/**
 * Remembers the language last chosen for a Notes code block so a newly inserted
 * block can start with it. This is a machine-level editor preference, not
 * Workspace data: existing fences are never rewritten and PLAIN clears the
 * memory.
 */
const STORAGE_KEY = 'ditto:notes:last-code-language'

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function normalizeLanguage(language: string | null | undefined): string {
  return typeof language === 'string' ? language.trim() : ''
}

export function readLastCodeBlockLanguage(): string | null {
  return normalizeLanguage(storage()?.getItem(STORAGE_KEY)) || null
}

export function rememberCodeBlockLanguage(language: string | null | undefined): void {
  const value = normalizeLanguage(language)
  try {
    if (value) storage()?.setItem(STORAGE_KEY, value)
    else storage()?.removeItem(STORAGE_KEY)
  } catch {
    // An editor preference must never block editing.
  }
}
