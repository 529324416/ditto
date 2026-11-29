import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { shell } from 'electron'
import {
  EMPTY_PYTHON_ENV_SETTINGS,
  PYTHON_ENV_CREATE_TIMEOUT_MS,
  PYTHON_ENV_MAX_PACKAGE_SPECS,
  PYTHON_ENV_OUTPUT_MAX_BYTES,
  PYTHON_ENV_PACKAGE_SPEC_MAX_LENGTH,
  PYTHON_ENV_PIP_TIMEOUT_MS,
  PYTHON_ENV_PROBE_TIMEOUT_MS,
  PYTHON_ENV_SETTINGS_VERSION,
  isPythonPackageName,
  isPythonPackageSpec,
  pythonPackageNameFromSpec,
  sanitizePythonEnvSettings,
  type PythonEnvOperationResult,
  type PythonEnvSettings,
  type PythonEnvState,
  type PythonEnvStatus,
  type PythonPackageInfo
} from '../../../shared/python-env'

const ENV_SCHEMA_VERSION = 1
const PACKAGES_SCHEMA_VERSION = 1

interface PythonEnvStateFile {
  schemaVersion: number
  baseVersion: string | null
  createdAt: string
  rebuiltAt: string
}

interface PythonPackagesFile {
  schemaVersion: number
  specs: string[]
}

interface ProcessResult {
  code: number | null
  output: string
  timedOut: boolean
  error: string | null
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Windows leaves grandchildren behind on `kill()`; the tree has to go via tree-kill. */
function killTree(pid: number | undefined): void {
  if (!pid) return
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore'
      })
    } catch {
      // The process may already be gone.
    }
    return
  }
  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    // The process group may already be gone.
  }
}

function runProcess(
  command: string,
  args: string[],
  options: { cwd?: string; timeoutMs: number }
): Promise<ProcessResult> {
  return new Promise((resolve) => {
    let output = ''
    let truncated = false
    let timedOut = false
    let settled = false
    let child: ChildProcess

    try {
      child = spawn(command, args, {
        cwd: options.cwd,
        env: process.env,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })
    } catch (error) {
      resolve({ code: null, output: '', timedOut: false, error: messageOf(error) })
      return
    }

    const append = (chunk: Buffer): void => {
      if (truncated) return
      output += chunk.toString('utf8')
      if (output.length > PYTHON_ENV_OUTPUT_MAX_BYTES) {
        output = `${output.slice(0, PYTHON_ENV_OUTPUT_MAX_BYTES)}\n…[truncated]`
        truncated = true
      }
    }
    child.stdout?.on('data', append)
    child.stderr?.on('data', append)

    const timer = setTimeout(() => {
      if (settled) return
      timedOut = true
      killTree(child.pid)
    }, options.timeoutMs)

    const finish = (code: number | null, error: string | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ code, output, timedOut, error })
    }

    child.once('error', (error) => finish(null, messageOf(error)))
    child.once('close', (code) => finish(code, null))
  })
}

function describe(result: ProcessResult, label: string): string {
  const lines = [`$ ${label}`, result.output.trim()]
  if (result.timedOut) lines.push('[timed out]')
  if (result.error) lines.push(`[error] ${result.error}`)
  lines.push(`[exit ${result.code ?? '—'}]`)
  return lines.filter((line) => line.length > 0).join('\n')
}

function parsePipList(output: string): PythonPackageInfo[] {
  const start = output.indexOf('[')
  const end = output.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  try {
    const parsed = JSON.parse(output.slice(start, end + 1)) as unknown
    if (!Array.isArray(parsed)) return []
    const packages: PythonPackageInfo[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const record = item as Record<string, unknown>
      const name = typeof record.name === 'string' ? record.name : ''
      const version = typeof record.version === 'string' ? record.version : ''
      if (!name || !version) continue
      packages.push({ name, version })
    }
    return packages.sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return []
  }
}

