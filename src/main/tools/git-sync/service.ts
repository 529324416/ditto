import type { WebContents } from 'electron'
import {
  type GitSshKeyInfo,
  type GitSyncConfigPatch,
  type GitSyncConnectionInput,
  type GitSyncHostKeyInfo,
  type GitSyncReason,
  type GitSyncResult,
  type GitSyncStatus,
  type GitSyncSyncInput,
  type GitSyncTick
} from '../../../shared/git-sync'
import { IPC_CHANNELS } from '../../../shared/ipc'
import type { GitSyncManager } from './manager'

const MAX_BACKOFF_MS = 15 * 60_000
const MIN_INTERVAL_MS = 60_000
const WORKSPACE_CHANGE_DELAY_MS = 1_500

/**
 * Electron-facing scheduler around GitSyncManager. The manager owns all git
 * work; this class only decides when to wake the renderer, and the renderer
 * performs flush -> sync -> reload in that order.
 */
export class GitSyncService {
  private attached: WebContents | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private failures = 0
  private disposed = false

  constructor(private readonly manager: GitSyncManager) {}

  async initialize(): Promise<void> {
    await this.manager.initialize()
  }

  attach(sender: WebContents): void {
    if (this.attached && this.attached.id !== sender.id) this.clearTimer()
    this.attached = sender
    this.failures = 0
    this.schedule()
  }

  dispose(): void {
    this.disposed = true
    this.attached = null
    this.clearTimer()
  }

  async status(): Promise<GitSyncStatus> {
    await this.manager.initialize()
    return this.manager.getStatus()
  }

  async connect(input: GitSyncConnectionInput): Promise<GitSyncResult> {
    return this.run(() => this.manager.connect(input))
  }

  async adopt(input: GitSyncConnectionInput, folderPath: string): Promise<GitSyncResult> {
    return this.run(() => this.manager.adopt(input, folderPath))
  }

  async reconnect(input: GitSyncConnectionInput): Promise<GitSyncResult> {
    return this.run(() => this.manager.reconnect(input))
  }

  async disconnect(): Promise<GitSyncResult> {
    return this.run(() => this.manager.disconnect())
  }

  async sync(input: GitSyncSyncInput): Promise<GitSyncResult> {
    return this.run(() => this.manager.sync(input))
  }

  async updateConfig(patch: GitSyncConfigPatch): Promise<GitSyncStatus> {
    const status = await this.manager.updateConfig(patch)
    this.failures = 0
    this.schedule()
    return status
  }

  async replaceToken(token: string): Promise<GitSyncStatus> {
    const status = await this.manager.replaceToken(token)
    this.failures = 0
    this.schedule()
    return status
  }

  async generateSshKey(): Promise<GitSshKeyInfo> {
    return await this.manager.generateSshKey()
  }

  async getSshKey(): Promise<GitSshKeyInfo | null> {
    return await this.manager.getSshKey()
  }

  async scanHostKey(repoUrl: string): Promise<GitSyncHostKeyInfo> {
    return await this.manager.scanHostKey(repoUrl)
  }

  async forgetWorkspace(id: string): Promise<void> {
    await this.manager.forgetWorkspace(id)
    this.schedule()
  }

  onWorkspaceChanged(): void {
    this.failures = 0
    this.schedule(WORKSPACE_CHANGE_DELAY_MS)
  }

  handlePowerResume(): void {
    this.sendTick('resume')
    this.schedule()
  }

  private async run(operation: () => Promise<GitSyncResult>): Promise<GitSyncResult> {
    const result = await operation()
    if (result.ok) {
      this.failures = 0
    } else if (result.errorCode !== 'BUSY') {
      this.failures = Math.min(this.failures + 1, 8)
    }
    this.schedule()
    return result
  }

  private schedule(delay?: number): void {
    this.clearTimer()
    if (this.disposed || !this.attached || this.attached.isDestroyed()) return

    let status: GitSyncStatus
    try {
      status = this.manager.getStatus()
    } catch {
      return
    }
    if (status.mode !== 'cloud' || !status.configured || !status.autoSync) return

    const interval = Math.max(MIN_INTERVAL_MS, status.intervalMinutes * 60_000)
    const backoff =
      this.failures > 0
        ? Math.min(interval * 2 ** this.failures, MAX_BACKOFF_MS)
        : interval
    const wait = delay ?? backoff

    this.timer = setTimeout(() => {
      this.timer = null
      this.sendTick('interval')
      this.schedule()
    }, wait)
    this.timer.unref?.()
  }

  private sendTick(reason: GitSyncReason): void {
    const sender = this.attached
    if (!sender || sender.isDestroyed()) {
      this.attached = null
      return
    }
    const tick: GitSyncTick = { reason }
    try {
      sender.send(IPC_CHANNELS.gitSyncTick, tick)
    } catch {
      this.attached = null
    }
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
}
