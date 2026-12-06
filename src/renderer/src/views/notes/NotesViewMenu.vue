<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { ChevronDown, LayoutTemplate, Pencil, Plus, Save, Trash2 } from '@lucide/vue'
import type { NotesViewTemplate } from '@renderer/features/notes/view-templates'

const props = withDefaults(
  defineProps<{
    templates: NotesViewTemplate[]
    disabled?: boolean
    canSave?: boolean
  }>(),
  { disabled: false, canSave: false }
)

const emit = defineEmits<{
  apply: [id: string]
  rename: [template: NotesViewTemplate]
  remove: [template: NotesViewTemplate]
  save: []
}>()

/** Fixed so the popover can be placed from the trigger rect. */
const MENU_WIDTH = 276

const trigger = ref<HTMLButtonElement | null>(null)
const open = ref(false)
const menuStyle = ref<Record<string, string>>({})
let resizeHandler: (() => void) | null = null
let keyHandler: ((event: KeyboardEvent) => void) | null = null

function place(): void {
  const element = trigger.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  const left = Math.max(12, Math.min(window.innerWidth - MENU_WIDTH - 12, rect.right - MENU_WIDTH))
  const top = Math.min(window.innerHeight - 96, rect.bottom + 7)
  menuStyle.value = { left: `${left}px`, top: `${top}px` }
}

function close(): void {
  open.value = false
}

function toggle(): void {
  if (props.disabled) return
  if (open.value) {
    open.value = false
    return
  }
  open.value = true
  // The trigger already exists, so measure before the first menu render.
  place()
}

function detach(): void {
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler)
    resizeHandler = null
  }
  if (keyHandler) {
    window.removeEventListener('keydown', keyHandler)
    keyHandler = null
  }
}

watch(open, (isOpen) => {
  detach()
  if (!isOpen) return
  resizeHandler = () => close()
  keyHandler = (event) => {
    if (event.key === 'Escape') close()
  }
  window.addEventListener('resize', resizeHandler)
  window.addEventListener('keydown', keyHandler)
})

onBeforeUnmount(detach)

function pick(template: NotesViewTemplate): void {
  close()
  emit('apply', template.id)
}

function rename(template: NotesViewTemplate): void {
  close()
  emit('rename', template)
}

function remove(template: NotesViewTemplate): void {
  close()
  emit('remove', template)
}

function save(): void {
  close()
  emit('save')
}
</script>

<template>
  <div class="notes-view-controls">
    <button
      ref="trigger"
      type="button"
      class="notes-action notes-view-trigger"
      title="Saved views"
      aria-haspopup="menu"
      :aria-expanded="open"
      :disabled="disabled"
      @click="toggle"
    >
      <LayoutTemplate :size="15" :stroke-width="1.7" />
      <span>VIEW</span>
      <ChevronDown :size="13" :stroke-width="1.8" />
    </button>
    <button
      type="button"
      class="notes-icon-button"
      title="Save current view"
      aria-label="Save current view"
      :disabled="disabled || !canSave"
      @click="emit('save')"
    >
      <Save :size="16" :stroke-width="1.7" />
    </button>
  </div>

  <Teleport to="body">
    <div
      v-if="open"
      class="notes-menu__scrim"
      @click="close"
      @contextmenu.prevent
    />
    <div
      v-if="open"
      class="notes-menu notes-view-menu"
      :style="menuStyle"
      role="menu"
      aria-label="Saved views"
      @click.stop
    >
      <div class="notes-menu__head">
        <span>SAVED VIEWS</span>
        <em>{{ templates.length }}</em>
      </div>
      <p v-if="!templates.length" class="notes-view-menu__empty">
        No saved views yet. Arrange your panels, then save the current view.
      </p>
      <div v-for="template in templates" :key="template.id" class="notes-view-menu__row">
        <button type="button" class="notes-view-menu__apply" @click="pick(template)">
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
            @click.stop="rename(template)"
          >
            <Pencil :size="12" :stroke-width="1.8" />
          </button>
          <button
            type="button"
            class="notes-view-menu__action is-danger"
            title="Delete view"
            aria-label="Delete view"
            @click.stop="remove(template)"
          >
            <Trash2 :size="12" :stroke-width="1.8" />
          </button>
        </span>
      </div>
      <div class="notes-view-menu__divider" />
      <button
        type="button"
        class="notes-menu__item notes-view-menu__save"
        :disabled="!canSave"
        @click="save"
      >
        <Plus :size="14" :stroke-width="1.7" />
        SAVE CURRENT VIEW…
      </button>
    </div>
  </Teleport>
</template>
