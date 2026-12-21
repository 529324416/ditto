<script setup lang="ts">
/**
 * Canvas `file` node that points at a Notes document.
 *
 * The node stores only a title and a notes-relative path; the title / preview
 * are resolved through the Notes Ditto Link provider, so an open document
 * keeps its live title and clicking navigates like any other Ditto Link.
 */
import { computed, ref, watch } from 'vue'
import { formatDittoLink } from '@shared/ditto-link'
import { isNotesCanvasPath, isNotesTimelinePath } from '@shared/notes'
import { resolveDittoLink } from '@renderer/tools/ditto-links/registry'
import { openDittoLinkEverywhere } from '@renderer/tools/ditto-links/open'

const props = withDefaults(defineProps<{ path: string; title?: string }>(), { title: '' })

const href = computed(() =>
  formatDittoLink({ module: 'notes', kind: 'file', id: props.path })
)
const resolved = computed(() => resolveDittoLink(href.value))
const missing = computed(() => {
  const current = resolved.value
  if (!current) return true
  try {
    return current.provider.meta(current.target).status === 'missing'
  } catch {
    return true
  }
})
const displayTitle = computed(() => {
  if (props.title) return props.title
  const current = resolved.value
  if (current) {
    try {
      return current.provider.title(current.target) || props.path
    } catch {
      // Fall through to the stored path.
    }
  }
  return props.path
})
const badge = computed(() => {
  if (isNotesCanvasPath(props.path)) return 'CANVAS'
  if (isNotesTimelinePath(props.path)) return 'TIMELINE'
  return 'NOTE'
})

const preview = ref<string | null>(null)
const loading = ref(false)

watch(
  resolved,
  async (current) => {
    preview.value = null
    loading.value = false
    if (!current?.provider.loadPreview) return
    const target = current.target
    loading.value = true
    try {
      const text = await current.provider.loadPreview(target)
      if (resolved.value?.target.id !== target.id) return
      preview.value = text || null
    } catch {
      preview.value = null
    } finally {
      if (resolved.value?.target.id === target.id) loading.value = false
    }
  },
  { immediate: true }
)

function open(): void {
  if (missing.value || !href.value) return
  void openDittoLinkEverywhere(href.value)
}
</script>

<template>
  <button
    type="button"
    class="notes-canvas__node-body notes-canvas__doc"
    :class="{ 'is-missing': missing }"
    :disabled="missing"
    :title="missing ? 'The referenced document no longer exists' : 'Open document'"
    @pointerdown.stop
    @dblclick.stop
    @click.stop="open"
  >
    <span class="notes-canvas__doc-head">
      <span class="notes-canvas__doc-badge">{{ badge }}</span>
      <span class="notes-canvas__doc-title">{{ displayTitle }}</span>
    </span>
    <span class="notes-canvas__doc-path">{{ path }}</span>
    <span v-if="preview" class="notes-canvas__doc-preview">{{ preview }}</span>
    <span v-else-if="missing" class="notes-canvas__doc-preview is-muted">MISSING</span>
    <span v-else-if="loading" class="notes-canvas__doc-preview is-muted">LOADING…</span>
  </button>
</template>
