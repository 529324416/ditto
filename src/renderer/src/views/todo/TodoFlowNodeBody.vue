<script setup lang="ts">
import { computed } from 'vue'
import {
  formatTodoDue,
  todoPriorityLabel,
  type TodoTask
} from '@renderer/features/todo/model'
import TodoMilestoneBadge from './TodoMilestoneBadge.vue'

const props = defineProps<{
  task: TodoTask
  variant: 'business' | 'scifi'
  groupPath: string
  inputCount: number
  outputCount: number
  isHangar?: boolean
  selected?: boolean
}>()

const emit = defineEmits<{
  'connect-start': [event: PointerEvent, port: 'input' | 'output']
}>()

const badgeVariant = computed(() => (props.variant === 'scifi' ? 'scifi' : 'business'))
const priority = computed(() => todoPriorityLabel(props.task.priority))
const due = computed(() => formatTodoDue(props.task.dueDate))
const free = computed(() => props.inputCount === 0 && props.outputCount === 0)
const counts = computed(() =>
  free.value ? 'FREE NODE' : `${props.inputCount} IN / ${props.outputCount} OUT`
)
const overdue = computed(
  () =>
    props.task.status === 'open' &&
    Boolean(props.task.dueDate) &&
    (props.task.dueDate ?? '') < new Date().toISOString().slice(0, 10)
)

function start(event: PointerEvent, port: 'input' | 'output'): void {
  event.stopPropagation()
  event.preventDefault()
  emit('connect-start', event, port)
}
</script>

<template>
  <div
    class="flow-node__body"
    :class="{
      'is-hangar': isHangar,
      'is-milestone': task.isMilestone,
      'is-done': task.status === 'done'
    }"
  >
    <div
      v-if="isHangar"
      class="flow-node__decor"
      :class="{ 'is-milestone': task.isMilestone }"
      aria-hidden="true"
    >
      <template v-if="!task.isMilestone">
        <span class="flow-node__dots" />
        <span class="flow-node__slash" />
      </template>
      <span v-else class="flow-node__hatch" />
    </div>

    <header class="flow-node__head">
      <span class="flow-node__head-left">
        <span class="flow-node__state" :class="`is-${task.status}`">
          {{ task.status === 'done' ? 'DONE' : 'OPEN' }}
        </span>
        <span v-if="selected && isHangar" class="flow-node__selected">SELECTED</span>
      </span>
      <span class="flow-node__head-right">
        <span v-if="task.fixed" class="flow-node__fixed">FIXED</span>
        <TodoMilestoneBadge v-if="task.isMilestone" :variant="badgeVariant" />
      </span>
    </header>

    <strong class="flow-node__title" :title="task.title">{{ task.title }}</strong>

    <p v-if="!isHangar && task.notes.trim()" class="flow-node__notes" :title="task.notes">
      {{ task.notes }}
    </p>
    <p v-else-if="!isHangar" class="flow-node__notes is-empty">NO DESCRIPTION</p>

    <div class="flow-node__meta">
      <span class="flow-node__priority" :class="`is-${task.priority}`">{{ priority }}</span>
      <span class="flow-node__due" :class="{ 'is-overdue': overdue }">{{ due }}</span>
      <span v-if="groupPath" class="flow-node__group" :title="groupPath">{{ groupPath }}</span>
      <span v-if="isHangar && task.link" class="flow-node__link">LINK</span>
    </div>

    <footer v-if="!isHangar" class="flow-node__foot">
      <span>{{ counts }}</span>
      <span v-if="task.link" class="flow-node__link">LINK</span>
    </footer>

    <button
      type="button"
      class="flow-port flow-port--input"
      data-flow-port="input"
      :data-flow-node="task.id"
      aria-label="Drag from the input to connect a prerequisite"
      title="Input · drag from here or drop an output here"
      @pointerdown="start($event, 'input')"
      @click.stop
    >
      <span />
    </button>
    <button
      type="button"
      class="flow-port flow-port--output"
      data-flow-port="output"
      :data-flow-node="task.id"
      aria-label="Drag from the output to make this task a prerequisite"
      title="Output · drag to another task's input"
      @pointerdown="start($event, 'output')"
      @click.stop
    >
      <span />
    </button>
  </div>
</template>

<style scoped>
.flow-node__body {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: 100%;
  height: 100%;
  min-width: 0;
  padding: 16px 18px 14px;
  overflow: visible;
  color: var(--text);
  user-select: none;
}

.flow-node__head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
}

.flow-node__head-left {
  display: flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
}

