<script setup lang="ts">
/**
 * Themed font-family picker for the Notes settings.
 *
 * The trigger is a button, not a text field, so typing and choosing never fight:
 * opening the panel shows a dedicated search box over a filtered list. The list
 * is the app-run font snapshot (see `font-catalog.ts`), so filtering stays local
 * and instant. A typed family that is not installed is offered as a custom row,
 * which keeps the previous "type any family" escape hatch.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Check, ChevronDown } from '@lucide/vue'
import { filterFontFamilies } from '@renderer/features/notes/editor-fonts'

interface PickerRow {
  value: string
  label: string
  kind: 'empty' | 'font' | 'custom'
}

const props = withDefaults(
  defineProps<{
    value: string
    options: readonly string[]
    label: string
    emptyLabel?: string
  }>(),
  { emptyLabel: 'Theme default' }
)

const emit = defineEmits<{ 'update:value': [string] }>()

const open = ref(false)
const query = ref('')
const activeIndex = ref(0)
const placement = ref<'below' | 'above'>('below')
const panelStyle = ref<Record<string, string>>({})
const triggerRef = ref<HTMLButtonElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)

const filtered = computed(() => filterFontFamilies(props.options, query.value))
const typedFamily = computed(() => {
  const typed = query.value.trim()
  if (!typed) return ''
  return props.options.some((name) => name.toLowerCase() === typed.toLowerCase()) ? '' : typed
})

const rows = computed<PickerRow[]>(() => {
  const result: PickerRow[] = [{ value: '', label: props.emptyLabel, kind: 'empty' }]
  for (const name of filtered.value) {
    result.push({ value: name, label: name, kind: 'font' })
  }
  if (typedFamily.value) {
    result.push({ value: typedFamily.value, label: typedFamily.value, kind: 'custom' })
  }
  return result
})

function familyStyle(row: PickerRow): Record<string, string> | undefined {
  if (row.kind !== 'font') return undefined
  return { fontFamily: `"${row.label.replace(/"/g, '')}"` }
}

/** Position the teleported panel against the trigger, flipping when needed. */
function updatePosition(): void {
  const rect = triggerRef.value?.getBoundingClientRect()
  if (!rect) return
  const spaceBelow = window.innerHeight - rect.bottom - 10
  const spaceAbove = rect.top - 10
  const placeAbove = spaceBelow < 220 && spaceAbove > spaceBelow
  const available = placeAbove ? spaceAbove : spaceBelow
  placement.value = placeAbove ? 'above' : 'below'
  panelStyle.value = {
    left: `${Math.round(rect.left)}px`,
    top: `${Math.round(placeAbove ? rect.top - 4 : rect.bottom + 4)}px`,
    width: `${Math.round(rect.width)}px`,
    maxHeight: `${Math.round(Math.min(320, Math.max(140, available)))}px`
  }
}

function scrollActiveIntoView(): void {
  void nextTick(() => {
    panelRef.value
      ?.querySelector<HTMLElement>('.notes-font-picker__option.is-active')
      ?.scrollIntoView({ block: 'nearest' })
  })
}

function onDocPointerDown(event: PointerEvent): void {
  const target = event.target as Node | null
  if (panelRef.value?.contains(target) || triggerRef.value?.contains(target)) return
  close()
}

function openPanel(): void {
  if (open.value) return
  updatePosition()
  open.value = true
  query.value = ''
  const current = rows.value.findIndex((row) => row.value === props.value)
  activeIndex.value = Math.max(0, current)
  window.addEventListener('pointerdown', onDocPointerDown, true)
  window.addEventListener('scroll', updatePosition, true)
  window.addEventListener('resize', updatePosition)
  void nextTick(() => {
    inputRef.value?.focus()
    scrollActiveIntoView()
  })
}

function close(): void {
  if (!open.value) return
  open.value = false
  window.removeEventListener('pointerdown', onDocPointerDown, true)
  window.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('resize', updatePosition)
}

function select(value: string): void {
  close()
  if (value !== props.value) emit('update:value', value)
  triggerRef.value?.focus()
}

function move(delta: number): void {
  const count = rows.value.length
  if (count === 0) return
  activeIndex.value = (activeIndex.value + delta + count) % count
  scrollActiveIntoView()
}

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    const row = rows.value[activeIndex.value]
    if (row) select(row.value)
    return
  }
  if (event.key === 'Escape') {
    // Closing the picker must not also close the settings modal.
    event.preventDefault()
    event.stopPropagation()
    close()
    triggerRef.value?.focus()
  }
}

function onTriggerKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    openPanel()
  }
}

watch(query, () => {
  activeIndex.value = 0
})

onBeforeUnmount(close)
</script>

<template>
  <span class="notes-font-picker">
    <button
      ref="triggerRef"
      type="button"
      class="notes-font-picker__trigger"
      :class="{ 'is-open': open, 'is-empty': !value }"
      :aria-label="label"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="openPanel"
      @keydown="onTriggerKeydown"
    >
      <span class="notes-font-picker__value">{{ value || emptyLabel }}</span>
      <ChevronDown class="notes-font-picker__chevron" :size="13" :stroke-width="1.8" />
    </button>

    <Teleport to="body">
      <div
        v-if="open"
        ref="panelRef"
        class="notes-font-picker__panel"
        :class="`is-${placement}`"
        :style="panelStyle"
        role="listbox"
        :aria-label="label"
      >
        <div class="notes-font-picker__search-row">
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            class="notes-font-picker__search"
            placeholder="Search installed fonts…"
            spellcheck="false"
            autocomplete="off"
            :aria-label="`${label} search`"
            @keydown="onSearchKeydown"
          />
        </div>
        <div class="notes-font-picker__list">
          <button
            v-for="(row, index) in rows"
            :key="`${row.kind}:${row.value}`"
            type="button"
            class="notes-font-picker__option"
            :class="{
              'is-active': index === activeIndex,
              'is-current': row.kind !== 'custom' && row.value === value,
              'is-empty': row.kind === 'empty',
              'is-custom': row.kind === 'custom'
            }"
            role="option"
            :aria-selected="row.kind !== 'custom' && row.value === value"
            @pointerdown.prevent
            @pointermove="activeIndex = index"
            @click="select(row.value)"
          >
            <span class="notes-font-picker__option-label" :style="familyStyle(row)">
              {{ row.label }}
            </span>
            <Check
              v-if="row.kind !== 'custom' && row.value === value"
              class="notes-font-picker__check"
              :size="12"
              :stroke-width="2"
            />
            <span v-else-if="row.kind === 'custom'" class="notes-font-picker__use">USE</span>
          </button>
          <p v-if="filtered.length === 0 && !typedFamily" class="notes-font-picker__empty">
            No installed font matches.
          </p>
        </div>
      </div>
    </Teleport>
  </span>
</template>
