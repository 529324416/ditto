<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, type ComponentPublicInstance } from 'vue'
import { Check, ChevronDown } from '@lucide/vue'

interface SelectOption {
  value: string
  label: string
}

const props = defineProps<{
  modelValue: string
  options: readonly SelectOption[]
  variant: 'business' | 'scifi'
  label: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const open = ref(false)
const activeIndex = ref(0)
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const optionButtons = ref<HTMLButtonElement[]>([])
const menuWidth = ref(250)
const menuMaxHeight = ref(290)
const position = ref({ top: 'auto', bottom: 'auto', left: '0px' })

const selectedIndex = computed(() =>
  props.options.findIndex((option) => option.value === props.modelValue)
)
const selectedLabel = computed(
  () => props.options[selectedIndex.value]?.label ?? props.modelValue
)

function openMenu(index = selectedIndex.value): void {
  if (props.disabled) return
  const rect = button.value?.getBoundingClientRect()
  if (rect) {
    const width = Math.max(rect.width, 250)
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))
    const spaceBelow = window.innerHeight - rect.bottom - 12
    const spaceAbove = rect.top - 12
    const openUp = spaceBelow < 180 && spaceAbove > spaceBelow
    menuWidth.value = width
    menuMaxHeight.value = Math.min(290, Math.max(120, openUp ? spaceAbove : spaceBelow))
    position.value = openUp
      ? { top: 'auto', bottom: `${window.innerHeight - rect.top + 5}px`, left: `${left}px` }
      : { top: `${rect.bottom + 5}px`, bottom: 'auto', left: `${left}px` }
  }
  open.value = true
  activeIndex.value = Math.max(0, index)
  void nextTick(() => optionButtons.value[activeIndex.value]?.focus())
}

function close(focusTrigger = false): void {
  open.value = false
  if (focusTrigger) void nextTick(() => button.value?.focus())
}

function toggle(): void {
  if (open.value) close()
  else openMenu()
}

function choose(value: string): void {
  emit('update:modelValue', value)
  close(true)
}

function setOptionButton(
  element: Element | ComponentPublicInstance | null,
  index: number
): void {
  if (element instanceof HTMLButtonElement) optionButtons.value[index] = element
}

function onTriggerKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    openMenu(selectedIndex.value)
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

function onMenuKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    close(true)
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const count = props.options.length
  if (count === 0) return
  const delta = event.key === 'ArrowDown' ? 1 : -1
  activeIndex.value = (activeIndex.value + delta + count) % count
  optionButtons.value[activeIndex.value]?.focus()
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!open.value) return
  const target = event.target
  if (target instanceof Node && (root.value?.contains(target) || menu.value?.contains(target))) {
    return
  }
  close()
}

function onViewportChange(event: Event): void {
  if (!open.value) return
  const target = event.target
  if (target instanceof Node && menu.value?.contains(target)) return
  close()
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  window.addEventListener('scroll', onViewportChange, true)
  window.addEventListener('resize', onViewportChange)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  window.removeEventListener('scroll', onViewportChange, true)
  window.removeEventListener('resize', onViewportChange)
})
</script>

<template>
  <div ref="root" class="todo-select" :class="`is-${props.variant}`">
    <button
      ref="button"
      type="button"
      class="todo-select__button"
      :class="{ 'is-open': open }"
      :aria-label="props.label"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :disabled="props.disabled"
      @click="toggle"
      @keydown="onTriggerKeydown"
    >
      <span>{{ selectedLabel }}</span>
      <ChevronDown :size="12" :stroke-width="1.7" />
    </button>

    <Teleport to="body">
      <ul
        v-if="open"
        ref="menu"
        class="todo-select__menu"
        :style="{
          top: position.top,
          bottom: position.bottom,
          left: position.left,
          width: `${menuWidth}px`,
          maxHeight: `${menuMaxHeight}px`
        }"
        role="listbox"
        :aria-label="props.label"
        @keydown="onMenuKeydown"
      >
      <li v-for="(option, index) in props.options" :key="option.value">
        <button
          :ref="(element) => setOptionButton(element, index)"
          type="button"
          role="option"
          :aria-selected="option.value === props.modelValue"
          :class="{ 'is-selected': option.value === props.modelValue }"
          @click="choose(option.value)"
        >
          <span>{{ option.label }}</span>
          <Check v-if="option.value === props.modelValue" :size="13" :stroke-width="1.8" />
        </button>
      </li>
      </ul>
    </Teleport>
  </div>
</template>

<style scoped>
.todo-select {
  position: relative;
  width: 208px;
  min-width: 0;
}

.todo-select__button {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.02em;
  text-align: left;
  transition:
    border-color 120ms var(--ease-out),
    color 120ms var(--ease-out);
}

.todo-select__button span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-select__button svg {
  flex: 0 0 auto;
  color: var(--text-faint);
  transition: transform 120ms var(--ease-out);
}

.todo-select__button:hover,
.todo-select__button.is-open {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-select__button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.todo-select__button.is-open svg {
  transform: rotate(180deg);
}

.todo-select__menu {
  position: fixed;
  z-index: 380;
  max-height: 290px;
  margin: 0;
  padding: 5px;
  overflow: auto;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: var(--shadow-popover);
  list-style: none;
}

.todo-select__menu li {
  margin: 0;
  padding: 0;
}

.todo-select__menu button {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 34px;
  padding: 0 10px;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.02em;
  text-align: left;
}

.todo-select__menu button:hover,
.todo-select__menu button:focus-visible {
  background: var(--surface-hover);
  color: var(--text);
  outline: none;
}

.todo-select__menu button.is-selected {
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
}

.todo-select__button:focus-visible {
  border-color: var(--accent);
  outline: none;
}

.todo-select.is-scifi .todo-select__button,
.todo-select.is-scifi .todo-select__menu,
.todo-select.is-scifi .todo-select__menu button {
  border-radius: 0;
}

.todo-select.is-scifi .todo-select__button.is-open {
  border-color: var(--accent);
}
</style>
