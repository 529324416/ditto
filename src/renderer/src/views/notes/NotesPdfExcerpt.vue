<script setup lang="ts">
import { computed } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { LocateFixed, TextQuote } from '@lucide/vue'
import { sanitizePdfExcerptData } from '@shared/notes-pdf-excerpt'
import { requestPdfExcerptLocate } from '@renderer/features/notes/pdf-excerpt-navigation'
import { notify } from '@renderer/stores/notices'

const props = defineProps(nodeViewProps)

const excerpt = computed(() =>
  sanitizePdfExcerptData({
    fileId: props.node.attrs.fileId,
    title: props.node.attrs.title,
    pages: props.node.attrs.pages,
    text: props.node.attrs.text
  })
)

const pageLabel = computed(() => {
  const pages = excerpt.value?.pages ?? []
  if (!pages.length) return ''
  const first = pages[0].page
  const last = pages[pages.length - 1].page
  return first === last ? `p. ${first}` : `pp. ${first}–${last}`
})

function locate(): void {
  const data = excerpt.value
  if (!data) return
  if (requestPdfExcerptLocate(data)) return
  notify({
    level: 'warning',
    title: 'PDF NOT OPEN',
    message: 'Open the source PDF in this Notes window to locate this excerpt.',
    source: 'NOTES'
  })
}

function onCardClick(event: MouseEvent): void {
  const target = event.currentTarget as HTMLElement | null
  const selection = window.getSelection()
  if (target && selection && !selection.isCollapsed && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0)
    if (target.contains(range.commonAncestorContainer)) return
  }
  locate()
}
</script>

<template>
  <NodeViewWrapper
    class="notes-pdf-excerpt"
    contenteditable="false"
    role="button"
    :tabindex="excerpt ? 0 : undefined"
    :title="excerpt ? `Locate in ${excerpt.title}` : undefined"
    :aria-label="excerpt ? `Locate excerpt in ${excerpt.title}` : 'Invalid PDF excerpt'"
    @click="onCardClick"
    @keydown.enter.prevent="locate"
    @keydown.space.prevent="locate"
  >
    <template v-if="excerpt">
      <span class="notes-pdf-excerpt__head">
        <TextQuote :size="12" :stroke-width="1.8" class="notes-pdf-excerpt__icon" />
        <span class="notes-pdf-excerpt__badge">PDF</span>
        <span class="notes-pdf-excerpt__title">{{ excerpt.title }}</span>
        <span class="notes-pdf-excerpt__page">{{ pageLabel }}</span>
        <span class="notes-pdf-excerpt__locate">
          <LocateFixed :size="11" :stroke-width="1.8" />
          LOCATE
        </span>
      </span>
      <div class="notes-pdf-excerpt__text">{{ excerpt.text }}</div>
    </template>
    <span v-else class="notes-pdf-excerpt__text">INVALID PDF EXCERPT</span>
  </NodeViewWrapper>
</template>
