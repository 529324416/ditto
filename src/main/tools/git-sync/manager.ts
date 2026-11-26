import { randomUUID } from 'node:crypto'
import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import {
  GIT_SYNC_DEFAULT_INTERVAL_MINUTES,
  createEmptyGitSyncStatus,
  defaultGitBranch,
  defaultGitUsername,
  parseGitRepoUrl,
  sanitizeGitBranch,
  sanitizeGitSyncInterval,
  sanitizeGitToken,
  sanitizeGitUsername,
  sanitizeKnownModuleVersions,
  type GitRepoUrlInfo,
  type GitRepoUrlPolicy,
  type GitSshKeyInfo,
  type GitSshKeyInput,
  type GitSyncBinding,
  type GitSyncConfigPatch,
  type GitSyncConnectionInput,
  type GitSyncErrorCode,
  type GitSyncHostKeyInfo,
  type GitSyncPhase,
  type GitSyncResult,
  type GitSyncStatus,
  type GitSyncSyncInput
} from '../../../shared/git-sync'
import {
  defaultGitAuthOption,
  gitAuthOption,
  gitProviderById,
  type GitAuthOption
} from '../../../shared/git-providers'
import type {
  WorkspaceState,
  WorkspaceStorageMode,
  WorkspaceSummary
} from '../../../shared/workspace'
import { backupWorkspace, restoreWorkspaceBackup, type WorkspaceBackupResult } from './backup'
import type { GitSyncConfigStore } from './config-store'
import { GitSyncError, errorCode, errorMessage } from './errors'
import {
  friendlyGitError,
  isNonFastForwardError,
  type GitAuth,
  type GitRemoteInfo,
  type GitSyncEngine
} from './git-engine'
import { GitSyncJournalStore } from './journal'
import { gitDirPath, gitRootPath, gitTempPath } from './paths'
import { validateRemoteWorkspace, type RemoteWorkspaceInfo } from './remote'
import { prepareGitAuth, type PreparedGitAuth } from './auth'
import { buildSshProxyCommand, generateEd25519Key } from './ssh-tools'
import { inspectHostKey } from './host-key'
import type { GitSshKeyStore } from './key-store'

export interface GitSyncWorkspacePort {
  initialize(): Promise<void>
  getState(): WorkspaceState
  getCurrentWorkspaceId(): string
  getCurrentRootPath(): string
  getWorkspaceById(id: string): WorkspaceSummary | null
  setWorkspaceMode(id: string, mode: WorkspaceStorageMode): Promise<void>
  refreshCurrent(): Promise<WorkspaceState>
  refreshWorkspace(id: string): Promise<WorkspaceState>
  openFolder(rootPath: string, mode?: WorkspaceStorageMode): Promise<WorkspaceState>
  hasFolderSync(id: string): Promise<boolean>
}

export interface GitSyncManagerOptions {
  userDataPath: string
  workspace: GitSyncWorkspacePort
  configStore: GitSyncConfigStore
  engine: GitSyncEngine
  keyStore?: GitSshKeyStore
  getProxy?: () => string | null
  repoUrlPolicy?: GitRepoUrlPolicy
  journalStore?: GitSyncJournalStore
  now?: () => Date
  logger?: (message: string, error?: unknown) => void
}

interface ParsedConnection {
  info: GitRepoUrlInfo
  option: GitAuthOption
  token: string | null
  username: string | null
  sshKey: GitSshKeyInput | null
  sshHostKeyFingerprint?: string
  branch: string
  branchProvided: boolean
  intervalMinutes: number
  autoSync: boolean
  knownModuleVersions: Record<string, number>
}

interface PullOptions {
  current: WorkspaceSummary
  binding: GitSyncBinding
  auth: GitAuth
  gitDir: string
  remoteOid: string
  knownModuleVersions: Record<string, number>
  backupLocal: boolean
}

const IN_FLIGHT_PHASES: ReadonlySet<GitSyncPhase> = new Set([
  'checking',
  'syncing',
  'pulling',
  'pushing'
])

async function hasLocalLfsFiles(rootPath: string): Promise<boolean> {
  const directory = join(rootPath, 'files', 'lfs')
  try {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isFile()) return true
      if (entry.isDirectory()) {
        const nested = await readdir(join(directory, entry.name)).catch(() => [])
        if (nested.length > 0) return true
      }
    }
  } catch {
    // no LFS directory
  }
  return false
}

/**
 * Owns the Git sync state machine and the workspace-mode transitions. It is
 * deliberately free of Electron so the whole flow can be tested against local
 * bare repositories.
 */
export class GitSyncManager {
  private readonly userDataPath: string
  private readonly workspace: GitSyncWorkspacePort
  private readonly config: GitSyncConfigStore
  private readonly engine: GitSyncEngine
  private readonly keyStore: GitSshKeyStore | null
  private readonly getProxy: (() => string | null) | null
  private readonly repoUrlPolicy: GitRepoUrlPolicy
  private readonly journalStore: GitSyncJournalStore
  private readonly now: () => Date
  private readonly logger: (message: string, error?: unknown) => void
  private initialized: Promise<void> | null = null
  private busy = false
  private operationPhase: GitSyncPhase = 'idle'

  constructor(options: GitSyncManagerOptions) {
    this.userDataPath = options.userDataPath
    this.workspace = options.workspace
    this.config = options.configStore
    this.engine = options.engine
    this.keyStore = options.keyStore ?? null
    this.getProxy = options.getProxy ?? null
    this.repoUrlPolicy = options.repoUrlPolicy ?? parseGitRepoUrl
    this.journalStore =
      options.journalStore ?? new GitSyncJournalStore(options.userDataPath)
    this.now = options.now ?? (() => new Date())
    this.logger =
      options.logger ??
      ((message, error) => {
        if (error === undefined) console.warn(message)
        else console.warn(message, error)
      })
  }

  initialize(): Promise<void> {
    if (!this.initialized) this.initialized = this.initializeInternal()
    return this.initialized
  }

  private async initializeInternal(): Promise<void> {
    await this.workspace.initialize()
    await this.cleanupOrphanBindings()
    await this.recoverJournals()
    await this.cleanupTempDirs()
  }

