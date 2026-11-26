/**
 * Scripts module contract shared by the renderer, preload and main process.
 *
 * Definitions are Workspace data (`<workspace>/scripts/.ditto/scripts.json`), so
 * a script can arrive through Folder cloud, Git cloud or a `.ditto` import. Trust
 * is machine-local (`<userData>/scripts/trust.json`): it records the exact script
 * content plus execution spec the user approved on this machine. Anything else is
 * "unknown" and cannot run, not from the page, the palette or a global shortcut.
 *
 * Engine-neutral on purpose: the module is called Scripts, not Python. Only the
 * `python` engine exists in schema 1.
 */

export const SCRIPTS_SCHEMA_VERSION = 1
export const SCRIPTS_TRUST_SCHEMA_VERSION = 1
export const SCRIPTS_DIR_NAME = 'scripts'
export const SCRIPTS_META_DIR = '.ditto'
export const SCRIPTS_INDEX_FILE = 'scripts.json'
export const SCRIPTS_TRUST_FILE = 'trust.json'
export const SCRIPTS_LINKS_FILE = 'links.json'

export const SCRIPT_COMMAND_PREFIX = 'script.'

export const SCRIPTS_MAX_SCRIPTS = 200
export const SCRIPT_ID_MIN_LENGTH = 8
export const SCRIPT_ID_MAX_LENGTH = 64
export const SCRIPT_NAME_MAX_LENGTH = 80
export const SCRIPT_DESCRIPTION_MAX_LENGTH = 500
export const SCRIPT_ENTRY_MAX_LENGTH = 200
export const SCRIPT_MAX_DIR_DEPTH = 4
export const SCRIPT_ARGS_MAX_COUNT = 32
export const SCRIPT_ARG_MAX_LENGTH = 1024
export const SCRIPT_ENV_MAX_ENTRIES = 32
export const SCRIPT_ENV_NAME_MAX_LENGTH = 64
export const SCRIPT_ENV_VALUE_MAX_LENGTH = 4096
export const SCRIPT_TIMEOUT_DEFAULT_MS = 60_000
export const SCRIPT_TIMEOUT_MIN_MS = 1_000
export const SCRIPT_TIMEOUT_MAX_MS = 60 * 60 * 1000
export const SCRIPT_ORDER_MAX = 9_999
export const SCRIPT_TRUST_MAX_ENTRIES = 500
export const SCRIPT_FINGERPRINT_LENGTH = 64

/** Runner keeps this much per stream; output beyond it is dropped, never buffered. */
export const SCRIPT_OUTPUT_MAX_BYTES = 64 * 1024
/** Machine-level run history retained per script. */
export const SCRIPT_RUN_HISTORY_LIMIT = 20
export const SCRIPT_RUN_HISTORY_MAX_BYTES = 256 * 1024
export const SCRIPT_PIP_TIMEOUT_MS = 10 * 60 * 1000

/** Bounds for hashing a managed script directory; larger trees must be linked. */
export const SCRIPT_DIR_MAX_FILES = 200
export const SCRIPT_DIR_MAX_BYTES = 20 * 1024 * 1024
export const SCRIPT_IMPORT_CHECK_TIMEOUT_MS = 5 * 1000
export const SCRIPT_RUN_MAX_TIMEOUT_MS = 60 * 60 * 1000

export const SCRIPT_ENGINES = ['python'] as const
export type ScriptEngine = (typeof SCRIPT_ENGINES)[number]

export const SCRIPT_MODES = ['managed', 'linked'] as const
/** `managed` lives in `scripts/<id>/`; `linked` points at a machine-local file. */
export type ScriptMode = (typeof SCRIPT_MODES)[number]

export const SCRIPT_CWD_MODES = ['script', 'workspace'] as const
export type ScriptCwd = (typeof SCRIPT_CWD_MODES)[number]

export const SCRIPT_APPROVAL_VIA = ['local', 'manual'] as const
export type ScriptApprovalVia = (typeof SCRIPT_APPROVAL_VIA)[number]

