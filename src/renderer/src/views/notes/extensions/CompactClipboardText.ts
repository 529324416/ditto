import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'

/**
 * Plain-text clipboard serialization.
 *
 * Tiptap's core serializer walks nested block nodes and inserts the block
 * separator before every one of them, so a tight list copies as `A\n\n\n\nB`
 * (three blank lines). This serializer walks the selected ranges at the top
 * level: top-level blocks are separated by one blank line, while list items
 * use a single newline and keep their Markdown marker:
 *
 *   paragraph one\n\nparagraph two\n\n1. A\n2. B\n3. C
 *
 * It also keeps partial selections correct: a fragment-based serializer loses
 * text inside the open start / end nodes of a list selection.
 */
const LIST_NODE_TYPES = new Set(['orderedList', 'bulletList', 'taskList'])

function listMarker(
  list: ProseMirrorNode,
  item: ProseMirrorNode,
  index: number
): string {
  if (list.type.name === 'orderedList') {
    const rawStart = Number(list.attrs.start)
    const start = Number.isFinite(rawStart) ? rawStart : 1
    return `${start + index}. `
  }
  if (item.type.name === 'taskItem') {
    return item.attrs.checked ? '- [x] ' : '- [ ] '
  }
  return '- '
}

function serializeListItem(
  item: ProseMirrorNode,
  from: number,
  to: number,
  depth: number,
  marker: string
): string[] {
  const baseIndent = '  '.repeat(depth)
  const continuationIndent = baseIndent + ' '.repeat(marker.length)
  const lines: string[] = []
  let hasPrimary = false

  item.forEach((child, offset) => {
    const contentStart = offset + 1
    const localFrom = Math.max(0, from - contentStart)
    const localTo = Math.min(child.content.size, to - contentStart)
    if (localTo <= localFrom) return

    if (LIST_NODE_TYPES.has(child.type.name)) {
      const nested = serializeList(child, localFrom, localTo, depth + 1)
      if (nested) lines.push(...nested.split('\n'))
      return
    }

    const text = child.textBetween(localFrom, localTo, '\n')
    const content = child.type.name === 'codeBlock' ? text : text.trim()
    if (!content) return
    const contentLines = content.split('\n')
    if (!hasPrimary) {
      lines.push(`${baseIndent}${marker}${contentLines[0]}`)
      hasPrimary = true
    } else {
      lines.push(`${continuationIndent}${contentLines[0]}`)
    }
    for (const line of contentLines.slice(1)) {
      lines.push(`${continuationIndent}${line}`)
    }
  })

  return lines
}

function serializeList(
  list: ProseMirrorNode,
  from: number,
  to: number,
  depth: number
): string {
  const lines: string[] = []
  let index = 0
  list.forEach((item, offset) => {
    const contentStart = offset + 1
    const localFrom = Math.max(0, from - contentStart)
    const localTo = Math.min(item.content.size, to - contentStart)
    if (localTo > localFrom) {
      lines.push(
        ...serializeListItem(
          item,
          localFrom,
          localTo,
          depth,
          listMarker(list, item, index)
        )
      )
    }
    index += 1
  })
  return lines.join('\n')
}

export function compactSelectionText(
  doc: ProseMirrorNode,
  from: number,
  to: number
): string {
  const blocks: string[] = []
  doc.forEach((child, offset) => {
    const contentStart = offset + 1
    const localFrom = Math.max(0, from - contentStart)
    const localTo = Math.min(child.content.size, to - contentStart)
    if (localTo <= localFrom) return
    const text = LIST_NODE_TYPES.has(child.type.name)
      ? serializeList(child, localFrom, localTo, 0)
      : child.textBetween(localFrom, localTo, '\n')
    if (!text) return
    // Keep a code block's leading / trailing whitespace intact.
    blocks.push(
      child.type.name === 'codeBlock' || LIST_NODE_TYPES.has(child.type.name)
        ? text
        : text.trim()
    )
  })
  return blocks.join('\n\n')
}

export const CompactClipboardText = Extension.create({
  name: 'compactClipboardText',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('compactClipboardText'),
        props: {
          clipboardTextSerializer: () => {
            const { state } = this.editor
            return [...state.selection.ranges]
              .sort((a, b) => a.$from.pos - b.$from.pos)
              .map((range) =>
                compactSelectionText(state.doc, range.$from.pos, range.$to.pos)
              )
              .filter(Boolean)
              .join('\n\n')
          }
        }
      })
    ]
  }
})
