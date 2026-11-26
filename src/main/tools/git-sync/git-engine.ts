import { spawn, type ChildProcess } from 'node:child_process'
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { GitSyncErrorCode } from '../../../shared/git-sync'
import { GitSyncError } from './errors'

export type GitAuth =
  | { transport: 'https'; username: string; token: string; proxy?: string }
  | {
      transport: 'ssh'
      keyPath: string
      knownHostsPath: string
      host: string
      sshPath: string
      proxyCommand?: string
    }

export interface GitRunResult {
  code: number
  stdout: string
  stderr: string
  timedOut: boolean
}

export interface GitRunOptions {
  auth?: GitAuth
  cwd?: string
  timeoutMs?: number
}

export interface GitProcessOptions {
  cwd?: string
  env: NodeJS.ProcessEnv
  timeoutMs: number
}

export type GitProcessRunner = (
  file: string,
  args: string[],
  options: GitProcessOptions
) => Promise<GitRunResult>

export interface GitTreeEntry {
  mode: string
  type: string
  oid: string
  size: number | null
  path: string
}

export interface GitRemoteRef {
  ref: string
  oid: string
}

export interface GitRemoteInfo {
  refs: GitRemoteRef[]
  heads: string[]
  headBranch: string | null
}

export interface GitSyncEngine {
  ensureAvailable(): Promise<string>
  ensureLfs(): Promise<string>
  installLfs(gitDir: string, worktree: string): Promise<void>
  lfsFetch(gitDir: string, worktree: string, branch: string, auth?: GitAuth): Promise<void>
  lfsPushAll(gitDir: string, worktree: string, auth?: GitAuth): Promise<void>
  pathExists(path: string): boolean
  initRepo(gitDir: string, worktree: string): Promise<void>
  moveRepo(from: string, to: string): Promise<void>
  addRemote(gitDir: string, url: string): Promise<void>
  setBranch(gitDir: string, branch: string): Promise<void>
  hasChanges(gitDir: string, worktree: string): Promise<boolean>
  stage(gitDir: string, worktree: string): Promise<void>
  commit(gitDir: string, worktree: string, message: string): Promise<boolean>
  head(gitDir: string): Promise<string | null>
  revParse(gitDir: string, ref: string): Promise<string | null>
  isAncestor(gitDir: string, ancestor: string, descendant: string): Promise<boolean>
  fetch(gitDir: string, branch: string, auth?: GitAuth): Promise<void>
  push(gitDir: string, branch: string, auth?: GitAuth): Promise<void>
  resetHard(gitDir: string, worktree: string, oid: string): Promise<void>
  cleanModules(gitDir: string, worktree: string): Promise<void>
  deleteBrief(worktree: string): void
  lsTree(gitDir: string, oid: string): Promise<GitTreeEntry[]>
  showFile(gitDir: string, oid: string, filePath: string): Promise<string>
  listRemote(url: string, auth?: GitAuth): Promise<GitRemoteInfo>
  catFileExists(gitDir: string, oid: string): Promise<boolean>
  removeRepo(gitDir: string): void
}

const MAX_CAPTURE_BYTES = 4 * 1024 * 1024
const LOCAL_TIMEOUT_MS = 25_000
const NETWORK_TIMEOUT_MS = 120_000

function readCapped(path: string): string {
  try {
    const info = statSync(path)
    if (info.size === 0) return ''
    if (info.size <= MAX_CAPTURE_BYTES) return readFileSync(path, 'utf8')
    const fd = openSync(path, 'r')
    try {
      const buffer = Buffer.alloc(MAX_CAPTURE_BYTES)
      const read = readSync(fd, buffer, 0, MAX_CAPTURE_BYTES, 0)
      return `${buffer.subarray(0, read).toString('utf8')}\n[ditto] git output truncated`
    } finally {
      closeSync(fd)
    }
  } catch {
    return ''
  }
}