/** One entry in the Workspace script document. */
export interface ScriptEntry {
  id: string
  name: string
  description: string
  engine: ScriptEngine
  mode: ScriptMode
  /**
   * Managed scripts: entry path relative to `scripts/<id>/`, e.g. `main.py`.
   * Linked scripts: empty string; the machine-local path lives in `links.json`.
   */
  entry: string
  args: string[]
  cwd: ScriptCwd
  env: Record<string, string>
  timeoutMs: number
  /** Deployed scripts join the command catalog and can own a global shortcut. */
  deploy: boolean
  order: number
  createdAt: string
  updatedAt: string
}

export interface ScriptsDocument {
  schemaVersion: number
  scripts: ScriptEntry[]
}

/** One approved content + execution spec. Machine-local, never synced. */
export interface ScriptTrustEntry {
  fingerprint: string
  name: string
  approvedAt: string
  approvedVia: ScriptApprovalVia
}

export interface ScriptTrustDocument {
  schemaVersion: number
  entries: ScriptTrustEntry[]
}

/**
 * Renderer / page state for one script. `trusted` means the computed fingerprint
 * is in the machine ledger; `missing` means the entry file or linked path cannot
 * be resolved; `unknown` means the content arrived from outside and still needs
 * the user's approval.
 */
export type ScriptTrustState = 'trusted' | 'unknown' | 'missing'

/** One row of the Scripts page: the persisted record plus derived machine state. */
export interface ScriptEntryState {
  script: ScriptEntry
  trust: ScriptTrustState
  running: boolean
}

export interface ScriptsState {
  document: ScriptsDocument
  entries: ScriptEntryState[]
}

/**
 * What the page sends back. `content` is only present when the user saved from
 * the editor; that is what makes an edit an explicit local approval.
 */
export interface ScriptDraft {
  id?: string
  name?: string
  description?: string
  engine?: ScriptEngine
  mode?: ScriptMode
  entry?: string
  args?: string[]
  cwd?: ScriptCwd
  env?: Record<string, string>
  timeoutMs?: number
  deploy?: boolean
  order?: number
  content?: string
}

export interface ScriptEntryFile {
  content: string
  /** Linked scripts are the only case where the page needs a host path. */
  path: string | null
  exists: boolean
}

export interface ScriptRunRecord {
  runId: string
  scriptId: string
  startedAt: string
  durationMs: number
  exitCode: number | null
  timedOut: boolean
  stdout: string
  stderr: string
}

export type ScriptRunError = 'unknown' | 'missing' | 'env' | 'busy' | 'failed'

export interface ScriptRunOutcome {
  ok: boolean
  error?: ScriptRunError
  message?: string
  run?: ScriptRunRecord
}

export interface ScriptImportCheck {
  thirdParty: string[]
  missing: string[]
}

const SCRIPT_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const FINGERPRINT_PATTERN = /^[a-f0-9]{64}$/
const ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/
const RESERVED_ENV_PREFIXES = ['DITTO_', 'PYTHON']

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  return value.replace(CONTROL_CHARACTERS, ' ').trim().slice(0, maxLength)
}

function normalizeDate(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const time = Date.parse(value)
  if (!Number.isFinite(time)) return fallback
  return new Date(time).toISOString()
}

function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function isScriptId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= SCRIPT_ID_MIN_LENGTH &&
    value.length <= SCRIPT_ID_MAX_LENGTH &&
    SCRIPT_ID_PATTERN.test(value)
  )
}

export function isScriptEngine(value: unknown): value is ScriptEngine {
  return (SCRIPT_ENGINES as readonly string[]).includes(value as string)
}

export function isScriptMode(value: unknown): value is ScriptMode {
  return (SCRIPT_MODES as readonly string[]).includes(value as string)
}

export function isScriptCwd(value: unknown): value is ScriptCwd {
  return (SCRIPT_CWD_MODES as readonly string[]).includes(value as string)
}

