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
import { StateEffect, StateField } from '@codemirror/state'
import { tags } from '@lezer/highlight'
import {
  findTextRanges,
  stepFindIndex,
  type NotesFindDirection,
  type NotesFindOptions,
  type NotesFindRange,
  type NotesFindResult
} from '@renderer/features/notes/find'
import {
  applyNotesScroll,
  notesScrollRatio,
  readNotesScroll,
  writeNotesScroll
} from '@renderer/features/notes/scroll-memory'
import {
  hasClipboardImage,
  importClipboardImageFiles,
  isMediaRefClipboardText,
  resolveMediaFiles,
  mediaMarkdown,
  type MediaFile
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
  if (hasClipboardImage(event.clipboardData)) {
    event.preventDefault()
    event.stopPropagation()
    void insertClipboardImageMarkdown()
    return
  }
  if (!isMediaRefClipboardText(event.clipboardData)) return
  event.preventDefault()
  event.stopPropagation()
  void insertClipboardMediaMarkdown(event.clipboardData)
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
  const files = await importClipboardImageFiles()
  if (!view || files.length === 0) return
  insertMarkdownText(mediaMarkdown(files))
}

/** Writes Markdown at the current CodeMirror selection and keeps the caret there. */
function insertMarkdownText(text: string): void {
  if (!view) return
  const { from, to } = view.state.selection.main
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
    scrollIntoView: true
  })
  view.focus()
}

async function insertClipboardMediaMarkdown(data: DataTransfer | null): Promise<void> {
  let files: MediaFile[] = []
  try {
    files = await resolveMediaFiles(data)
  } catch {
    return
  }
  if (!view || files.length === 0) return
  insertMarkdownText(mediaMarkdown(files))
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
interface SourceFindState {
  query: string
  caseSensitive: boolean
  ranges: NotesFindRange[]
  current: number
}

const EMPTY_SOURCE_FIND: SourceFindState = {
  query: '',
  caseSensitive: false,
  ranges: [],
  current: -1
}

const setSourceFind = StateEffect.define<SourceFindState>()

function buildSourceFindDecorations(state: SourceFindState): DecorationSet {
  if (!state.ranges.length) return Decoration.none
  const marks = state.ranges.map((range, index) =>
    Decoration.mark({
      class: index === state.current ? 'notes-find-match is-current' : 'notes-find-match'
    }).range(range.start, range.end)
  )
  return Decoration.set(marks, true)
}

const sourceFindField = StateField.define<SourceFindState>({
  create: () => EMPTY_SOURCE_FIND,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setSourceFind)) return effect.value
    }
    // Old ranges no longer refer to this document.
    return transaction.docChanged ? EMPTY_SOURCE_FIND : value
  },
  provide: (field) => EditorView.decorations.from(field, buildSourceFindDecorations)
})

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
      sourceFindField,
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
  if (position === 'keep') {
    view.dispatch({
      effects: EditorView.scrollIntoView(view.state.selection.main, { y: 'center' })
    })
  }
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

function applyMarkdownContent(
  expected: string,
  text: string
): { ok: boolean; content?: string; error?: string } {
  if (!view) return { ok: false, error: 'The editor is not ready.' }
  const current = view.state.doc.toString()
  if (current !== expected) {
    return { ok: false, error: 'The note changed since it was read; read it again before editing.' }
  }
  view.dispatch({
    changes: { from: 0, to: current.length, insert: text },
    selection: { anchor: text.length },
    scrollIntoView: true
  })
  return { ok: true, content: view.state.doc.toString() }
}

/* ----- find / replace ---------------------------------------------------- */

let findState: SourceFindState = EMPTY_SOURCE_FIND

function applyFindState(next: SourceFindState, scrollTo?: NotesFindRange): NotesFindResult {
  findState = next
  if (view) {
    view.dispatch({
      effects: setSourceFind.of(next),
      ...(scrollTo
        ? {
            selection: { anchor: scrollTo.start, head: scrollTo.end },
            scrollIntoView: true
          }
        : {})
    })
  }
  return { total: next.ranges.length, index: next.current }
}

function find(
  query: string,
  options: NotesFindOptions,
  direction: NotesFindDirection
): NotesFindResult {
  if (!view) return { total: 0, index: -1 }
  if (!query) {
    clearFind()
    return { total: 0, index: -1 }
  }
  const ranges = findTextRanges(view.state.doc.toString(), query, options)
  const sameQuery =
    findState.query === query && findState.caseSensitive === options.caseSensitive
  const index = stepFindIndex(findState.current, ranges.length, sameQuery ? direction : 'first')
  if (index < 0) {
    clearFind()
    return { total: 0, index: -1 }
  }
  return applyFindState(
    { query, caseSensitive: options.caseSensitive, ranges, current: index },
    ranges[index]
  )
}

function replace(
  query: string,
  replacement: string,
  options: NotesFindOptions
): NotesFindResult & { replaced: boolean } {
  if (!view || !query) return { total: 0, index: -1, replaced: false }
  let ranges = findTextRanges(view.state.doc.toString(), query, options)
  if (!ranges.length) {
    clearFind()
    return { total: 0, index: -1, replaced: false }
  }
  const sameQuery =
    findState.query === query && findState.caseSensitive === options.caseSensitive
  const index = sameQuery ? Math.min(Math.max(findState.current, 0), ranges.length - 1) : 0
  const target = ranges[index]
  view.dispatch({
    changes: { from: target.start, to: target.end, insert: replacement },
    selection: { anchor: target.start + replacement.length }
  })
  ranges = findTextRanges(view.state.doc.toString(), query, options)
  const nextIndex = ranges.length ? Math.min(index, ranges.length - 1) : -1
  const result = applyFindState(
    {
      query,
      caseSensitive: options.caseSensitive,
      ranges,
      current: nextIndex
    },
    nextIndex >= 0 ? ranges[nextIndex] : undefined
  )
  return { ...result, replaced: true }
}

function replaceAll(
  query: string,
  replacement: string,
  options: NotesFindOptions
): { replaced: number } {
  if (!view || !query) return { replaced: 0 }
  const ranges = findTextRanges(view.state.doc.toString(), query, options)
  if (!ranges.length) return { replaced: 0 }
  view.dispatch({
    changes: ranges.map((range) => ({
      from: range.start,
      to: range.end,
      insert: replacement
    })),
    selection: { anchor: ranges[0].start + replacement.length },
    scrollIntoView: true
  })
  clearFind()
  return { replaced: ranges.length }
}

function clearFind(): void {
  applyFindState(EMPTY_SOURCE_FIND)
}

defineExpose({
  scrollToLine,
  focusEditor,
  applyMarkdownReplacement,
  applyMarkdownInsert,
  applyMarkdownContent,
  find,
  replace,
  replaceAll,
  clearFind
})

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
