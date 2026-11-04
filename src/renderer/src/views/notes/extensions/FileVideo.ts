import { mergeAttributes, Node } from '@tiptap/core'
import type { DOMOutputSpec } from '@tiptap/pm/model'
import {
  fileRefSource,
  isVideoRef,
  mediaExpandButtonSpec,
  mediaFullscreenHotspotSpec
} from './fileMarkdown'

/**
 * Playable local video. Markdown has no standard video syntax, so Ditto stores
 * a `ditto-video` fenced block:
 *
 * ```ditto-video
 * files/ref/<id>.<ext>
 * ```
 *
 * WYSIWYG renders a native <video> through the Files protocol; no media library
 * is required. Empty / malformed blocks from the old zero-length video bug are
 * stripped from Markdown on load and never render a video element.
 */
export const FileVideo = Node.create({
  name: 'fileVideo',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  priority: 1300,

  addAttributes() {
    return {
      src: { default: null },
      title: { default: null }
    }
  },

  parseHTML() {
    return [
      {
        tag: 'video[data-file-ref]',
        getAttrs: (element) => {
          const src = element.getAttribute('data-file-ref')
          if (!isVideoRef(src)) return false
          return { src, title: element.getAttribute('title') }
        }
      }
    ]
  },

  renderHTML({ HTMLAttributes }): DOMOutputSpec {
    const ref = String(HTMLAttributes.src ?? '')
    if (!isVideoRef(ref)) {
      return ['span', { class: 'notes-file-video is-invalid', 'data-file-ref': ref }]
    }
    return [
      'div',
      { class: 'notes-media notes-media--video', 'data-file-ref': ref },
      [
        'video',
        mergeAttributes(HTMLAttributes, {
          class: 'notes-file-video',
          'data-file-ref': ref,
          src: fileRefSource(ref) ?? '',
          controls: 'true',
          preload: 'metadata',
          playsinline: 'true',
          title: HTMLAttributes.title ?? undefined
        })
      ],
      mediaExpandButtonSpec(),
      mediaFullscreenHotspotSpec()
    ]
  },

  parseMarkdown(token) {
    if (token.type !== 'code' || token.lang !== 'ditto-video') return []
    const ref = String(token.text ?? '').trim()
    if (!isVideoRef(ref)) return []
    return { type: 'fileVideo', attrs: { src: ref } }
  },

  renderMarkdown(node) {
    const ref = String(node.attrs?.src ?? '')
    if (!isVideoRef(ref)) return ''
    return `\`\`\`ditto-video\n${ref}\n\`\`\``
  },

  markdownTokenName: 'code'
})