  getStatus(): GitSyncStatus {
    const state = this.workspace.getState()
    const current = state.current
    const binding = this.config.get(current.id)

    if (current.mode !== 'cloud') {
      return {
        ...createEmptyGitSyncStatus('local'),
        intervalMinutes: binding?.intervalMinutes ?? GIT_SYNC_DEFAULT_INTERVAL_MINUTES
      }
    }

    if (!binding) {
      return {
        ...createEmptyGitSyncStatus('cloud'),
        phase: 'error',
        errorCode: 'CONFIG',
        message: 'Cloud binding is missing. Reconnect the repository.'
      }
    }

    const inFlight = IN_FLIGHT_PHASES.has(this.operationPhase)
    const gitDir = gitDirPath(this.userDataPath, current.id)
    if (!this.engine.pathExists(gitDir)) {
      return this.statusForBinding(binding, current.id, 'error', {
        errorCode: 'CONFIG',
        message: 'Local cloud repository data is missing. Reconnect the repository.'
      })
    }

    const phase: GitSyncPhase = inFlight
      ? this.operationPhase
      : binding.lastErrorCode
        ? binding.lastErrorCode === 'NETWORK'
          ? 'offline'
          : 'error'
        : 'idle'

    return this.statusForBinding(binding, current.id, phase, {
      errorCode: binding.lastErrorCode,
      message: binding.lastErrorMessage
    })
  }

  private statusForBinding(
    binding: GitSyncBinding,
    workspaceId: string,
    phase: GitSyncPhase,
    error: { errorCode: GitSyncErrorCode | null; message: string | null }
  ): GitSyncStatus {
    return {
      mode: 'cloud',
      configured: true,
      providerId: binding.providerId,
      authOptionId: binding.authOptionId,
      authStrategyId: binding.authStrategyId,
      authScope: binding.authScope,
      repoUrl: binding.repoUrl,
      branch: binding.branch,
      username: binding.username,
      autoSync: binding.autoSync,
      intervalMinutes: binding.intervalMinutes,
      phase,
      lastSyncedAt: binding.lastSyncedAt,
      lastCommit: binding.lastCommit,
      hasToken: this.config.hasToken(workspaceId),
      hasSshKey:
        binding.sshKeySource === 'imported' ||
        (binding.sshKeySource === 'generated' && this.keyStore?.has(workspaceId) === true),
      sshKeySource: binding.sshKeySource,
      sshKeyPath: binding.sshKeyPath,
      sshPublicKey: binding.sshPublicKey,
      sshKeyFingerprint: binding.sshKeyFingerprint,
      errorCode: error.errorCode,
      message: error.message
    }
  }

  async connect(input: GitSyncConnectionInput): Promise<GitSyncResult> {
    return this.runResult(async () => {
      await this.initialize()
      const current = this.workspace.getState().current
      if (current.mode !== 'local') {
        throw new GitSyncError('CONFIG', 'This workspace is already connected to a cloud repository.')
      }
      if (await this.workspace.hasFolderSync(current.id)) {
        throw new GitSyncError(
          'CONFIG',
          'Unlink the folder cloud sync before connecting a Git repository.'
        )
      }

      const parsed = this.parseConnection(input)
      const prepared = await this.prepareParsedAuth(parsed, current.id)
      try {
        if (this.config.get(current.id)) this.config.remove(current.id)
        const duplicate = this.config.findByRepoKey(parsed.info.repoKey)
        if (duplicate) {
          throw new GitSyncError(
            'CONFIG',
            'This repository is already connected to another workspace.'
          )
        }

        await this.engine.ensureAvailable()
        this.operationPhase = 'checking'
        const remote = await this.engine.listRemote(parsed.info.url, prepared.auth)
        if (remote.refs.length > 0) {
          throw new GitSyncError('REPO_NOT_EMPTY', friendlyGitError('REPO_NOT_EMPTY'))
        }

        const gitDir = gitDirPath(this.userDataPath, current.id)
        this.journalStore.clear(current.id)
        this.engine.removeRepo(gitDir)
        try {
          await mkdir(join(current.rootPath, 'modules'), { recursive: true })
          await this.engine.initRepo(gitDir, current.rootPath)
          const hasLfs = await hasLocalLfsFiles(current.rootPath)
          if (hasLfs) {
            await this.engine.ensureLfs()
            await this.engine.installLfs(gitDir, current.rootPath)
          }
          await this.engine.addRemote(gitDir, parsed.info.url)
          await this.engine.setBranch(gitDir, parsed.branch)
          await this.engine.stage(gitDir, current.rootPath)
          const committed = await this.engine.commit(
            gitDir,
            current.rootPath,
            `baseline: ${this.now().toISOString()}`
          )
          if (!committed) {
            throw new GitSyncError('GIT_FAILED', 'No workspace data was available to publish.')
          }
          const head = await this.engine.head(gitDir)
          if (!head) throw new GitSyncError('GIT_FAILED', 'Baseline commit was not created.')

          this.operationPhase = 'pushing'
          if (hasLfs) await this.engine.lfsPushAll(gitDir, current.rootPath, prepared.auth)
          await this.engine.push(gitDir, parsed.branch, prepared.auth)

          const binding = this.createBinding(current.id, parsed, parsed.branch, head, prepared)
          this.config.save(current.id, binding, parsed.token)
          try {
            await this.workspace.setWorkspaceMode(current.id, 'cloud')
          } catch (error) {
            this.config.remove(current.id)
            throw error
          }
          const state = await this.workspace.refreshCurrent()
          this.touchSuccess(current.id, head, head)
          this.operationPhase = 'idle'
          return {
            ok: true,
            action: 'published',
            status: this.getStatus(),
            workspace: state
          }
        } catch (error) {
          this.engine.removeRepo(gitDir)
          throw error
        }
      } finally {
        await prepared.cleanup()
      }
    })
  }

