import { spawn } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { parseGitProxy, type GitProxyInfo } from '../../../shared/git-proxy'
import { GitSyncError } from './errors'

export interface ToolResult {
  code: number
  stdout: string
  stderr: string
}

function tempFile(directory: string, label: string): string {
  return join(directory, `${label}-${process.pid}-${randomUUID()}.tmp`)
}

export async function runTool(
  executable: string,
  args: readonly string[],
  options: { cwd?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv; tempDir?: string } = {}
): Promise<ToolResult> {
  const tempDir = options.tempDir ?? process.env.TEMP ?? process.env.TMP ?? process.cwd()
  mkdirSync(tempDir, { recursive: true })
  const outPath = tempFile(tempDir, 'tool-out')
  const errPath = tempFile(tempDir, 'tool-err')
  const outFd = openSync(outPath, 'w')
  const errFd = openSync(errPath, 'w')

  return await new Promise<ToolResult>((resolve, reject) => {
    let settled = false
    let timer: NodeJS.Timeout | null = null

    const finish = (error: Error | null, code: number): void => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      try {
        closeSync(outFd)
      } catch {
        // already closed
      }
      try {
        closeSync(errFd)
      } catch {
        // already closed
      }
      const stdout = (() => {
        try {
          return readFileSync(outPath, 'utf8')
        } catch {
          return ''
        }
      })()
      const stderr = (() => {
        try {
          return readFileSync(errPath, 'utf8')
        } catch {
          return ''
        }
      })()
      try {
        unlinkSync(outPath)
      } catch {
        // ignore
      }
      try {
        unlinkSync(errPath)
      } catch {
        // ignore
      }
      if (error) reject(error)
      else resolve({ code, stdout, stderr })
    }

    let child: ReturnType<typeof spawn>
    try {
      child = spawn(executable, [...args], {
        cwd: options.cwd,
        env: { ...process.env, ...(options.env ?? {}) },
        stdio: ['ignore', outFd, errFd],
        windowsHide: true
      })
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)), 1)
      return
    }

    timer = setTimeout(() => {
      child.kill()
      finish(
        new GitSyncError(
          'GIT_FAILED',
          `The SSH tool timed out after ${options.timeoutMs ?? 15000}ms.`
        ),
        1
      )
    }, options.timeoutMs ?? 15000)

    child.on('error', (error) => {
      finish(new GitSyncError('GIT_MISSING', `Cannot run ${executable}: ${error.message}`), 1)
    })
    child.on('close', (code) => {
      finish(null, code ?? 1)
    })
  })
}

export function findSshTool(
  name: 'ssh' | 'ssh-keygen' | 'ssh-keyscan',
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const overrides: Record<string, string | undefined> = {
    ssh: env.DITTO_SSH_PATH,
    'ssh-keygen': env.DITTO_SSH_KEYGEN_PATH,
    'ssh-keyscan': env.DITTO_SSH_KEYSCAN_PATH
  }
  const override = overrides[name]
  if (override && existsSync(override)) return override

  const suffixes = process.platform === 'win32' ? ['.exe', ''] : ['']
  const directories = (env.PATH ?? '').split(delimiter).filter(Boolean)
  const known: string[] = []
  if (process.platform === 'win32') {
    const programFiles = env.ProgramFiles ?? 'C:\\Program Files'
    const programFilesX86 = env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
    known.push(
      join(programFiles, 'Git', 'usr', 'bin'),
      join(programFilesX86, 'Git', 'usr', 'bin'),
      'C:\\Windows\\System32\\OpenSSH'
    )
  }
  for (const directory of [...known, ...directories]) {
    for (const suffix of suffixes) {
      const candidate = join(directory, `${name}${suffix}`)
      if (existsSync(candidate)) return candidate
    }
  }
  return null
}

