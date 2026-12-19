/**
 * Notes `/` insert menu.
 *
 * Menu items have a stable English id plus English keywords. Filtering is
 * intentionally English-only: Chinese labels are displayed, but `/表格` does
 * not match. The component owns DOM insertion; this module stays pure and is
 * covered by tests.
 */

export type NotesSlashGroup = 'basic' | 'media' | 'link' | 'math'

export interface NotesSlashItem {
  id: string
  label: string
  description: string
  group: NotesSlashGroup
  keywords: readonly string[]
}

export interface NotesSlashGroupView {
  group: NotesSlashGroup
  label: string
  items: NotesSlashItem[]
}

export const NOTES_SLASH_ITEMS: readonly NotesSlashItem[] = [
  {
    id: 'text',
    label: '文本',
    description: '普通段落',
    group: 'basic',
    keywords: ['text', 'paragraph', 'p']
  },
  {
    id: 'header1',
    label: '标题 1',
    description: '一级标题',
    group: 'basic',
    keywords: ['header', 'heading', 'h1', 'title']
  },
  {
    id: 'header2',
    label: '标题 2',
    description: '二级标题',
    group: 'basic',
    keywords: ['header', 'heading', 'h2', 'title']
  },
  {
    id: 'header3',
    label: '标题 3',
    description: '三级标题',
    group: 'basic',
    keywords: ['header', 'heading', 'h3', 'title']
  },
  {
    id: 'header4',
    label: '标题 4',
    description: '四级标题',
    group: 'basic',
    keywords: ['header', 'heading', 'h4', 'title']
  },
  {
    id: 'bullet',
    label: '项目符号列表',
    description: '无序列表',
    group: 'basic',
    keywords: ['bullet', 'list', 'ul', 'unordered']
  },
  {
    id: 'ordered',
    label: '编号列表',
    description: '有序列表',
    group: 'basic',
    keywords: ['ordered', 'list', 'ol', 'number']
  },
  {
    id: 'task',
    label: '待办列表',
    description: '可勾选任务',
    group: 'basic',
    keywords: ['task', 'todo', 'checklist', 'checkbox']
  },
  {
    id: 'quote',
    label: '引用',
    description: '引用段落',
    group: 'basic',
    keywords: ['quote', 'blockquote']
  },
  {
    id: 'code',
    label: '代码块',
    description: '带语言高亮的代码块',
    group: 'basic',
    keywords: ['code', 'codeblock', 'pre']
  },
  {
    id: 'reference',
    label: '参考',
    description: '添加参考（标题 + 链接）',
    group: 'basic',
    keywords: ['reference', 'ref', 'citation', 'footnote', '参考']
  },
  {
    id: 'table',
    label: '表格',
    description: '3 × 3 表格',
    group: 'basic',
    keywords: ['table', 'grid']
  },
  {
    id: 'divider',
    label: '分割线',
    description: '水平分隔',
    group: 'basic',
    keywords: ['divider', 'hr', 'rule', 'separator']
  },
  {
    id: 'image',
    label: '图片',
    description: '从 Files 选择图片',
    group: 'media',
    keywords: ['image', 'img', 'picture', 'photo']
  },
  {
    id: 'video',
    label: '视频',
    description: '从 Files 选择视频',
    group: 'media',
    keywords: ['video', 'movie', 'clip']
  },
  {
    id: 'file',
    label: '文件',
    description: '从 Files 选择附件',
    group: 'media',
    keywords: ['file', 'attachment', 'attach']
  },
  {
    id: 'ditto',
    label: 'Ditto 内容',
    description: '插入任务 / 笔记 / 文件 / 脚本的链接或卡片',
    group: 'link',
    keywords: ['ditto', 'link', 'card', 'reference', 'embed', 'mention']
  },
  {
    id: 'math-inline',
    label: '行内公式',
    description: 'KaTeX 行内公式',
    group: 'math',
    keywords: ['math', 'inline', 'formula', 'katex']
  },
  {
    id: 'math-block',
    label: '公式块',
    description: 'KaTeX 块级公式',
    group: 'math',
    keywords: ['math', 'block', 'formula', 'katex']
  }
]

const GROUP_LABELS: Record<NotesSlashGroup, string> = {
  basic: '基本区块',
  media: '媒体',
  link: '内部链接',
  math: '公式'
}

const GROUP_ORDER: readonly NotesSlashGroup[] = ['basic', 'media', 'link', 'math']

/** Filter by English id / keyword only; the Chinese label is display-only. */
export function filterNotesSlashItems(query: string): NotesSlashItem[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return [...NOTES_SLASH_ITEMS]
  return NOTES_SLASH_ITEMS.filter((item) => {
    if (item.id.toLowerCase().includes(normalized)) return true
    return item.keywords.some((keyword) => keyword.includes(normalized))
  })
}

/** Move the active row with arrow keys, wrapping at both ends. */
export function moveNotesSlashSelection(index: number, delta: number, length: number): number {
  if (length <= 0) return 0
  const start = Number.isFinite(index) ? Math.trunc(index) : 0
  const step = Math.trunc(delta)
  return ((start + step) % length + length) % length
}

export function groupNotesSlashItems(items: readonly NotesSlashItem[]): NotesSlashGroupView[] {
  const result: NotesSlashGroupView[] = []
  for (const group of GROUP_ORDER) {
    const grouped = items.filter((item) => item.group === group)
    if (grouped.length > 0) result.push({ group, label: GROUP_LABELS[group], items: grouped })
  }
  return result
}