  async adopt(
    input: GitSyncConnectionInput,
    folderPath: string
  ): Promise<GitSyncResult> {
    return this.runResult(async () => {
      await this.initialize()
      const currentWorkspaceId = this.workspace.getState().current.id
      const parsed = this.parseConnection(input)
      const prepared = await this.prepareParsedAuth(parsed, currentWorkspaceId)
      try {
      if (!folderPath) throw new GitSyncError('CONFIG', 'Choose an empty local folder.')
      const folder = resolve(folderPath)
      await this.assertEmptyFolder(folder)
      if (this.config.findByRepoKey(parsed.info.repoKey)) {
        throw new GitSyncError(
          'CONFIG',
          'This repository is already connected to another workspace.'
        )
      }

      await this.engine.ensureAvailable()
      this.operationPhase = 'checking'
      const remote = await this.engine.listRemote(parsed.info.url, prepared.auth)
      if (remote.refs.length === 0 || remote.heads.length === 0) {
        throw new GitSyncError('REPO_EMPTY', 'The remote repository is empty. Publish a baseline first.')
      }
      const branch = await this.chooseRemoteBranch(parsed, remote)

      const tempGitDir = gitTempPath(this.userDataPath, `adopt-${randomUUID()}`)
      const stagingDir = gitTempPath(this.userDataPath, `staging-${randomUUID()}`)
      let finalGitDir: string | null = null
      let copied = false
      let bindingSaved = false
      let registered = false
      let workspaceId: string | null = null

      try {
        await this.engine.initRepo(tempGitDir, folder)
        await this.engine.addRemote(tempGitDir, parsed.info.url)
        await this.engine.setBranch(tempGitDir, branch)
        await this.engine.fetch(tempGitDir, branch, prepared.auth)
        const remoteOid = await this.engine.revParse(
          tempGitDir,
          `refs/remotes/origin/${branch}`
        )
        if (!remoteOid) throw new GitSyncError('REPO_EMPTY', friendlyGitError('REPO_EMPTY'))

        const info = await validateRemoteWorkspace(this.engine, tempGitDir, remoteOid, {
          expectedWorkspaceId: null,
          knownModuleVersions: parsed.knownModuleVersions
        })
        if (info.hasLfs) {
          await this.engine.ensureLfs()
          await this.engine.installLfs(tempGitDir, folder)
          await this.engine.lfsFetch(tempGitDir, folder, branch, prepared.auth)
        }
        workspaceId = info.workspaceId
        if (this.workspace.getWorkspaceById(workspaceId)) {
          throw new GitSyncError(
            'WORKSPACE_MISMATCH',
            'This cloud workspace is already registered in Ditto. Switch to it instead.'
          )
        }
        this.journalStore.clear(workspaceId)

        if (
          parsed.sshKey?.source === 'generated' &&
          this.keyStore &&
          currentWorkspaceId !== workspaceId
        ) {
          const privateKey = this.keyStore.getPrivateKey(currentWorkspaceId)
          const currentKey = this.keyStore.getInfo(currentWorkspaceId)
          if (privateKey && currentKey) {
            this.keyStore.write(workspaceId, {
              privateKey,
              publicKey: currentKey.publicKey,
              fingerprint: currentKey.fingerprint
            })
          }
        }

        await mkdir(stagingDir, { recursive: true })
        await this.engine.resetHard(tempGitDir, stagingDir, remoteOid)
        await this.engine.deleteBrief(stagingDir)

        finalGitDir = gitDirPath(this.userDataPath, workspaceId)
        this.engine.removeRepo(finalGitDir)
        await this.engine.moveRepo(tempGitDir, finalGitDir)

        await this.copyStagedWorkspace(stagingDir, folder)
        copied = true

        const binding = this.createBinding(workspaceId, parsed, branch, remoteOid, prepared)
        this.config.save(workspaceId, binding, parsed.token)
        bindingSaved = true

        let state: WorkspaceState
        try {
          state = await this.workspace.openFolder(folder, 'cloud')
        } catch (error) {
          throw error
        }
        if (state.current.id !== workspaceId) {
          throw new GitSyncError(
            'WORKSPACE_MISMATCH',
            'The checked-out workspace id does not match the remote repository.'
          )
        }
        registered = true
        try {
          this.touchSuccess(workspaceId, remoteOid, remoteOid)
        } catch (error) {
          this.logger('[ditto] could not record the initial cloud sync state', error)
        }
        this.operationPhase = 'idle'
        return {
          ok: true,
          action: 'adopted',
          status: this.getStatus(),
          moduleIds: info.modules.map((module) => module.id),
          workspace: state
        }
      } catch (error) {
        if (!registered) {
          if (bindingSaved && workspaceId) this.config.remove(workspaceId)
          if (copied) await this.removeAdoptTarget(folder)
          if (finalGitDir) this.engine.removeRepo(finalGitDir)
          this.engine.removeRepo(tempGitDir)
        }
        throw error
      } finally {
        await rm(stagingDir, { recursive: true, force: true }).catch(() => undefined)
        await rm(tempGitDir, { recursive: true, force: true }).catch(() => undefined)
      }
      } finally {
        await prepared.cleanup()
      }
    })
  }