export function requireSshTool(
  name: 'ssh' | 'ssh-keygen' | 'ssh-keyscan',
  tempDir?: string
): string {
  const path = findSshTool(name)
  if (path) return path
  const detail = tempDir ? ` Temporary directory: ${tempDir}.` : ''
  throw new GitSyncError(
    'GIT_MISSING',
    `Cannot find ${name}. Git for Windows includes OpenSSH; install it or add it to PATH.${detail}`
  )
}

async function findProxyConnectTool(tempDir: string): Promise<string | null> {
  const suffixes = process.platform === 'win32' ? ['.exe', ''] : ['']
  const directories = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  const known: string[] = []
  if (process.platform === 'win32') {
    const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files'
    const programFilesX86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
    known.push(
      join(programFiles, 'Git', 'mingw64', 'bin'),
      join(programFiles, 'Git', 'usr', 'bin'),
      join(programFilesX86, 'Git', 'mingw64', 'bin')
    )
  }

  // connect.exe ships with Git for Windows, but its mingw64/bin directory is
  // often not on PATH. Derive it from the installed git.
  try {
    const result = await runTool('git', ['--exec-path'], { tempDir, timeoutMs: 5000 })
    if (result.code === 0) {
      const execPath = firstLine(result.stdout)
      if (execPath) {
        known.push(
          join(execPath, '..', '..', '..', 'mingw64', 'bin'),
          join(execPath, '..', '..', '..', 'usr', 'bin')
        )
      }
    }
  } catch {
    // fall through to PATH / known locations
  }

  for (const directory of [...known, ...directories]) {
    for (const suffix of suffixes) {
      const candidate = join(directory, `connect${suffix}`)
      if (existsSync(candidate)) return candidate
    }
  }
  return null
}

export async function buildSshProxyCommand(
  proxyUrl: string,
  tempDir: string
): Promise<{ proxy: GitProxyInfo; command: string }> {
  const proxy = parseGitProxy(proxyUrl)
  if (!proxy) {
    throw new GitSyncError(
      'CONFIG',
      'The Git proxy URL is invalid. Use http://, https://, socks5:// or socks5h://.'
    )
  }
  const connect = await findProxyConnectTool(tempDir)
  if (!connect) {
    throw new GitSyncError(
      'GIT_MISSING',
      'connect.exe was not found. Install Git for Windows so SSH can use the HTTP/SOCKS proxy.'
    )
  }
  return {
    proxy,
    command: `"${connect}" ${proxy.connectFlag} ${proxy.host}:${proxy.port} %h %p`
  }
}

export async function probeHostKeysWithSsh(
  host: string,
  port: number,
  proxyCommand: string,
  tempDir: string
): Promise<ScannedHostKey> {
  const ssh = requireSshTool('ssh', tempDir)
  mkdirSync(tempDir, { recursive: true, mode: 0o700 })
  const knownPath = join(tempDir, `host-probe-${randomUUID()}`)
  try {
    await runTool(
      ssh,
      [
        '-T',
        '-o',
        'BatchMode=yes',
        '-o',
        'StrictHostKeyChecking=accept-new',
        '-o',
        `UserKnownHostsFile=${knownPath}`,
        '-o',
        `ProxyCommand=${proxyCommand}`,
        '-o',
        'ConnectTimeout=15',
        '-p',
        String(port),
        host,
        'true'
      ],
      { tempDir, timeoutMs: 30000 }
    )
    const rawKeys = (() => {
      try {
        return readFileSync(knownPath, 'utf8')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line && !line.startsWith('#'))
      } catch {
        return []
      }
    })()
    if (rawKeys.length === 0) {
      throw new GitSyncError(
        'NETWORK',
        `Cannot read the SSH host key for ${host} through the proxy. Check the proxy URL and that it accepts HTTP CONNECT/SOCKS5.`
      )
    }
    const keygen = requireSshTool('ssh-keygen', tempDir)
    const listing = await runTool(keygen, ['-lf', knownPath], { tempDir, timeoutMs: 10000 })
    if (listing.code !== 0) {
      throw new GitSyncError('NETWORK', 'The SSH host key fingerprint could not be read.')
    }
    const lines = listing.stdout.split(/\r?\n/).filter(Boolean)
    const preferred =
      lines.find((line) => /\(ED25519\)/i.test(line)) ?? lines[0] ?? ''
    const fingerprint = preferred.match(/SHA256:[A-Za-z0-9+/=]+/)?.[0] ?? ''
    const algorithm = preferred.match(/\(([^)]+)\)\s*$/)?.[1]?.toLowerCase() ?? 'unknown'
    if (!fingerprint) {
      throw new GitSyncError('NETWORK', 'The SSH host key fingerprint could not be parsed.')
    }
    return { rawKeys, fingerprint, algorithm }
  } finally {
    try {
      unlinkSync(knownPath)
    } catch {
      // ignore
    }
  }
}

