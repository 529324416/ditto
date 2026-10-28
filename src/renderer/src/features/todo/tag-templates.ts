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

const builtinItems: TodoTag[] = [
  { id: 'builtin-dev-add', title: '新增', iconId: 'plus', color: TAG_COLOR_PALETTE[0] },
  { id: 'builtin-dev-fix', title: '修复', iconId: 'bug', color: TAG_COLOR_PALETTE[1] },
  { id: 'builtin-dev-remove', title: '移除', iconId: 'minus', color: TAG_COLOR_PALETTE[2] },
  { id: 'builtin-dev-improve', title: '优化', iconId: 'trending-up', color: TAG_COLOR_PALETTE[3] },
  { id: 'builtin-dev-adjust', title: '调整', iconId: 'sliders-horizontal', color: TAG_COLOR_PALETTE[4] }
]

export const BUILTIN_TAG_TEMPLATES: readonly TodoTagTemplate[] = [
  {
    id: BUILTIN_TAG_TEMPLATE_ID,
    name: '标准程序开发',
    builtin: true,
    items: builtinItems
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
