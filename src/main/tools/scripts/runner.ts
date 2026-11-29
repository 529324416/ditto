import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import {
  SCRIPT_OUTPUT_MAX_BYTES,
  SCRIPT_RUN_MAX_TIMEOUT_MS,
  SCRIPT_TIMEOUT_MIN_MS,
  type ScriptRunRecord
} from '../../../shared/scripts'

/**
 * Only these process variables reach a user script. Everything else — proxy
 * credentials, API keys, Ditto's own config — stays out.
 */
const ENV_ALLOWLIST = [
  'SystemRoot',
  'windir',
  'SystemDrive',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'COMSPEC',
  'PATHEXT',
  'PROCESSOR_ARCHITECTURE',
  'NUMBER_OF_PROCESSORS',
  'USERNAME',
  'USERDOMAIN'
] as const

export interface ScriptRunContext {
  workspaceRoot: string
  appVersion: string
  /** Ditto-owned writable temp directory for the script process. */
  scriptTempDir: string
  /** Empty when the LocalServer is stopped; the script must fail visibly. */
  localServerUrl: string
  localServerToken: string
}

export interface ScriptRunOptions {
  scriptId: string
  scriptName: string
  interpreter: string
  entryPath: string
  args: string[]
  cwd: string
  env: Record<string, string>
  timeoutMs: number
  context: ScriptRunContext
}

export interface ScriptRunHandle {
  record: ScriptRunRecord
  /** True when the run ended because the timeout killed the process tree. */
  timedOut: boolean
}

function killTree(pid: number | undefined): void {
  if (!pid) return
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore'
      })
    } catch {
      // Already gone.
    }
    return
  }
  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    // Already gone.
  }
}

export function buildScriptEnv(
  base: NodeJS.ProcessEnv,
  interpreter: string,
  options: ScriptRunOptions
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const key of ENV_ALLOWLIST) {
    const value = base[key]
    if (typeof value === 'string') env[key] = value
  }
  const interpreterDir = dirname(interpreter)
  env.PATH = [interpreterDir, base.PATH ?? ''].filter(Boolean).join(';')
  env.PYTHONUTF8 = '1'
  env.PYTHONUNBUFFERED = '1'
  env.PYTHONIOENCODING = 'utf-8'
  // A managed script's fingerprint covers every file in its directory; generated
  // .pyc files must not make an approved script appear changed.
  env.PYTHONDONTWRITEBYTECODE = '1'
  env.DITTO_SCRIPT_ID = options.scriptId
  env.DITTO_SCRIPT_NAME = options.scriptName
  env.DITTO_WORKSPACE = options.context.workspaceRoot
  env.DITTO_APP_VERSION = options.context.appVersion
  const localServerUrl = options.context.localServerUrl.trim().replace(/\/$/, '')
  if (localServerUrl) {
    env.DITTO_LOCAL_SERVER_URL = localServerUrl
    env.DITTO_LOCAL_SERVER_TOKEN = options.context.localServerToken
    env.DITTO_MESSAGE_BOX_URL = `${localServerUrl}/api/v1/message-box`
  }
  for (const [name, value] of Object.entries(options.env)) {
    env[name] = value
  }
  // The host temp directory can be missing, redirected or unwritable for the
  // spawned process. Give every script a Ditto-owned scratch directory.
  env.TEMP = options.context.scriptTempDir
  env.TMP = options.context.scriptTempDir
  return env
}

function clampTimeout(value: number): number {
  if (!Number.isFinite(value)) return SCRIPT_TIMEOUT_MIN_MS
  return Math.min(SCRIPT_RUN_MAX_TIMEOUT_MS, Math.max(SCRIPT_TIMEOUT_MIN_MS, Math.round(value)))
}

/**
 * One script at a time per id. Triggering a running script is rejected rather
 * than queued, so a held-down shortcut cannot pile up processes.
 */
export class ScriptRunner {
  private readonly active = new Map<string, ChildProcess>()

  isRunning(scriptId: string): boolean {
    return this.active.has(scriptId)
  }

  cancel(scriptId: string): boolean {
    const child = this.active.get(scriptId)
    if (!child) return false
    killTree(child.pid)
    return true
  }

  run(options: ScriptRunOptions): Promise<ScriptRunRecord> {
    if (this.active.has(options.scriptId)) {
      return Promise.reject(new Error('SCRIPT_ALREADY_RUNNING'))
    }
    const startedAt = new Date().toISOString()
    const started = Date.now()
    const runId = randomUUID()
    const timeoutMs = clampTimeout(options.timeoutMs)

    return new Promise((resolve, reject) => {
      let stdout = ''
      let stderr = ''
      let stdoutTruncated = false
      let stderrTruncated = false
      let timedOut = false
      let settled = false

      let child: ChildProcess
      try {
        child = spawn(options.interpreter, [options.entryPath, ...options.args], {
          cwd: options.cwd,
          env: buildScriptEnv(process.env, options.interpreter, options),
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe']
        })
      } catch (error) {
        reject(error)
        return
      }
      this.active.set(options.scriptId, child)

      const append = (chunk: Buffer, stream: 'stdout' | 'stderr'): void => {
        if (stream === 'stdout') {
          if (stdoutTruncated) return
          stdout += chunk.toString('utf8')
          if (stdout.length > SCRIPT_OUTPUT_MAX_BYTES) {
            stdout = `${stdout.slice(0, SCRIPT_OUTPUT_MAX_BYTES)}\n…[truncated]`
            stdoutTruncated = true
          }
          return
        }
        if (stderrTruncated) return
        stderr += chunk.toString('utf8')
        if (stderr.length > SCRIPT_OUTPUT_MAX_BYTES) {
          stderr = `${stderr.slice(0, SCRIPT_OUTPUT_MAX_BYTES)}\n…[truncated]`
          stderrTruncated = true
        }
      }
      child.stdout?.on('data', (chunk: Buffer) => append(chunk, 'stdout'))
      child.stderr?.on('data', (chunk: Buffer) => append(chunk, 'stderr'))

      const timer = setTimeout(() => {
        if (settled) return
        timedOut = true
        killTree(child.pid)
      }, timeoutMs)

      const finish = (exitCode: number | null, error: Error | null): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        this.active.delete(options.scriptId)
        if (error) {
          reject(error)
          return
        }
        resolve({
          runId,
          scriptId: options.scriptId,
          startedAt,
          durationMs: Date.now() - started,
          exitCode,
          timedOut,
          stdout,
          stderr
        })
      }

      child.once('error', (error) => finish(null, error))
      child.once('close', (code) => finish(code, null))
    })
  }
}
