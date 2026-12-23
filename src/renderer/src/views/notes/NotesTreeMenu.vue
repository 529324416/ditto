<script setup lang="ts">
import {
  AppWindow,
  FilePlus2,
  FolderPlus,
  Focus,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Settings,
  Tags,
  Trash2
} from '@lucide/vue'
import type { NotesViewTemplate } from '@renderer/features/notes/view-templates'
import NotesMenuButton from './NotesMenuButton.vue'

withDefaults(
  defineProps<{
    templates: NotesViewTemplate[]
    canSave?: boolean
    zenDisabled?: boolean
    refreshing?: boolean
  }>(),
  {
    canSave: false,
    zenDisabled: false,
    refreshing: false
  }
)

const emit = defineEmits<{
  newNote: []
  newFolder: []
  applyView: [id: string]
  saveView: []
  renameView: [template: NotesViewTemplate]
  removeView: [template: NotesViewTemplate]
  search: []
  tags: []
  refresh: []
  panel: []
  zen: []
  settings: []
}>()

function action(close: () => void, run: () => void): void {
  close()
  run()
}
</script>

<template>
  <NotesMenuButton title="Notes menu" :width="300">
    <template #default="{ close }">
      <div class="notes-menu__head">
        <span>NOTES</span>
      </div>

      <button
        type="button"
        class="notes-menu__item"
        @click="action(close, () => emit('newNote'))"
      >
        <FilePlus2 :size="14" :stroke-width="1.7" />
        NEW NOTE
        <span class="notes-menu__hint">CTRL N</span>
      </button>
      <button
        type="button"
        class="notes-menu__item"
        @click="action(close, () => emit('newFolder'))"
      >
        <FolderPlus :size="14" :stroke-width="1.7" />
        NEW FOLDER
        <span class="notes-menu__hint">CTRL SHIFT N</span>
      </button>

      <div class="notes-menu__divider" />

      <div class="notes-menu__head notes-menu__head--split">
        <span>SAVED VIEWS</span>
        <em>{{ templates.length }}</em>
      </div>
      <p v-if="!templates.length" class="notes-view-menu__empty">
        No saved views yet. Arrange your panels, then save the current view.
      </p>
      <div v-for="template in templates" :key="template.id" class="notes-view-menu__row">
        <button
          type="button"
          class="notes-view-menu__apply"
          @click="action(close, () => emit('applyView', template.id))"
        >
          <span class="notes-view-menu__title">{{ template.title }}</span>
          <span class="notes-view-menu__meta">
            {{ template.panels.length }} PANEL{{ template.panels.length === 1 ? '' : 'S' }}
            <template v-if="template.zen"> · ZEN</template>
            <template v-if="template.sidebarOpen"> · AI</template>
          </span>
        </button>
        <span class="notes-view-menu__actions">
          <button
            type="button"
            class="notes-view-menu__action"
            title="Rename view"
            aria-label="Rename view"
            @click.stop="action(close, () => emit('renameView', template))"
          >
            <Pencil :size="12" :stroke-width="1.8" />
          </button>
          <button
            type="button"
            class="notes-view-menu__action is-danger"
            title="Delete view"
            aria-label="Delete view"
            @click.stop="action(close, () => emit('removeView', template))"
          >
            <Trash2 :size="12" :stroke-width="1.8" />
          </button>
        </span>
      </div>
      <button
        type="button"
        class="notes-menu__item notes-view-menu__save"
        :disabled="!canSave"
        @click="action(close, () => emit('saveView'))"
      >
        <Save :size="14" :stroke-width="1.7" />
        SAVE CURRENT VIEW…
      </button>

      <div class="notes-menu__divider" />

      <button
        type="button"
        class="notes-menu__item"
        @click="action(close, () => emit('tags'))"
      >
        <Tags :size="14" :stroke-width="1.7" />
        TAGS
      </button>
      <button
        type="button"
        class="notes-menu__item"
        @click="action(close, () => emit('search'))"
      >
        <Search :size="14" :stroke-width="1.7" />
        SEARCH NOTES
        <span class="notes-menu__hint">CTRL SHIFT F</span>
      </button>
      <button
        type="button"
        class="notes-menu__item"
        :disabled="refreshing"
        @click="action(close, () => emit('refresh'))"
      >
        <RefreshCw :size="14" :stroke-width="1.7" />
        REFRESH FILE TREE
      </button>
      <button
        type="button"
        class="notes-menu__item"
        @click="action(close, () => emit('panel'))"
      >
        <AppWindow :size="14" :stroke-width="1.7" />
        NOTES PANEL
      </button>
      <button
        type="button"
        class="notes-menu__item"
        :disabled="zenDisabled"
        @click="action(close, () => emit('zen'))"
      >
        <Focus :size="14" :stroke-width="1.7" />
        ZEN MODE
        <span class="notes-menu__hint">F11</span>
      </button>
      <button
        type="button"
        class="notes-menu__item"
        @click="action(close, () => emit('settings'))"
      >
        <Settings :size="14" :stroke-width="1.7" />
        NOTES SETTINGS
      </button>
    </template>
  </NotesMenuButton>
</template>
