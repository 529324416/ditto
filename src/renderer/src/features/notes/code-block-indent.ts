/**
 * Language-aware indentation for Notes fenced code blocks.
 *
 * These are front-end heuristics, not a parser: only the current line is
 * inspected. Brace / bracket / parenthesis openers add one level; colon blocks
 * (Python / YAML / Nim), shell `then` / `do`, and Ruby / Lua / Elixir / Julia
 * `end` blocks are recognised by the language attached to the fence. The
 * language aliases below mirror the ones highlight.js accepts.
 */

const COLON_LANGUAGES = new Set(['python', 'python-repl', 'yaml', 'nim'])
const SHELL_LANGUAGES = new Set(['bash', 'shell', 'zsh', 'sh', 'fish'])
const END_LANGUAGES = new Set(['ruby', 'crystal', 'lua', 'elixir', 'erlang', 'julia'])
const VB_LANGUAGES = new Set(['vbnet', 'vb'])

const LANGUAGE_ALIASES: Record<string, string> = {
  py: 'python',
  python3: 'python',
  yml: 'yaml',
  rb: 'ruby',
  jl: 'julia',
  ex: 'elixir',
  exs: 'elixir',
  erl: 'erlang',
  cr: 'crystal',
  sh: 'shell',
  ps1: 'powershell',
  pwsh: 'powershell',
  vb: 'vbnet'
}

export interface CodeBlockLineInfo {
  lineStart: number
  lineEnd: number
  leading: string
  prefix: string
  rest: string
}

export interface CodeBlockEnterIndent {
  handled: boolean
  indent: string
}

export interface CodeBlockDedent {
  handled: boolean
  remove: number
}

export function codeBlockLineInfo(text: string, offset: number): CodeBlockLineInfo {
  const safeOffset = Math.max(0, Math.min(offset, text.length))
  const lineStart = safeOffset === 0 ? 0 : text.lastIndexOf('\n', safeOffset - 1) + 1
  const newline = text.indexOf('\n', lineStart)
  const lineEnd = newline === -1 ? text.length : newline
  const line = text.slice(lineStart, lineEnd)
  return {
    lineStart,
    lineEnd,
    leading: line.match(/^[ \t]*/)?.[0] ?? '',
    prefix: text.slice(lineStart, safeOffset),
    rest: text.slice(safeOffset, lineEnd)
  }
}

/** One indentation level, preferring a tab when the current line already uses one. */
export function codeIndentUnit(leading: string, tabSize: number): string {
  return leading.includes('\t') ? '\t' : ' '.repeat(Math.max(1, tabSize))
}

/** Remove one indentation level from a whitespace-only prefix. */
export function dedentCodeLine(leading: string, tabSize: number): string {
  if (!leading) return ''
  const unit = codeIndentUnit(leading, tabSize)
  const remove = unit === '\t' ? 1 : Math.min(leading.length, Math.max(1, tabSize))
  return leading.slice(0, leading.length - remove)
}

function normalizedLanguage(language: string | null | undefined): string {
  const raw = (language ?? '').toLowerCase()
  return LANGUAGE_ALIASES[raw] ?? raw
}

function languageOpens(trimmed: string, language: string): boolean {
  if (/[{\[(]\s*$/.test(trimmed)) return true
  if (/^(case\b.*|default|public|private|protected|signals|slots)\s*:$/.test(trimmed)) {
    return true
  }
  if (COLON_LANGUAGES.has(language) && /:\s*$/.test(trimmed)) return true
  if (language === 'nim' && /=\s*$/.test(trimmed)) return true

  if (SHELL_LANGUAGES.has(language)) {
    if (/(?:^|\s)(then|do)\s*$/.test(trimmed)) return true
    if (/^(else|elif)\b/.test(trimmed)) return true
    if (/^case\b.*\bin\s*$/.test(trimmed)) return true
  }

  if (END_LANGUAGES.has(language)) {
    if (/(?:^|\s)(do|then|begin|of)\s*$/.test(trimmed)) return true
    if (/\bdo\b/.test(trimmed)) return true
    if (
      /^(def|defp|defmodule|class|module|if|unless|while|for|case|begin|function|struct|macro|test|let|else|elsif|elseif|when|rescue|ensure)\b/.test(
        trimmed
      )
    ) {
      return true
    }
    // Lua's `local function name()` and Ruby's `foo do |x|` do not end with the
    // keyword that opens the block.
    if (language === 'lua' && /^(local\s+)?function\b/.test(trimmed)) return true
    if (language === 'lua' && /^repeat\b/.test(trimmed)) return true
    if (language !== 'lua' && /^until\b/.test(trimmed)) return true
    if (
      (language === 'elixir' || language === 'erlang') &&
      /->\s*$/.test(trimmed)
    ) {
      return true
    }
  }

  if (VB_LANGUAGES.has(language)) {
    if (
      /^(if|for|while|select|case|try|using|with|sub|function|class|module|else|elseif|do)\b/i.test(
        trimmed
      )
    ) {
      return true
    }
  }

  return false
}

function languageCloses(trimmed: string, language: string): boolean {
  if (SHELL_LANGUAGES.has(language) && /^(fi|done|esac)\b/.test(trimmed)) return true
  if (END_LANGUAGES.has(language) && /^end\b/.test(trimmed)) return true
  if (language === 'lua' && /^until\b/.test(trimmed)) return true
  if (VB_LANGUAGES.has(language) && /^(end|next|wend|loop)\b/i.test(trimmed)) return true
  return false
}

/**
 * Indentation for the line created by Enter. `offset` is the cursor offset
 * inside the code block's text.
 */
export function nextCodeBlockLineIndent(
  text: string,
  offset: number,
  language: string | null | undefined,
  tabSize: number
): CodeBlockEnterIndent {
  const { leading, prefix, rest } = codeBlockLineInfo(text, offset)
  if (!prefix.trim() && rest.trim()) {
    // Enter at the beginning of a line that still has content: let ProseMirror
    // split it normally instead of adding another copy of the line's whitespace.
    return { handled: false, indent: leading }
  }

  const trimmed = prefix.replace(/[ \t]+$/, '')
  if (!trimmed) {
    return { handled: leading.length > 0, indent: leading }
  }

  const normalized = normalizedLanguage(language)
  if (languageOpens(trimmed, normalized)) {
    return { handled: true, indent: leading + codeIndentUnit(leading, tabSize) }
  }
  if (languageCloses(trimmed, normalized)) {
    return { handled: true, indent: dedentCodeLine(leading, tabSize) }
  }
  return { handled: leading.length > 0, indent: leading }
}

/**
 * How many whitespace characters to remove when the user types a closing
 * bracket at the start of an indented line. The caller replaces that whitespace
 * with the bracket.
 */
export function closingCodeDedent(
  text: string,
  offset: number,
  tabSize: number
): CodeBlockDedent {
  const { leading, prefix, rest } = codeBlockLineInfo(text, offset)
  if (rest.trim()) return { handled: false, remove: 0 }
  if (prefix.length !== leading.length) return { handled: false, remove: 0 }
  if (!/^[ \t]+$/.test(prefix)) return { handled: false, remove: 0 }
  const next = dedentCodeLine(prefix, tabSize)
  if (next === prefix) return { handled: false, remove: 0 }
  return { handled: true, remove: prefix.length - next.length }
}
