<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  groupNotesSlashItems,
  type NotesSlashItem
} from '@renderer/features/notes/slash-menu'

const props = defineProps<{
  open: boolean
  query: string
  items: NotesSlashItem[]
  activeIndex: number
  left: number
  top: number
}>()

const emit = defineEmits<{
  select: [item: NotesSlashItem]
  hover: [index: number]
  close: []
}>()

const listRef = ref<HTMLElement | null>(null)
const groups = computed(() => groupNotesSlashItems(props.items))

function itemIndex(item: NotesSlashItem): number {
  return props.items.indexOf(item)
}

watch(
  () => props.activeIndex,
  async () => {
    await nextTick()
    listRef.value?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' })
  }
)

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    await nextTick()
    listRef.value?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' })
  }
)
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="notes-slash"
      role="listbox"
      :style="{ left: `${left}px`, top: `${top}px` }"
      @mousedown.stop
    >
      <div class="notes-slash__search">
        <span class="notes-slash__slash">/</span>
        <span v-if="query" class="notes-slash__query">{{ query }}</span>
        <span v-else class="notes-slash__placeholder">输入以搜索 / filter by English id</span>
        <span class="notes-slash__esc">ESC</span>
      </div>

      <div ref="listRef" class="notes-slash__list">
        <template v-for="group in groups" :key="group.group">
          <div class="notes-slash__group">{{ group.label }}</div>
          <button
            v-for="item in group.items"
            :key="item.id"
            type="button"
            class="notes-slash__item"
            :class="{ 'is-active': itemIndex(item) === activeIndex }"
            role="option"
            :aria-selected="itemIndex(item) === activeIndex"
            @click="emit('select', item)"
            @mouseenter="emit('hover', itemIndex(item))"
          >
            <span class="notes-slash__item-copy">
              <strong>{{ item.label }}</strong>
              <small>{{ item.description }}</small>
            </span>
            <span class="notes-slash__id">{{ item.id }}</span>
          </button>
        </template>

        <div v-if="groups.length === 0" class="notes-slash__empty">
          NO MATCHING BLOCK
        </div>

        <button type="button" class="notes-slash__close" @click="emit('close')">
          <span>关闭菜单</span>
          <kbd>ESC</kbd>
        </button>
      </div>
    </div>
  </Teleport>
</template>