/**
 * Runs a process with stdout/stderr redirected to temporary files rather than
 * pipes. Pipes are blocked in some confined Windows environments and also have
 * an arbitrary `maxBuffer` ceiling; files are simpler and keep git's output
 * available even when a command exits non-zero.
 */
export const defaultGitProcessRunner: GitProcessRunner = (file, args, options) => {
  return new Promise((resolve) => {
    const directory = mkdtempSync(join(tmpdir(), 'ditto-git-'))
    const stdoutPath = join(directory, 'stdout.log')
    const stderrPath = join(directory, 'stderr.log')
    let stdoutFd: number | null = openSync(stdoutPath, 'w')
    let stderrFd: number | null = openSync(stderrPath, 'w')
    let settled = false
    let timedOut = false
    let child: ChildProcess | null = null
    let timeout: ReturnType<typeof setTimeout> | null = null
    let killFallback: ReturnType<typeof setTimeout> | null = null

    const finish = (code: number): void => {
      if (settled) return
      settled = true
      if (timeout) clearTimeout(timeout)
      if (killFallback) clearTimeout(killFallback)
      if (stdoutFd !== null) {
        try {
          closeSync(stdoutFd)
        } catch {
          // already closed
        }
        stdoutFd = null
      }
      if (stderrFd !== null) {
        try {
          closeSync(stderrFd)
        } catch {
          // already closed
        }
        stderrFd = null
      }
      const stdout = readCapped(stdoutPath)
      const stderr = readCapped(stderrPath)
      try {
        rmSync(directory, { recursive: true, force: true })
      } catch {
        // best effort
      }
      resolve({ code, stdout, stderr, timedOut })
    }

    try {
      child = spawn(file, args, {
        cwd: options.cwd,
        env: options.env,
        windowsHide: true,
        stdio: ['ignore', stdoutFd, stderrFd]
      })
    } catch {
      finish(-1)
      return
    }

    timeout = setTimeout(() => {
      timedOut = true
      try {
        child?.kill()
      } catch {
        // already exited
      }
      killFallback = setTimeout(() => finish(-1), 2_000)
      killFallback.unref?.()
    }, options.timeoutMs)
    timeout.unref?.()

    child.once('error', () => finish(-1))
    child.once('close', (code) => finish(typeof code === 'number' ? code : -1))
  })
}

function repoArgs(gitDir: string, worktree?: string): string[] {
  return [`--git-dir=${gitDir}`, ...(worktree ? [`--work-tree=${worktree}`] : [])]
}

function credentialArgs(): string[] {
  const helper =
    '!f() { echo "username=$DITTO_GIT_USERNAME"; echo "password=$DITTO_GIT_TOKEN"; }; f'
  return ['-c', 'credential.helper=', '-c', `credential.helper=${helper}`]
}

function shellQuote(value: string): string {
  return `"${value.replace(/"/g, '\\"')}"`
}

export function buildSshCommand(auth: Extract<GitAuth, { transport: 'ssh' }>): string {
  const proxyArgs = auth.proxyCommand
    ? ['-o', shellQuote(`ProxyCommand=${auth.proxyCommand}`)]
    : []
  return [
    shellQuote(auth.sshPath),
    '-i',
    shellQuote(auth.keyPath),
    ...proxyArgs,
    '-o',
    'IdentitiesOnly=yes',
    '-o',
    'BatchMode=yes',
    '-o',
    'StrictHostKeyChecking=yes',
    '-o',
    `UserKnownHostsFile=${shellQuote(auth.knownHostsPath)}`,
    '-o',
    'ConnectTimeout=20'
  ].join(' ')
}

function firstLine(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
    ?.slice(0, 240) ?? ''
}

