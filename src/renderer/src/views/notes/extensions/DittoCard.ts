import { mergeAttributes, Node } from '@tiptap/core'
import type { DOMOutputSpec } from '@tiptap/pm/model'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import { formatDittoLink, isDittoLink, parseDittoLink } from '@shared/ditto-link'
import NotesDittoCard from '../NotesDittoCard.vue'

/**
 * Block-level card for a Ditto Link.
 *
 * Markdown has no block-embed syntax, so a card is stored as a `ditto-card`
 * fenced block — the same pattern as `ditto-video`:
 *
 * ```ditto-card
 * ditto://tasks/task/<id>
 * ```
 *
 * WYSIWYG renders the live card through `NotesDittoCard`; SOURCE keeps the
 * readable address inside the fence. Only the address is stored, never the
 * title, so a renamed target shows its new title without rewriting the note.
 */
export const DittoCard = Node.create({
  name: 'dittoCard',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  // Must outrank the code block's `code` token handler, below `ditto-video`.
  priority: 1280,

  addAttributes() {
    return { href: { default: null } }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-ditto-card]',
        getAttrs: (element) => {
          const href = element.getAttribute('data-ditto-card')
          return isDittoLink(href) ? { href } : false
        }
      }
    ]
  },

  renderHTML({ HTMLAttributes }): DOMOutputSpec {
    const href = String(HTMLAttributes.href ?? '')
    return [
      'div',
      mergeAttributes(this.options.HTMLAttributes, {
        class: 'notes-ditto-card is-static',
        'data-ditto-card': href
      })
    ]
  },

  parseMarkdown(token) {
    if (token.type !== 'code' || token.lang !== 'ditto-card') return []
    const target = parseDittoLink(String(token.text ?? '').trim())
    if (!target) return []
    return { type: 'dittoCard', attrs: { href: formatDittoLink(target) } }
  },

  renderMarkdown(node) {
    const target = parseDittoLink(String(node.attrs?.href ?? ''))
    if (!target) return ''
    return `\`\`\`ditto-card\n${formatDittoLink(target)}\n\`\`\``
  },

  markdownTokenName: 'code',

  addNodeView() {
    return VueNodeViewRenderer(NotesDittoCard)
  }
})
