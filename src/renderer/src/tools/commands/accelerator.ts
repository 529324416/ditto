/**
 * Electron-accelerator parsing, matching and display.
 *
 * Bindings are stored as Electron accelerator strings (`CommandOrControl+K`)
 * so the main process can hand them straight to `globalShortcut`. The renderer
 * only needs a small deterministic parser to match `keydown` events and to
 * render readable labels; it never writes a second storage format.
 */

export type CommandPlatform = 'win32' | 'darwin' | 'linux'

export interface CommandKeyboardEvent {
  key: string
  code?: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  isComposing?: boolean
}

export interface ParsedAccelerator {
  ctrl: boolean
  meta: boolean
  alt: boolean
  shift: boolean
  /** Canonical key token: `K`, `F2`, `Space`, `ArrowUp`, … */
  key: string
}

const MODIFIER_TOKENS: Record<string, 'ctrl' | 'meta' | 'alt' | 'shift' | 'primary'> = {
  commandorcontrol: 'primary',
  cmdorctrl: 'primary',
  control: 'ctrl',
  ctrl: 'ctrl',
  command: 'meta',
  cmd: 'meta',
  meta: 'meta',
  super: 'meta',
  alt: 'alt',
  option: 'alt',
  shift: 'shift'
}

const NAMED_KEYS: Record<string, string> = {
  space: 'Space',
  spacebar: 'Space',
  tab: 'Tab',
  escape: 'Escape',
  esc: 'Escape',
  enter: 'Enter',
  return: 'Enter',
  backspace: 'Backspace',
  delete: 'Delete',
  del: 'Delete',
  insert: 'Insert',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight'
}

/** Punctuation is matched through `KeyboardEvent.code`, which is layout-stable. */
const PUNCTUATION_KEYS: Record<string, string> = {
  comma: 'Comma',
  period: 'Period',
  slash: 'Slash',
  backslash: 'Backslash',
  semicolon: 'Semicolon',
  quote: 'Quote',
  bracketleft: 'BracketLeft',
  bracketright: 'BracketRight',
  minus: 'Minus',
  equal: 'Equal',
  backquote: 'Backquote'
}

const DISPLAY_TOKENS: Record<string, string> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  PageUp: 'PGUP',
  PageDown: 'PGDN',
  Backspace: 'BKSP',
  Escape: 'ESC',
  Enter: 'ENTER',
  Delete: 'DELETE',
  Insert: 'INSERT',
  Space: 'SPACE',
  Tab: 'TAB',
  Home: 'HOME',
  End: 'END'
}

/** Keys that belong to text editing even when they carry a modifier. */
const EDITING_KEYS = new Set([
  'Backspace',
  'Delete',
  'Enter',
  'Tab',
  'Space',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageUp',
  'PageDown'
])

function canonicalKeyToken(value: string): string | null {
  const token = value.trim()
  if (!token) return null
  if (token.length === 1 && /[a-z0-9]/i.test(token)) return token.toUpperCase()
  if (/^f(?:[1-9]|1[0-9]|2[0-4])$/i.test(token)) return token.toUpperCase()
  const named = NAMED_KEYS[token.toLowerCase()]
  if (named) return named
  const punctuation = PUNCTUATION_KEYS[token.toLowerCase()]
  if (punctuation) return punctuation
  return null
}

export function parseAccelerator(
  value: string | null | undefined,
  platform: CommandPlatform
): ParsedAccelerator | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const parsed: ParsedAccelerator = {
    ctrl: false,
    meta: false,
    alt: false,
    shift: false,
    key: ''
  }

  for (const raw of value.split('+')) {
    const token = raw.trim()
    if (!token) return null
    const modifier = MODIFIER_TOKENS[token.toLowerCase()]
    if (modifier === 'primary') {
      if (platform === 'darwin') parsed.meta = true
      else parsed.ctrl = true
      continue
    }
    if (modifier) {
      parsed[modifier] = true
      continue
    }
    const key = canonicalKeyToken(token)
    if (!key || parsed.key) return null
    parsed.key = key
  }

  if (!parsed.key) return null
  return parsed
}

