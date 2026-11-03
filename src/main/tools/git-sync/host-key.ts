import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { GitSyncHostKeyInfo } from '../../../shared/git-sync'
import { GitSyncError } from './errors'
import { gitKnownHostsPath } from './paths'
import { runTool, scanHostKeys, requireSshTool, firstLine } from './ssh-tools'

interface KnownHostFingerprint {
  fingerprint: string
  algorithm: string
  rawKeys: string[]
}

export async function readKnownHostFingerprint(
  userDataPath: string,
  host: string,
  tempDir: string
): Promise<KnownHostFingerprint | null> {
  const knownHostsPath = gitKnownHostsPath(userDataPath)
  if (!existsSync(knownHostsPath)) return null
  try {
    const keygen = requireSshTool('ssh-keygen', tempDir)
    const found = await runTool(keygen, ['-F', host, '-f', knownHostsPath], {
      tempDir,
      timeoutMs: 10000
    })
    if (found.code !== 0) return null
    const lines = found.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
    if (lines.length === 0) return null
    const tempPath = `${knownHostsPath}.${process.pid}.${Date.now()}.tmp`
    writeFileSync(tempPath, `${lines.join('\n')}\n`, { encoding: 'utf8', mode: 0o600 })
    try {
      const listing = await runTool(keygen, ['-lf', tempPath], {
        tempDir,
        timeoutMs: 10000
      })
      if (listing.code !== 0) return null
      const output = listing.stdout
      const preferred =
        output.split(/\r?\n/).find((line) => /\(ED25519\)/i.test(line)) ??
        output.split(/\r?\n/)[0] ??
        ''
      const fingerprint = preferred.match(/SHA256:[A-Za-z0-9+/=]+/)?.[0]
      if (!fingerprint) return null
      return {
        fingerprint,
        algorithm: preferred.match(/\(([^)]+)\)\s*$/)?.[1]?.toLowerCase() ?? 'unknown',
        rawKeys: lines
      }
    } finally {
      try {
        unlinkSync(tempPath)
      } catch {
        // ignore
      }
    }
  } catch {
    return null
  }
}

export async function inspectHostKey(
  userDataPath: string,
  host: string,
  tempDir: string,
  proxyCommand?: string
): Promise<GitSyncHostKeyInfo> {
  const scan = await scanHostKeys(host, tempDir, proxyCommand)
  const known = await readKnownHostFingerprint(userDataPath, host, tempDir)
  return {
    providerId: '',
    host,
    fingerprint: scan.fingerprint,
    algorithm: scan.algorithm,
    known: known !== null,
    matchesKnown: known !== null && known.fingerprint === scan.fingerprint
  }
}

export async function ensureHostKey(
  userDataPath: string,
  host: string,
  confirmedFingerprint: string | undefined,
  tempDir: string,
  proxyCommand?: string
): Promise<GitSyncHostKeyInfo> {
  const known = await readKnownHostFingerprint(userDataPath, host, tempDir)
  if (known) {
    if (confirmedFingerprint && confirmedFingerprint !== known.fingerprint) {
      throw new GitSyncError(
        'SSH_HOST_KEY',
        `The confirmed SSH host key does not match the trusted key for ${host}.`
      )
    }
    return {
      providerId: '',
      host,
      fingerprint: known.fingerprint,
      algorithm: known.algorithm,
      known: true,
      matchesKnown: true
    }
  }

  if (!confirmedFingerprint) {
    throw new GitSyncError(
      'SSH_HOST_KEY',
      `Confirm the SSH host key fingerprint for ${host} before connecting.`
    )
  }

  const scan = await scanHostKeys(host, tempDir, proxyCommand)
  if (scan.fingerprint !== confirmedFingerprint) {
    throw new GitSyncError(
      'SSH_HOST_KEY',
      `The SSH host key for ${host} changed or does not match the confirmed fingerprint.`
    )
  }

  const knownHostsPath = gitKnownHostsPath(userDataPath)
  mkdirSync(dirname(knownHostsPath), { recursive: true, mode: 0o700 })
  const existing = existsSync(knownHostsPath) ? readFileSync(knownHostsPath, 'utf8') : ''
  const addition = `${scan.rawKeys.join('\n')}\n`
  if (!existing.includes(scan.rawKeys[0] ?? '')) {
    writeFileSync(knownHostsPath, `${existing}${addition}`, { encoding: 'utf8', mode: 0o600 })
  }
  return {
    providerId: '',
    host,
    fingerprint: scan.fingerprint,
    algorithm: scan.algorithm,
    known: true,
    matchesKnown: true
  }
}

export function sshHostKeyHint(stderr: string): string {
  const line = firstLine(stderr)
  return line || 'The SSH host key could not be verified.'
}
