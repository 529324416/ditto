<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorView, basicSetup } from 'codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import type { EditorState, Range } from '@codemirror/state'
import {
  Decoration,
  ViewPlugin,
  keymap,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import {
  applyNotesScroll,
  notesScrollRatio,
  readNotesScroll,
  writeNotesScroll
} from '@renderer/features/notes/scroll-memory'
import {
  hasClipboardImage,
  importClipboardImageFiles,
  mediaMarkdown
} from '@renderer/features/notes/media-transfer'

const props = defineProps<{ modelValue: string; scrollKey?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const root = ref<HTMLDivElement | null>(null)
let view: EditorView | null = null
let lastValue = props.modelValue
let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null
let scrollRestoreFrame = 0

function saveScrollPosition(): void {
  if (!props.scrollKey || !view) return
  const ratio = notesScrollRatio(view.scrollDOM)
  if (ratio !== null) writeNotesScroll(props.scrollKey, ratio)
}

function scheduleScrollSave(): void {
  if (scrollSaveTimer) clearTimeout(scrollSaveTimer)
  scrollSaveTimer = setTimeout(saveScrollPosition, 120)
}

function restoreScrollPosition(): void {
  if (!props.scrollKey || !view) return
  const ratio = readNotesScroll(props.scrollKey)
  if (ratio === null) return
  cancelAnimationFrame(scrollRestoreFrame)
  scrollRestoreFrame = requestAnimationFrame(() => {
    if (!view) return
    scrollRestoreFrame = requestAnimationFrame(() => {
      applyNotesScroll(view?.scrollDOM ?? null, ratio)
    })
  })
}

function onPaste(event: ClipboardEvent): void {
  if (!hasClipboardImage(event.clipboardData)) return
  event.preventDefault()
  event.stopPropagation()
  void insertClipboardImageMarkdown()
}

/** Wraps the selection with Markdown delimiters and keeps it selected. */
function wrapSourceSelection(view: EditorView, before: string, after: string): boolean {
  const range = view.state.selection.main
  if (range.empty) return false
  const text = view.state.sliceDoc(range.from, range.to)
  view.dispatch({
    changes: { from: range.from, to: range.to, insert: `${before}${text}${after}` },
    selection: {
      anchor: range.from + before.length,
      head: range.from + before.length + text.length
    },
    scrollIntoView: true
  })
  view.focus()
  return true
}

/** Ctrl/Cmd+E = inline code, Ctrl/Cmd+Shift+E = inline math, matching WYSIWYG. */
const notesInlineShortcuts = keymap.of([
  { key: 'Mod-e', run: (view) => wrapSourceSelection(view, '`', '`') },
  { key: 'Mod-Shift-e', run: (view) => wrapSourceSelection(view, '$', '$') }
])

async function insertClipboardImageMarkdown(): Promise<void> {
  if (!view) return
  const files = await importClipboardImageFiles()
  if (!view || files.length === 0) return
  const text = mediaMarkdown(files)
  const { from, to } = view.state.selection.main
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
    scrollIntoView: true
  })
  view.focus()
}

/**
 * SOURCE is the same Markdown document, so prose keeps the body font. Only
 * fenced / indented code blocks and inline code switch to the code font; a line
 * decoration is enough because CodeMirror has no nested inline styling need.
 */
const sourceCodeLine = Decoration.line({ class: 'cm-codeblock-line' })
const sourceInlineCode = Decoration.mark({ class: 'cm-inline-code' })

function buildSourceCodeDecorations(state: EditorState, ranges: readonly { from: number; to: number }[]): DecorationSet {
  const decorations: Range<Decoration>[] = []
  const seenLines = new Set<number>()
  const tree = syntaxTree(state)
  for (const viewport of ranges) {
    tree.iterate({
      from: viewport.from,
      to: viewport.to,
      enter: (node) => {
        if (node.name === 'InlineCode') {
          decorations.push(sourceInlineCode.range(node.from, node.to))
          return
        }
        if (node.name !== 'FencedCode' && node.name !== 'CodeBlock') return
        const start = state.doc.lineAt(Math.max(node.from, viewport.from))
        const end = state.doc.lineAt(Math.min(node.to, viewport.to))
        for (let number = start.number; number <= end.number; number += 1) {
          const position = state.doc.line(number).from
          if (seenLines.has(position)) continue
          seenLines.add(position)
          decorations.push(sourceCodeLine.range(position))
        }
      }
    })
  }
  return Decoration.set(decorations, true)
}

const sourceCodeFont = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(editor: EditorView) {
      this.decorations = buildSourceCodeDecorations(editor.state, editor.visibleRanges)
    }
    update(update: ViewUpdate) {
      if (!update.docChanged && !update.viewportChanged) return
      this.decorations = buildSourceCodeDecorations(update.state, update.view.visibleRanges)
    }
  },
  { decorations: (plugin) => plugin.decorations }
)

/**
 * Keep source-mode syntax colours inside the active theme's token palette.
 * The default CodeMirror style uses fixed blues and purples, which breaks the
 * three-colour Retro-Futurism and neutral Techwear budgets.
 */
