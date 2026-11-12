<script setup lang="ts">
import { File, Folder, RotateCcw, Trash2 } from '@lucide/vue'
import type { FilesTrashEntry } from '@shared/files'
import {
  filesDateLabel,
  filesItemLabel,
  filesTrashCount,
  filesTrashDetail,
  filesTrashTitle
} from '@renderer/features/files/model'
import UiButton from '@renderer/ui/UiButton.vue'
import UiModal from '@renderer/ui/UiModal.vue'

defineProps<{
  open: boolean
  entries: FilesTrashEntry[]
  busy?: boolean
}>()

const emit = defineEmits<{
  close: []
  restore: [id: string]
  delete: [id: string]
  empty: []
}>()
</script>

<template>
  <UiModal
    :open="open"
    kicker="FILES / TRASH"
    title="Recycle bin"
    class="files-trash-modal"
    body-class="files-trash-modal__body"
    footer-class="files-trash-modal__foot"
    @close="emit('close')"
  >
    <div v-if="entries.length === 0" class="files-trash-modal__empty">
      <Trash2 :size="22" :stroke-width="1.4" />
      <span>TRASH IS EMPTY</span>
      <p>Deleted files stay here for 30 days before their content is collected.</p>
    </div>
    <ul v-else class="files-trash-list">
      <li v-for="entry in entries" :key="entry.id" class="files-trash-row">
        <span class="files-trash-row__icon">
          <Folder v-if="entry.kind === 'folder'" :size="17" :stroke-width="1.5" />
          <File v-else :size="17" :stroke-width="1.5" />
        </span>
        <div class="files-trash-row__copy">
          <strong>{{ filesTrashTitle(entry) }}</strong>
          <span>{{ filesTrashDetail(entry) }}</span>
          <time>{{ filesDateLabel(entry.deletedAt) }}</time>
        </div>
        <div class="files-trash-row__actions">
          <button type="button" :disabled="busy" @click="emit('restore', entry.id)">
            <RotateCcw :size="13" :stroke-width="1.7" />
            RESTORE
          </button>
          <button
            type="button"
            class="is-danger"
            :disabled="busy"
            @click="emit('delete', entry.id)"
          >
            <Trash2 :size="13" :stroke-width="1.7" />
            DELETE
          </button>
        </div>
      </li>
    </ul>
    <template #footer>
      <span>{{ filesItemLabel(filesTrashCount(entries)) }} / 30 DAYS</span>
      <div>
        <UiButton
          size="sm"
          variant="danger"
          :disabled="busy || entries.length === 0"
          @click="emit('empty')"
        >
          EMPTY TRASH
        </UiButton>
        <UiButton size="sm" @click="emit('close')">CLOSE</UiButton>
      </div>
    </template>
  </UiModal>
</template>