  async reconnect(input: GitSyncConnectionInput): Promise<GitSyncResult> {
    return this.runResult(async () => {
      await this.initialize()
      const current = this.workspace.getState().current
      if (current.mode === 'cloud' && this.config.get(current.id)) {
        throw new GitSyncError('CONFIG', 'This workspace is already connected to a cloud repository.')
      }
      if (await this.workspace.hasFolderSync(current.id)) {
        throw new GitSyncError(
          'CONFIG',
          'Unlink the folder cloud sync before connecting a Git repository.'
        )
      }

      const parsed = this.parseConnection(input)
      const prepared = await this.prepareParsedAuth(parsed, current.id)
      try {
      if (this.config.get(current.id)) this.config.remove(current.id)
      if (this.config.findByRepoKey(parsed.info.repoKey)) {
        throw new GitSyncError(
          'CONFIG',
          'This repository is already connected to another workspace.'
        )
      }

      await this.engine.ensureAvailable()
      this.operationPhase = 'checking'
      const remote = await this.engine.listRemote(parsed.info.url, prepared.auth)
      if (remote.refs.length === 0 || remote.heads.length === 0) {
        throw new GitSyncError('REPO_EMPTY', 'The remote repository is empty. Publish a baseline first.')
      }
      const branch = await this.chooseRemoteBranch(parsed, remote)

      const gitDir = gitDirPath(this.userDataPath, current.id)
      this.journalStore.clear(current.id)
      this.engine.removeRepo(gitDir)
      let journalWritten = false
      try {
        await this.engine.initRepo(gitDir, current.rootPath)
        await this.engine.addRemote(gitDir, parsed.info.url)
        await this.engine.setBranch(gitDir, branch)
        await this.engine.fetch(gitDir, branch, prepared.auth)
        const remoteOid = await this.engine.revParse(gitDir, `refs/remotes/origin/${branch}`)
        if (!remoteOid) throw new GitSyncError('REPO_EMPTY', friendlyGitError('REPO_EMPTY'))

        const info = await validateRemoteWorkspace(this.engine, gitDir, remoteOid, {
          expectedWorkspaceId: current.id,
          knownModuleVersions: parsed.knownModuleVersions
        })
        if (info.hasLfs) {
          await this.engine.ensureLfs()
          await this.engine.installLfs(gitDir, current.rootPath)
          await this.engine.lfsFetch(gitDir, current.rootPath, branch, prepared.auth)
        }

        this.operationPhase = 'pulling'
        const backup = await backupWorkspace(current.rootPath, this.now())
        this.writeJournal(current.id, current.rootPath, remoteOid, branch, backup.directory)
        journalWritten = true
        await this.resetToRemote(gitDir, current.rootPath, remoteOid)
        this.journalStore.clear(current.id)

        await this.workspace.setWorkspaceMode(current.id, 'cloud')
        const binding = this.createBinding(current.id, parsed, branch, remoteOid, prepared)
        this.config.save(current.id, binding, parsed.token)
        const state = await this.workspace.refreshCurrent()
        this.touchSuccess(current.id, remoteOid, remoteOid)
        this.operationPhase = 'idle'
        return {
          ok: true,
          action: 'reconnected',
          status: this.getStatus(),
          backupPath: backup.directory,
          moduleIds: info.modules.map((module) => module.id),
          workspace: state
        }
      } catch (error) {
        if (!journalWritten) this.engine.removeRepo(gitDir)
        throw error
      }
      } finally {
        await prepared.cleanup()
      }
    })
  }

  async disconnect(): Promise<GitSyncResult> {
    return this.runResult(async () => {
      await this.initialize()
      const current = this.workspace.getState().current
      if (current.mode !== 'cloud') {
        throw new GitSyncError('CONFIG', 'This workspace is already using local storage.')
      }
      const gitDir = gitDirPath(this.userDataPath, current.id)
      await this.workspace.setWorkspaceMode(current.id, 'local')
      this.config.remove(current.id)
      this.keyStore?.remove(current.id)
      this.journalStore.clear(current.id)
      this.engine.removeRepo(gitDir)
      const state = await this.workspace.refreshCurrent()
      this.operationPhase = 'idle'
      return {
        ok: true,
        action: 'disconnected',
        status: this.getStatus(),
        workspace: state
      }
    })
  }

  async sync(input: GitSyncSyncInput): Promise<GitSyncResult> {
    return this.runResult(async () => {
      await this.initialize()
      const current = this.workspace.getState().current
      if (input.workspaceId && input.workspaceId !== current.id) {
        throw new GitSyncError('CONFIG', 'The active workspace changed before the sync started.')
      }
      if (current.mode !== 'cloud') {
        throw new GitSyncError('CONFIG', 'This workspace is not connected to a cloud repository.')
      }
      const binding = this.config.get(current.id)
      if (!binding) {
        throw new GitSyncError('CONFIG', 'Cloud binding is missing. Reconnect the repository.')
      }
      const prepared = await this.prepareBindingAuth(binding)
      try {
      const knownModuleVersions = sanitizeKnownModuleVersions(input.knownModuleVersions)
      await this.engine.ensureAvailable()
      const gitDir = gitDirPath(this.userDataPath, current.id)
      if (!this.engine.pathExists(gitDir)) {
        throw new GitSyncError(
          'CONFIG',
          'Local cloud repository data is missing. Reconnect the repository.'
        )
      }
      const localLfs = await hasLocalLfsFiles(current.rootPath)
      if (localLfs) {
        await this.engine.ensureLfs()
        await this.engine.installLfs(gitDir, current.rootPath)
      }

      await this.recoverJournalFor(current.id, current.rootPath)
      this.operationPhase = 'checking'
      const dirty = await this.engine.hasChanges(gitDir, current.rootPath)
      await this.engine.fetch(gitDir, binding.branch, prepared.auth)
      const remoteOid = await this.engine.revParse(
        gitDir,
        `refs/remotes/origin/${binding.branch}`
      )
      if (!remoteOid) throw new GitSyncError('REPO_EMPTY', friendlyGitError('REPO_EMPTY'))
      const localHead = await this.engine.head(gitDir)
      if (!localHead) {
        throw new GitSyncError(
          'CONFIG',
          'Local cloud repository has no baseline commit. Reconnect the repository.'
        )
      }

      const remoteIsAncestor = await this.engine.isAncestor(gitDir, remoteOid, localHead)
      const localIsAncestor =
        remoteOid === localHead
          ? false
          : await this.engine.isAncestor(gitDir, localHead, remoteOid)

      if (remoteOid === localHead) {
        if (!dirty) {
          this.touchSuccess(current.id, localHead, remoteOid)
          this.operationPhase = 'idle'
          return { ok: true, action: 'none', status: this.getStatus() }
        }
        return await this.pushLocal(
          current,
          binding,
          prepared.auth,
          gitDir,
          remoteOid,
          dirty,
          knownModuleVersions
        )
      }

      if (remoteIsAncestor) {
        return await this.pushLocal(
          current,
          binding,
          prepared.auth,
          gitDir,
          remoteOid,
          dirty,
          knownModuleVersions
        )
      }

      if (localIsAncestor) {
        return await this.pullRemote({
          current,
          binding,
          auth: prepared.auth,
          gitDir,
          remoteOid,
          knownModuleVersions,
          backupLocal: dirty
        })
      }

      return await this.pullRemote({
        current,
        binding,
        auth: prepared.auth,
        gitDir,
        remoteOid,
        knownModuleVersions,
        backupLocal: true
      })
      } finally {
        await prepared.cleanup()
      }
    })
  }

