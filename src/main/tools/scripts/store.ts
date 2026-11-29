import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { dialog, shell } from 'electron'
import {
  SCRIPTS_DIR_NAME,
  SCRIPTS_INDEX_FILE,
  SCRIPTS_LINKS_FILE,
  SCRIPTS_META_DIR,
  SCRIPTS_TRUST_FILE,
  SCRIPT_DIR_MAX_BYTES,
  SCRIPT_DIR_MAX_FILES,
  SCRIPT_IMPORT_CHECK_TIMEOUT_MS,
  SCRIPT_RUN_HISTORY_LIMIT,
  SCRIPT_RUN_HISTORY_MAX_BYTES,
  SCRIPT_OUTPUT_MAX_BYTES,
  emptyScriptsDocument,
  isScriptEntryPath,
  isScriptId,
  sanitizeScriptEntry,
  sanitizeScriptsDocument,
  sanitizeScriptTrustDocument,
  scriptFingerprintSource,
  type ScriptDraft,
  type ScriptEntry,
  type ScriptEntryFile,
  type ScriptEntryState,
  type ScriptImportCheck,
  type ScriptRunOutcome,
  type ScriptRunRecord,
  type ScriptsState,
  type ScriptTrustEntry,
  type ScriptTrustState
} from '../../../shared/scripts'
import { ScriptRunner } from './runner'

const TRUST_SCHEMA_VERSION = 1
const LINKS_SCHEMA_VERSION = 1
const RUNS_SCHEMA_VERSION = 1

interface ScriptLinksDocument {
  schemaVersion: number
  links: Record<string, string>
}

interface ScriptRunsDocument {
  schemaVersion: number
  runs: ScriptRunRecord[]
}

