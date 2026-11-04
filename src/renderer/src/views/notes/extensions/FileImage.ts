import { mergeAttributes, Node } from '@tiptap/core'
import type { DOMOutputSpec } from '@tiptap/pm/model'
import { parseFilesRefPath } from '@shared/files'
import { escapeMarkdownAlt, fileRefSource, mediaExpandButtonSpec } from './fileMarkdown'

/**
 * Block image stored as standard Markdown: `![alt](files/ref/<id>.<ext>)`.
 * The stored reference survives a WYSIWYG/SOURCE round-trip; rendering resolves
 * it through the Files protocol.
 */
export const FileImage = Node.create({
  name: 'fileImage',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  priority: 1100,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: '' },
      title: { default: null }
    }
  },

  parseHTML() {
    return [
      {
        tag: 'img[data-file-ref]',
        getAttrs: (element) => ({
          src: element.getAttribute('data-file-ref'),
          alt: element.getAttribute('alt') ?? '',
          title: element.getAttribute('title')
        })
      }
    ]
  },

  renderHTML({ HTMLAttributes }): DOMOutputSpec {
    const ref = String(HTMLAttributes.src ?? '')
    const source = fileRefSource(ref)
    return [
      'div',
      { class: 'notes-media notes-media--image', 'data-file-ref': ref },
      [
        'img',
        mergeAttributes(HTMLAttributes, {
          class: 'notes-file-image',
          'data-file-ref': ref,
          src: source ?? ref,
          alt: HTMLAttributes.alt ?? '',
          title: HTMLAttributes.title ?? undefined
        })
      ],
      mediaExpandButtonSpec()
    ]
  },

  parseMarkdown(token) {
    if (token.type !== 'image') return []
    const href = String(token.href ?? '')
    if (!parseFilesRefPath(href)) return []
    return {
      type: 'fileImage',
      attrs: {
        src: href,
        alt: token.text ?? '',
        title: token.title ?? null
      }
    }
  },

  renderMarkdown(node) {
    const alt = escapeMarkdownAlt(node.attrs?.alt)
    return `![${alt}](${String(node.attrs?.src ?? '')})`
  },

  markdownTokenName: 'image'
})