  async updateConfig(patch: GitSyncConfigPatch): Promise<GitSyncStatus> {
    await this.initialize()
    const current = this.workspace.getState().current
    if (current.mode !== 'cloud') {
      throw new GitSyncError('CONFIG', 'This workspace is not connected to a cloud repository.')
    }
    const binding = this.config.get(current.id)
    if (!binding) throw new GitSyncError('CONFIG', 'Cloud binding is missing.')
    const next: Partial<GitSyncBinding> = {}
    if (typeof patch.autoSync === 'boolean') next.autoSync = patch.autoSync
    if (patch.intervalMinutes !== undefined) {
      next.intervalMinutes = sanitizeGitSyncInterval(patch.intervalMinutes)
    }
    this.config.update(current.id, next)
    return this.getStatus()
  }

  async replaceToken(token: string): Promise<GitSyncStatus> {
    await this.initialize()
    const current = this.workspace.getState().current
    if (current.mode !== 'cloud') {
      throw new GitSyncError('CONFIG', 'This workspace is not connected to a cloud repository.')
    }
    const binding = this.config.get(current.id)
    if (!binding || binding.authStrategyId !== 'https-token') {
      throw new GitSyncError('CONFIG', 'This workspace is not using HTTPS token authentication.')
    }
    const clean = sanitizeGitToken(token)
    if (!clean) throw new GitSyncError('CONFIG', 'Access token is invalid.')
    this.config.replaceToken(current.id, clean)
    this.config.update(current.id, {
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null
    })
    this.operationPhase = 'idle'
    return this.getStatus()
  }

  async forgetWorkspace(id: string): Promise<void> {
    await this.initialize()
    this.config.remove(id)
    this.keyStore?.remove(id)
    this.journalStore.clear(id)
    this.engine.removeRepo(gitDirPath(this.userDataPath, id))
  }

  private async pushLocal(
    current: WorkspaceSummary,
    binding: GitSyncBinding,
    auth: GitAuth,
    gitDir: string,
    remoteOid: string,
    dirty: boolean,
    knownModuleVersions: Record<string, number>
  ): Promise<GitSyncResult> {
    if (dirty) {
      await this.engine.stage(gitDir, current.rootPath)
      await this.engine.commit(
        gitDir,
        current.rootPath,
        `sync: ${this.now().toISOString()}`
      )
    }
    this.operationPhase = 'pushing'
    try {
      if (await hasLocalLfsFiles(current.rootPath)) {
        await this.engine.ensureLfs()
        await this.engine.installLfs(gitDir, current.rootPath)
        await this.engine.lfsPushAll(gitDir, current.rootPath, auth)
      }
      await this.engine.push(gitDir, binding.branch, auth)
    } catch (error) {
      if (isNonFastForwardError(error)) {
        await this.engine.fetch(gitDir, binding.branch, auth)
        const nextRemote = await this.engine.revParse(
          gitDir,
          `refs/remotes/origin/${binding.branch}`
        )
        if (nextRemote && nextRemote !== remoteOid) {
          return await this.pullRemote({
            current,
            binding,
            auth,
            gitDir,
            remoteOid: nextRemote,
            knownModuleVersions,
            backupLocal: true
          })
        }
      }
      throw error
    }

    const head = await this.engine.head(gitDir)
    if (!head) throw new GitSyncError('GIT_FAILED', 'Local commit is missing after push.')
    this.touchSuccess(current.id, head, head)
    this.operationPhase = 'idle'
    return { ok: true, action: 'pushed', status: this.getStatus() }
  }

  private async pullRemote(options: PullOptions): Promise<GitSyncResult> {
    const { current, binding, auth, gitDir, remoteOid, knownModuleVersions, backupLocal } = options
    const info: RemoteWorkspaceInfo = await validateRemoteWorkspace(
      this.engine,
      gitDir,
      remoteOid,
      {
        expectedWorkspaceId: current.id,
        knownModuleVersions
      }
    )

    let backup: WorkspaceBackupResult | null = null
    if (backupLocal) {
      backup = await backupWorkspace(current.rootPath, this.now())
    }

    this.operationPhase = 'pulling'
    if (info.hasLfs) {
      await this.engine.ensureLfs()
      await this.engine.installLfs(gitDir, current.rootPath)
      await this.engine.lfsFetch(gitDir, current.rootPath, binding.branch, auth)
    }
    this.writeJournal(current.id, current.rootPath, remoteOid, binding.branch, backup?.directory ?? null)
    await this.resetToRemote(gitDir, current.rootPath, remoteOid)
    this.journalStore.clear(current.id)

    const state = await this.workspace.refreshCurrent()
    this.touchSuccess(current.id, remoteOid, remoteOid)
    this.operationPhase = 'idle'
    return {
      ok: true,
      action: backupLocal ? 'pulled-over-local' : 'pulled',
      status: this.getStatus(),
      backupPath: backup?.directory,
      moduleIds: info.modules.map((module) => module.id),
      workspace: state
    }
  }

  private async resetToRemote(
    gitDir: string,
    rootPath: string,
    remoteOid: string
  ): Promise<void> {
    await this.engine.resetHard(gitDir, rootPath, remoteOid)
    await this.engine.cleanModules(gitDir, rootPath)
    this.engine.deleteBrief(rootPath)
  }

  private writeJournal(
    workspaceId: string,
    rootPath: string,
    remoteOid: string,
    branch: string,
    backupDir: string | null
  ): void {
    const startedAt = this.now().toISOString()
    this.journalStore.write({
      schemaVersion: 1,
      workspaceId,
      rootPath,
      remoteOid,
      branch,
      backupDir,
      phase: 'pulling',
      startedAt
    })
  }