export interface ScriptsStoreOptions {
  userDataPath: string
  getWorkspaceRoot: () => string | null
  getInterpreter: () => string | null
  getAppVersion: () => string
  /** LocalServer endpoint + token while the listener is running; empty otherwise. */
  getLocalServerEnv: () => { url: string; token: string }
  onScriptsChanged?: () => void
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.tmp`
  await writeFile(temporary, JSON.stringify(value, null, 2), 'utf8')
  await rename(temporary, path)
}

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

const IMPORT_PROBE = `
import ast, importlib.metadata as metadata, json, sys
path = sys.argv[1]
try:
    source = open(path, encoding='utf-8', errors='replace').read()
    tree = ast.parse(source)
except Exception:
    print(json.dumps({'thirdParty': [], 'missing': [], 'error': 'parse'}))
    sys.exit(0)
names = set()
for node in ast.walk(tree):
    if isinstance(node, ast.Import):
        for alias in node.names:
            names.add(alias.name.split('.')[0])
    elif isinstance(node, ast.ImportFrom):
        if node.level == 0 and node.module:
            names.add(node.module.split('.')[0])
stdlib = set(getattr(sys, 'stdlib_module_names', ()))
third = sorted(name for name in names if name not in stdlib)
distributions = {}
for dist, modules in metadata.packages_distributions().items():
    for module in modules:
        distributions.setdefault(module, dist)
missing = [name for name in third if name not in distributions]
print(json.dumps({'thirdParty': third, 'missing': missing}))
`

/**
 * Owns `<workspace>/scripts/` plus the machine-level trust ledger, linked paths
 * and run history. The renderer only sees ids, drafts and file contents.
 */
export class ScriptsStore {
  private readonly userDataRoot: string
  private readonly runner = new ScriptRunner()
  private trust = new Map<string, ScriptTrustEntry>()
  private links = new Map<string, string>()
  private runs: ScriptRunRecord[] = []

  constructor(private readonly options: ScriptsStoreOptions) {
    this.userDataRoot = join(options.userDataPath, 'scripts')
  }

  async load(): Promise<void> {
    const trust = sanitizeScriptTrustDocument(await readJson(this.trustPath()))
    this.trust = new Map(trust.entries.map((entry) => [entry.fingerprint, entry]))
    const links = await readJson(this.linksPath())
    if (links && typeof links === 'object') {
      const raw = (links as Record<string, unknown>).links
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [id, path] of Object.entries(raw as Record<string, unknown>)) {
          if (isScriptId(id) && typeof path === 'string' && isAbsolute(path)) {
            this.links.set(id, path)
          }
        }
      }
    }
    const runs = await readJson(this.runsPath())
    if (runs && typeof runs === 'object') {
      const raw = (runs as Record<string, unknown>).runs
      if (Array.isArray(raw)) {
        this.runs = raw
          .filter((item): item is ScriptRunRecord => Boolean(item) && typeof item === 'object')
          .slice(-SCRIPT_RUN_HISTORY_LIMIT * 10)
      }
    }
  }

  private trustPath(): string {
    return join(this.userDataRoot, SCRIPTS_TRUST_FILE)
  }

  private linksPath(): string {
    return join(this.userDataRoot, SCRIPTS_LINKS_FILE)
  }

  private runsPath(): string {
    return join(this.userDataRoot, 'runs.json')
  }

  private workspaceRoot(): string {
    const root = this.options.getWorkspaceRoot()
    if (!root) throw new Error('No workspace is open.')
    return root
  }

  private scriptsRoot(root: string): string {
    return join(root, SCRIPTS_DIR_NAME)
  }

  private documentPath(root: string): string {
    return join(root, SCRIPTS_DIR_NAME, SCRIPTS_META_DIR, SCRIPTS_INDEX_FILE)
  }

  private scriptDir(root: string, id: string): string {
    return join(root, SCRIPTS_DIR_NAME, id)
  }

  private async persistTrust(): Promise<void> {
    const entries = [...this.trust.values()].sort((a, b) => a.approvedAt.localeCompare(b.approvedAt))
    await writeJson(this.trustPath(), { schemaVersion: TRUST_SCHEMA_VERSION, entries })
  }

  private async persistLinks(): Promise<void> {
    const links: Record<string, string> = {}
    for (const [id, path] of this.links) links[id] = path
    await writeJson(this.linksPath(), { schemaVersion: LINKS_SCHEMA_VERSION, links })
  }

  private async persistRuns(): Promise<void> {
    let bytes = 0
    const kept: ScriptRunRecord[] = []
    for (const run of [...this.runs].reverse()) {
      const size = (run.stdout?.length ?? 0) + (run.stderr?.length ?? 0)
      if (kept.length >= SCRIPT_RUN_HISTORY_LIMIT * 10) break
      if (bytes + size > SCRIPT_RUN_HISTORY_MAX_BYTES) break
      bytes += size
      kept.unshift(run)
    }
    this.runs = kept
    await writeJson(this.runsPath(), { schemaVersion: RUNS_SCHEMA_VERSION, runs: kept })
  }

  private async readDocument(root: string): Promise<ReturnType<typeof emptyScriptsDocument>> {
    const raw = await readJson(this.documentPath(root))
    return raw ? sanitizeScriptsDocument(raw) : emptyScriptsDocument()
  }

  private async writeDocument(root: string, document: ReturnType<typeof emptyScriptsDocument>): Promise<void> {
    await writeJson(this.documentPath(root), document)
  }

  private linkedPath(id: string): string | null {
    const path = this.links.get(id) ?? null
    if (!path) return null
    if (!existsSync(path) || extname(path).toLowerCase() !== '.py') return null
    return path
  }

  private async entryPath(root: string, script: ScriptEntry): Promise<string | null> {
    if (script.mode === 'linked') return this.linkedPath(script.id)
    if (!isScriptEntryPath(script.entry)) return null
    const directory = this.scriptDir(root, script.id)
    const target = resolve(directory, script.entry)
    if (!isInside(directory, target)) return null
    return existsSync(target) ? target : null
  }

  private async hashDirectory(directory: string): Promise<string[] | null> {
    const files: string[] = []
    let bytes = 0
    const walk = async (current: string, prefix: string): Promise<boolean> => {
      let entries
      try {
        entries = await readdir(current, { withFileTypes: true })
      } catch {
        return false
      }
      for (const entry of entries) {
        if (files.length >= SCRIPT_DIR_MAX_FILES) return false
        const full = join(current, entry.name)
        const name = prefix ? `${prefix}/${entry.name}` : entry.name
        if (entry.isSymbolicLink()) return false
        if (entry.isDirectory()) {
          if (!(await walk(full, name))) return false
          continue
        }
        if (!entry.isFile()) continue
        const info = await stat(full).catch(() => null)
        if (!info?.isFile()) continue
        bytes += info.size
        if (bytes > SCRIPT_DIR_MAX_BYTES) return false
        const hash = createHash('sha256').update(await readFile(full)).digest('hex')
        files.push(`${name}:${hash}`)
      }
      return true
    }
    return (await walk(directory, '')) ? files.sort() : null
  }

  private async fingerprint(root: string, script: ScriptEntry): Promise<string | null> {
    if (script.mode === 'managed') {
      const files = await this.hashDirectory(this.scriptDir(root, script.id))
      if (!files) return null
      return createHash('sha256')
        .update(
          scriptFingerprintSource({
            engine: script.engine,
            mode: script.mode,
            entry: script.entry,
            files,
            linkedPath: '',
            args: script.args,
            cwd: script.cwd,
            env: script.env,
            timeoutMs: script.timeoutMs
          })
        )
        .digest('hex')
    }
    const linkedPath = this.linkedPath(script.id)
    if (!linkedPath) return null
    return createHash('sha256')
      .update(
        scriptFingerprintSource({
          engine: script.engine,
          mode: script.mode,
          entry: '',
          files: [],
          linkedPath,
          args: script.args,
          cwd: script.cwd,
          env: script.env,
          timeoutMs: script.timeoutMs
        })
      )
      .digest('hex')
  }

  private async trustState(root: string, script: ScriptEntry): Promise<ScriptTrustState> {
    const entry = await this.entryPath(root, script)
    if (!entry) return 'missing'
    const fingerprint = await this.fingerprint(root, script)
    if (!fingerprint) return 'missing'
    return this.trust.has(fingerprint) ? 'trusted' : 'unknown'
  }

  async state(): Promise<ScriptsState> {
    const root = this.options.getWorkspaceRoot()
    if (!root) return { document: emptyScriptsDocument(), entries: [] }
    const document = await this.readDocument(root)
    const entries: ScriptEntryState[] = []
    for (const script of document.scripts) {
      entries.push({
        script,
        trust: await this.trustState(root, script),
        running: this.runner.isRunning(script.id)
      })
    }
    entries.sort((a, b) => a.script.order - b.script.order || a.script.name.localeCompare(b.script.name))
    return { document, entries }
  }

  async readEntry(id: string): Promise<ScriptEntryFile> {
    const root = this.options.getWorkspaceRoot()
    if (!root) return { content: '', path: null, exists: false }
    const document = await this.readDocument(root)
    const script = document.scripts.find((entry) => entry.id === id)
    if (!script) return { content: '', path: null, exists: false }
    if (script.mode === 'linked') {
      const path = this.linkedPath(id)
      if (!path) return { content: '', path: null, exists: false }
      try {
        return { content: await readFile(path, 'utf8'), path, exists: true }
      } catch {
        return { content: '', path, exists: false }
      }
    }
    const path = await this.entryPath(root, script)
    if (!path) return { content: '', path: null, exists: false }
    try {
      return { content: await readFile(path, 'utf8'), path: null, exists: true }
    } catch {
      return { content: '', path: null, exists: false }
    }
  }

  private async persistDraft(draft: ScriptDraft, approveLocal: boolean): Promise<string> {
    const root = this.workspaceRoot()
    const document = await this.readDocument(root)
    const existing = draft.id ? document.scripts.find((entry) => entry.id === draft.id) : undefined
    const id = existing?.id ?? (isScriptId(draft.id) ? draft.id : randomUUID())
    const now = new Date().toISOString()
    const mode = draft.mode ?? existing?.mode ?? 'managed'
    if (mode === 'linked' && !this.links.has(id)) {
      throw new Error('Choose a linked file first.')
    }
    const merged = sanitizeScriptEntry(
      {
        id,
        name: draft.name ?? existing?.name ?? 'Script',
        description: draft.description ?? existing?.description ?? '',
        engine: draft.engine ?? existing?.engine ?? 'python',
        mode,
        entry: mode === 'managed' ? (draft.entry ?? existing?.entry ?? 'main.py') : '',
        args: draft.args ?? existing?.args ?? [],
        cwd: draft.cwd ?? existing?.cwd ?? 'script',
        env: draft.env ?? existing?.env ?? {},
        timeoutMs: draft.timeoutMs ?? existing?.timeoutMs,
        deploy: draft.deploy ?? existing?.deploy ?? false,
        order: draft.order ?? existing?.order ?? document.scripts.length,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now
      },
      now
    )
    if (!merged) throw new Error('The script definition is invalid.')

    if (mode === 'managed' && typeof draft.content === 'string') {
      const directory = this.scriptDir(root, id)
      const target = resolve(directory, merged.entry)
      if (!isInside(directory, target) || !isScriptEntryPath(merged.entry)) {
        throw new Error('The entry path is outside the script folder.')
      }
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, draft.content, 'utf8')
    }

    const scripts = document.scripts.filter((entry) => entry.id !== id)
    scripts.push(merged)
    await this.writeDocument(root, sanitizeScriptsDocument({ schemaVersion: document.schemaVersion, scripts }))

    if (approveLocal) {
      const fingerprint = await this.fingerprint(root, merged)
      if (fingerprint) {
        this.trust.set(fingerprint, {
          fingerprint,
          name: merged.name,
          approvedAt: now,
          approvedVia: 'local'
        })
        await this.persistTrust()
      }
    }
    this.options.onScriptsChanged?.()
    return id
  }

  async save(draft: ScriptDraft): Promise<ScriptsState> {
    const root = this.workspaceRoot()
    const existing = draft.id
      ? (await this.readDocument(root)).scripts.find((entry) => entry.id === draft.id)
      : undefined
    // Creating a script from the page is a local action. Editing code only
    // re-approves a script that was already trusted — saving an unknown script
    // must not silently turn it into an approved one.
    let approveLocal = !existing
    if (existing && typeof draft.content === 'string') {
      approveLocal = (await this.trustState(root, existing)) === 'trusted'
    }
    await this.persistDraft(draft, approveLocal)
    return this.state()
  }

  async importFile(): Promise<ScriptsState> {
    const picked = await dialog.showOpenDialog({
      title: 'Import Python script',
      properties: ['openFile'],
      filters: [{ name: 'Python', extensions: ['py'] }]
    })
    const path = picked.canceled ? null : picked.filePaths[0]
    if (!path) return this.state()
    const content = await readFile(path, 'utf8')
    const name = basename(path, extname(path)).slice(0, 80) || 'Imported script'
    await this.persistDraft({ name, mode: 'managed', entry: 'main.py', content }, false)
    return this.state()
  }

  async linkFile(id?: string): Promise<ScriptsState> {
    const picked = await dialog.showOpenDialog({
      title: 'Link Python script',
      properties: ['openFile'],
      filters: [{ name: 'Python', extensions: ['py'] }]
    })
    const path = picked.canceled ? null : picked.filePaths[0]
    if (!path) return this.state()
    if (id) {
      const root = this.options.getWorkspaceRoot()
      if (root) {
        const document = await this.readDocument(root)
        if (!document.scripts.some((entry) => entry.id === id)) throw new Error('Unknown script.')
      }
      this.links.set(id, path)
      await this.persistLinks()
      this.options.onScriptsChanged?.()
      return this.state()
    }
    const scriptId = randomUUID()
    this.links.set(scriptId, path)
    await this.persistLinks()
    await this.persistDraft(
      { id: scriptId, name: basename(path, extname(path)) || 'Linked script', mode: 'linked', entry: '' },
      false
    )
    return this.state()
  }

  async unlink(id: string): Promise<ScriptsState> {
    this.links.delete(id)
    await this.persistLinks()
    return this.state()
  }

  async approve(id: string): Promise<ScriptsState> {
    const root = this.workspaceRoot()
    const document = await this.readDocument(root)
    const script = document.scripts.find((entry) => entry.id === id)
    if (!script) throw new Error('Unknown script.')
    const fingerprint = await this.fingerprint(root, script)
    if (!fingerprint) throw new Error('The script files are missing.')
    this.trust.set(fingerprint, {
      fingerprint,
      name: script.name,
      approvedAt: new Date().toISOString(),
      approvedVia: 'manual'
    })
    await this.persistTrust()
    return this.state()
  }

  async remove(id: string): Promise<ScriptsState> {
    this.runner.cancel(id)
    const root = this.workspaceRoot()
    const document = await this.readDocument(root)
    const script = document.scripts.find((entry) => entry.id === id)
    if (!script) return this.state()
    const directory = this.scriptDir(root, id)
    if (existsSync(directory) && isInside(this.scriptsRoot(root), directory)) {
      await rm(directory, { recursive: true, force: true })
    }
    this.links.delete(id)
    await this.persistLinks()
    const scripts = document.scripts.filter((entry) => entry.id !== id)
    await this.writeDocument(root, sanitizeScriptsDocument({ schemaVersion: document.schemaVersion, scripts }))
    this.options.onScriptsChanged?.()
    return this.state()
  }

  async reveal(id: string): Promise<boolean> {
    const root = this.options.getWorkspaceRoot()
    if (!root) return false
    const document = await this.readDocument(root)
    const script = document.scripts.find((entry) => entry.id === id)
    if (!script) return false
    if (script.mode === 'linked') {
      const path = this.links.get(id)
      if (!path || !existsSync(path)) return false
      shell.showItemInFolder(path)
      return true
    }
    const directory = this.scriptDir(root, id)
    if (!existsSync(directory)) return false
    shell.showItemInFolder(directory)
    return true
  }

  async run(id: string): Promise<ScriptRunOutcome> {
    const root = this.options.getWorkspaceRoot()
    if (!root) return { ok: false, error: 'failed', message: 'No workspace is open.' }
    const document = await this.readDocument(root)
    const script = document.scripts.find((entry) => entry.id === id)
    if (!script) return { ok: false, error: 'missing', message: 'Unknown script.' }
    if (this.runner.isRunning(id)) {
      return { ok: false, error: 'busy', message: `${script.name} is already running.` }
    }
    const interpreter = this.options.getInterpreter()
    if (!interpreter) {
      return {
        ok: false,
        error: 'env',
        message: 'Initialize the Python environment on the Python Env page first.'
      }
    }
    const entry = await this.entryPath(root, script)
    if (!entry) return { ok: false, error: 'missing', message: 'The script file cannot be found.' }
    const fingerprint = await this.fingerprint(root, script)
    if (!fingerprint || !this.trust.has(fingerprint)) {
      return { ok: false, error: 'unknown', message: 'Approve this script before running it.' }
    }
    const cwd = script.cwd === 'workspace' ? root : dirname(entry)
    const localServer = this.options.getLocalServerEnv()
    try {
      const scriptTempDir = join(this.options.userDataPath, 'scripts', 'tmp')
      await mkdir(scriptTempDir, { recursive: true })
      const record = await this.runner.run({
        scriptId: script.id,
        scriptName: script.name,
        interpreter,
        entryPath: entry,
        args: script.args,
        cwd,
        env: script.env,
        timeoutMs: script.timeoutMs,
        context: {
          workspaceRoot: root,
          appVersion: this.options.getAppVersion(),
          scriptTempDir,
          localServerUrl: localServer.url,
          localServerToken: localServer.token
        }
      })
      this.runs.push(record)
      await this.persistRuns()
      return { ok: true, run: record }
    } catch (error) {
      const message = messageOf(error)
      if (message === 'SCRIPT_ALREADY_RUNNING') {
        return { ok: false, error: 'busy', message: 'The script is already running.' }
      }
      return { ok: false, error: 'failed', message }
    }
  }

  cancel(id: string): boolean {
    return this.runner.cancel(id)
  }

  progress(id: string): boolean {
    return this.runner.isRunning(id)
  }

  listRuns(id: string): ScriptRunRecord[] {
    return this.runs.filter((run) => run.scriptId === id).slice(-SCRIPT_RUN_HISTORY_LIMIT).reverse()
  }

  async checkImports(id: string): Promise<ScriptImportCheck> {
    const root = this.options.getWorkspaceRoot()
    const empty: ScriptImportCheck = { thirdParty: [], missing: [] }
    if (!root) return empty
    const document = await this.readDocument(root)
    const script = document.scripts.find((entry) => entry.id === id)
    if (!script) return empty
    const interpreter = this.options.getInterpreter()
    const entry = await this.entryPath(root, script)
    if (!interpreter || !entry) return empty

    return new Promise((resolveCheck) => {
      let output = ''
      let settled = false
      let child
      try {
        child = spawn(interpreter, ['-c', IMPORT_PROBE, entry], {
          cwd: dirname(entry),
          env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
          shell: false,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe']
        })
      } catch {
        resolveCheck(empty)
        return
      }
      const finish = (): void => {
        if (settled) return
        settled = true
        const start = output.lastIndexOf('{"')
        const end = output.lastIndexOf('}')
        if (start < 0 || end <= start) {
          resolveCheck(empty)
          return
        }
        try {
          const parsed = JSON.parse(output.slice(start, end + 1)) as Record<string, unknown>
          resolveCheck({
            thirdParty: Array.isArray(parsed.thirdParty)
              ? parsed.thirdParty.filter((item): item is string => typeof item === 'string')
              : [],
            missing: Array.isArray(parsed.missing)
              ? parsed.missing.filter((item): item is string => typeof item === 'string')
              : []
          })
        } catch {
          resolveCheck(empty)
        }
      }
      const timer = setTimeout(() => {
        if (settled) return
        try {
          spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
            windowsHide: true,
            stdio: 'ignore'
          })
        } catch {
          // Already gone.
        }
        finish()
      }, SCRIPT_IMPORT_CHECK_TIMEOUT_MS)
      child.stdout?.on('data', (chunk: Buffer) => {
        if (output.length < SCRIPT_OUTPUT_MAX_BYTES) output += chunk.toString('utf8')
      })
      child.stderr?.on('data', (chunk: Buffer) => {
        if (output.length < SCRIPT_OUTPUT_MAX_BYTES) output += chunk.toString('utf8')
      })
      child.once('error', () => {
        clearTimeout(timer)
        finish()
      })
      child.once('close', () => {
        clearTimeout(timer)
        finish()
      })
    })
  }

  dispose(): void {
    // Active runs are killed by the runner when the process exits.
  }
}
