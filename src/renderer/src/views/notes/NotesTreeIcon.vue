<script setup lang="ts">
import { FileText, Folder, FolderOpen, LayoutDashboard } from '@lucide/vue'
import AppIcon from '@renderer/components/AppIcon.vue'

withDefaults(
  defineProps<{
    kind: 'file' | 'folder' | 'pdf'
    expanded?: boolean
    iconId?: string | null
    size?: number
    /** Render the canvas glyph instead of the note glyph. */
    canvas?: boolean
  }>(),
  { expanded: false, iconId: null, size: 15, canvas: false }
)
</script>

<template>
  <AppIcon
    v-if="iconId"
    :id="iconId"
    class="notes-entry-icon notes-entry-icon--custom"
    :size="size"
    aria-hidden="true"
  />
  <component
    :is="
      kind === 'folder'
        ? expanded
          ? FolderOpen
          : Folder
        : canvas
          ? LayoutDashboard
          : FileText
    "
    v-else
    class="notes-entry-icon"
    :class="{ 'notes-entry-icon--pdf': kind === 'pdf' }"
    :size="size"
    :stroke-width="1.6"
    aria-hidden="true"
  />
</template>
