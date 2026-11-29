import { AVAILABLE_THEMES, type ThemeId } from '@shared/theme'
import { MODULE_DEFINITIONS } from '@shared/modules'
import router from '@renderer/router'
import {
  activeTheme,
  isLight,
  setMode,
  setTheme,
  state,
  toggleMode
} from '@renderer/stores/appearance'
import { toggleCommandPalette } from '@renderer/stores/ui'
import { goBackNavigation, goForwardNavigation } from '@renderer/stores/navigation'
import type { CommandDefinition } from '@renderer/tools/commands/model'

function navigate(path: string): () => void {
  return () => {
    void router.push(path)
  }
}

function themeModeLabel(theme: (typeof AVAILABLE_THEMES)[number]): string {
  if (theme.id === state.themeId) return 'CURRENT THEME'
  if (theme.modes.length === 1) return theme.modes[0] === 'light' ? 'LIGHT ONLY' : 'DARK ONLY'
  return 'DARK / LIGHT'
}

const navigation: CommandDefinition[] = [
  {
    id: 'nav.dashboard',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Dashboard',
    titleZh: '总览',
    source: 'navigation',
    group: 'GO',
    meta: 'OVERVIEW',
    icon: 'layout-grid',
    keywords: ['home', 'overview', 'dashboard', '总览', '主页'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/')
  },
  {
    id: 'nav.modules',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Module Library',
    titleZh: '模块库',
    source: 'navigation',
    group: 'GO',
    meta: 'MODULES',
    icon: 'library',
    keywords: ['modules', 'extensions', 'library', '模块', '扩展'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/modules')
  },
  {
    id: 'nav.settings',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Settings',
    titleZh: '设置',
    source: 'navigation',
    group: 'GO',
    meta: 'APPEARANCE / SYSTEM',
    icon: 'settings',
    keywords: ['settings', 'preferences', 'config', '设置', '偏好'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/settings')
  },
  {
    id: 'nav.workers',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Worker Hub',
    titleZh: '后台服务',
    source: 'navigation',
    group: 'GO',
    meta: 'SYSTEM / WORKERS',
    icon: 'workers',
    keywords: ['worker', 'hub', 'background', 'service', '后台', '服务', '工作者'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/workers')
  },
  {
    id: 'nav.icons',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Icon Pool',
    titleZh: '图标池',
    source: 'tools',
    group: 'TOOLS',
    meta: 'TOOL LAYER / ICONS',
    icon: 'image',
    keywords: ['icons', 'icon', 'pool', 'svg', '图标', '图标池'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/tools/icons')
  },
  {
    id: 'nav.ai',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'AI Console',
    titleZh: 'AI 连接',
    source: 'tools',
    group: 'TOOLS',
    meta: 'TOOL LAYER / AI',
    icon: 'ai',
    keywords: ['ai', 'llm', 'provider', 'model', 'ai 连接', '模型', '提供商'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/tools/ai')
  },
  {
    id: 'nav.local-server',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Local Server',
    titleZh: '本地服务',
    source: 'tools',
    group: 'TOOLS',
    meta: 'TOOL LAYER / LOCAL SERVER',
    icon: 'server',
    keywords: ['local', 'server', 'http', 'api', 'token', 'mcp', '本地', '服务', '接口'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/tools/local-server')
  },
  {
    id: 'nav.message-box',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Message Box',
    titleZh: '消息盒',
    source: 'tools',
    group: 'TOOLS',
    meta: 'TOOL LAYER / MESSAGE BOX',
    icon: 'message',
    keywords: ['message', 'box', 'popup', 'toast', 'alarm', '弹窗', '消息', '闹钟'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/tools/message-box')
  },
  {
    id: 'nav.web-search',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Web Search',
    titleZh: '网页搜索',
    source: 'tools',
    group: 'TOOLS',
    meta: 'TOOL LAYER / WEB SEARCH',
    icon: 'search',
    keywords: [
      'web',
      'search',
      'websearch',
      'deepseek',
      'browser',
      '搜索',
      '网页',
      '浏览器'
    ],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/tools/web-search')
  },
  {
    id: 'nav.python',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Python Environment',
    titleZh: 'Python 环境',
    source: 'tools',
    group: 'TOOLS',
    meta: 'TOOL LAYER / PYTHON',
    icon: 'terminal',
    keywords: ['python', 'env', 'venv', 'pip', 'interpreter', '环境', '解释器', '库'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    run: navigate('/tools/python')
  },
  {
    id: 'nav.history.back',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Go Back',
    titleZh: '返回',
    description: '回到上一个位置（模块、Project / 视图、笔记）。',
    source: 'navigation',
    group: 'GO',
    meta: 'HISTORY',
    keywords: ['back', 'previous', 'history', '返回', '后退'],
    defaultBinding: 'Alt+Left',
    defaultScope: 'app',
    scopes: ['app'],
    run: () => {
      void goBackNavigation()
    }
  },
  {
    id: 'nav.history.forward',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Go Forward',
    titleZh: '前进',
    description: '前进到下一个位置。',
    source: 'navigation',
    group: 'GO',
    meta: 'HISTORY',
    keywords: ['forward', 'next', 'history', '前进', '向前'],
    defaultBinding: 'Alt+Right',
    defaultScope: 'app',
    scopes: ['app'],
    run: () => {
      void goForwardNavigation()
    }
  }
]

const moduleCommands: CommandDefinition[] = MODULE_DEFINITIONS.map((module) => ({
  id: `nav.module.${module.id}`,
  origin: 'builtin' as const,
  runtime: 'renderer' as const,
  title: `${module.name} — ${module.nameZh}`,
  titleZh: module.nameZh,
  source: 'navigation' as const,
  group: 'MODULES' as const,
  meta: `MODULE / ${module.id.toUpperCase()}`,
  icon: 'module',
  keywords: [module.name, module.nameZh, ...module.tags],
  defaultBinding: null,
  defaultScope: 'app' as const,
  scopes: ['app'] as const,
  run: navigate(`/module/${module.id}`)
}))

const appCommands: CommandDefinition[] = [
  {
    id: 'app.palette.toggle',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Command Palette',
    titleZh: '全局命令',
    description: '打开或关闭命令面板。',
    source: 'shell',
    group: 'GO',
    meta: 'GLOBAL',
    icon: 'command',
    keywords: ['command', 'palette', 'search', '命令', '面板', '搜索'],
    defaultBinding: 'CommandOrControl+K',
    defaultScope: 'app',
    scopes: ['app'],
    allowInEditable: true,
    run: () => toggleCommandPalette()
  },
  {
    id: 'app.window.show',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Show Ditto',
    titleZh: '显示 Ditto',
    description: '从托盘恢复并聚焦主窗口；系统级触发时，窗口已聚焦会再次隐藏到托盘。',
    source: 'shell',
    group: 'GO',
    meta: 'WINDOW / GLOBAL',
    icon: 'window',
    keywords: ['show', 'focus', 'window', 'tray', '显示', '窗口', '托盘'],
    defaultBinding: 'CommandOrControl+Alt+D',
    defaultScope: 'system',
    scopes: ['app', 'system'],
    reveal: 'focus',
    run: () => {
      window.focus()
    }
  },
  {
    id: 'app.appearance.toggle-mode',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Toggle light / dark',
    titleZh: '切换明暗',
    description: '在当前主题支持的明暗模式之间切换。',
    source: 'appearance',
    group: 'APPEARANCE',
    meta: 'MODE',
    icon: 'sun-moon',
    keywords: ['mode', 'light', 'dark', 'theme', '明暗', '暗色', '亮色'],
    defaultBinding: 'CommandOrControl+Shift+L',
    defaultScope: 'app',
    scopes: ['app'],
    allowInEditable: true,
    when: () => activeTheme.value.modes.length > 1,
    run: () => toggleMode({ x: window.innerWidth - 90, y: 26 })
  }
]

const themeCommands: CommandDefinition[] = AVAILABLE_THEMES.map((theme) => ({
  id: `appearance.theme.${theme.id}`,
  origin: 'builtin' as const,
  runtime: 'renderer' as const,
  title: `${theme.label} theme`,
  titleZh: `${theme.label} 主题`,
  source: 'appearance' as const,
  group: 'THEMES' as const,
  meta: () => themeModeLabel(theme),
  icon: theme.id,
  keywords: ['theme', 'skin', theme.label, theme.caption, '主题', '皮肤'],
  defaultBinding: null,
  defaultScope: 'app' as const,
  scopes: ['app'] as const,
  run: () => setTheme(theme.id as ThemeId, { x: window.innerWidth / 2, y: window.innerHeight / 2 })
}))

const modeCommands: CommandDefinition[] = [
  {
    id: 'appearance.mode.light',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Switch to light mode',
    titleZh: '切换到亮色',
    source: 'appearance',
    group: 'APPEARANCE',
    meta: () => (isLight.value ? 'CURRENT MODE' : `${state.themeId.toUpperCase()}.LIGHT`),
    icon: 'sun',
    keywords: ['light', 'theme', 'appearance', '明亮', '白'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    when: () => activeTheme.value.modes.includes('light'),
    run: () => setMode('light', { x: window.innerWidth / 2, y: window.innerHeight / 2 })
  },
  {
    id: 'appearance.mode.dark',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Switch to dark mode',
    titleZh: '切换到暗色',
    source: 'appearance',
    group: 'APPEARANCE',
    meta: () => (!isLight.value ? 'CURRENT MODE' : `${state.themeId.toUpperCase()}.DARK`),
    icon: 'moon',
    keywords: ['dark', 'theme', 'appearance', '黑暗', '夜间'],
    defaultBinding: null,
    defaultScope: 'app',
    scopes: ['app'],
    when: () => activeTheme.value.modes.includes('dark'),
    run: () => setMode('dark', { x: window.innerWidth / 2, y: window.innerHeight / 2 })
  }
]

export const shellCommands: readonly CommandDefinition[] = [
  ...appCommands,
  ...navigation,
  ...moduleCommands,
  ...themeCommands,
  ...modeCommands
]
