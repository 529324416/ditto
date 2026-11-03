<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { X } from '@lucide/vue'
import type { NotesEntry } from '@shared/notes'
import { notesEntryLabel } from '@renderer/features/notes/model'
import IconPicker from '@renderer/components/IconPicker.vue'
import NotesTreeIcon from './NotesTreeIcon.vue'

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
  <Teleport to="body">
    <div v-if="open && entry" class="notes-modal__overlay" @click.self="close">
      <section class="notes-modal notes-modal--icon" role="dialog" aria-modal="true">
        <header class="notes-modal__head">
          <div>
            <span class="notes-modal__kicker">NOTES / ICON</span>
            <h2 class="notes-modal__title">
              {{ entry.kind === 'folder' ? 'Folder icon' : 'File icon' }}
            </h2>
          </div>
          <button type="button" class="notes-modal__close" title="Close" @click="close">
            <X :size="16" :stroke-width="1.8" />
          </button>
        </header>

        <div class="notes-modal__body">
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
        </div>

        <footer class="notes-modal__actions">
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
        </footer>
      </section>
    </div>
  </Teleport>
</template>