/**
 * Owns the bundled base interpreter and the writable venv under `<userData>`.
 *
 * Nothing here runs until the user presses the button on the Python env page:
 * `load()` only reads the recorded state, and `initialize()` / `rebuild()` are the
 * only paths that create or delete files.
 */
export class PythonEnvService {
  private readonly baseDir: string
  private readonly rootDir: string
  private readonly envDir: string
  private readonly settingsPath: string
  private readonly statePath: string
  private readonly packagesPath: string
  private settings: PythonEnvSettings = { ...EMPTY_PYTHON_ENV_SETTINGS }
  private specs: string[] = []
  private state: PythonEnvStateFile | null = null
  private baseVersion: string | null = null
  private baseVersionResolved = false
  private creating = false
  private installedCount = 0
  private queue: Promise<unknown> = Promise.resolve()

  constructor(options: { userDataPath: string; baseDir: string }) {
    this.baseDir = options.baseDir
    this.rootDir = join(options.userDataPath, 'python')
    this.envDir = join(this.rootDir, 'env')
    this.settingsPath = join(this.rootDir, 'settings.json')
    this.statePath = join(this.rootDir, 'state.json')
    this.packagesPath = join(this.rootDir, 'packages.json')
  }

  async load(): Promise<void> {
    this.settings = sanitizePythonEnvSettings(await this.readJson(this.settingsPath))
    const state = await this.readJson(this.statePath)
    if (state && typeof state === 'object') {
      const record = state as Record<string, unknown>
      this.state = {
        schemaVersion: ENV_SCHEMA_VERSION,
        baseVersion: typeof record.baseVersion === 'string' ? record.baseVersion : null,
        createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
        rebuiltAt: typeof record.rebuiltAt === 'string' ? record.rebuiltAt : ''
      }
    }
    const packages = await this.readJson(this.packagesPath)
    if (packages && typeof packages === 'object') {
      const record = packages as Record<string, unknown>
      this.specs = Array.isArray(record.specs)
        ? record.specs
            .filter((item): item is string => typeof item === 'string')
            .slice(0, PYTHON_ENV_MAX_PACKAGE_SPECS)
        : []
    }
  }

  private async readJson(path: string): Promise<unknown> {
    try {
      return JSON.parse(await readFile(path, 'utf8'))
    } catch {
      return null
    }
  }

  private envPython(): string {
    return process.platform === 'win32'
      ? join(this.envDir, 'Scripts', 'python.exe')
      : join(this.envDir, 'bin', 'python')
  }

  private basePython(): string {
    return process.platform === 'win32'
      ? join(this.baseDir, 'python.exe')
      : join(this.baseDir, 'bin', 'python3')
  }

  private async resolveBaseVersion(): Promise<void> {
    if (this.baseVersionResolved) return
    this.baseVersionResolved = true
    const result = await runProcess(this.basePython(), ['-V'], {
      timeoutMs: PYTHON_ENV_PROBE_TIMEOUT_MS
    })
    const match = /Python\s+(\d+\.\d+\.\d+)/.exec(result.output)
    this.baseVersion = match?.[1] ?? null
  }

