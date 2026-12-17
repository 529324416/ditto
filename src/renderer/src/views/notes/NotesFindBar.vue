<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ChevronDown, ChevronUp, X } from '@lucide/vue'
import UiInput from '@renderer/ui/UiInput.vue'

const props = withDefaults(
  defineProps<{
    query: string
    replacement: string
    caseSensitive?: boolean
    total: number
    index: number
  }>(),
  { caseSensitive: false }
)

const emit = defineEmits<{
  'update:query': [value: string]
  'update:replacement': [value: string]
  'update:caseSensitive': [value: boolean]
  next: []
  prev: []
  replace: []
  replaceAll: []
  close: []
  /** Enter / Shift+Enter stepped a match; move focus into the editor at it. */
  'focus-text': []
}>()

const findInput = ref<InstanceType<typeof UiInput> | null>(null)

onMounted(() => {
  findInput.value?.focus()
  findInput.value?.select()
})

function onFindEnter(event: KeyboardEvent): void {
  if (event.shiftKey) emit('prev')
  else emit('next')
  emit('focus-text')
}

function focus(): void {
  findInput.value?.focus()
  findInput.value?.select()
}

defineExpose({ focus })
</script>

<template>
  <div class="notes-menu notes-find" role="search" @keydown.esc.stop.prevent="emit('close')">
    <div class="notes-find__row">
      <UiInput
        ref="findInput"
        class="notes-find__input"
        size="sm"
        tone="sunken"
        :focus-ring="false"
        :model-value="props.query"
        placeholder="FIND IN NOTE"
        spellcheck="false"
        @update:model-value="emit('update:query', $event)"
        @keydown.enter.prevent="onFindEnter"
      />
      <span class="notes-find__count">{{ total > 0 ? `${index + 1}/${total}` : '0/0' }}</span>
      <button
        type="button"
        class="notes-find__toggle"
        :class="{ 'is-active': caseSensitive }"
        title="Match case"
        aria-label="Match case"
        :aria-pressed="caseSensitive"
        @click="emit('update:caseSensitive', !caseSensitive)"
      >
        Aa
      </button>
      <button
        type="button"
        class="notes-find__action"
        title="Previous match (Shift+Enter)"
        aria-label="Previous match"
        :disabled="total === 0"
        @click="emit('prev')"
      >
        <ChevronUp :size="14" :stroke-width="1.8" />
      </button>
      <button
        type="button"
        class="notes-find__action"
        title="Next match (Enter)"
        aria-label="Next match"
        :disabled="total === 0"
        @click="emit('next')"
      >
        <ChevronDown :size="14" :stroke-width="1.8" />
      </button>
      <button
        type="button"
        class="notes-find__action"
        title="Close (Esc)"
        aria-label="Close find"
        @click="emit('close')"
      >
        <X :size="14" :stroke-width="1.8" />
      </button>
    </div>
    <div class="notes-find__row">
      <UiInput
        class="notes-find__input"
        size="sm"
        tone="sunken"
        :focus-ring="false"
        :model-value="props.replacement"
        placeholder="REPLACE WITH"
        spellcheck="false"
        @update:model-value="emit('update:replacement', $event)"
        @keydown.enter.prevent="emit('replace')"
      />
      <button
        type="button"
        class="notes-find__action notes-find__action--text"
        :disabled="total === 0"
        @click="emit('replace')"
      >
        REPLACE
      </button>
      <button
        type="button"
        class="notes-find__action notes-find__action--text"
        :disabled="total === 0"
        @click="emit('replaceAll')"
      >
        ALL
      </button>
    </div>
  </div>
</template>
