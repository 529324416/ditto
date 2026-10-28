<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, ChevronDown } from '@lucide/vue'

const props = defineProps<{
  modelValue: string
  label: string
  options: readonly { value: string; label: string }[]
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)

const selectedLabel = computed(
  () => props.options.find((option) => option.value === props.modelValue)?.label ?? props.modelValue
)

function toggle(): void {
  open.value = !open.value
}

function close(): void {
  open.value = false
}

function choose(value: string): void {
  emit('update:modelValue', value)
  close()
  void nextTick(() => button.value?.focus())
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!open.value) return
  const target = event.target
  if (target instanceof Node && root.value?.contains(target)) return
  close()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  event.preventDefault()
  close()
  button.value?.focus()
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
})
</script>

<template>
  <div
    ref="root"
    class="filter-select"
    :class="[`is-${variant}`, { 'is-open': open }]"
    @keydown.esc="onKeydown"
  >
    <span class="filter-select__label">{{ label }}</span>
    <button
      ref="button"
      type="button"
      class="filter-select__button"
      :aria-label="`Filter by ${label.toLowerCase()}`"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="toggle"
      @keydown.esc="onKeydown"
    >
      <span class="filter-select__value">{{ selectedLabel }}</span>
      <ChevronDown :size="12" :stroke-width="1.6" />
    </button>

    <ul
      v-if="open"
      class="filter-select__menu"
      role="listbox"
      :aria-label="`Filter by ${label.toLowerCase()}`"
    >
      <li v-for="option in options" :key="option.value">
        <button
          type="button"
          role="option"
          :aria-selected="option.value === modelValue"
          :class="{ 'is-selected': option.value === modelValue }"
          @click="choose(option.value)"
        >
          <span>{{ option.label }}</span>
          <Check v-if="option.value === modelValue" :size="13" :stroke-width="1.8" />
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.filter-select {
  position: relative;
  display: flex;
  gap: 6px;
  align-items: center;
  height: 34px;
  padding: 0 9px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.filter-select__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.filter-select__button {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-width: 72px;
  max-width: 160px;
  height: 26px;
  padding: 0 7px;
  border: 1px solid transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
  text-align: left;
  transition:
    border-color 130ms var(--ease-out),
    color 130ms var(--ease-out);
}

.filter-select__button:hover,
.filter-select.is-open .filter-select__button {
  border-color: var(--line);
  color: var(--text);
}

.filter-select__value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.filter-select__button svg {
  flex: 0 0 auto;
  transition: transform 130ms var(--ease-out);
}

.filter-select.is-open .filter-select__button svg {
  transform: rotate(180deg);
}

.filter-select__menu {
  position: absolute;
  top: calc(100% + 5px);
  left: 0;
  z-index: 90;
  min-width: 220px;
  margin: 0;
  padding: 5px;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  color: var(--text);
  list-style: none;
  box-shadow: var(--shadow-popover);
}

.filter-select__menu li {
  margin: 0;
  padding: 0;
}

.filter-select__menu button {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 38px;
  padding: 0 12px;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.02em;
  text-align: left;
  transition:
    background-color 120ms var(--ease-out),
    color 120ms var(--ease-out);
}

.filter-select__menu button:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.filter-select__menu button.is-selected {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--accent);
}

.filter-select.is-scifi .filter-select__menu {
  border-radius: 0;
}

.filter-select.is-scifi .filter-select__label {
  font-size: 6px;
}

.filter-select.is-scifi .filter-select__button {
  font-size: 9px;
}
</style>