export function classifyGitError(stderr: string): GitSyncErrorCode {
  const text = stderr.toLowerCase()
  if (text.includes('host key verification failed')) return 'SSH_HOST_KEY'
  if (
    text.includes('no such identity') ||
    text.includes('load key') ||
    text.includes('invalid format') ||
    text.includes('error in libcrypto') ||
    text.includes('bad permissions')
  ) {
    return 'SSH_KEY_INVALID'
  }
  if (
    text.includes('authentication failed') ||
    text.includes('could not read username') ||
    text.includes('invalid username or password') ||
    text.includes('terminal prompts disabled') ||
    text.includes('permission denied (publickey)') ||
    text.includes('permission denied') ||
    text.includes('permission to') ||
    text.includes('returned error: 401') ||
    text.includes('returned error: 403')
  ) {
    return 'AUTH'
  }
  if (text.includes("couldn't find remote ref") || text.includes('could not find remote ref')) {
    return 'REPO_EMPTY'
  }
  if (text.includes('repository not found') || text.includes('does not appear to be a git repository')) {
    return 'REPO_NOT_FOUND'
  }
  if (
    text.includes('could not resolve host') ||
    text.includes('could not resolve hostname') ||
    text.includes('failed to connect') ||
    text.includes('connection timed out') ||
    text.includes('connection refused') ||
    text.includes('network is unreachable') ||
    text.includes('unable to access') ||
    text.includes('ssl certificate problem') ||
    text.includes('connection reset')
  ) {
    return 'NETWORK'
  }
  return 'GIT_FAILED'
}

export function friendlyGitError(code: GitSyncErrorCode, stderr = ''): string {
  switch (code) {
    case 'AUTH':
      return 'Authentication failed. Use your GitHub username with a personal access token (PAT), or oauth2 / your Gitee username with a private token — not your account password or 6-digit 2FA code. For SSH, make sure the public key is added to the repository deploy key (write access) or account SSH keys.'
    case 'SSH_KEY_MISSING':
      return 'No SSH key is available. Generate or choose a private key, then try again.'
    case 'SSH_KEY_INVALID': {
      const line = stderr
        .split(/\r?\n/)
        .map((entry) => entry.trim())
        .find((entry) =>
          /load key|invalid format|bad permissions|passphrase|no such identity|error in libcrypto/i.test(
            entry
          )
        )
      return line
        ? `The SSH private key could not be loaded: ${line}`
        : 'The SSH private key is unreadable or passphrase-protected without an ssh-agent. Choose a readable key or load it into the OpenSSH agent.'
    }
    case 'SSH_HOST_KEY':
      return 'The SSH host key is not trusted or has changed. Verify the fingerprint with GitHub / Gitee before connecting.'
    case 'NETWORK':
      return 'The cloud repository is unreachable. Ditto will retry.'
    case 'REPO_NOT_FOUND':
      return 'Repository not found, or the credential cannot access it.'
    case 'REPO_EMPTY':
      return 'The remote branch has no commits. Publish a baseline or choose another branch.'
    case 'REPO_NOT_EMPTY':
      return 'The remote repository is not empty. Choose an empty repository or reconnect to an existing workspace.'
    case 'GIT_MISSING':
      return 'Git is not installed or not available on PATH.'
    case 'GIT_LFS_MISSING':
      return 'Git LFS is required for Files larger than 5 MB. Install Git LFS (git lfs) and try again.'
    default: {
      const detail = firstLine(stderr)
      return detail ? `Git operation failed: ${detail}` : 'Git operation failed.'
    }
  }
}

export function isNonFastForwardError(error: unknown): boolean {
  if (!(error instanceof GitSyncError)) return false
  const detail = (error.detail ?? '').toLowerCase()
  return (
    detail.includes('non-fast-forward') ||
    detail.includes('fetch first') ||
    detail.includes('rejected') ||
    detail.includes('failed to push some refs')
  )
}

export class GitEngine implements GitSyncEngine {
  private readonly explicitPath: string | null
  private readonly runner: GitProcessRunner
  private readonly extraEnv: NodeJS.ProcessEnv
  private readonly localTimeoutMs: number
  private readonly networkTimeoutMs: number
  private resolvedPath: string | null = null
  private resolving: Promise<string> | null = null
  private lfsVersion: string | null = null

