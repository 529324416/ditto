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
 * (nested blocks) use a single newline:
 *
 *   paragraph one\n\nparagraph two\n\nA\nB\nC
 *
 * It also keeps partial selections correct: a fragment-based serializer loses
 * text inside the open start / end nodes of a list selection.
 */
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
    const text = child.textBetween(localFrom, localTo, '\n')
    if (!text) return
    // Keep a code block's leading / trailing whitespace intact.
    blocks.push(child.type.name === 'codeBlock' ? text : text.trim())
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
