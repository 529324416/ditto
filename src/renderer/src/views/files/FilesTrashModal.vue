<script setup lang="ts">
import { File, Folder, RotateCcw, Trash2, X } from '@lucide/vue'
import type { FilesTrashEntry } from '@shared/files'
import {
  filesDateLabel,
  filesItemLabel,
  filesTrashCount,
  filesTrashDetail,
  filesTrashTitle
} from '@renderer/features/files/model'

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
  <Teleport to="body">
    <div v-if="open" class="files-modal__overlay" @click.self="emit('close')">
      <section class="files-modal files-trash-modal" role="dialog" aria-modal="true">
        <header class="files-modal__head">
          <div>
            <span class="files-modal__kicker">FILES / TRASH</span>
            <h2 class="files-modal__title">Recycle bin</h2>
          </div>
          <button type="button" class="files-modal__close" title="Close" @click="emit('close')">
            <X :size="16" :stroke-width="1.8" />
          </button>
        </header>
        <div class="files-modal__body files-trash-modal__body">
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
        </div>
        <footer class="files-modal__actions files-trash-modal__foot">
          <span>{{ filesItemLabel(filesTrashCount(entries)) }} / 30 DAYS</span>
          <div>
            <button
              type="button"
              class="files-button is-danger"
              :disabled="busy || entries.length === 0"
              @click="emit('empty')"
            >
              EMPTY TRASH
            </button>
            <button type="button" class="files-button" @click="emit('close')">CLOSE</button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