  private async recoverJournals(): Promise<void> {
    for (const journal of this.journalStore.list()) {
      const workspace = this.workspace.getWorkspaceById(journal.workspaceId)
      if (!workspace) {
        this.journalStore.clear(journal.workspaceId)
        continue
      }
      try {
        await this.recoverJournalFor(journal.workspaceId, workspace.rootPath)
      } catch (error) {
        this.logger(
          `[ditto] interrupted cloud pull could not be recovered for ${journal.workspaceId}`,
          error
        )
      }
    }
  }

  private async recoverJournalFor(workspaceId: string, rootPath: string): Promise<boolean> {
    const journal = this.journalStore
      .list()
      .find((entry) => entry.workspaceId === workspaceId)
    if (!journal) return false

    const gitDir = gitDirPath(this.userDataPath, workspaceId)
    const gitDirExists = this.engine.pathExists(gitDir)
    const hasRemoteObject =
      gitDirExists && (await this.engine.catFileExists(gitDir, journal.remoteOid))
    const backupName = journal.backupDir ? basename(journal.backupDir) : null
    const backupDir =
      backupName && backupName.startsWith('sync-')
        ? join(rootPath, 'backups', backupName)
        : null

    if (hasRemoteObject) {
      await this.resetToRemote(gitDir, rootPath, journal.remoteOid)
    } else if (backupDir) {
      await restoreWorkspaceBackup(rootPath, backupDir)
      this.engine.removeRepo(gitDir)
    } else {
      throw new GitSyncError(
        'GIT_FAILED',
        'An interrupted cloud pull could not be recovered. Reconnect the repository.'
      )
    }

    this.journalStore.clear(workspaceId)
    if (this.workspace.getCurrentWorkspaceId() === workspaceId) {
      await this.workspace.refreshCurrent()
    } else {
      await this.workspace.refreshWorkspace(workspaceId)
    }
    return true
  }

  private async cleanupOrphanBindings(): Promise<void> {
    for (const binding of this.config.list()) {
      if (this.workspace.getWorkspaceById(binding.workspaceId)) continue
      try {
        this.config.remove(binding.workspaceId)
        this.keyStore?.remove(binding.workspaceId)
        this.journalStore.clear(binding.workspaceId)
        this.engine.removeRepo(gitDirPath(this.userDataPath, binding.workspaceId))
      } catch (error) {
        this.logger('[ditto] could not clean up an orphan cloud binding', error)
      }
    }
  }

  private async cleanupTempDirs(): Promise<void> {
    const directory = join(gitRootPath(this.userDataPath), 'tmp')
    let names: string[]
    try {
      names = await readdir(directory)
    } catch {
      return
    }
    for (const name of names) {
      await rm(join(directory, name), { recursive: true, force: true }).catch(() => undefined)
    }
  }

  private parseConnection(input: GitSyncConnectionInput): ParsedConnection {
    const info = this.repoUrlPolicy(input.repoUrl)
    if (!info) {
      throw new GitSyncError(
        'CONFIG',
        'Only GitHub or Gitee HTTPS / SSH repository URLs are supported.'
      )
    }

    const provider = gitProviderById(info.providerId)
    let option: GitAuthOption | null = null
    if (input.authOptionId && provider) {
      option = gitAuthOption(provider.id, input.authOptionId)
      if (!option) {
        throw new GitSyncError('CONFIG', 'Unknown authentication method for this provider.')
      }
    } else if (provider) {
      option = defaultGitAuthOption(provider.id, info.transport)
    }
    option = option ?? fallbackAuthOption(info)
    if (option.transport !== info.transport) {
      throw new GitSyncError(
        'CONFIG',
        `This authentication method requires an ${option.transport.toUpperCase()} repository URL.`
      )
    }
    if (!option.available) {
      throw new GitSyncError(
        'CONFIG',
        option.unavailableReason ?? 'This authentication method is not available for this provider.'
      )
    }

    const rawBranch = typeof input.branch === 'string' ? input.branch.trim() : ''
    const branchProvided = rawBranch.length > 0
    const branch = branchProvided
      ? sanitizeGitBranch(rawBranch)
      : defaultGitBranch(info.host)
    if (!branch) throw new GitSyncError('CONFIG', 'Enter a valid branch name.')

    if (option.strategyId === 'https-token') {
      const token = sanitizeGitToken(input.token)
      if (!token) throw new GitSyncError('CONFIG', 'Enter a valid access token.')

      const providedUsername = typeof input.username === 'string' ? input.username.trim() : ''
      const username = sanitizeGitUsername(providedUsername, info.host)
      if (
        provider?.requiresAccountUsername &&
        (providedUsername.length === 0 || username === defaultGitUsername(info.host))
      ) {
        throw new GitSyncError(
          'CONFIG',
          'Enter your GitHub username (not x-access-token). The token field must contain a personal access token, not your account password or 6-digit 2FA code.'
        )
      }

      return {
        info,
        option,
        token,
        username,
        sshKey: null,
        branch,
        branchProvided,
        intervalMinutes: sanitizeGitSyncInterval(input.intervalMinutes),
        autoSync: input.autoSync !== false,
        knownModuleVersions: sanitizeKnownModuleVersions(input.knownModuleVersions)
      }
    }

    if (!this.keyStore) {
      throw new GitSyncError(
        'CONFIG',
        'SSH key storage is unavailable. Restart Ditto or use HTTPS authentication.'
      )
    }
    const rawSshKey = input.sshKey
    if (!rawSshKey || (rawSshKey.source !== 'generated' && rawSshKey.source !== 'imported')) {
      throw new GitSyncError('SSH_KEY_MISSING', 'Choose a generated or existing SSH key.')
    }
    const sshKey: GitSshKeyInput =
      rawSshKey.source === 'imported'
        ? {
            source: 'imported',
            path:
              typeof rawSshKey.path === 'string' && rawSshKey.path.trim()
                ? rawSshKey.path.trim().slice(0, 1024)
                : ''
          }
        : { source: 'generated' }
    if (sshKey.source === 'imported' && !sshKey.path) {
      throw new GitSyncError('SSH_KEY_INVALID', 'Choose a private SSH key file.')
    }

    return {
      info,
      option,
      token: null,
      username: null,
      sshKey,
      sshHostKeyFingerprint:
        typeof input.sshHostKeyFingerprint === 'string' && input.sshHostKeyFingerprint.trim()
          ? input.sshHostKeyFingerprint.trim().slice(0, 200)
          : undefined,
      branch,
      branchProvided,
      intervalMinutes: sanitizeGitSyncInterval(input.intervalMinutes),
      autoSync: input.autoSync !== false,
      knownModuleVersions: sanitizeKnownModuleVersions(input.knownModuleVersions)
    }
  }

