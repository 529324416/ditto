import { reactive } from 'vue'
import type { NoticeLevel, NoticeMessage } from '@shared/notices'

/**
 * Hardcoded MessageBox dwell time. Deliberately not a setting: the notice is a
 * transient confirmation surface, and five seconds is enough to read one line
 * without it feeling sticky.
 */
export const NOTICE_DURATION_MS = 5000
const NOTICE_QUEUE_LIMIT = 6

export interface NotifyOptions {
  title: string
  message?: string
  level?: NoticeLevel
  source?: string
}

interface NoticeState {
  active: NoticeMessage | null
  queue: NoticeMessage[]
}

const state = reactive<NoticeState>({
  active: null,
  queue: []
})

let timer: ReturnType<typeof setTimeout> | null = null
let bridgeStarted = false
let bridgeCleanup: (() => void) | null = null

/**
 * Global notice utility. Call `notify()` from any renderer module; the host
 * component renders one message at a time in the app's top-right corner and
 * removes it after five seconds. Main-process Worker notices come through the
 * same queue via `startNoticeBridge()`.
 */
export function notify(input: string | NotifyOptions): string {
  const options: NotifyOptions = typeof input === 'string' ? { title: input } : input
  const message: NoticeMessage = {
    id: crypto.randomUUID(),
    level: options.level ?? 'info',
    title: options.title.trim().slice(0, 120) || 'Notice',
    message: options.message?.trim().slice(0, 600) ?? '',
    source: options.source?.trim().slice(0, 80) || 'DITTO',
    createdAt: new Date().toISOString()
  }
  enqueue(message)
  return message.id
}

export function useNotices(): NoticeState {
  return state
}

export function dismissNotice(id?: string): void {
  if (id && state.active?.id !== id) return
  clearTimer()
  state.active = null
  if (state.queue.length) {
    state.active = state.queue.shift() ?? null
    if (state.active) scheduleDismiss()
  }
}

export function startNoticeBridge(): () => void {
  if (bridgeStarted) return bridgeCleanup ?? (() => undefined)
  const bridge = window.ditto?.notices
  if (!bridge) return () => undefined
  bridgeStarted = true
  const unsubscribe = bridge.on((notice) => enqueue(notice))
  bridgeCleanup = () => {
    unsubscribe()
    bridgeStarted = false
    bridgeCleanup = null
  }
  return bridgeCleanup
}

function enqueue(notice: NoticeMessage): void {
  if (state.active?.id === notice.id) return
  if (state.queue.some((entry) => entry.id === notice.id)) return
  state.queue.push(notice)
  if (state.queue.length > NOTICE_QUEUE_LIMIT) state.queue.shift()
  if (!state.active) {
    state.active = state.queue.shift() ?? null
    if (state.active) scheduleDismiss()
  }
}

function scheduleDismiss(): void {
  clearTimer()
  timer = setTimeout(() => {
    timer = null
    dismissNotice()
  }, NOTICE_DURATION_MS)
}

function clearTimer(): void {
  if (!timer) return
  clearTimeout(timer)
  timer = null
}
