<script setup lang="ts">
import type { NotesOutlineItem } from '@renderer/features/notes/model'

defineProps<{
  items: NotesOutlineItem[]
}>()

const emit = defineEmits<{
  jump: [item: NotesOutlineItem]
}>()
</script>

<template>
  <aside class="notes-outline" aria-label="Document outline">
    <header class="notes-outline__head">
      <div class="notes-outline__title">
        <span>OUTLINE</span>
        <small>{{ items.length }}</small>
      </div>
    </header>

    <div class="notes-outline__body">
      <button
        v-for="item in items"
        :key="`${item.line}-${item.index}`"
        type="button"
        class="notes-outline__item"
        :class="`is-h${item.level}`"
        :style="{ paddingLeft: `${10 + (item.level - 1) * 11}px` }"
        :title="item.text"
        @click="emit('jump', item)"
      >
        <span class="notes-outline__level">H{{ item.level }}</span>
        <span class="notes-outline__text">{{ item.text }}</span>
      </button>
      <p v-if="items.length === 0" class="notes-outline__empty">NO HEADINGS YET</p>
    </div>
  </aside>
</template>
