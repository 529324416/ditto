export type NoticeLevel = 'info' | 'success' | 'warning' | 'error'

export interface NoticeMessage {
  id: string
  level: NoticeLevel
  title: string
  message: string
  source: string
  createdAt: string
}

export interface NoticeInput {
  level: NoticeLevel
  title: string
  message: string
  source: string
}

export interface NoticeBridge {
  on(callback: (notice: NoticeMessage) => void): () => void
}
