/**
 * Shared keyboard behaviour for Notes code blocks.
 *
 * `handleKeyDown` in both the Notes WYSIWYG editor and the Canvas card editor
 * delegates here so the same rules apply in both surfaces:
 *
 * - Ctrl/Cmd+A selects only the current code block's text.
 * - Enter keeps the line's indentation and adds a level after an opener.
 * - Typing `}` / `]` / `)` at the start of an empty indented line removes one
 *   level before the character is inserted (the bracket aligns with its block).
 *
 * Form controls inside the code-block chrome (language search, copy / language
 * buttons) are ignored so their native keyboard behaviour is unchanged.
 */
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { closingCodeDedent, nextCodeBlockLineIndent } from './code-block-indent'

const CLOSING_CHARACTERS = new Set(['}', ']', ')'])

function isFormTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'BUTTON' ||
    target.tagName === 'SELECT'
  )
}

function selectCodeBlockText(view: EditorView): boolean {
  const { selection } = view.state
  let start = -1
  let size = 0

  if (selection instanceof NodeSelection && selection.node.type.name === 'codeBlock') {
    start = selection.from + 1
    size = selection.node.content.size
  } else if (selection.$from.parent.type.name === 'codeBlock') {
    start = selection.$from.start()
    size = selection.$from.parent.content.size
  }

  if (start < 0) return false
  const tr = view.state.tr.setSelection(
    TextSelection.create(view.state.doc, start, start + size)
  )
  view.dispatch(tr.scrollIntoView())
  return true
}

function dedentClosingCharacter(
  view: EditorView,
  event: KeyboardEvent,
  tabSize: number
): boolean {
  const { selection } = view.state
  if (!selection.empty) return false
  const { $from } = selection
  if ($from.parent.type.name !== 'codeBlock') return false

  const dedent = closingCodeDedent(
    $from.parent.textContent,
    $from.parentOffset,
    tabSize
  )
  if (!dedent.handled) return false

  event.preventDefault()
  const pos = $from.pos
  const from = pos - dedent.remove
  const tr = view.state.tr.replaceWith(
    from,
    pos,
    view.state.schema.text(event.key)
  )
  tr.setSelection(TextSelection.create(tr.doc, from + 1))
  view.dispatch(tr.scrollIntoView())
  return true
}

export function handleCodeBlockKeyDown(
  view: EditorView,
  event: KeyboardEvent,
  tabSize: number
): boolean {
  if (event.isComposing || isFormTarget(event.target)) return false

  const modifier = event.ctrlKey || event.metaKey
  if (
    modifier &&
    !event.shiftKey &&
    !event.altKey &&
    (event.code === 'KeyA' || event.key.toLowerCase() === 'a')
  ) {
    if (!selectCodeBlockText(view)) return false
    event.preventDefault()
    return true
  }

  if (CLOSING_CHARACTERS.has(event.key)) {
    if (modifier || event.altKey) return false
    return dedentClosingCharacter(view, event, tabSize)
  }

  if (
    event.key !== 'Enter' ||
    event.shiftKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  ) {
    return false
  }

  const { selection } = view.state
  if (!selection.empty) return false
  const { $from } = selection
  if ($from.parent.type.name !== 'codeBlock') return false

  // Let the CodeBlock extension keep its triple-Enter exit behaviour.
  if (
    $from.parentOffset === $from.parent.nodeSize - 2 &&
    $from.parent.textContent.endsWith('\n\n')
  ) {
    return false
  }

  const result = nextCodeBlockLineIndent(
    $from.parent.textContent,
    $from.parentOffset,
    $from.parent.attrs.language as string | null | undefined,
    tabSize
  )
  if (!result.handled) return false

  event.preventDefault()
  view.dispatch(view.state.tr.insertText(`\n${result.indent}`).scrollIntoView())
  return true
}
