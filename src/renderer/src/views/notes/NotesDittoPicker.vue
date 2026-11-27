<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import UiModal from '@renderer/ui/UiModal.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import {
  buildDittoIndex,
  searchDittoIndex,
  type DittoIndexEntry
} from '@renderer/tools/ditto-links/index'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{
  close: []
  insert: [payload: { href: string; asCard: boolean }]
}>()

const query = ref('')
const entries = ref<DittoIndexEntry[]>([])
const loading = ref(false)
const asCard = ref(true)
const active = ref(0)
const searchInput = ref<InstanceType<typeof UiInput> | null>(null)

const results = computed(() => searchDittoIndex(entries.value, query.value))

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    query.value = ''
    active.value = 0
    asCard.value = true
    if (!entries.value.length) {
      loading.value = true
      try {
        // Hydrates Notes / Files / Scripts on first use; Tasks is always loaded.
        entries.value = await buildDittoIndex()
      } finally {
        loading.value = false
      }
    }
    await nextTick()
    searchInput.value?.focus()
  }
)

watch(results, () => {
  active.value = 0
})

function choose(entry: DittoIndexEntry): void {
  emit('insert', { href: entry.href, asCard: asCard.value })
}

function move(delta: number): void {
  const length = results.value.length
  if (!length) return
  active.value = (active.value + delta + length) % length
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const entry = results.value[active.value]
    if (entry) choose(entry)
  }
}
</script>

<template>
  <UiModal
    :open="open"
    class="notes-ditto-picker"
    kicker="NOTES / INSERT"
    title="DITTO CONTENT"
    @close="emit('close')"
  >
    <div class="notes-ditto-picker__bar">
      <UiInput
        ref="searchInput"
        v-model="query"
        size="sm"
        class="notes-ditto-picker__search"
        placeholder="Search tasks, notes, files, scripts…"
        @keydown="onKeydown"
      />
      <div class="notes-ditto-picker__modes" role="group" aria-label="Insert as">
        <button
          type="button"
          class="notes-ditto-picker__mode"
          :data-active="asCard ? 'true' : undefined"
          @click="asCard = true"
        >
          CARD
        </button>
        <button
          type="button"
          class="notes-ditto-picker__mode"
          :data-active="!asCard ? 'true' : undefined"
          @click="asCard = false"
        >
          LINK
        </button>
      </div>
    </div>

    <p v-if="loading" class="notes-ditto-picker__empty">LOADING…</p>
    <p v-else-if="results.length === 0" class="notes-ditto-picker__empty">
      {{ entries.length ? '没有匹配的条目' : '当前 Workspace 没有可插入的内容' }}
    </p>
    <div v-else class="notes-ditto-picker__list" role="listbox" aria-label="Ditto content">
      <button
        v-for="(entry, index) in results"
        :key="entry.href"
        type="button"
        class="notes-ditto-picker__row"
        :class="{ 'is-active': index === active }"
        role="option"
        :aria-selected="index === active"
        @click="choose(entry)"
        @mouseenter="active = index"
      >
        <span class="notes-ditto-picker__badge">{{ entry.badge }}</span>
        <span class="notes-ditto-picker__title">{{ entry.title }}</span>
        <span v-if="entry.subtitle" class="notes-ditto-picker__subtitle">{{ entry.subtitle }}</span>
      </button>
    </div>

    <template #footer>
      <span>↑↓ 选择 · ENTER 插入 · CARD / LINK 切换形态</span>
    </template>
  </UiModal>
</template>