export function isScriptFingerprint(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length === SCRIPT_FINGERPRINT_LENGTH &&
    FINGERPRINT_PATTERN.test(value)
  )
}

/**
 * Managed entry paths are relative, forward-slash, depth-limited and may not
 * escape the script directory. The main process validates the resolved absolute
 * path again before spawning.
 */
export function isScriptEntryPath(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (!value || value.length > SCRIPT_ENTRY_MAX_LENGTH) return false
  if (value.includes('\\') || value.includes('\0')) return false
  if (value.startsWith('/')) return false
  const parts = value.split('/')
  if (parts.length > SCRIPT_MAX_DIR_DEPTH) return false
  return parts.every(
    (part) => part.length > 0 && part !== '.' && part !== '..' && !part.startsWith('.')
  )
}

/** Env names are plain identifiers; Ditto reserves its own prefix and Python's. */
export function isScriptEnvName(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (value.length === 0 || value.length > SCRIPT_ENV_NAME_MAX_LENGTH) return false
  if (!ENV_NAME_PATTERN.test(value)) return false
  const upper = value.toUpperCase()
  return !RESERVED_ENV_PREFIXES.some((prefix) => upper.startsWith(prefix))
}

export function sanitizeScriptArgs(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const args: string[] = []
  for (const item of value) {
    if (args.length >= SCRIPT_ARGS_MAX_COUNT) break
    if (typeof item !== 'string') continue
    if (item.includes('\0')) continue
    const trimmed = item.slice(0, SCRIPT_ARG_MAX_LENGTH)
    args.push(trimmed)
  }
  return args
}

export function sanitizeScriptEnv(value: unknown): Record<string, string> {
  const env: Record<string, string> = {}
  let count = 0
  for (const [name, raw] of Object.entries(asRecord(value))) {
    if (count >= SCRIPT_ENV_MAX_ENTRIES) break
    if (!isScriptEnvName(name)) continue
    if (typeof raw !== 'string' || raw.includes('\0') || CONTROL_CHARACTERS.test(raw)) continue
    env[name] = raw.slice(0, SCRIPT_ENV_VALUE_MAX_LENGTH)
    count += 1
  }
  return env
}

/**
 * Never throws: a hand-edited or partly migrated document degrades to the entries
 * that can still be understood. Unknown engines are dropped rather than guessed;
 * a future engine bumps `SCRIPTS_SCHEMA_VERSION`.
 */
export function sanitizeScriptEntry(
  value: unknown,
  now = new Date().toISOString()
): ScriptEntry | null {
  const raw = asRecord(value)
  if (!isScriptId(raw.id)) return null
  const name = cleanText(raw.name, SCRIPT_NAME_MAX_LENGTH)
  if (!name) return null
  if (!isScriptEngine(raw.engine)) return null
  if (!isScriptMode(raw.mode)) return null
  const mode = raw.mode
  const entry = mode === 'managed' ? raw.entry : ''
  if (mode === 'managed' && !isScriptEntryPath(entry)) return null
  if (mode === 'managed' && raw.engine === 'python' && !String(entry).endsWith('.py')) {
    return null
  }
  const createdAt = normalizeDate(raw.createdAt, now)
  return {
    id: raw.id,
    name,
    description: cleanText(raw.description, SCRIPT_DESCRIPTION_MAX_LENGTH),
    engine: raw.engine,
    mode,
    entry: entry as string,
    args: sanitizeScriptArgs(raw.args),
    cwd: isScriptCwd(raw.cwd) ? raw.cwd : 'script',
    env: sanitizeScriptEnv(raw.env),
    timeoutMs: clampInteger(
      raw.timeoutMs,
      SCRIPT_TIMEOUT_MIN_MS,
      SCRIPT_TIMEOUT_MAX_MS,
      SCRIPT_TIMEOUT_DEFAULT_MS
    ),
    deploy: raw.deploy === true,
    order: clampInteger(raw.order, 0, SCRIPT_ORDER_MAX, 0),
    createdAt,
    updatedAt: normalizeDate(raw.updatedAt, createdAt)
  }
}

