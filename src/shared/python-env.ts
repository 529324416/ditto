/**
 * Python environment contract shared by the renderer, preload and main process.
 *
 * Ditto owns one interpreter environment instead of borrowing the machine's
 * `python.exe`. Nothing is created automatically: the tool page shows the current
 * state and the user presses `INITIALIZE ENVIRONMENT`, which runs
 * `python -m venv` from the bundled base into `<userData>/python/env`.
 */

export const PYTHON_ENV_SCHEMA_VERSION = 1
export const PYTHON_ENV_SETTINGS_VERSION = 1

export const PYTHON_ENV_INDEX_URL_MAX_LENGTH = 300
export const PYTHON_ENV_TIMEOUT_MIN_MS = 1_000
export const PYTHON_ENV_TIMEOUT_MAX_MS = 60 * 60 * 1000
export const PYTHON_ENV_TIMEOUT_DEFAULT_MS = 60_000

/** A venv creation is quick; a cold machine with AV scanning can take a while. */
export const PYTHON_ENV_CREATE_TIMEOUT_MS = 3 * 60 * 1000
export const PYTHON_ENV_PIP_TIMEOUT_MS = 10 * 60 * 1000
export const PYTHON_ENV_PROBE_TIMEOUT_MS = 15 * 1000
export const PYTHON_ENV_OUTPUT_MAX_BYTES = 64 * 1024
export const PYTHON_ENV_MAX_PACKAGE_SPECS = 100
export const PYTHON_ENV_PACKAGE_SPEC_MAX_LENGTH = 120

/** `absent` and `broken` both need the user to press the button. */
export type PythonEnvState = 'absent' | 'creating' | 'ready' | 'broken'

export interface PythonEnvSettings {
  /** pip `--index-url`; empty means PyPI. */
  pipIndexUrl: string
  /** Default timeout for new script definitions. */
  defaultTimeoutMs: number
}

export interface PythonEnvStatus {
  /** The bundled base interpreter exists under `resources/python-env`. */
  baseFound: boolean
  /** Display-only path; every operation still happens in main. */
  baseDir: string
  baseVersion: string | null
  envState: PythonEnvState
  envDir: string
  interpreterPath: string | null
  packageCount: number
  settings: PythonEnvSettings
}

export interface PythonEnvOperationResult {
  ok: boolean
  log: string
  status: PythonEnvStatus
}

export interface PythonPackageInfo {
  name: string
  version: string
}

export const EMPTY_PYTHON_ENV_SETTINGS: PythonEnvSettings = {
  pipIndexUrl: '',
  defaultTimeoutMs: PYTHON_ENV_TIMEOUT_DEFAULT_MS
}

export function sanitizePythonIndexUrl(value: unknown): string {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim().slice(0, PYTHON_ENV_INDEX_URL_MAX_LENGTH)
  if (!trimmed) return ''
  if (!/^https?:\/\/[^\s]+$/i.test(trimmed)) return ''
  return trimmed
}

export function sanitizePythonEnvSettings(value: unknown): PythonEnvSettings {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const timeout =
    typeof raw.defaultTimeoutMs === 'number' && Number.isFinite(raw.defaultTimeoutMs)
      ? Math.round(raw.defaultTimeoutMs)
      : PYTHON_ENV_TIMEOUT_DEFAULT_MS
  return {
    pipIndexUrl: sanitizePythonIndexUrl(raw.pipIndexUrl),
    defaultTimeoutMs: Math.min(
      PYTHON_ENV_TIMEOUT_MAX_MS,
      Math.max(PYTHON_ENV_TIMEOUT_MIN_MS, timeout)
    )
  }
}

/**
 * pip requirement specs and distribution names are passed to `pip` as argv, never
 * through a shell. The guard is deliberately strict: version specifiers and
 * extras are allowed, whitespace and path characters are not.
 */
const PACKAGE_SPEC_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+!<>=~*,\-[\] ]*$/
const PACKAGE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

export function isPythonPackageSpec(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= PYTHON_ENV_PACKAGE_SPEC_MAX_LENGTH &&
    PACKAGE_SPEC_PATTERN.test(value) &&
    !value.includes('..') &&
    !value.includes('/') &&
    !value.includes('\\')
  )
}

export function isPythonPackageName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 80 &&
    PACKAGE_NAME_PATTERN.test(value)
  )
}

/** `requests>=2` → `requests`; used to keep `packages.json` free of duplicates. */
export function pythonPackageNameFromSpec(spec: string): string {
  const match = /^[A-Za-z0-9][A-Za-z0-9._-]*/.exec(spec.trim())
  return (match?.[0] ?? spec).toLowerCase()
}