export interface GeneratedSshKey {
  privateKey: string
  publicKey: string
  fingerprint: string
}

export async function generateEd25519Key(
  workspaceId: string,
  tempDir: string
): Promise<GeneratedSshKey> {
  const keygen = requireSshTool('ssh-keygen', tempDir)
  mkdirSync(tempDir, { recursive: true, mode: 0o700 })
  const keyPath = join(tempDir, `ditto-${randomUUID()}`)
  const comment = `ditto:${workspaceId.slice(0, 24)}`
  const result = await runTool(
    keygen,
    ['-q', '-t', 'ed25519', '-N', '', '-C', comment, '-f', keyPath],
    { tempDir, timeoutMs: 15000 }
  )
  if (result.code !== 0) {
    cleanupKeyFiles(keyPath)
    throw new GitSyncError(
      'SSH_KEY_INVALID',
      `ssh-keygen could not create an SSH key: ${firstLine(result.stderr)}`
    )
  }
  try {
    const privateKey = readFileSync(keyPath, 'utf8')
    const publicKey = readFileSync(`${keyPath}.pub`, 'utf8').trim()
    const fingerprint = await fingerprintPublicKey(`${keyPath}.pub`, tempDir)
    return { privateKey, publicKey, fingerprint }
  } finally {
    cleanupKeyFiles(keyPath)
  }
}

export async function fingerprintPublicKey(
  publicKeyPath: string,
  tempDir: string
): Promise<string> {
  const keygen = requireSshTool('ssh-keygen', tempDir)
  const result = await runTool(keygen, ['-lf', publicKeyPath], { tempDir, timeoutMs: 10000 })
  if (result.code !== 0) {
    throw new GitSyncError(
      'SSH_KEY_INVALID',
      `Cannot read the SSH key fingerprint: ${firstLine(result.stderr)}`
    )
  }
  const fingerprint = firstLine(result.stdout).match(/SHA256:[A-Za-z0-9+/=]+/)?.[0]
  if (!fingerprint) {
    throw new GitSyncError('SSH_KEY_INVALID', 'The SSH key fingerprint could not be parsed.')
  }
  return fingerprint
}

/**
 * OpenSSH on Windows rejects a private key whose ACL is accessible to other
 * principals, even when the file was created with mode 0600 (Windows ignores
 * the POSIX mode for ACLs). Restrict the generated temp key to the current
 * Windows user before handing it to ssh / ssh-keygen.
 */
export async function restrictPrivateKeyPermissions(
  keyPath: string,
  tempDir: string
): Promise<void> {
  if (process.platform !== 'win32') return
  const domain = process.env.USERDOMAIN
  const username = process.env.USERNAME
  const user = domain && username ? `${domain}\\${username}` : username
  if (!user) return
  const systemRoot = process.env.SystemRoot ?? 'C:\\Windows'
  const icacls = join(systemRoot, 'System32', 'icacls.exe')
  if (!existsSync(icacls)) return
  await runTool(
    icacls,
    [keyPath, '/inheritance:r', '/grant:r', `${user}:F`],
    { tempDir, timeoutMs: 10000 }
  ).catch(() => undefined)
}

