<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from '@lucide/vue'
import { localDateISO } from '@renderer/features/todo/model'

const props = defineProps<{
  modelValue: string
  variant: 'business' | 'scifi'
  label: string
  wide?: boolean
  clearable?: boolean
  disabled?: boolean
  align?: 'left' | 'right'
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const MONTHS = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER'
] as const
const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const popover = ref<HTMLElement | null>(null)
const position = ref({ top: 0, left: 0 })
const viewYear = ref(new Date().getFullYear())
const viewMonth = ref(new Date().getMonth())
const today = localDateISO()

const displayValue = computed(() => props.modelValue || 'SELECT DATE')
const monthLabel = computed(() => `${MONTHS[viewMonth.value]} ${viewYear.value}`)

const calendarDays = computed(() => {
  const first = new Date(viewYear.value, viewMonth.value, 1)
  const offset = (first.getDay() + 6) % 7
  const start = new Date(viewYear.value, viewMonth.value, 1 - offset)
  const result: Array<{
    date: string
    day: number
    inMonth: boolean
    isToday: boolean
    isSelected: boolean
  }> = []

  for (let index = 0; index < 42; index++) {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    const key = dateKey(date)
    result.push({
      date: key,
      day: date.getDate(),
      inMonth: date.getMonth() === viewMonth.value,
      isToday: key === today,
      isSelected: key === props.modelValue
    })
  }

  return result
})

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)))
  return Number.isNaN(date.getTime()) ? null : date
}

function syncView(): void {
  const selected = parseDate(props.modelValue)
  const date = selected ?? parseDate(today) ?? new Date()
  viewYear.value = date.getFullYear()
  viewMonth.value = date.getMonth()
}

function openPicker(): void {
  syncView()
  open.value = true
  void nextTick(updatePosition)
}

function updatePosition(): void {
  const trigger = button.value
  if (!trigger) return
  const rect = trigger.getBoundingClientRect()
  const width = popover.value?.offsetWidth || 252
  const height = popover.value?.offsetHeight || 330
  const margin = 8
  let left = props.align === 'right' ? rect.right - width : rect.left
  left = Math.min(Math.max(margin, left), Math.max(margin, window.innerWidth - width - margin))
  let top = rect.bottom + 5
  if (top + height > window.innerHeight - margin) {
    top = Math.max(margin, rect.top - height - 5)
  }
  position.value = { top, left }
}

function onViewportChange(): void {
  if (open.value) updatePosition()
}

function close(focusTrigger = false): void {
  open.value = false
  if (focusTrigger) void nextTick(() => button.value?.focus())
}

function toggle(): void {
  if (props.disabled) return
  if (open.value) close()
  else openPicker()
}

function shiftMonth(delta: number): void {
  const next = new Date(viewYear.value, viewMonth.value + delta, 1)
  viewYear.value = next.getFullYear()
  viewMonth.value = next.getMonth()
}

function shiftYear(delta: number): void {
  viewYear.value += delta
}

function choose(date: string): void {
  emit('update:modelValue', date)
  close(true)
}

function chooseToday(): void {
  const date = parseDate(today)
  if (date) {
    viewYear.value = date.getFullYear()
    viewMonth.value = date.getMonth()
  }
  choose(today)
}

function clearDate(): void {
  emit('update:modelValue', '')
  close(true)
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!open.value) return
  const target = event.target
  if (target instanceof Node && (root.value?.contains(target) || popover.value?.contains(target))) {
    return
  }
  close()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  event.preventDefault()
  close(true)
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
})
</script>

