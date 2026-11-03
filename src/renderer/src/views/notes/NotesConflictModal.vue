<script setup lang="ts">
import { AlertTriangle, X } from '@lucide/vue'

defineProps<{
  open: boolean
  mode: 'conflict' | 'missing'
  path: string
  busy?: boolean
}>()

const emit = defineEmits<{
  reload: []
  overwrite: []
  recreate: []
  discard: []
  close: []
}>()
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="notes-modal__overlay" @click.self="emit('close')">
      <section class="notes-modal notes-modal--conflict" role="alertdialog" aria-modal="true">
        <header class="notes-modal__head">
          <div>
            <span class="notes-modal__kicker">
              {{ mode === 'conflict' ? 'NOTES / CONFLICT' : 'NOTES / MISSING FILE' }}
            </span>
            <h2 class="notes-modal__title">
              {{ mode === 'conflict' ? 'This note changed on disk' : 'This note was deleted outside Ditto' }}
            </h2>
          </div>
          <button type="button" class="notes-modal__close" title="Keep editing" @click="emit('close')">
            <X :size="16" :stroke-width="1.8" />
          </button>
        </header>
        <div class="notes-modal__body">
          <div class="notes-conflict__banner">
            <AlertTriangle :size="17" :stroke-width="1.7" />
            <div>
              <strong>{{ path }}</strong>
              <p v-if="mode === 'conflict'">
                Another program wrote this file after Ditto loaded it. Choose which version to keep.
                Autosave is paused until this is resolved.
              </p>
              <p v-else>
                The file no longer exists on disk. Recreate it with the current draft, or discard the draft.
              </p>
            </div>
          </div>
        </div>
        <footer class="notes-modal__actions">
          <template v-if="mode === 'conflict'">
            <button type="button" class="notes-button" :disabled="busy" @click="emit('overwrite')">
              OVERWRITE DISK
            </button>
            <button
              type="button"
              class="notes-button is-primary"
              :disabled="busy"
              @click="emit('reload')"
            >
              RELOAD FROM DISK
            </button>
          </template>
          <template v-else>
            <button type="button" class="notes-button" :disabled="busy" @click="emit('discard')">
              DISCARD DRAFT
            </button>
            <button
              type="button"
              class="notes-button is-primary"
              :disabled="busy"
              @click="emit('recreate')"
            >
              RECREATE FILE
            </button>
          </template>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
