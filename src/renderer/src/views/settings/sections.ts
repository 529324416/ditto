import type { Component } from 'vue'
import { Bot, Boxes, Cpu, Database, ImagePlus, Keyboard, Languages, MessageSquare, MousePointerClick, Palette, Search, Server, Settings2, Sparkles, Terminal } from '@lucide/vue'
import AppearanceSettings from './AppearanceSettings.vue'
import CommandsSettings from './CommandsSettings.vue'
import ConfigureSettings from './ConfigureSettings.vue'
import DataSettings from './DataSettings.vue'
import GeneralToolbarSettings from './GeneralToolbarSettings.vue'
import SystemSettings from './SystemSettings.vue'

export type SettingsSectionId =
  | 'appearance'
  | 'commands'
  | 'general-toolbar'
  | 'data'
  | 'configure'
  | 'system'

export interface SettingsSectionDefinition {
  id: SettingsSectionId
  title: string
  zh: string
  description: string
  group: string
  icon: Component
  component: Component
}

export interface SettingsToolDefinition {
  label: string
  zh: string
  description: string
  path: string
  icon: Component
}

export const SETTINGS_SECTIONS: readonly SettingsSectionDefinition[] = [
  {
    id: 'appearance',
    title: 'Appearance',
    zh: '主题与外观',
    description: '主题、明暗模式与 Techwear 背景。',
    group: 'PERSONALIZATION',
    icon: Palette,
    component: AppearanceSettings
  },
  {
    id: 'data',
    title: 'Data & Storage',
    zh: '数据与存储',
    description: '工作区、云端绑定、备份与可携带数据。',
    group: 'DATA',
    icon: Database,
    component: DataSettings
  },
  {
    id: 'configure',
    title: 'Configure',
    zh: '配置导出',
    description: '导出或导入 App、WorkerHub 与各模块的本机配置。',
    group: 'DATA',
    icon: Settings2,
    component: ConfigureSettings
  },
  {
    id: 'commands',
    title: 'Commands',
    zh: '命令与快捷键',
    description: '内置命令、键位绑定与系统级快捷键。',
    group: 'SYSTEM',
    icon: Keyboard,
    component: CommandsSettings
  },
  {
    id: 'system',
    title: 'System & About',
    zh: '系统与关于',
    description: '运行时、快捷键、架构与开发者主题信息。',
    group: 'SYSTEM',
    icon: Cpu,
    component: SystemSettings
  },
  {
    id: 'general-toolbar',
    title: 'General Toolbar',
    zh: '划词工具栏',
    description: '选中文字后弹出的全局动作栏。',
    group: 'SYSTEM',
    icon: MousePointerClick,
    component: GeneralToolbarSettings
  }
]

export const SETTINGS_TOOLS: readonly SettingsToolDefinition[] = [
  {
    label: 'Worker Hub',
    zh: '后台服务',
    description: '调度、AI 绑定、日志与额度',
    path: '/workers',
    icon: Bot
  },
  {
    label: 'AI Console',
    zh: 'AI 连接',
    description: 'Provider、模型与流式测试',
    path: '/tools/ai',
    icon: Sparkles
  },
  {
    label: 'Local Server',
    zh: '本地服务',
    description: '统一 HTTP API、token 与路由',
    path: '/tools/local-server',
    icon: Server
  },
  {
    label: 'Message Box',
    zh: '消息盒',
    description: '弹窗外观、位置与行为',
    path: '/tools/message-box',
    icon: MessageSquare
  },
  {
    label: 'Web Search',
    zh: '网页搜索',
    description: '本地浏览器 / DeepSeek 搜索与 AI 工具',
    path: '/tools/web-search',
    icon: Search
  },
  {
    label: 'Translate',
    zh: '翻译',
    description: '百度翻译 APPID / 密钥与测试',
    path: '/tools/translate',
    icon: Languages
  },
  {
    label: 'Icon Pool',
    zh: '图标池',
    description: '导入与管理本地 SVG',
    path: '/tools/icons',
    icon: ImagePlus
  },
  {
    label: 'Python Environment',
    zh: 'Python 环境',
    description: '初始化解释器、安装库',
    path: '/tools/python',
    icon: Terminal
  },
  {
    label: 'Module Library',
    zh: '模块库',
    description: '浏览当前注册的模块',
    path: '/modules',
    icon: Boxes
  }
]

export function isSettingsSectionId(value: unknown): value is SettingsSectionId {
  return (
    value === 'appearance' ||
    value === 'commands' ||
    value === 'general-toolbar' ||
    value === 'data' ||
    value === 'configure' ||
    value === 'system'
  )
}

export function settingsSectionFromParam(value: unknown): SettingsSectionDefinition {
  const id = isSettingsSectionId(value) ? value : 'appearance'
  return SETTINGS_SECTIONS.find((section) => section.id === id) ?? SETTINGS_SECTIONS[0]!
}
