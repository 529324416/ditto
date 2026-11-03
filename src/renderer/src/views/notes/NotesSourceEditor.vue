<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorView, basicSetup } from 'codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const root = ref<HTMLDivElement | null>(null)
let view: EditorView | null = null
let lastValue = props.modelValue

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
      EditorView.lineWrapping,
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return
        const value = update.state.doc.toString()
        lastValue = value
        emit('update:modelValue', value)
      })
    ]
  })
})

onBeforeUnmount(() => {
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

defineExpose({ scrollToLine })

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
  <div ref="root" class="notes-source" />
</template>
