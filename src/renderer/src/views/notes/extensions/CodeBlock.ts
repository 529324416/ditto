import { isNodeActive, textblockTypeInputRule } from '@tiptap/core'
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { backtickInputRegex, tildeInputRegex } from '@tiptap/extension-code-block'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import {
  readLastCodeBlockLanguage,
  rememberCodeBlockLanguage
} from '@renderer/features/notes/code-language'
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
  },
  addCommands() {
    const languageAttributes = (
      attributes?: { language?: string }
    ): { language: string } | undefined => {
      if (attributes?.language !== undefined) {
        if (attributes.language) rememberCodeBlockLanguage(attributes.language)
        return { language: attributes.language }
      }
      const last = readLastCodeBlockLanguage()
      return last ? { language: last } : undefined
    }
    return {
      setCodeBlock:
        (attributes) =>
        ({ commands }) =>
          commands.setNode(this.name, languageAttributes(attributes)),
      toggleCodeBlock:
        (attributes) =>
        ({ commands, state }) =>
          commands.toggleNode(
            this.name,
            'paragraph',
            isNodeActive(state, this.name) ? undefined : languageAttributes(attributes)
          )
    }
  },
  addInputRules() {
    const attributes = (match: string[]): { language: string | null } => {
      const typed = match[1] || ''
      if (typed) rememberCodeBlockLanguage(typed)
      return { language: typed || readLastCodeBlockLanguage() }
    }
    return [
      textblockTypeInputRule({
        find: backtickInputRegex,
        type: this.type,
        getAttributes: attributes
      }),
      textblockTypeInputRule({
        find: tildeInputRegex,
        type: this.type,
        getAttributes: attributes
      })
    ]
  }
}).configure({ lowlight: notesHighlightLowlight })
