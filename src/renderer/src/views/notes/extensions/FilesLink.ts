import { mergeAttributes } from '@tiptap/core'
import Link from '@tiptap/extension-link'
import {
  filesExtension,
  filesProtocolUrl,
  filesThumbnailProtocolUrl,
  parseFilesRefPath
} from '@shared/files'

/**
 * Link mark with a file-card presentation for `files/ref/...` destinations.
 * Normal http(s) links keep the regular link appearance. The thumbnail uses the
 * machine-local preview through the `ditto-thumb` protocol.
 */
export const FilesLink = Link.extend({
  renderHTML({ HTMLAttributes }) {
    const href = String(HTMLAttributes.href ?? '')
    const id = parseFilesRefPath(href)
    if (!id) {
      return ['a', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), 0]
    }
    const ext = filesExtension(href)
    const thumbnail =
      ext === 'svg' ? filesProtocolUrl(id) : filesThumbnailProtocolUrl(id, '')
    return [
      'a',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        class: 'notes-file-link',
        'data-file-ref': href,
        'data-file-ext': (ext || 'FILE').toUpperCase(),
        style: `--notes-file-thumb:url("${thumbnail}")`
      }),
      0
    ]
  }
})
