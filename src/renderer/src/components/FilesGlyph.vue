<script setup lang="ts">
import { computed } from 'vue'
import {
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder
} from '@lucide/vue'
import type { FilesEntry } from '@shared/files'
import { filesIconKind, type FilesIconKind } from '@renderer/features/files/model'

const props = withDefaults(
  defineProps<{
    entry: FilesEntry
    size?: number
    strokeWidth?: number
  }>(),
  { size: 20, strokeWidth: 1.5 }
)

const ICONS = {
  folder: Folder,
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  pdf: FileText,
  sheet: FileSpreadsheet,
  doc: FileText,
  archive: FileArchive,
  code: FileCode2,
  file: File
} satisfies Record<FilesIconKind, unknown>

const icon = computed(() => ICONS[filesIconKind(props.entry)])
</script>

<template>
  <component :is="icon" :size="size" :stroke-width="strokeWidth" />
</template>
