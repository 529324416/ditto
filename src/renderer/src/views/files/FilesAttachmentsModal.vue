<script setup lang="ts">
import { Paperclip } from '@lucide/vue'
import type { FilesHiddenAttachment, FilesReference } from '@shared/files'
import {
  filesFileEntry,
  filesItemLabel,
  filesKindLabel,
  filesPreviewUrl,
  filesSizeLabel
} from '@renderer/features/files/model'
import { filesIconFor } from './files-icon'
import UiButton from '@renderer/ui/UiButton.vue'
import UiModal from '@renderer/ui/UiModal.vue'

defineProps<{
  open: boolean
  items: FilesHiddenAttachment[]
  loading: boolean
}>()

const emit = defineEmits<{
  close: []
  'open-file': [item: FilesHiddenAttachment]
}>()

function referenceLabel(ref: FilesReference): string {
  if (ref.path === 'notes/.ditto/notes.json') return 'PDF REFERENCE'
  if (ref.moduleId === 'notes') return ref.path.replace(/^notes\//, '')
  return `${ref.moduleId}/${ref.path}`
}

function referenceSummary(item: FilesHiddenAttachment): string {
  const labels = [...new Set(item.references.map(referenceLabel))]
  if (labels.length === 0) return 'REFERENCE PENDING'
  return labels.join(' · ')
}

function previewFor(item: FilesHiddenAttachment): string | null {
  return filesPreviewUrl(filesFileEntry(item.file, item.thumbnail))
}

function kindLabel(item: FilesHiddenAttachment): string {
  return filesKindLabel(filesFileEntry(item.file, item.thumbnail))
}
</script>

<template>
  <UiModal
    :open="open"
    kicker="FILES / ATTACHMENTS"
    title="Notes attachments"
    class="files-attachments-modal"
    body-class="files-attachments-modal__body"
    footer-class="files-attachments-modal__foot"
    @close="emit('close')"
  >
    <p class="files-attachments-hint">
      Read-only. Images, videos and PDFs inserted from Notes live here instead of the
      library. Remove the reference from a note to delete an attachment.
    </p>
    <div v-if="loading" class="files-attachments-empty">
      <Paperclip :size="22" :stroke-width="1.4" />
      <span>READING ATTACHMENTS…</span>
    </div>
    <div v-else-if="items.length === 0" class="files-attachments-empty">
      <Paperclip :size="22" :stroke-width="1.4" />
      <span>NO NOTE ATTACHMENTS</span>
      <p>
        Attachments appear here after you drop, paste or insert a PDF from the Notes
        module. They disappear automatically when the last note reference is removed.
      </p>
    </div>
    <ul v-else class="files-attachments-list">
      <li v-for="item in items" :key="item.file.id" class="files-attachments-row">
        <span class="files-attachments-row__preview">
          <img v-if="previewFor(item)" :src="previewFor(item)!" :alt="item.file.name" />
          <component
            :is="filesIconFor(filesFileEntry(item.file, item.thumbnail))"
            v-else
            :size="18"
            :stroke-width="1.4"
          />
        </span>
        <div class="files-attachments-row__copy">
          <strong>{{ item.file.name }}</strong>
          <span class="files-attachments-row__meta">
            {{ kindLabel(item) }} / {{ filesSizeLabel(item.file.size) }}
          </span>
          <span
            class="files-attachments-row__refs"
            :title="item.references.map(referenceLabel).join('\n')"
          >
            {{ referenceSummary(item) }}
          </span>
        </div>
        <div class="files-attachments-row__actions">
          <button type="button" @click="emit('open-file', item)">OPEN</button>
        </div>
      </li>
    </ul>
    <template #footer>
      <span>{{ filesItemLabel(items.length) }} / READ ONLY</span>
      <div>
        <UiButton size="sm" @click="emit('close')">CLOSE</UiButton>
      </div>
    </template>
  </UiModal>
</template>