.flow-node__selected {
  padding: 1px 4px;
  background: var(--accent);
  color: var(--surface);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.flow-node__head-right {
  display: flex;
  gap: 6px;
  align-items: center;
}

.flow-node__fixed {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.flow-node__state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.flow-node__state.is-open {
  color: var(--accent);
}

.flow-node__state.is-done {
  color: var(--text-muted);
}

.flow-node__title {
  display: -webkit-box;
  overflow: hidden;
  color: var(--text);
  font-size: 16px;
  font-weight: 500;
  line-height: 1.3;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.flow-node__notes {
  display: -webkit-box;
  min-height: 30px;
  margin: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.flow-node__notes.is-empty {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.flow-node__meta {
  display: flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.flow-node__priority {
  flex: none;
  padding: 1px 5px;
  border: 1px solid var(--line);
  color: var(--text-muted);
}

.flow-node__priority.is-high {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  color: var(--accent);
}

.flow-node__due {
  flex: none;
}

.flow-node__due.is-overdue {
  color: var(--danger);
}

.flow-node__group {
  overflow: hidden;
  color: var(--text-faint);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-node__foot {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding-top: 7px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.flow-node__link {
  flex: none;
  color: var(--accent);
}

.flow-node__body.is-done {
  opacity: 0.68;
}

.flow-port {
  position: absolute;
  top: 50%;
  z-index: 4;
  display: grid;
  width: 22px;
  height: 22px;
  border: 0;
  background: transparent;
  color: var(--accent);
  cursor: crosshair;
  place-items: center;
  transform: translateY(-50%);
}

.flow-port--input {
  left: -11px;
}

.flow-port--output {
  right: -11px;
}

.flow-port > span {
  display: block;
  width: 10px;
  height: 10px;
  border: 2px solid var(--accent);
  border-radius: 50%;
  background: var(--surface);
  transition:
    transform 120ms var(--ease-out),
    background 120ms var(--ease-out);
}

.flow-port:hover > span,
.flow-port:focus-visible > span {
  background: var(--accent);
  transform: scale(1.25);
}

.flow-port:focus-visible {
  outline: 1px solid var(--accent);
  outline-offset: -2px;
}

.flow-node__body.is-hangar {
  padding: 13px 22px 14px;
  gap: 7px;
  justify-content: space-between;
}

.flow-node__body.is-hangar > .flow-node__head,
.flow-node__body.is-hangar > .flow-node__title,
.flow-node__body.is-hangar > .flow-node__notes,
.flow-node__body.is-hangar > .flow-node__meta,
.flow-node__body.is-hangar > .flow-node__foot {
  position: relative;
  z-index: 1;
}

.flow-node__decor {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}

.flow-node__dots {
  position: absolute;
  top: 11px;
  right: 18px;
  width: 96px;
  height: 38px;
  background-image: radial-gradient(
    circle,
    rgb(var(--hg-ink-rgb) / 20%) 1px,
    transparent 1.2px
  );
  background-size: 10px 10px;
  opacity: 0.32;
  mask-image: linear-gradient(115deg, #000 20%, transparent 92%);
}

.flow-node__slash {
  position: absolute;
  bottom: 10px;
  left: 15px;
  width: 86px;
  height: 24px;
  background-image: repeating-linear-gradient(
    135deg,
    transparent 0 7px,
    rgb(var(--hg-ink-rgb) / 22%) 7px 8px
  );
  opacity: 0.26;
  mask-image: linear-gradient(90deg, #000, transparent);
}

.flow-node__decor::before {
  position: absolute;
  bottom: 13px;
  left: 16px;
  width: 44px;
  height: 21px;
  border-bottom: 1px solid rgb(var(--hg-ink-rgb) / 13%);
  border-left: 1px solid rgb(var(--hg-ink-rgb) / 13%);
  content: '';
}

.flow-node__decor::after {
  position: absolute;
  right: 18px;
  bottom: 16px;
  width: 36px;
  height: 1px;
  background: rgb(var(--hg-ink-rgb) / 12%);
  box-shadow: 0 -6px 0 rgb(var(--hg-ink-rgb) / 8%);
  content: '';
}

.flow-node__decor.is-milestone::before,
.flow-node__decor.is-milestone::after {
  display: none;
}

.flow-node__hatch {
  position: absolute;
  top: 7px;
  right: 82px;
  left: 60px;
  height: 22px;
  background-image: repeating-linear-gradient(
    45deg,
    transparent 0 8px,
    rgb(var(--hg-plate-rgb) / 92%) 8px 14px
  );
  opacity: 0.92;
  mask-image: linear-gradient(90deg, transparent, #000 8%, #000 90%, transparent);
}

.flow-node__body.is-hangar .flow-node__title {
  font-family: var(--font-mono);
  font-size: 15px;
  letter-spacing: 0.01em;
}

.flow-node__body.is-hangar .flow-node__priority {
  border: 0;
  background: var(--hg-soft-2);
  color: var(--hg-ink);
}

.flow-node__body.is-hangar .flow-node__foot {
  border-top-color: var(--hg-hair);
}

.flow-node__body.is-hangar .flow-port > span {
  border-color: var(--hg-ink);
  background: var(--hg-paper);
}

.flow-node__body.is-hangar .flow-port:hover > span {
  background: var(--hg-accent);
  border-color: var(--hg-accent);
}

.flow-node__body.is-hangar .flow-node__selected {
  background: var(--hg-accent);
  color: var(--hg-paper);
}

.flow-node__body.is-hangar.is-milestone {
  color: var(--hg-paper);
}

.flow-node__body.is-hangar.is-milestone .flow-node__state,
.flow-node__body.is-hangar.is-milestone .flow-node__title,
.flow-node__body.is-hangar.is-milestone .flow-node__priority,
.flow-node__body.is-hangar.is-milestone .flow-node__fixed {
  color: var(--hg-paper);
}

.flow-node__body.is-hangar.is-milestone .flow-node__notes,
.flow-node__body.is-hangar.is-milestone .flow-node__meta,
.flow-node__body.is-hangar.is-milestone .flow-node__foot {
  color: rgb(var(--hg-plate-rgb) / 66%);
}

.flow-node__body.is-hangar.is-milestone .flow-node__priority {
  background: rgb(var(--hg-plate-rgb) / 12%);
}

.flow-node__body.is-hangar.is-milestone .flow-node__foot {
  border-top-color: rgb(var(--hg-plate-rgb) / 18%);
}

.flow-node__body.is-hangar.is-milestone .flow-port > span {
  border-color: var(--hg-paper);
  background: var(--hg-ink);
}
</style>
