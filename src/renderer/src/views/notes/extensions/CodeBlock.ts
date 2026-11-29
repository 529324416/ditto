import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import { notesHighlightLowlight } from '@renderer/features/notes/code-highlight'
import CodeBlockView from '../CodeBlockView.vue'

/**
 * Notes code block: CodeBlockLowlight's highlighting / Markdown contract plus a
 * Vue node view that adds the copy button and the searchable language menu.
 *
 * The lowlight registry is shared with the Canvas editor and the headless
 * static renderer, so a fence highlights the same in every Notes surface. The
 * plugin-facing instance pins `highlightAuto` to `plaintext`, so a PLAIN block
 * never auto-detects a language or changes colours while typing.
 */
export const NotesCodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return VueNodeViewRenderer(CodeBlockView)
  }
}).configure({ lowlight: notesHighlightLowlight })
