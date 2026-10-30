import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import { IPC_CHANNELS } from '../shared/ipc'
import type { NoticeInput, NoticeMessage } from '../shared/notices'

const NOTICE_LIMIT = 50

/**
 * Global notification bus. The renderer NoticeMessageBox consumes these events
 * through `window.ditto.notices`; Worker failures publish here without knowing
 * the UI surface.
 */
export class NoticeBus {
  private readonly getSender: () => WebContents | null
  private readonly recent: NoticeMessage[] = []

  constructor(getSender: () => WebContents | null) {
    this.getSender = getSender
  }

  publish(input: NoticeInput): NoticeMessage {
    const notice: NoticeMessage = {
      id: randomUUID(),
      level: input.level,
      title: input.title.slice(0, 120),
      message: input.message.slice(0, 600),
      source: input.source.slice(0, 80),
      createdAt: new Date().toISOString()
    }
    this.recent.unshift(notice)
    if (this.recent.length > NOTICE_LIMIT) this.recent.length = NOTICE_LIMIT
    const sender = this.getSender()
    if (sender && !sender.isDestroyed()) sender.send(IPC_CHANNELS.noticePush, notice)
    return notice
  }

  list(): NoticeMessage[] {
    return this.recent.map((notice) => ({ ...notice }))
  }
}