<template>
  <div
    ref="root"
    class="todo-date-picker"
    :class="[
      `is-${props.variant}`,
      { 'is-wide': props.wide, 'is-align-right': props.align === 'right' }
    ]"
    @keydown="onKeydown"
  >
    <button
      ref="button"
      type="button"
      class="todo-date-picker__button"
      :class="{ 'is-open': open }"
      :aria-label="props.label"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :disabled="props.disabled"
      @click="toggle"
    >
      <Calendar :size="13" :stroke-width="1.5" />
      <span>{{ displayValue }}</span>
      <ChevronDown :size="11" :stroke-width="1.7" />
    </button>

    <Teleport to="body">
      <div
        v-if="open"
        ref="popover"
        class="todo-date-picker__popover"
        :style="{ top: `${position.top}px`, left: `${position.left}px` }"
        role="dialog"
        :aria-label="`${props.label}: ${monthLabel}`"
        @keydown="onKeydown"
      >
      <header class="todo-date-picker__head">
        <button type="button" aria-label="Previous year" @click="shiftYear(-1)">
          <ChevronsLeft :size="13" :stroke-width="1.6" />
        </button>
        <button type="button" aria-label="Previous month" @click="shiftMonth(-1)">
          <ChevronLeft :size="14" :stroke-width="1.6" />
        </button>
        <strong>{{ monthLabel }}</strong>
        <button type="button" aria-label="Next month" @click="shiftMonth(1)">
          <ChevronRight :size="14" :stroke-width="1.6" />
        </button>
        <button type="button" aria-label="Next year" @click="shiftYear(1)">
          <ChevronsRight :size="13" :stroke-width="1.6" />
        </button>
      </header>

      <div class="todo-date-picker__weekdays" aria-hidden="true">
        <span v-for="weekday in WEEKDAYS" :key="weekday">{{ weekday }}</span>
      </div>

      <div class="todo-date-picker__grid">
        <button
          v-for="day in calendarDays"
          :key="day.date"
          type="button"
          class="todo-date-picker__day"
          :class="{
            'is-outside': !day.inMonth,
            'is-today': day.isToday,
            'is-selected': day.isSelected
          }"
          :aria-label="day.date"
          @click="choose(day.date)"
        >
          {{ day.day }}
        </button>
      </div>

      <footer class="todo-date-picker__footer">
        <span>{{ today }}</span>
        <div class="todo-date-picker__actions">
          <button v-if="props.clearable" type="button" @click="clearDate">CLEAR</button>
          <button type="button" @click="chooseToday">TODAY</button>
        </div>
      </footer>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.todo-date-picker {
  position: relative;
  width: 132px;
  min-width: 0;
}

.todo-date-picker.is-wide {
  width: 100%;
}

.todo-date-picker__button {
  display: flex;
  gap: 7px;
  align-items: center;
  width: 100%;
  height: 30px;
  padding: 0 8px;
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

.todo-date-picker__button > span {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-date-picker__button svg {
  flex: 0 0 auto;
  color: var(--text-faint);
}

.todo-date-picker__button:hover,
.todo-date-picker__button.is-open {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-date-picker__button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.todo-date-picker__popover {
  position: fixed;
  z-index: 200;
  width: 252px;
  padding: 10px;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: var(--shadow-popover);
}

.todo-date-picker__head {
  display: flex;
  gap: 4px;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--line-soft);
}

.todo-date-picker__head strong {
  flex: 1;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.04em;
  text-align: center;
}

.todo-date-picker__head button {
  display: grid;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  place-items: center;
}

.todo-date-picker__head button:hover {
  border-color: var(--accent);
  color: var(--text);
}

.todo-date-picker__weekdays,
.todo-date-picker__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 2px;
}

.todo-date-picker__weekdays {
  padding: 9px 0 5px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  text-align: center;
}

.todo-date-picker__grid {
  gap: 3px;
}

.todo-date-picker__day {
  display: grid;
  width: 100%;
  height: 28px;
  border: 1px solid transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  place-items: center;
}

.todo-date-picker__day:hover {
  border-color: var(--line);
  background: var(--surface-hover);
  color: var(--text);
}

.todo-date-picker__day.is-outside {
  color: var(--text-faint);
  opacity: 0.5;
}

.todo-date-picker__day.is-today {
  border-color: var(--accent);
  color: var(--accent);
}

.todo-date-picker__day.is-selected {
  border-color: var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.todo-date-picker__footer {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  margin-top: 9px;
  padding-top: 8px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
}

.todo-date-picker__footer button {
  min-height: 24px;
  padding: 0 8px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.todo-date-picker__footer button:hover {
  border-color: var(--accent);
  color: var(--text);
}

.todo-date-picker__actions {
  display: flex;
  gap: 5px;
  align-items: center;
}

.todo-date-picker__button:focus-visible {
  border-color: var(--accent);
  outline: none;
}

.todo-date-picker.is-scifi .todo-date-picker__button,
.todo-date-picker.is-scifi .todo-date-picker__popover,
.todo-date-picker.is-scifi .todo-date-picker__day,
.todo-date-picker.is-scifi .todo-date-picker__head button,
.todo-date-picker.is-scifi .todo-date-picker__footer button {
  border-radius: 0;
}

.todo-date-picker.is-scifi .todo-date-picker__button.is-open {
  border-color: var(--accent);
}

.todo-date-picker.is-scifi .todo-date-picker__day.is-selected {
  background: var(--accent-focus);
  border-color: var(--accent-focus);
}
</style>