export function canonicalAccelerator(
  value: string | null | undefined,
  platform: CommandPlatform
): string | null {
  const parsed = parseAccelerator(value, platform)
  if (!parsed) return null
  return [
    parsed.ctrl ? 'ctrl' : '',
    parsed.meta ? 'meta' : '',
    parsed.alt ? 'alt' : '',
    parsed.shift ? 'shift' : '',
    parsed.key.toLowerCase()
  ]
    .filter(Boolean)
    .join('+')
}

export function isFKey(key: string): boolean {
  return /^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key)
}

function eventKeyToken(event: CommandKeyboardEvent): string | null {
  if (event.code) {
    const code = event.code
    if (/^Key[A-Z]$/.test(code)) return code.slice(3)
    if (/^Digit[0-9]$/.test(code)) return code.slice(5)
    if (/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(code)) return code
    if (code === 'Space') return 'Space'
    if (/^(Arrow|Page|Home|End|Insert|Delete|Backspace|Enter|Tab|Escape)/.test(code)) {
      return NAMED_KEYS[code.toLowerCase()] ?? code
    }
    if (PUNCTUATION_KEYS[code.toLowerCase()]) {
      return PUNCTUATION_KEYS[code.toLowerCase()]
    }
  }
  if (event.key === ' ') return 'Space'
  if (event.key.length === 1) {
    if (/[a-z0-9]/i.test(event.key)) return event.key.toUpperCase()
    return null
  }
  return NAMED_KEYS[event.key.toLowerCase()] ?? null
}

export function acceleratorMatches(
  value: string | null | undefined,
  event: CommandKeyboardEvent,
  platform: CommandPlatform
): boolean {
  const parsed = parseAccelerator(value, platform)
  if (!parsed) return false
  if (
    parsed.ctrl !== event.ctrlKey ||
    parsed.meta !== event.metaKey ||
    parsed.alt !== event.altKey ||
    parsed.shift !== event.shiftKey
  ) {
    return false
  }
  return eventKeyToken(event) === parsed.key
}

/**
 * True when the binding would otherwise be a normal text-editing key. The
 * dispatcher lets the focused editor keep those unless a command opts in.
 */
export function isEditingBinding(
  value: string | null | undefined,
  platform: CommandPlatform
): boolean {
  const parsed = parseAccelerator(value, platform)
  if (!parsed) return false
  if (EDITING_KEYS.has(parsed.key)) return true
  const hasModifier = parsed.ctrl || parsed.meta || parsed.alt
  return !hasModifier && !isFKey(parsed.key)
}

/**
 * Converts a recorded key press into a binder string. Plain letters and digits
 * are rejected: an app-wide shortcut on a bare letter would steal normal typing.
 */
export function captureAcceleratorFromEvent(
  event: CommandKeyboardEvent,
  platform: CommandPlatform
): string | null {
  if (event.isComposing) return null
  const key = eventKeyToken(event)
  if (!key) return null
  const modifier = event.ctrlKey || event.metaKey || event.altKey
  if (!modifier && !isFKey(key)) return null

  const tokens: string[] = []
  if (event.ctrlKey) tokens.push('Ctrl')
  if (event.metaKey) tokens.push(platform === 'darwin' ? 'Command' : 'Meta')
  if (event.altKey) tokens.push('Alt')
  if (event.shiftKey) tokens.push('Shift')
  tokens.push(key)
  return tokens.join('+')
}

export function formatAccelerator(
  value: string | null | undefined,
  platform: CommandPlatform
): string {
  if (!value) return ''
  const parsed = parseAccelerator(value, platform)
  if (!parsed) return value.toUpperCase()
  const tokens: string[] = []
  if (parsed.ctrl) tokens.push('CTRL')
  if (parsed.meta) tokens.push(platform === 'darwin' ? 'CMD' : 'META')
  if (parsed.alt) tokens.push('ALT')
  if (parsed.shift) tokens.push('SHIFT')
  tokens.push(DISPLAY_TOKENS[parsed.key] ?? parsed.key)
  return tokens.join(' ')
}
