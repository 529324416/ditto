<script setup lang="ts">
import { FileText, Folder, FolderOpen } from '@lucide/vue'
import AppIcon from '@renderer/components/AppIcon.vue'

withDefaults(
  defineProps<{
    kind: 'file' | 'folder'
    expanded?: boolean
    iconId?: string | null
    size?: number
  }>(),
  { expanded: false, iconId: null, size: 15 }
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
    :is="kind === 'folder' ? (expanded ? FolderOpen : Folder) : FileText"
    v-else
    class="notes-entry-icon"
    :size="size"
    :stroke-width="1.6"
    aria-hidden="true"
  />
</template>