  private async chooseRemoteBranch(
    parsed: ParsedConnection,
    remote: GitRemoteInfo
  ): Promise<string> {
    if (remote.heads.length === 0) {
      throw new GitSyncError('REPO_EMPTY', friendlyGitError('REPO_EMPTY'))
    }
    if (parsed.branchProvided) {
      if (!remote.heads.includes(parsed.branch)) {
        throw new GitSyncError(
          'REPO_EMPTY',
          `The remote repository has no branch "${parsed.branch}".`
        )
      }
      return parsed.branch
    }
    if (remote.headBranch && remote.heads.includes(remote.headBranch)) {
      return remote.headBranch
    }
    return remote.heads[0] ?? parsed.branch
  }

  private createBinding(
    workspaceId: string,
    parsed: ParsedConnection,
    branch: string,
    commit: string,
    prepared: PreparedGitAuth
  ): GitSyncBinding {
    const now = this.now().toISOString()
    const keyInfo = prepared.keyInfo
    return {
      workspaceId,
      providerId: parsed.option.providerId,
      authOptionId: parsed.option.id,
      authStrategyId: parsed.option.strategyId,
      authScope: parsed.option.scope,
      repoUrl: parsed.info.url,
      repoKey: parsed.info.repoKey,
      branch,
      username: parsed.username,
      sshKeySource:
        parsed.option.strategyId === 'ssh-key' ? (parsed.sshKey?.source ?? null) : null,
      sshKeyPath:
        parsed.sshKey?.source === 'imported' ? (parsed.sshKey.path ?? null) : null,
      sshPublicKey: keyInfo?.publicKey ?? null,
      sshKeyFingerprint: keyInfo?.fingerprint || null,
      autoSync: parsed.autoSync,
      intervalMinutes: parsed.intervalMinutes,
      lastSyncedAt: now,
      lastCommit: commit,
      lastRemoteCommit: commit,
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null
    }
  }

  private async prepareParsedAuth(
    parsed: ParsedConnection,
    workspaceId: string
  ): Promise<PreparedGitAuth> {
    return await prepareGitAuth({
      userDataPath: this.userDataPath,
      workspaceId,
      info: parsed.info,
      option: parsed.option,
      username: parsed.username,
      token: parsed.token,
      sshKey: parsed.sshKey,
      sshHostKeyFingerprint: parsed.sshHostKeyFingerprint,
      proxy: this.getProxy?.() ?? null,
      keyStore: this.keyStore
    })
  }

  private async prepareBindingAuth(binding: GitSyncBinding): Promise<PreparedGitAuth> {
    const option =
      gitAuthOption(binding.providerId, binding.authOptionId) ??
      fallbackBindingAuthOption(binding)
    const parsedInfo = parseGitRepoUrl(binding.repoUrl)
    const info: GitRepoUrlInfo =
      parsedInfo ?? {
        url: binding.repoUrl,
        providerId: binding.providerId,
        transport: binding.authStrategyId === 'ssh-key' ? 'ssh' : 'https',
        host: binding.repoKey.split('/')[0] ?? 'local',
        owner: '',
        repo: '',
        repoKey: binding.repoKey,
        display: binding.repoUrl
      }
    const sshKey: GitSshKeyInput | null =
      binding.sshKeySource === 'generated'
        ? { source: 'generated' }
        : binding.sshKeySource === 'imported' && binding.sshKeyPath
          ? { source: 'imported', path: binding.sshKeyPath }
          : null
    return await prepareGitAuth({
      userDataPath: this.userDataPath,
      workspaceId: binding.workspaceId,
      info,
      option,
      username: binding.username,
      token:
        binding.authStrategyId === 'https-token'
          ? this.config.getToken(binding.workspaceId)
          : null,
      sshKey,
      proxy: this.getProxy?.() ?? null,
      keyStore: this.keyStore
    })
  }

  async generateSshKey(): Promise<GitSshKeyInfo> {
    await this.initialize()
    if (!this.keyStore) {
      throw new GitSyncError('CONFIG', 'SSH key storage is unavailable.')
    }
    const current = this.workspace.getState().current
    const tempDir = join(gitTempPath(this.userDataPath, ''), 'ssh')
    const generated = await generateEd25519Key(current.id, tempDir)
    const info = this.keyStore.write(current.id, generated)
    return {
      ...info,
      providerId: this.config.get(current.id)?.providerId ?? ''
    }
  }

  async getSshKey(): Promise<GitSshKeyInfo | null> {
    await this.initialize()
    if (!this.keyStore) return null
    const current = this.workspace.getState().current
    const info = this.keyStore.getInfo(current.id)
    if (!info) return null
    return {
      ...info,
      providerId: this.config.get(current.id)?.providerId ?? ''
    }
  }

  async scanHostKey(repoUrl: string): Promise<GitSyncHostKeyInfo> {
    await this.initialize()
    const info = this.repoUrlPolicy(repoUrl)
    if (!info || info.transport !== 'ssh') {
      throw new GitSyncError('CONFIG', 'Enter an SSH repository URL to check its host key.')
    }
    const tempDir = join(gitTempPath(this.userDataPath, ''), 'ssh')
    const proxy = this.getProxy?.() ?? null
    const proxyCommand = proxy
      ? (await buildSshProxyCommand(proxy, tempDir)).command
      : undefined
    const result = await inspectHostKey(this.userDataPath, info.host, tempDir, proxyCommand)
    return { ...result, providerId: info.providerId }
  }