/**
 * Preflight a generated/decrypted key before handing it to Git. This catches a
 * truncated ciphertext or wrong safeStorage result with a useful message
 * instead of a generic ssh "Load key ... invalid format".
 */
export async function validatePrivateKey(
  keyPath: string,
  tempDir: string
): Promise<ToolResult> {
  await restrictPrivateKeyPermissions(keyPath, tempDir)
  const keygen = requireSshTool('ssh-keygen', tempDir)
  return await runTool(keygen, ['-y', '-f', keyPath], {
    tempDir,
    timeoutMs: 10000
  })
}

export async function derivePublicKey(
  privateKeyPath: string,
  tempDir: string
): Promise<string | null> {
  const keygen = requireSshTool('ssh-keygen', tempDir)
  try {
    const result = await runTool(keygen, ['-y', '-f', privateKeyPath], {
      tempDir,
      timeoutMs: 5000
    })
    if (result.code !== 0) return null
    const publicKey = result.stdout.trim()
    return publicKey.startsWith('ssh-') || publicKey.startsWith('ecdsa-') ? publicKey : null
  } catch {
    return null
  }
}

export interface ScannedHostKey {
  rawKeys: string[]
  fingerprint: string
  algorithm: string
}

export async function scanHostKeys(
  host: string,
  tempDir: string,
  proxyCommand?: string
): Promise<ScannedHostKey> {
  if (proxyCommand) return probeHostKeysWithSsh(host, 22, proxyCommand, tempDir)

  const keyscan = requireSshTool('ssh-keyscan', tempDir)
  const result = await runTool(
    keyscan,
    ['-T', '10', '-t', 'ed25519,ecdsa,rsa', host],
    { tempDir, timeoutMs: 20000 }
  )
  if (result.code !== 0) {
    throw new GitSyncError(
      'NETWORK',
      `Cannot read the SSH host key for ${host}. Port 22 may be blocked by the network; configure the Git proxy or try SSH over 443.`
    )
  }
  const rawKeys = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
  if (rawKeys.length === 0) {
    throw new GitSyncError(
      'NETWORK',
      `The SSH host ${host} did not return a host key. Port 22 may be blocked by the network; configure the Git proxy.`
    )
  }
  const scanPath = join(tempDir, `host-key-${randomUUID()}.txt`)
  writeFileSync(scanPath, `${rawKeys.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 })
  try {
    const keygen = requireSshTool('ssh-keygen', tempDir)
    const listing = await runTool(keygen, ['-lf', scanPath], { tempDir, timeoutMs: 10000 })
    if (listing.code !== 0) {
      throw new GitSyncError('NETWORK', 'The SSH host key fingerprint could not be read.')
    }
    const lines = listing.stdout.split(/\r?\n/).filter(Boolean)
    const preferred =
      lines.find((line) => /\(ED25519\)/i.test(line)) ?? lines[0] ?? ''
    const fingerprint = preferred.match(/SHA256:[A-Za-z0-9+/=]+/)?.[0] ?? ''
    const algorithm = preferred.match(/\(([^)]+)\)\s*$/)?.[1]?.toLowerCase() ?? 'unknown'
    if (!fingerprint) {
      throw new GitSyncError('NETWORK', 'The SSH host key fingerprint could not be parsed.')
    }
    return { rawKeys, fingerprint, algorithm }
  } finally {
    try {
      unlinkSync(scanPath)
    } catch {
      // ignore
    }
  }
}

export function firstLine(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean)
    ?.slice(0, 240) ?? ''
}

function cleanupKeyFiles(keyPath: string): void {
  for (const path of [keyPath, `${keyPath}.pub`]) {
    try {
      unlinkSync(path)
    } catch {
      // ignore
    }
  }
}