export function emptyScriptsDocument(): ScriptsDocument {
  return { schemaVersion: SCRIPTS_SCHEMA_VERSION, scripts: [] }
}

export function sanitizeScriptsDocument(value: unknown): ScriptsDocument {
  const raw = asRecord(value)
  const scripts: ScriptEntry[] = []
  const seen = new Set<string>()
  for (const item of Array.isArray(raw.scripts) ? raw.scripts : []) {
    if (scripts.length >= SCRIPTS_MAX_SCRIPTS) break
    const entry = sanitizeScriptEntry(item)
    if (!entry || seen.has(entry.id)) continue
    seen.add(entry.id)
    scripts.push(entry)
  }
  return { schemaVersion: SCRIPTS_SCHEMA_VERSION, scripts }
}

export function emptyScriptTrustDocument(): ScriptTrustDocument {
  return { schemaVersion: SCRIPTS_TRUST_SCHEMA_VERSION, entries: [] }
}

/**
 * The ledger is an allow-list of fingerprints. Duplicates collapse to the newest
 * approval so repeated imports of the same content do not grow the file.
 */
export function sanitizeScriptTrustDocument(value: unknown): ScriptTrustDocument {
  const raw = asRecord(value)
  const byFingerprint = new Map<string, ScriptTrustEntry>()
  for (const item of Array.isArray(raw.entries) ? raw.entries : []) {
    const record = asRecord(item)
    if (!isScriptFingerprint(record.fingerprint)) continue
    if (!(SCRIPT_APPROVAL_VIA as readonly string[]).includes(record.approvedVia as string)) continue
    const entry: ScriptTrustEntry = {
      fingerprint: record.fingerprint,
      name: cleanText(record.name, SCRIPT_NAME_MAX_LENGTH),
      approvedAt: normalizeDate(record.approvedAt, new Date(0).toISOString()),
      approvedVia: record.approvedVia as ScriptApprovalVia
    }
    byFingerprint.set(entry.fingerprint, entry)
  }
  const entries = [...byFingerprint.values()].slice(-SCRIPT_TRUST_MAX_ENTRIES)
  return { schemaVersion: SCRIPTS_TRUST_SCHEMA_VERSION, entries }
}

/**
 * Input for the approval fingerprint. The main process hashes the returned string
 * with sha256; freshness caches live there because only main can read files.
 *
 * The fingerprint covers everything that changes what runs: engine, mode, entry
 * path, the sorted `relativePath:sha256` list of every file in a managed script
 * directory, the linked path, argv, cwd, env and the timeout. Display-only fields
 * (name, description, order, deploy) are deliberately excluded so renaming or
 * deploying an approved script does not ask for approval again.
 */
export interface ScriptFingerprintInput {
  engine: ScriptEngine
  mode: ScriptMode
  entry: string
  files: readonly string[]
  linkedPath: string
  args: readonly string[]
  cwd: ScriptCwd
  env: Readonly<Record<string, string>>
  timeoutMs: number
}

export function scriptFingerprintSource(input: ScriptFingerprintInput): string {
  const env = Object.keys(input.env)
    .sort()
    .map((name) => [name, input.env[name] ?? ''])
  return JSON.stringify({
    engine: input.engine,
    mode: input.mode,
    entry: input.entry,
    files: [...input.files],
    linkedPath: input.mode === 'linked' ? input.linkedPath : '',
    args: [...input.args],
    cwd: input.cwd,
    env,
    timeoutMs: input.timeoutMs
  })
}

/** `script.<id>` keeps user commands inside the reserved command namespace. */
export function scriptCommandId(id: string): string {
  return `${SCRIPT_COMMAND_PREFIX}${id}`
}

export function scriptIdFromCommandId(commandId: string): string | null {
  if (!commandId.startsWith(SCRIPT_COMMAND_PREFIX)) return null
  const id = commandId.slice(SCRIPT_COMMAND_PREFIX.length)
  return isScriptId(id) ? id : null
}
