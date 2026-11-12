<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import type { NotesEntry } from '@shared/notes'
import { notesEntryLabel } from '@renderer/features/notes/model'
import IconPicker from '@renderer/components/IconPicker.vue'
import NotesTreeIcon from './NotesTreeIcon.vue'
import NotesModal from './NotesModal.vue'

const props = defineProps<{
  open: boolean
  entry: NotesEntry | null
  busy?: boolean
}>()

const emit = defineEmits<{
  save: [iconId: string | null]
  close: []
}>()

const iconId = ref<string | null>(props.entry?.iconId ?? null)

function sync(): void {
  iconId.value = props.entry?.iconId ?? null
}

function close(): void {
  emit('close')
}

function removeIcon(): void {
  if (props.busy) return
  emit('save', null)
}

function save(): void {
  emit('save', iconId.value)
}

watch(
  () => [props.open, props.entry?.path, props.entry?.iconId] as const,
  ([open]) => {
    if (typeof document !== 'undefined') {
      if (open) document.body.classList.add('notes-icon-picker-open')
      else document.body.classList.remove('notes-icon-picker-open')
    }
    if (open) sync()
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  if (typeof document !== 'undefined') {
    document.body.classList.remove('notes-icon-picker-open')
  }
})
</script>

<template>
  <NotesModal
    :open="open && Boolean(entry)"
    kicker="NOTES / ICON"
    :title="entry?.kind === 'folder' ? 'Folder icon' : 'File icon'"
    modal-class="notes-modal--icon"
    @close="close"
  >
    <template v-if="entry">
      <label class="notes-field notes-icon-field">
        <span class="notes-field__label">ICON POOL</span>
        <IconPicker
          v-model="iconId"
          label="Notes icon"
          placeholder="Default icon"
        />
      </label>

      <div class="notes-icon-preview">
        <span class="notes-icon-preview__mark">
          <NotesTreeIcon :kind="entry.kind" :icon-id="iconId" :size="24" />
        </span>
        <div class="notes-icon-preview__copy">
          <strong>{{ notesEntryLabel(entry) }}</strong>
          <span>{{ entry.path }}</span>
        </div>
      </div>

      <p class="notes-icon-hint">
        The selected icon is stored in the notes metadata next to this file or
        folder. Removing it restores the default file / folder icon.
      </p>
    </template>

    <template #footer>
      <button type="button" class="notes-button" :disabled="busy" @click="removeIcon">
        REMOVE ICON
      </button>
      <button type="button" class="notes-button" @click="close">CANCEL</button>
      <button
        type="button"
        class="notes-button is-primary"
        :disabled="busy"
        @click="save"
      >
        {{ busy ? 'SAVING…' : 'SET ICON' }}
      </button>
    </template>
  </NotesModal>
</template>
