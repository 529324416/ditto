<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorView, basicSetup } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { python } from '@codemirror/lang-python'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'

const props = defineProps<{ modelValue: string; readonly?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const root = ref<HTMLDivElement | null>(null)
let view: EditorView | null = null
let lastValue = props.modelValue

/** Keep Python syntax colours inside the active theme palette. */
const scriptHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], color: 'var(--accent)' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--text-soft)' },
  { tag: tags.comment, color: 'var(--text-faint)', fontStyle: 'italic' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--text)' },
  {
    tag: [tags.function(tags.variableName), tags.definition(tags.variableName)],
    color: 'var(--text)'
  },
  { tag: [tags.className, tags.typeName], color: 'var(--text-soft)' },
  { tag: [tags.operator, tags.punctuation, tags.bracket], color: 'var(--text-muted)' },
  { tag: tags.variableName, color: 'var(--text)' },
  { tag: tags.invalid, color: 'var(--danger)' }
])

const editorTheme = EditorView.theme({
  '&': { backgroundColor: 'transparent', height: '100%', fontSize: '12px' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
  '.cm-content': { padding: '10px 0', caretColor: 'var(--text)' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    color: 'var(--text-faint)'
  },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--text-soft)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    backgroundColor: 'color-mix(in srgb, var(--accent) 22%, transparent)'
  },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--text)' }
})

function build(value: string): void {
  if (!root.value) return
  view?.destroy()
  view = new EditorView({
    doc: value,
    parent: root.value,
    extensions: [
      basicSetup,
      python(),
      syntaxHighlighting(scriptHighlight),
      editorTheme,
      EditorState.readOnly.of(Boolean(props.readonly)),
      EditorView.editable.of(!props.readonly),
      EditorView.lineWrapping,
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return
        const next = update.state.doc.toString()
        lastValue = next
        emit('update:modelValue', next)
      })
    ]
  })
  lastValue = value
}

onMounted(() => build(props.modelValue))
onBeforeUnmount(() => {
  view?.destroy()
  view = null
})

watch(
  () => props.modelValue,
  (value) => {
    if (!view || value === lastValue) return
    if (value === view.state.doc.toString()) {
      lastValue = value
      return
    }
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
    lastValue = value
  }
)

watch(
  () => props.readonly,
  () => build(view?.state.doc.toString() ?? props.modelValue)
)
</script>

<template>
  <div ref="root" class="script-editor" />
</template>

<style scoped>
.script-editor {
  height: 100%;
  min-height: 280px;
  overflow: hidden;
  border: 1px solid var(--line);
  background: var(--surface);
}

.script-editor :deep(.cm-editor) {
  height: 100%;
  background: transparent;
}

.script-editor :deep(.cm-scroller) {
  overflow: auto;
}

.script-editor :deep(.cm-focused) {
  outline: none;
}
</style>
