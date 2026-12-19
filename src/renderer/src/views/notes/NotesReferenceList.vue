<script setup lang="ts">
import { computed } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { sanitizeExternalUrl } from '@shared/links'
import { openExternalUrl } from '@renderer/tools/external'
import { normalizeReferenceEntries } from '@renderer/features/notes/references'

const props = defineProps(nodeViewProps)

const references = computed(() =>
  normalizeReferenceEntries(props.node.attrs.references).map((entry) => ({
    ...entry,
    safeUrl: sanitizeExternalUrl(entry.url)
  }))
)

function editReference(id: number, event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
  const target = event.currentTarget as HTMLElement | null
  target?.dispatchEvent(
    new CustomEvent('ditto-reference', {
      bubbles: true,
      detail: { id }
    })
  )
}

function openReference(url: string | null): void {
  if (!url) return
  void openExternalUrl(url)
}
</script>

<template>
  <NodeViewWrapper
    class="notes-references"
    contenteditable="false"
    role="doc-references"
    aria-label="参考"
    data-reference-list
  >
    <div class="notes-references__head">参考</div>
    <ol class="notes-references__list">
      <li v-for="entry in references" :key="entry.id" class="notes-references__item">
        <span class="notes-references__number">{{ entry.id }}.</span>
        <span class="notes-references__body">
          <button
            type="button"
            class="notes-references__title"
            :title="`Edit reference ${entry.id}`"
            @click="editReference(entry.id, $event)"
          >
            {{ entry.title || 'Untitled reference' }}
          </button>
          <button
            v-if="entry.url"
            type="button"
            class="notes-references__url"
            :disabled="!entry.safeUrl"
            :title="entry.safeUrl ? 'Open link' : 'Invalid link'"
            @click="openReference(entry.safeUrl)"
          >
            {{ entry.url }}
          </button>
        </span>
      </li>
    </ol>
  </NodeViewWrapper>
</template>
