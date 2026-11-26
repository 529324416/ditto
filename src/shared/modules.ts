/**
 * Domain registry for Ditto modules.
 *
 * This file is intentionally free of Vue, icons and demo metrics so it can be
 * imported by the main process, preload and future feature stores.
 */

export const MODULE_IDS = [
  'tasks',
  'reminders',
  'notes',
  'focus',
  'files',
  'system',
  'scripts'
] as const

export type ModuleId = (typeof MODULE_IDS)[number]

export interface ModuleDefinition {
  id: ModuleId
  name: string
  nameZh: string
  description: string
  tags: readonly string[]
}

export const MODULE_DEFINITIONS: readonly ModuleDefinition[] = [
  {
    id: 'tasks',
    name: 'Tasks',
    nameZh: '今日待办',
    description: '把今天真正重要的事放在一个清单里，其余的先放一边。',
    tags: ['CORE', 'CHECKLIST']
  },
  {
    id: 'reminders',
    name: 'Reminders',
    nameZh: '定时提醒',
    description: '让时间替你记住那些不该错过的事，安静但可靠。',
    tags: ['TIME', 'ALERTS']
  },
  {
    id: 'notes',
    name: 'Notes',
    nameZh: '快速笔记',
    description: '灵感、片段与未完成的想法，先收进来，再慢慢整理。',
    tags: ['CAPTURE', 'LOCAL']
  },
  {
    id: 'focus',
    name: 'Focus',
    nameZh: '专注计时',
    description: '一个克制、安静的专注计时器，用来记录深度工作时间。',
    tags: ['TIMER', 'FLOW']
  },
  {
    id: 'files',
    name: 'Files',
    nameZh: '资产库',
    description: '工作区内的文件与资产库：图片、文档、音视频与压缩包统一存放、搜索和引用。',
    tags: ['ASSETS', 'LIBRARY']
  },
  {
    id: 'system',
    name: 'System',
    nameZh: '系统状态',
    description: '本机资源、运行状态与 Ditto 服务健康度，一眼看清。',
    tags: ['MONITOR', 'LOCAL']
  },
  {
    id: 'scripts',
    name: 'Scripts',
    nameZh: '脚本',
    description: '用户脚本集合：托管或链接本机代码，用 Ditto 自带的 Python 环境执行。',
    tags: ['AUTOMATION', 'LOCAL']
  }
]

export function isModuleId(value: unknown): value is ModuleId {
  return typeof value === 'string' && (MODULE_IDS as readonly string[]).includes(value)
}

export function findModuleDefinition(id: string): ModuleDefinition | undefined {
  return MODULE_DEFINITIONS.find((module) => module.id === id)
}

export function modulePath(id: string): string {
  return `/module/${id}`
}
