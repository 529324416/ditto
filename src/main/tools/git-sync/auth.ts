import { existsSync, mkdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { GitAuthOption } from '../../../shared/git-providers'
import type {
  GitRepoUrlInfo,
  GitSshKeyInfo,
  GitSshKeyInput
} from '../../../shared/git-sync'
import { GitSyncError } from './errors'
import type { GitAuth } from './git-engine'
import { ensureHostKey } from './host-key'
import type { GitSshKeyStore } from './key-store'
import { gitKnownHostsPath, gitTempPath } from './paths'
import {
  buildSshProxyCommand,
  derivePublicKey,
  fingerprintPublicKey,
  firstLine,
  requireSshTool,
  validatePrivateKey
} from './ssh-tools'

export interface GitAuthContext {
  userDataPath: string
  workspaceId: string
  info: GitRepoUrlInfo
  option: GitAuthOption
  username: string | null
  token: string | null
  sshKey: GitSshKeyInput | null
  sshHostKeyFingerprint?: string
  proxy?: string | null
  keyStore: GitSshKeyStore | null
}

export interface PreparedGitAuth {
  auth: GitAuth
  cleanup: () => Promise<void>
  keyInfo: GitSshKeyInfo | null
}

/**
 * Turns a provider auth option + user input into the credential consumed by the
 * transport engine. Provider metadata decides *which* option exists; this
 * strategy layer decides how the credential is stored and prepared.
 */
export async function prepareGitAuth(context: GitAuthContext): Promise<PreparedGitAuth> {
  if (context.option.strategyId === 'https-token') {
    if (!context.token) {
      throw new GitSyncError('TOKEN_UNAVAILABLE', 'The access token is missing. Enter it again.')
    }
    if (!context.username) {
      throw new GitSyncError('CONFIG', 'Enter the account username for this HTTPS credential.')
    }
    return {
      auth: {
        transport: 'https',
        username: context.username,
        token: context.token,
        ...(context.proxy ? { proxy: context.proxy } : {})
      },
      cleanup: async () => undefined,
      keyInfo: null
    }
  }

  const tempRoot = join(gitTempPath(context.userDataPath, ''), '')
  mkdirSync(tempRoot, { recursive: true, mode: 0o700 })
  const keyStore = context.keyStore
  if (!keyStore) {
    throw new GitSyncError('CONFIG', 'SSH key storage is unavailable for this workspace.')
  }
  const proxyCommand = context.proxy
    ? (await buildSshProxyCommand(context.proxy, tempRoot)).command
    : undefined
  const knownHostsPath = gitKnownHostsPath(context.userDataPath)
  await ensureHostKey(
    context.userDataPath,
    context.info.host,
    context.sshHostKeyFingerprint,
    tempRoot,
    proxyCommand
  )
  const sshPath = requireSshTool('ssh', tempRoot)

  const source = context.sshKey?.source
  if (source === 'generated') {
    const privateKey = keyStore.getPrivateKey(context.workspaceId)
    if (!privateKey) {
      throw new GitSyncError('SSH_KEY_MISSING', 'Generate an SSH key for this workspace first.')
    }
    const keyInfo = keyStore.getInfo(context.workspaceId)
    if (!keyInfo) {
      throw new GitSyncError('SSH_KEY_MISSING', 'The generated SSH key could not be read.')
    }
    const keyPath = join(tempRoot, `ssh-${randomUUID()}`)
    writeFileSync(keyPath, `${privateKey.trim()}\n`, { encoding: 'utf8', mode: 0o600 })
    const validation = await validatePrivateKey(keyPath, tempRoot)
    if (validation.code !== 0) {
      try {
        unlinkSync(keyPath)
      } catch {
        // ignore
      }
      throw new GitSyncError(
        'SSH_KEY_INVALID',
        `The generated SSH key is unreadable: ${firstLine(validation.stderr) || 'ssh-keygen rejected the key.'}`
      )
    }
    const info: GitSshKeyInfo = { ...keyInfo, providerId: context.info.providerId }
    return {
      auth: {
        transport: 'ssh',
        keyPath,
        knownHostsPath,
        host: context.info.host,
        sshPath,
        ...(proxyCommand ? { proxyCommand } : {})
      },
      cleanup: async () => {
        try {
          unlinkSync(keyPath)
        } catch {
          // already gone
        }
      },
      keyInfo: info
    }
  }

  if (source === 'imported') {
    const keyPath = context.sshKey?.path?.trim()
    if (!keyPath || !existsSync(keyPath)) {
      throw new GitSyncError('SSH_KEY_INVALID', 'The selected SSH private key does not exist.')
    }
    try {
      if (!statSync(keyPath).isFile()) {
        throw new GitSyncError('SSH_KEY_INVALID', 'The SSH private key path is not a file.')
      }
    } catch (error) {
      if (error instanceof GitSyncError) throw error
      throw new GitSyncError('SSH_KEY_INVALID', 'The SSH private key cannot be read.')
    }
    let publicKey: string | null = null
    let fingerprint: string | null = null
    const publicPath = `${keyPath}.pub`
    if (existsSync(publicPath)) {
      publicKey = readFileSync(publicPath, 'utf8').trim()
      try {
        fingerprint = await fingerprintPublicKey(publicPath, tempRoot)
      } catch {
        fingerprint = null
      }
    } else {
      publicKey = await derivePublicKey(keyPath, tempRoot)
    }
    return {
      auth: {
        transport: 'ssh',
        keyPath,
        knownHostsPath,
        host: context.info.host,
        sshPath,
        ...(proxyCommand ? { proxyCommand } : {})
      },
      cleanup: async () => undefined,
      keyInfo: publicKey
        ? {
            providerId: context.info.providerId,
            publicKey,
            fingerprint: fingerprint ?? '',
            source: 'imported',
            path: keyPath
          }
        : null
    }
  }

  throw new GitSyncError('SSH_KEY_MISSING', 'Choose a generated or existing SSH key.')
}

export function removeGeneratedSshKey(
  keyStore: GitSshKeyStore,
  workspaceId: string
): void {
  keyStore.remove(workspaceId)
}

export function cleanupTempSshDirectory(userDataPath: string): void {
  try {
    rmSync(gitTempPath(userDataPath, ''), { recursive: true, force: true })
  } catch {
    // best effort
  }
}