  private touchSuccess(workspaceId: string, commit: string, remoteCommit: string): void {
    this.config.update(workspaceId, {
      lastSyncedAt: this.now().toISOString(),
      lastCommit: commit,
      lastRemoteCommit: remoteCommit,
      lastErrorCode: null,
      lastErrorMessage: null,
      lastErrorAt: null
    })
  }

  private recordError(
    workspaceId: string,
    code: GitSyncErrorCode,
    message: string
  ): void {
    try {
      this.config.update(workspaceId, {
        lastErrorCode: code,
        lastErrorMessage: message,
        lastErrorAt: this.now().toISOString()
      })
    } catch (error) {
      this.logger('[ditto] could not record the cloud sync error', error)
    }
  }

  private async assertEmptyFolder(folder: string): Promise<void> {
    const info = await stat(folder).catch(() => null)
    if (!info?.isDirectory()) {
      throw new GitSyncError('CONFIG', 'Choose an existing empty folder.')
    }
    const entries = await readdir(folder).catch(() => [] as string[])
    if (entries.length > 0) {
      throw new GitSyncError('CONFIG', 'The local folder must be empty.')
    }
  }

  private async copyStagedWorkspace(stagingDir: string, folder: string): Promise<void> {
    const manifest = join(stagingDir, 'workspace.json')
    const manifestInfo = await stat(manifest).catch(() => null)
    if (!manifestInfo?.isFile()) {
      throw new GitSyncError('REMOTE_INVALID', 'The remote workspace is missing workspace.json.')
    }
    await cp(manifest, join(folder, 'workspace.json'))
    const modulesDir = join(stagingDir, 'modules')
    const modulesInfo = await stat(modulesDir).catch(() => null)
    if (modulesInfo?.isDirectory()) {
      await cp(modulesDir, join(folder, 'modules'), { recursive: true, force: true })
    } else {
      await mkdir(join(folder, 'modules'), { recursive: true })
    }
    const notesDir = join(stagingDir, 'notes')
    const notesInfo = await stat(notesDir).catch(() => null)
    if (notesInfo?.isDirectory()) {
      await cp(notesDir, join(folder, 'notes'), { recursive: true, force: true })
    }
    const filesDir = join(stagingDir, 'files')
    const filesInfo = await stat(filesDir).catch(() => null)
    if (filesInfo?.isDirectory()) {
      await cp(filesDir, join(folder, 'files'), { recursive: true, force: true })
    }
    const aiDir = join(stagingDir, 'ai')
    const aiInfo = await stat(aiDir).catch(() => null)
    if (aiInfo?.isDirectory()) {
      await cp(aiDir, join(folder, 'ai'), { recursive: true, force: true })
    }
    const scriptsDir = join(stagingDir, 'scripts')
    const scriptsInfo = await stat(scriptsDir).catch(() => null)
    if (scriptsInfo?.isDirectory()) {
      await cp(scriptsDir, join(folder, 'scripts'), { recursive: true, force: true })
    }
    await mkdir(join(folder, 'backups'), { recursive: true })
  }

  private async removeAdoptTarget(folder: string): Promise<void> {
    await rm(join(folder, 'workspace.json'), { force: true }).catch(() => undefined)
    await rm(join(folder, 'modules'), { recursive: true, force: true }).catch(() => undefined)
    await rm(join(folder, 'notes'), { recursive: true, force: true }).catch(() => undefined)
    await rm(join(folder, 'files'), { recursive: true, force: true }).catch(() => undefined)
    await rm(join(folder, 'ai'), { recursive: true, force: true }).catch(() => undefined)
    await rm(join(folder, 'scripts'), { recursive: true, force: true }).catch(() => undefined)
    await rm(join(folder, 'backups'), { recursive: true, force: true }).catch(() => undefined)
  }

  private async runResult(
    fn: () => Promise<GitSyncResult>
  ): Promise<GitSyncResult> {
    try {
      return await this.exclusive(fn)
    } catch (error) {
      const code = errorCode(error)
      const message = errorMessage(error)
      if (code === 'BUSY') {
        return {
          ok: false,
          action: 'error',
          status: this.safeStatus(),
          errorCode: code,
          message
        }
      }
      this.logger(`[ditto] cloud sync failed: ${message}`, error)
      if (error instanceof GitSyncError && error.detail) {
        this.logger('[ditto] git detail', error.detail)
      }
      this.operationPhase = code === 'NETWORK' ? 'offline' : 'error'
      try {
        const current = this.workspace.getState().current
        if (current.mode === 'cloud' && this.config.get(current.id)) {
          this.recordError(current.id, code, message)
        }
      } catch {
        // status fallback below
      }
      return {
        ok: false,
        action: 'error',
        status: this.safeStatus(),
        errorCode: code,
        message
      }
    }
  }

  private safeStatus(): GitSyncStatus {
    try {
      return this.getStatus()
    } catch {
      return createEmptyGitSyncStatus('local')
    }
  }

  private async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    if (this.busy) {
      throw new GitSyncError('BUSY', 'Another cloud sync operation is already running.')
    }
    this.busy = true
    try {
      return await fn()
    } finally {
      this.busy = false
    }
  }
}

function fallbackAuthOption(info: GitRepoUrlInfo): GitAuthOption {
  const strategyId = info.transport === 'ssh' ? 'ssh-key' : 'https-token'
  return {
    id: `${info.providerId}-${strategyId}`,
    providerId: info.providerId,
    strategyId,
    transport: info.transport,
    scope: 'account',
    label: strategyId === 'ssh-key' ? 'SSH key' : 'HTTPS token',
    description: 'Custom provider credential.',
    recommended: true,
    available: true,
    instructions: []
  }
}

function fallbackBindingAuthOption(binding: GitSyncBinding): GitAuthOption {
  return {
    id: binding.authOptionId,
    providerId: binding.providerId,
    strategyId: binding.authStrategyId,
    transport: binding.authStrategyId === 'ssh-key' ? 'ssh' : 'https',
    scope: binding.authScope,
    label: binding.authStrategyId === 'ssh-key' ? 'SSH key' : 'HTTPS token',
    description: 'Custom provider credential.',
    recommended: true,
    available: true,
    instructions: []
  }
}