  constructor(options: {
    gitPath?: string | null
    runner?: GitProcessRunner
    env?: NodeJS.ProcessEnv
    localTimeoutMs?: number
    networkTimeoutMs?: number
  } = {}) {
    this.explicitPath = options.gitPath ?? process.env.DITTO_GIT_PATH ?? null
    this.runner = options.runner ?? defaultGitProcessRunner
    this.extraEnv = options.env ?? {}
    this.localTimeoutMs = options.localTimeoutMs ?? LOCAL_TIMEOUT_MS
    this.networkTimeoutMs = options.networkTimeoutMs ?? NETWORK_TIMEOUT_MS
  }

  async ensureAvailable(): Promise<string> {
    if (this.resolvedPath) return this.resolvedPath
    if (this.resolving) return this.resolving
    this.resolving = this.resolvePath()
    try {
      return await this.resolving
    } finally {
      this.resolving = null
    }
  }

  async ensureLfs(): Promise<string> {
    if (this.lfsVersion) return this.lfsVersion
    const result = await this.run(['lfs', 'version'])
    const version = result.stdout.trim().split(/\r?\n/)[0] ?? ''
    if (result.code !== 0 || !/^git-lfs\//i.test(version)) {
      throw new GitSyncError(
        'GIT_LFS_MISSING',
        friendlyGitError('GIT_LFS_MISSING'),
        result.stderr
      )
    }
    this.lfsVersion = version
    return version
  }

  async installLfs(gitDir: string, worktree: string): Promise<void> {
    await this.ensureLfs()
    const infoDir = join(gitDir, 'info')
    mkdirSync(infoDir, { recursive: true })
    const attributesPath = join(infoDir, 'attributes')
    const rule = 'files/lfs/** filter=lfs diff=lfs merge=lfs -text'
    let attributes = ''
    try {
      attributes = readFileSync(attributesPath, 'utf8')
    } catch {
      // no attributes yet
    }
    if (!attributes.split(/\r?\n/).includes(rule)) {
      writeFileSync(
        attributesPath,
        `${attributes.replace(/\s*$/, '')}${attributes.trim() ? '\n' : ''}${rule}\n`,
        'utf8'
      )
    }
    await this.repoRun(gitDir, worktree, ['config', 'filter.lfs.clean', 'git-lfs clean -- %f'])
    await this.repoRun(gitDir, worktree, [
      'config',
      'filter.lfs.smudge',
      'git-lfs smudge -- %f'
    ])
    await this.repoRun(gitDir, worktree, [
      'config',
      'filter.lfs.process',
      'git-lfs filter-process'
    ])
    await this.repoRun(gitDir, worktree, ['config', 'filter.lfs.required', 'true'])
  }

  async lfsFetch(
    gitDir: string,
    worktree: string,
    branch: string,
    auth?: GitAuth
  ): Promise<void> {
    await this.repoRun(gitDir, worktree, ['lfs', 'fetch', 'origin', branch], {
      auth,
      timeoutMs: this.networkTimeoutMs
    })
  }

  async lfsPushAll(gitDir: string, worktree: string, auth?: GitAuth): Promise<void> {
    await this.ensureLfs()
    await this.repoRun(gitDir, worktree, ['lfs', 'push', '--all', 'origin'], {
      auth,
      timeoutMs: this.networkTimeoutMs
    })
  }

  private async resolvePath(): Promise<string> {
    const candidates: string[] = []
    if (this.explicitPath) candidates.push(this.explicitPath)
    if (process.platform === 'win32') {
      const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files'
      const programFilesX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
      const localAppData = process.env.LOCALAPPDATA
      candidates.push(
        join(programFiles, 'Git', 'cmd', 'git.exe'),
        join(programFiles, 'Git', 'bin', 'git.exe'),
        join(programFilesX86, 'Git', 'cmd', 'git.exe')
      )
      if (localAppData) candidates.push(join(localAppData, 'Programs', 'Git', 'cmd', 'git.exe'))
    }
    candidates.push('git')

    for (const candidate of candidates) {
      try {
        const result = await this.runner(candidate, ['--version'], {
          env: this.buildEnv(),
          timeoutMs: 10_000
        })
        if (result.code === 0 && /^git version /i.test(result.stdout.trim())) {
          this.resolvedPath = candidate
          return candidate
        }
      } catch {
        // try the next candidate
      }
    }

    throw new GitSyncError(
      'GIT_MISSING',
      'Git is not installed or not available on PATH. Install Git for Windows and try again.'
    )
  }