const notesHighlight = HighlightStyle.define([
  { tag: tags.heading1, color: 'var(--text)', fontWeight: '700' },
  { tag: tags.heading2, color: 'var(--text)', fontWeight: '650' },
  { tag: tags.heading3, color: 'var(--text)', fontWeight: '600' },
  { tag: [tags.heading4, tags.heading5, tags.heading6], color: 'var(--text)', fontWeight: '600' },
  { tag: tags.strong, color: 'var(--text)', fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: [tags.link, tags.url], color: 'var(--accent)', textDecoration: 'underline' },
  { tag: [tags.monospace, tags.string], color: 'var(--text-soft)' },
  { tag: [tags.quote, tags.list], color: 'var(--text-soft)' },
  { tag: [tags.meta, tags.comment, tags.processingInstruction], color: 'var(--text-faint)' },
  { tag: tags.contentSeparator, color: 'var(--text-faint)' },
  { tag: [tags.keyword, tags.operatorKeyword], color: 'var(--accent)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--text)' },
  { tag: [tags.function(tags.variableName), tags.definition(tags.variableName)], color: 'var(--text)' },
  { tag: [tags.typeName, tags.className, tags.tagName, tags.attributeName], color: 'var(--text)' },
  { tag: [tags.propertyName, tags.variableName], color: 'var(--text-soft)' },
  { tag: [tags.operator, tags.punctuation, tags.bracket], color: 'var(--text-muted)' },
  { tag: tags.invalid, color: 'var(--danger)' }
])

onMounted(() => {
  if (!root.value) return
  view = new EditorView({
    doc: props.modelValue,
    parent: root.value,
    extensions: [
      basicSetup,
      markdown(),
      syntaxHighlighting(notesHighlight),
      sourceCodeFont,
      notesInlineShortcuts,
      EditorView.lineWrapping,
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return
        const value = update.state.doc.toString()
        lastValue = value
        emit('update:modelValue', value)
      })
    ]
  })
  view.scrollDOM.addEventListener('scroll', scheduleScrollSave, { passive: true })
  restoreScrollPosition()
})

onBeforeUnmount(() => {
  saveScrollPosition()
  if (scrollSaveTimer) clearTimeout(scrollSaveTimer)
  scrollSaveTimer = null
  cancelAnimationFrame(scrollRestoreFrame)
  view?.scrollDOM.removeEventListener('scroll', scheduleScrollSave)
  view?.destroy()
  view = null
})

function scrollToLine(line: number): void {
  if (!view) return
  const target = Math.max(1, Math.min(view.state.doc.lines, Math.round(line)))
  const info = view.state.doc.line(target)
  view.dispatch({
    selection: { anchor: info.from },
    effects: EditorView.scrollIntoView(info.from, { y: 'start' })
  })
  view.focus()
}

/**
 * Focus from a click on the SOURCE pane's blank area. `end` puts the caret after
 * the last character (the common case: clicking below the document) and scrolls
 * it into view; `keep` preserves the current selection.
 */
function focusEditor(position: 'end' | 'keep' = 'end'): void {
  if (!view) return
  if (position === 'end') {
    const end = view.state.doc.length
    view.dispatch({
      selection: { anchor: end },
      effects: EditorView.scrollIntoView(end, { y: 'end' })
    })
  }
  view.focus()
}

/**
 * Applies one exact Markdown replacement as a CodeMirror transaction, keeping
 * the change in the editor's own undo history.
 */
function applyMarkdownReplacement(
  oldText: string,
  newText: string
): { ok: boolean; content?: string; error?: string } {
  if (!view) return { ok: false, error: 'The editor is not ready.' }
  if (!oldText) return { ok: false, error: 'The old text is empty.' }

  const current = view.state.doc.toString()
  const index = current.indexOf(oldText)
  if (index < 0) return { ok: false, error: 'The old text is no longer in the note.' }

  view.dispatch({
    changes: { from: index, to: index + oldText.length, insert: newText },
    selection: { anchor: index + newText.length },
    scrollIntoView: true
  })
  return { ok: true, content: view.state.doc.toString() }
}

function applyMarkdownInsert(text: string): { ok: boolean; content?: string; error?: string } {
  if (!view) return { ok: false, error: 'The editor is not ready.' }
  if (!text) return { ok: false, error: 'The inserted text is empty.' }
  const { from, to } = view.state.selection.main
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
    scrollIntoView: true
  })
  return { ok: true, content: view.state.doc.toString() }
}

defineExpose({ scrollToLine, focusEditor, applyMarkdownReplacement, applyMarkdownInsert })

watch(
  () => props.modelValue,
  (value) => {
    if (!view || value === lastValue) return
    if (value === view.state.doc.toString()) {
      lastValue = value
      return
    }
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value }
    })
    lastValue = value
  }
)
</script>

<template>
  <div ref="root" class="notes-source" @paste.capture="onPaste" />
</template>
