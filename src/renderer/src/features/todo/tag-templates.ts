import type { TodoTag, TodoTagTemplate } from './model'

export const BUILTIN_TAG_TEMPLATE_ID = 'builtin-dev'

/**
 * The palette is intentionally muted so tag chips sit next to task metadata in
 * both dark and light themes. Stored tag colours are plain hex values.
 */
export const TAG_COLOR_PALETTE = [
  '#7da87d',
  '#c97a70',
  '#8a9099',
  '#7d9dc4',
  '#c9a15f',
  '#9b8ac4',
  '#5fa8a0',
  '#c4809b'
] as const

const TAG_COLOR_PATTERN = /^#[0-9a-f]{6}$/i

export function isTagColor(value: unknown): value is string {
  return typeof value === 'string' && TAG_COLOR_PATTERN.test(value)
}

export function defaultTagColor(index = 0): string {
  return TAG_COLOR_PALETTE[((index % TAG_COLOR_PALETTE.length) + TAG_COLOR_PALETTE.length) % TAG_COLOR_PALETTE.length]
}

export function createTagItemId(): string {
  if (globalThis.crypto?.randomUUID) return `tag-${globalThis.crypto.randomUUID()}`
  return `tag-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function createTagTemplateId(): string {
  if (globalThis.crypto?.randomUUID) return `template-${globalThis.crypto.randomUUID()}`
  return `template-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

const palette = TAG_COLOR_PALETTE

export const BUILTIN_TAG_TEMPLATES: readonly TodoTagTemplate[] = [
  {
    id: BUILTIN_TAG_TEMPLATE_ID,
    name: '程序开发',
    builtin: true,
    singleTag: true,
    items: [
      { id: 'builtin-dev-add', title: '新增', iconId: 'plus', color: palette[0] },
      { id: 'builtin-dev-fix', title: '修复', iconId: 'bug', color: palette[1] },
      { id: 'builtin-dev-remove', title: '移除', iconId: 'minus', color: palette[2] },
      { id: 'builtin-dev-improve', title: '优化', iconId: 'trending-up', color: palette[3] },
      { id: 'builtin-dev-adjust', title: '调整', iconId: 'sliders-horizontal', color: palette[4] }
    ]
  },
  {
    id: 'builtin-writing',
    name: '写作',
    builtin: true,
    singleTag: false,
    items: [
      { id: 'builtin-writing-draft', title: '草稿', iconId: 'pen-line', color: palette[3] },
      { id: 'builtin-writing-edit', title: '编辑', iconId: 'pencil-line', color: palette[4] },
      { id: 'builtin-writing-proof', title: '校对', iconId: 'spell-check', color: palette[0] },
      { id: 'builtin-writing-publish', title: '发布', iconId: 'send', color: palette[5] },
      { id: 'builtin-writing-archive', title: '归档', iconId: 'archive', color: palette[2] }
    ]
  },
  {
    id: 'builtin-design',
    name: '设计',
    builtin: true,
    singleTag: false,
    items: [
      { id: 'builtin-design-concept', title: '概念', iconId: 'lightbulb', color: palette[4] },
      { id: 'builtin-design-wireframe', title: '线框', iconId: 'layout-template', color: palette[3] },
      { id: 'builtin-design-visual', title: '视觉', iconId: 'palette', color: palette[7] },
      { id: 'builtin-design-motion', title: '动效', iconId: 'sparkles', color: palette[5] },
      { id: 'builtin-design-review', title: '走查', iconId: 'scan-eye', color: palette[6] }
    ]
  },
  {
    id: 'builtin-meeting',
    name: '会议协作',
    builtin: true,
    singleTag: false,
    items: [
      { id: 'builtin-meeting-session', title: '会议', iconId: 'users', color: palette[3] },
      { id: 'builtin-meeting-negotiate', title: '协商', iconId: 'handshake', color: palette[0] },
      { id: 'builtin-meeting-decision', title: '决策', iconId: 'vote', color: palette[4] },
      { id: 'builtin-meeting-action', title: '行动项', iconId: 'list-checks', color: palette[5] },
      { id: 'builtin-meeting-followup', title: '跟进', iconId: 'repeat', color: palette[7] }
    ]
  },
  {
    id: 'builtin-personal',
    name: '个人事务',
    builtin: true,
    singleTag: false,
    items: [
      { id: 'builtin-personal-todo', title: '待办', iconId: 'circle-check', color: palette[0] },
      { id: 'builtin-personal-shopping', title: '购物', iconId: 'shopping-cart', color: palette[4] },
      { id: 'builtin-personal-health', title: '健康', iconId: 'heart-pulse', color: palette[1] },
      { id: 'builtin-personal-study', title: '学习', iconId: 'book-open', color: palette[3] },
      { id: 'builtin-personal-finance', title: '财务', iconId: 'wallet', color: palette[6] },
      { id: 'builtin-personal-travel', title: '出行', iconId: 'plane-takeoff', color: palette[5] }
    ]
  },
  {
    id: 'builtin-qa',
    name: '质量保障',
    builtin: true,
    singleTag: false,
    items: [
      { id: 'builtin-qa-bug', title: '缺陷', iconId: 'bug', color: palette[1] },
      { id: 'builtin-qa-regression', title: '回归', iconId: 'rotate-ccw', color: palette[4] },
      { id: 'builtin-qa-blocker', title: '阻塞', iconId: 'ban', color: palette[2] },
      { id: 'builtin-qa-verify', title: '验证', iconId: 'shield-check', color: palette[0] },
      { id: 'builtin-qa-docs', title: '文档', iconId: 'file-text', color: palette[3] }
    ]
  }
]

export function isBuiltinTagTemplateId(id: string): boolean {
  return BUILTIN_TAG_TEMPLATES.some((template) => template.id === id)
}

export function allTagTemplates(custom: readonly TodoTagTemplate[]): TodoTagTemplate[] {
  return [...BUILTIN_TAG_TEMPLATES, ...custom]
}

export function findTagTemplate(
  templates: readonly TodoTagTemplate[],
  id: string | null | undefined
): TodoTagTemplate | null {
  if (!id) return null
  return templates.find((template) => template.id === id) ?? null
}

export function findTag(
  templates: readonly TodoTagTemplate[],
  tagId: string | null | undefined
): TodoTag | null {
  if (!tagId) return null
  for (const template of templates) {
    const tag = template.items.find((item) => item.id === tagId)
    if (tag) return tag
  }
  return null
}

/**
 * Mechanical title → tag inference. A Task whose title starts with one of the
 * template's tag titles (for example `修复登录崩溃` under 程序开发) receives that
 * tag without opening a picker. The longest matching title wins, so a template
 * that holds both `修复` and `修复回归` stays deterministic. Titles are compared
 * case-insensitively and leading / trailing whitespace is ignored.
 */
export function inferTagIdFromTitle(
  title: string,
  template: TodoTagTemplate | null | undefined
): string | null {
  if (!template) return null
  const value = title.trim().toLocaleLowerCase()
  if (!value) return null
  let matchedId: string | null = null
  let matchedLength = 0
  for (const tag of template.items) {
    const needle = tag.title.trim().toLocaleLowerCase()
    if (!needle || needle.length <= matchedLength) continue
    if (!value.startsWith(needle)) continue
    matchedId = tag.id
    matchedLength = needle.length
  }
  return matchedId
}