  private buildEnv(auth?: GitAuth): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...this.extraEnv,
      GIT_TERMINAL_PROMPT: '0',
      GCM_INTERACTIVE: 'never',
      LC_ALL: 'C',
      LANG: 'C'
    }
    delete env.GIT_ASKPASS
    delete env.SSH_ASKPASS
    if (auth?.transport === 'https') {
      env.DITTO_GIT_USERNAME = auth.username
      env.DITTO_GIT_TOKEN = auth.token
    } else if (auth?.transport === 'ssh') {
      env.GIT_SSH_COMMAND = buildSshCommand(auth)
    }
    return env
  }

  async run(args: string[], options: GitRunOptions = {}): Promise<GitRunResult> {
    const gitPath = await this.ensureAvailable()
    const proxyArgs =
      options.auth?.transport === 'https' && options.auth.proxy
        ? [
            '-c',
            `http.proxy=${options.auth.proxy}`,
            '-c',
            `https.proxy=${options.auth.proxy}`
          ]
        : []
    const authArgs =
      options.auth?.transport === 'https' ? [...proxyArgs, ...credentialArgs()] : []
    return this.runner(gitPath, [...authArgs, ...args], {
      cwd: options.cwd,
      env: this.buildEnv(options.auth),
      timeoutMs: options.timeoutMs ?? this.localTimeoutMs
    })
  }

  private async requireSuccess(
    args: string[],
    options: GitRunOptions = {}
  ): Promise<GitRunResult> {
    const result = await this.run(args, options)
    if (result.code === 0) return result
    if (result.timedOut) {
      throw new GitSyncError(
        'NETWORK',
        friendlyGitError('NETWORK'),
        firstLine(result.stderr)
      )
    }
    const code = classifyGitError(result.stderr)
    throw new GitSyncError(code, friendlyGitError(code, result.stderr), result.stderr)
  }

  private repoRun(
    gitDir: string,
    worktree: string,
    args: string[],
    options: GitRunOptions = {}
  ): Promise<GitRunResult> {
    return this.requireSuccess([...repoArgs(gitDir, worktree), ...args], {
      cwd: worktree,
      ...options
    })
  }

  async initRepo(gitDir: string, worktree: string): Promise<void> {
    mkdirSync(gitDir, { recursive: true })
    await this.requireSuccess(['init', '--bare', gitDir], { cwd: worktree })
    await this.requireSuccess([...repoArgs(gitDir), 'config', 'core.bare', 'false'], {
      cwd: worktree
    })
    await this.requireSuccess(
      [...repoArgs(gitDir), 'config', 'core.logAllRefUpdates', 'true'],
      { cwd: worktree }
    )
    this.writeExclude(gitDir)
  }

  writeExclude(gitDir: string): void {
    const infoDir = join(gitDir, 'info')
    mkdirSync(infoDir, { recursive: true })
    writeFileSync(
      join(infoDir, 'exclude'),
      [
        'backups/',
        '.wireclaw/',
        'files/tmp/',
        'modules/todo-brief.json',
        'modules/*.bak',
        'modules/*.tmp',
        'notes/*.tmp',
        'notes/**/*.tmp',
        'ai/**/*.tmp',
        'ai/**/*.tmp-*',
        ''
      ].join('\n'),
      'utf8'
    )
  }

  async moveRepo(from: string, to: string): Promise<void> {
    mkdirSync(dirname(to), { recursive: true })
    renameSync(from, to)
  }

  async addRemote(gitDir: string, url: string): Promise<void> {
    const existing = await this.run([...repoArgs(gitDir), 'remote', 'get-url', 'origin'])
    if (existing.code === 0) {
      await this.requireSuccess([...repoArgs(gitDir), 'remote', 'set-url', 'origin', url])
      return
    }
    await this.requireSuccess([...repoArgs(gitDir), 'remote', 'add', 'origin', url])
  }

  async setBranch(gitDir: string, branch: string): Promise<void> {
    await this.requireSuccess([
      ...repoArgs(gitDir),
      'symbolic-ref',
      'HEAD',
      `refs/heads/${branch}`
    ])
  }

  async hasChanges(gitDir: string, worktree: string): Promise<boolean> {
    const result = await this.repoRun(
      gitDir,
      worktree,
      [
        'status',
        '--porcelain=v1',
        '--untracked-files=all',
        '--',
        'workspace.json',
        'modules',
        'notes',
        'files',
        'ai',
        'scripts'
      ],
      { timeoutMs: this.localTimeoutMs }
    )
    return result.stdout.trim().length > 0
  }

  async stage(gitDir: string, worktree: string): Promise<void> {
    const paths = ['workspace.json', 'modules']
    if (existsSync(join(worktree, 'notes'))) paths.push('notes')
    if (existsSync(join(worktree, 'files'))) paths.push('files')
    if (existsSync(join(worktree, 'ai'))) paths.push('ai')
    if (existsSync(join(worktree, 'scripts'))) paths.push('scripts')
    await this.repoRun(gitDir, worktree, ['add', '-A', '--', ...paths])
  }

  async hasStagedChanges(gitDir: string, worktree: string): Promise<boolean> {
    const result = await this.run(
      [
        ...repoArgs(gitDir, worktree),
        'diff',
        '--cached',
        '--quiet',
        '--exit-code',
        '--',
        'workspace.json',
        'modules',
        'notes',
        'files',
        'ai',
        'scripts'
      ],
      { cwd: worktree }
    )
    if (result.code === 0) return false
    if (result.code === 1) return true
    throw new GitSyncError(
      classifyGitError(result.stderr),
      friendlyGitError(classifyGitError(result.stderr), result.stderr),
      result.stderr
    )
  }

  async commit(gitDir: string, worktree: string, message: string): Promise<boolean> {
    const result = await this.run(
      [
        '-c',
        'user.name=Ditto',
        '-c',
        'user.email=sync@ditto.local',
        ...repoArgs(gitDir, worktree),
        'commit',
        '-m',
        message
      ],
      { cwd: worktree }
    )
    if (result.code === 0) return true
    const text = `${result.stdout}\n${result.stderr}`.toLowerCase()
    if (text.includes('nothing to commit') || text.includes('no changes added to commit')) {
      return false
    }
    const code = classifyGitError(result.stderr)
    throw new GitSyncError(code, friendlyGitError(code, result.stderr), result.stderr)
  }

  async head(gitDir: string): Promise<string | null> {
    return this.revParse(gitDir, 'HEAD')
  }

  async revParse(gitDir: string, ref: string): Promise<string | null> {
    const result = await this.run([...repoArgs(gitDir), 'rev-parse', '--verify', ref])
    if (result.code !== 0) return null
    const oid = result.stdout.trim()
    return /^[0-9a-f]{40,64}$/i.test(oid) ? oid : null
  }

  async isAncestor(gitDir: string, ancestor: string, descendant: string): Promise<boolean> {
    const result = await this.run([
      ...repoArgs(gitDir),
      'merge-base',
      '--is-ancestor',
      ancestor,
      descendant
    ])
    if (result.code === 0) return true
    if (result.code === 1) return false
    throw new GitSyncError(
      classifyGitError(result.stderr),
      friendlyGitError(classifyGitError(result.stderr), result.stderr),
      result.stderr
    )
  }

  async fetch(gitDir: string, branch: string, auth?: GitAuth): Promise<void> {
    await this.requireSuccess(
      [
        ...repoArgs(gitDir),
        'fetch',
        '--no-tags',
        'origin',
        `+refs/heads/${branch}:refs/remotes/origin/${branch}`
      ],
      { auth, timeoutMs: this.networkTimeoutMs }
    )
  }

  async push(gitDir: string, branch: string, auth?: GitAuth): Promise<void> {
    await this.requireSuccess(
      [...repoArgs(gitDir), 'push', 'origin', `HEAD:refs/heads/${branch}`],
      { auth, timeoutMs: this.networkTimeoutMs }
    )
  }

  async resetHard(gitDir: string, worktree: string, oid: string): Promise<void> {
    await this.repoRun(gitDir, worktree, ['reset', '--hard', oid])
  }

  async cleanModules(gitDir: string, worktree: string): Promise<void> {
    const paths = ['modules', 'notes']
    if (existsSync(join(worktree, 'ai'))) paths.push('ai')
    if (existsSync(join(worktree, 'scripts'))) paths.push('scripts')
    await this.repoRun(gitDir, worktree, ['clean', '-fd', '--', ...paths])
  }

  deleteBrief(worktree: string): void {
    rmSync(join(worktree, 'modules', 'todo-brief.json'), { force: true })
  }

  async lsTree(gitDir: string, oid: string): Promise<GitTreeEntry[]> {
    const result = await this.requireSuccess([...repoArgs(gitDir), 'ls-tree', '-r', '-l', oid])
    const entries: GitTreeEntry[] = []
    for (const line of result.stdout.split(/\r?\n/)) {
      if (!line.trim()) continue
      const match = /^(\d{6}) (\w+) ([0-9a-f]+) +(\d+|-)\t(.+)$/.exec(line)
      if (!match) continue
      entries.push({
        mode: match[1] ?? '',
        type: match[2] ?? '',
        oid: match[3] ?? '',
        size: match[4] === '-' ? null : Number.parseInt(match[4] ?? '', 10),
        path: match[5] ?? ''
      })
    }
    return entries
  }

  async showFile(gitDir: string, oid: string, filePath: string): Promise<string> {
    const result = await this.requireSuccess([
      ...repoArgs(gitDir),
      'show',
      `${oid}:${filePath}`
    ])
    return result.stdout
  }

  async listRemote(url: string, auth?: GitAuth): Promise<GitRemoteInfo> {
    const result = await this.requireSuccess(['ls-remote', '--symref', url], {
      auth,
      timeoutMs: this.networkTimeoutMs
    })
    const refs: GitRemoteRef[] = []
    const heads: string[] = []
    let headBranch: string | null = null

    for (const line of result.stdout.split(/\r?\n/)) {
      if (!line.trim()) continue
      const symref = /^ref:\s+refs\/heads\/(\S+)\tHEAD$/.exec(line)
      if (symref) {
        headBranch = symref[1] ?? null
        continue
      }
      const match = /^([0-9a-f]+)\t(.+)$/.exec(line)
      if (!match) continue
      const oid = match[1] ?? ''
      const ref = match[2] ?? ''
      refs.push({ ref, oid })
      if (ref.startsWith('refs/heads/') && ref.length > 'refs/heads/'.length) {
        heads.push(ref.slice('refs/heads/'.length))
      }
    }

    if (!headBranch && heads.length === 1) headBranch = heads[0] ?? null
    return { refs, heads, headBranch }
  }

  async catFileExists(gitDir: string, oid: string): Promise<boolean> {
    const result = await this.run([...repoArgs(gitDir), 'cat-file', '-e', `${oid}^{commit}`])
    return result.code === 0
  }

  removeRepo(gitDir: string): void {
    rmSync(gitDir, { recursive: true, force: true })
  }

  pathExists(path: string): boolean {
    return existsSync(path)
  }
}
