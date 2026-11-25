import type { CommandDefinition } from '@renderer/tools/commands/model'

export const aiCommands: readonly CommandDefinition[] = [
  {
    id: 'ai.chat.toggle',
    origin: 'builtin',
    runtime: 'main',
    title: 'AI chat',
    titleZh: 'AI 会话',
    description: '显示 / 隐藏 AI 会话浮窗；Ditto 隐藏到托盘时也可用。',
    source: 'tools',
    group: 'TOOLS',
    meta: 'AI / PANEL',
    keywords: ['ai', 'chat', 'assistant', 'session', '会话', '浮窗'],
    defaultBinding: 'CommandOrControl+Alt+A',
    defaultScope: 'system',
    scopes: ['system'],
    reveal: 'silent'
  }
]
