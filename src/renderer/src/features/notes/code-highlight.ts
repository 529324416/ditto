/**
 * Shared lowlight registry for every Notes code-block surface.
 *
 * The WYSIWYG editor, Canvas card editor and the headless Canvas Markdown
 * serializer all render Tiptap `codeBlock` nodes. They must share one registry:
 * a fence that highlights in the editor must also highlight in a Canvas card.
 *
 * `all` is intentional. Notes fences may name any highlight.js grammar (the
 * Typora-style language list), and the toolbar language selector is generated
 * from this registry instead of a smaller hand-picked subset.
 */
import { all, createLowlight } from 'lowlight'

export const notesLowlight = createLowlight(all)

/**
 * Lowlight instance used by the Tiptap code-block plugin.
 *
 * Tiptap's stock plugin falls back to `highlightAuto` when a fence has no
 * language. Auto-detection re-guesses the language on every keystroke, so a
 * block labelled PLAIN still gets colours and they jump while typing. Notes
 * treats "no language" as plain text instead: pin `highlightAuto` to the
 * `plaintext` grammar so a PLAIN block stays monochrome. A real selected
 * language still goes through its own grammar.
 */
export const notesHighlightLowlight = {
  ...notesLowlight,
  highlightAuto: (text: string) => notesLowlight.highlight('plaintext', text)
}

