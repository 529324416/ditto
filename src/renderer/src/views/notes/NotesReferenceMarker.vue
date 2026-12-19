<script setup lang="ts">
import { computed } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'

const props = defineProps(nodeViewProps)

const referenceId = computed(() => {
  const id = Number(props.node.attrs.id)
  return Number.isFinite(id) && id > 0 ? Math.trunc(id) : 1
})

function editReference(event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
  const target = event.currentTarget as HTMLElement | null
  target?.dispatchEvent(
    new CustomEvent('ditto-reference', {
      bubbles: true,
      detail: { id: referenceId.value }
    })
  )
}
</script>

<template>
  <NodeViewWrapper
    as="sup"
    class="notes-reference-citation"
    contenteditable="false"
    role="button"
    :title="`Edit reference ${referenceId}`"
    :aria-label="`Edit reference ${referenceId}`"
    @click="editReference"
  >
    [{{ referenceId }}]
  </NodeViewWrapper>
</template>