  private async persistSettings(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true })
    await writeFile(
      this.settingsPath,
      JSON.stringify({ schemaVersion: PYTHON_ENV_SETTINGS_VERSION, ...this.settings }, null, 2),
      'utf8'
    )
  }

  private async persistPackages(): Promise<void> {
    await mkdir(this.rootDir, { recursive: true })
    const document: PythonPackagesFile = {
      schemaVersion: PACKAGES_SCHEMA_VERSION,
      specs: this.specs
    }
    await writeFile(this.packagesPath, JSON.stringify(document, null, 2), 'utf8')
  }

  private async persistState(baseVersion: string | null): Promise<void> {
    const now = new Date().toISOString()
    const document: PythonEnvStateFile = {
      schemaVersion: ENV_SCHEMA_VERSION,
      baseVersion,
      createdAt: this.state?.createdAt || now,
      rebuiltAt: now
    }
    this.state = document
    await mkdir(this.rootDir, { recursive: true })
    await writeFile(this.statePath, JSON.stringify(document, null, 2), 'utf8')
  }

  async getStatus(): Promise<PythonEnvStatus> {
    const baseFound = existsSync(this.basePython())
    if (baseFound && !this.baseVersionResolved) await this.resolveBaseVersion()
    const envReady = existsSync(this.envPython())
    let envState: PythonEnvState = 'absent'
    if (this.creating) envState = 'creating'
    else if (envReady) envState = 'ready'
    else if (this.state || existsSync(join(this.envDir, 'pyvenv.cfg'))) envState = 'broken'
    // A venv recorded against a different bundled base needs a repair: the
    // interpreter path is stable, but C-extension packages are not.
    if (
      envState === 'ready' &&
      this.state?.baseVersion &&
      this.baseVersion &&
      this.state.baseVersion !== this.baseVersion
    ) {
      envState = 'broken'
    }
    return {
      baseFound,
      baseDir: this.baseDir,
      baseVersion: this.baseVersion,
      envState,
      envDir: this.envDir,
      interpreterPath: envReady ? this.envPython() : null,
      packageCount: envReady ? this.installedCount : 0,
      settings: { ...this.settings }
    }
  }

  getSettings(): PythonEnvSettings {
    return { ...this.settings }
  }

  /** The venv interpreter, or null when the user has not initialized it. */
  interpreter(): string | null {
    const path = this.envPython()
    return existsSync(path) ? path : null
  }

  async updateSettings(patch: Partial<PythonEnvSettings>): Promise<PythonEnvSettings> {
    this.settings = sanitizePythonEnvSettings({ ...this.settings, ...patch })
    await this.persistSettings()
    return this.getSettings()
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task)
    this.queue = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }

  private async createEnvironment(): Promise<{ ok: boolean; log: string }> {
    const base = this.basePython()
    if (!existsSync(base)) {
      return {
        ok: false,
        log: `Bundled Python base not found.\n${base}\nRun \`npm run python:fetch\` (development) or reinstall Ditto.`
      }
    }
    try {
      await mkdir(this.rootDir, { recursive: true })
      await rm(this.envDir, { recursive: true, force: true })
    } catch (error) {
      return { ok: false, log: `Could not reset the environment.\n${messageOf(error)}` }
    }
    const created = await runProcess(base, ['-m', 'venv', this.envDir], {
      timeoutMs: PYTHON_ENV_CREATE_TIMEOUT_MS
    })
    const log = describe(created, `python -m venv ${this.envDir}`)
    if (created.error || created.timedOut || !existsSync(this.envPython())) {
      return { ok: false, log }
    }
    await this.resolveBaseVersion()
    await this.persistState(this.baseVersion)
    return { ok: true, log }
  }

  private async replayPackages(): Promise<{ ok: boolean; log: string }> {
    if (this.specs.length === 0) return { ok: true, log: '' }
    const logs: string[] = []
    for (const spec of this.specs) {
      const installed = await this.runPip(['install', spec])
      logs.push(installed.log)
      if (!installed.ok) return { ok: true, log: logs.join('\n\n') }
    }
    return { ok: true, log: logs.join('\n\n') }
  }

  private async runPip(args: string[]): Promise<{ ok: boolean; log: string }> {
    // `--isolated` keeps the machine's user / global pip.ini out of the bundled
    // environment. Without it a machine-level index (for example a mirror that
    // now returns 403) silently overrides the app's "empty index = PyPI"
    // contract and every install ends as "No matching distribution found".
    const pipArgs = [
      '-m',
      'pip',
      '--isolated',
      args[0] ?? '',
      '--disable-pip-version-check',
      '--no-input'
    ]
    if (args[0] === 'install' && this.settings.pipIndexUrl) {
      pipArgs.push('--index-url', this.settings.pipIndexUrl)
    }
    pipArgs.push(...args.slice(1))
    const result = await runProcess(this.envPython(), pipArgs, {
      timeoutMs: PYTHON_ENV_PIP_TIMEOUT_MS
    })
    const ok = !result.error && !result.timedOut && result.code === 0
    const index =
      args[0] === 'install' ? this.settings.pipIndexUrl || 'PyPI (default)' : ''
    const label = `python -m pip --isolated ${args.join(' ')}${index ? ` [index: ${index}]` : ''}`
    return { ok, log: describe(result, label) }
  }

  initialize(): Promise<PythonEnvOperationResult> {
    return this.enqueue(async () => {
      this.creating = true
      try {
        const created = await this.createEnvironment()
        if (!created.ok) return created
        const replay = await this.replayPackages()
        return { ok: true, log: [created.log, replay.log].filter(Boolean).join('\n\n') }
      } finally {
        this.creating = false
      }
    }).then(async (result) => ({
      ...result,
      status: await this.getStatus()
    }))
  }

  rebuild(): Promise<PythonEnvOperationResult> {
    return this.enqueue(async () => {
      this.creating = true
      try {
        await rm(this.envDir, { recursive: true, force: true })
        const created = await this.createEnvironment()
        if (!created.ok) return created
        const replay = await this.replayPackages()
        return {
          ok: true,
          log: ['[rebuilt]', created.log, replay.log].filter(Boolean).join('\n\n')
        }
      } finally {
        this.creating = false
      }
    }).then(async (result) => ({
      ...result,
      status: await this.getStatus()
    }))
  }

  private requireReady(): string | null {
    return existsSync(this.envPython()) ? null : 'Python environment is not initialized.'
  }

  packages(): Promise<PythonPackageInfo[]> {
    return this.enqueue(async () => {
      if (this.requireReady()) return []
      const result = await runProcess(
        this.envPython(),
        ['-m', 'pip', '--isolated', 'list', '--format=json', '--disable-pip-version-check'],
        { timeoutMs: PYTHON_ENV_PIP_TIMEOUT_MS }
      )
      const packages = parsePipList(result.output)
      this.installedCount = packages.length
      return packages
    })
  }

  install(specs: string[]): Promise<PythonEnvOperationResult> {
    const clean = [
      ...new Set(
        specs
          .filter((spec): spec is string => typeof spec === 'string')
          .map((spec) => spec.trim().slice(0, PYTHON_ENV_PACKAGE_SPEC_MAX_LENGTH))
          .filter((spec) => isPythonPackageSpec(spec))
      )
    ].slice(0, PYTHON_ENV_MAX_PACKAGE_SPECS)
    return this.enqueue(async () => {
      const missing = this.requireReady()
      if (missing) return { ok: false, log: missing }
      if (clean.length === 0) return { ok: false, log: 'No valid package spec was given.' }
      const result = await this.runPip(['install', ...clean])
      if (result.ok) {
        const known = new Set(this.specs.map((spec) => pythonPackageNameFromSpec(spec)))
        for (const spec of clean) {
          if (known.has(pythonPackageNameFromSpec(spec))) {
            this.specs = this.specs.filter(
              (existing) => pythonPackageNameFromSpec(existing) !== pythonPackageNameFromSpec(spec)
            )
          }
          this.specs.push(spec)
        }
        await this.persistPackages()
      }
      return result
    }).then(async (result) => ({ ...result, status: await this.getStatus() }))
  }

  uninstall(name: string): Promise<PythonEnvOperationResult> {
    return this.enqueue(async () => {
      const missing = this.requireReady()
      if (missing) return { ok: false, log: missing }
      if (!isPythonPackageName(name)) return { ok: false, log: 'Invalid package name.' }
      const result = await this.runPip(['uninstall', '-y', name])
      if (result.ok) {
        this.specs = this.specs.filter(
          (spec) => pythonPackageNameFromSpec(spec) !== name.toLowerCase()
        )
        await this.persistPackages()
        this.installedCount = 0
      }
      return result
    }).then(async (result) => ({ ...result, status: await this.getStatus() }))
  }

  reveal(): void {
    if (existsSync(this.envDir)) {
      shell.showItemInFolder(this.envPython())
      return
    }
    shell.openPath(this.rootDir).catch(() => undefined)
  }
}
