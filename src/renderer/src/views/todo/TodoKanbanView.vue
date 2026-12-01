<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUpRight, Plus } from '@lucide/vue'
import type { TodoFocusBucket, TodoFocusItem } from '@renderer/features/todo/focus'
import {
  canTodoKanbanDrop,
  isTodoKanbanAddBucket,
  todoKanbanDropDueDate
} from '@renderer/features/todo/kanban'
import { formatTodoDue, todoNotesPreview, todoPriorityLabel } from '@renderer/features/todo/model'
import { useTodoKanban } from '@renderer/features/todo/useTodoKanban'
import { useTodoStore } from '@renderer/features/todo/store'
import { notify } from '@renderer/stores/notices'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  openTask: [id: string, projectId: string]
  addTask: [columnId: TodoFocusBucket]
}>()

function canAdd(columnId: TodoFocusBucket): boolean {
  return isTodoKanbanAddBucket(columnId)
}

const { data } = useTodoKanban()
const store = useTodoStore()

const draggingItem = ref<TodoFocusItem | null>(null)
const dropTarget = ref<TodoFocusBucket | null>(null)
// A drag ends with a mouseup; suppress the click that could otherwise open the
// card or the column's add modal.
let lastDragAt = 0

function isDropColumn(columnId: TodoFocusBucket): boolean {
  return canTodoKanbanDrop(columnId)
}

function onDragStart(item: TodoFocusItem, event: DragEvent): void {
  draggingItem.value = item
  lastDragAt = Date.now()
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', item.id)
}

function onDragEnd(): void {
  draggingItem.value = null
  dropTarget.value = null
  lastDragAt = Date.now()
}

function onDragOver(columnId: TodoFocusBucket, event: DragEvent): void {
  if (!draggingItem.value || !canTodoKanbanDrop(columnId)) {
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none'
    return
  }
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dropTarget.value = columnId
}

function onDragLeave(columnId: TodoFocusBucket, event: DragEvent): void {
  const current = event.currentTarget as HTMLElement | null
  const related = event.relatedTarget as Node | null
  if (current && related && current.contains(related)) return
  if (dropTarget.value === columnId) dropTarget.value = null
}

function onDrop(columnId: TodoFocusBucket, event: DragEvent): void {
  event.preventDefault()
  const item = draggingItem.value
  dropTarget.value = null
  lastDragAt = Date.now()
  if (!item) return
  // A Calendar-marked Task carries a manual date reminder: the drag is allowed
  // to start, but dropping it must not rewrite its due date. The board never
  // optimistically moves the card, so it simply falls back to its column.
  if (item.markCalendar) {
    notify({
      level: 'warning',
      title: 'CALENDAR TASK LOCKED',
      message: `“${item.title}” is marked on the Calendar; its due date cannot be changed by dragging in KANBAN. Clear CALENDAR REMINDER in TASK SETTINGS to move it.`,
      source: 'tasks'
    })
    return
  }
  if (!canTodoKanbanDrop(columnId)) return
  // Same-column drops are not a re-sort gesture; keep the current due date.
  if (item.bucket === columnId) return
  store.updateNode(item.id, { dueDate: todoKanbanDropDueDate(columnId) })
}

const boardSummary = computed(() => [
  { label: 'OPEN', value: data.value.open },
  { label: 'OVERDUE', value: data.value.overdue },
  { label: 'DUE TODAY', value: data.value.dueToday },
  { label: 'DONE TODAY', value: data.value.completedToday }
])

function dueLabel(item: TodoFocusItem): string {
  if (item.dueDate) return `DUE ${formatTodoDue(item.dueDate)}`
  return `START ${formatTodoDue(item.effectiveStart)}`
}

function openTask(item: TodoFocusItem): void {
  if (Date.now() - lastDragAt < 250) return
  emit('openTask', item.id, item.projectId)
}

function addTask(columnId: TodoFocusBucket): void {
  if (Date.now() - lastDragAt < 250) return
  emit('addTask', columnId)
}
</script>

<template>
  <section class="todo-kanban" :class="`is-${props.variant}`">
    <header class="kanban-head">
      <div>
        <div class="kanban-kicker">
          <span>// KANBAN</span>
          <span>ACTIVE PROJECTS / PRIORITY + DUE</span>
        </div>
        <h1>Kanban<em>今日优先级</em></h1>
        <p>
          按截止时间分列，列内使用优先级与紧迫度混合评分排序。拖拽卡片到其他列可改截止日期，点击卡片进入编辑；OVERDUE
          只能移出，标记 CALENDAR 的任务拖拽后会回到原列并提示。
        </p>
      </div>
      <div class="kanban-summary">
        <div v-for="item in boardSummary" :key="item.label">
          <span>{{ item.label }}</span>
          <strong>{{ item.value }}</strong>
        </div>
      </div>
    </header>

    <div class="kanban-board" role="list" aria-label="Kanban board">
      <section
        v-for="column in data.columns"
        :key="column.id"
        class="kanban-column"
        :class="[
          `is-${column.id}`,
          {
            'is-drop-ready': draggingItem && isDropColumn(column.id),
            'is-drop-target': dropTarget === column.id
          }
        ]"
        role="listitem"
        :aria-label="`${column.label} tasks`"
        @dragover="onDragOver(column.id, $event)"
        @dragleave="onDragLeave(column.id, $event)"
        @drop="onDrop(column.id, $event)"
      >
        <header class="kanban-column__head">
          <div>
            <strong role="heading" aria-level="2">{{ column.label }}</strong>
            <span>{{ column.hint }}</span>
          </div>
          <span class="kanban-column__count">{{ column.items.length }}</span>
        </header>

        <div class="kanban-column__list">
          <button
            v-for="item in column.items"
            :key="item.id"
            type="button"
            class="kanban-card"
            :class="{ 'is-dragging': draggingItem?.id === item.id }"
            draggable="true"
            @click="openTask(item)"
            @dragstart="onDragStart(item, $event)"
            @dragend="onDragEnd"
          >
            <span class="kanban-card__head">
              <span class="kanban-card__priority" :class="`is-${item.priority}`">
                {{ todoPriorityLabel(item.priority) }}
              </span>
              <span class="kanban-card__score">FOCUS {{ item.score }}</span>
            </span>
            <strong class="kanban-card__title">{{ item.title }}</strong>
            <span class="kanban-card__project">{{ item.projectTitle }}</span>
            <span class="kanban-card__due">{{ dueLabel(item) }}</span>
            <span v-if="item.notes" class="kanban-card__notes">
              {{ todoNotesPreview(item.notes, 140) }}
            </span>
            <span class="kanban-card__open">
              OPEN IN EDIT
              <ArrowUpRight :size="10" :stroke-width="1.6" />
            </span>
          </button>

          <div v-if="!column.items.length && !canAdd(column.id)" class="kanban-column__empty">
            NO TASKS
          </div>

          <button
            v-if="canAdd(column.id)"
            type="button"
            class="kanban-add"
            :aria-label="`Add task to ${column.label}`"
            :title="`Add task to ${column.label}`"
            @click="addTask(column.id)"
          >
            <Plus :size="22" :stroke-width="1.8" />
          </button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.todo-kanban {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}

.kanban-head {
  display: flex;
  flex: 0 0 auto;
  gap: 22px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 2px 0 12px;
  border-bottom: 1px solid var(--line);
}

.kanban-kicker {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.05em;
}

.kanban-kicker span:first-child {
  color: var(--accent);
}

.kanban-head h1 {
  display: flex;
  gap: 13px;
  align-items: baseline;
  margin: 8px 0 6px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(34px, 4vw, 52px);
  font-weight: 500;
  letter-spacing: -0.045em;
  line-height: 0.95;
}

.kanban-head h1 em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 14px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.kanban-head p {
  max-width: 660px;
  margin: 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.7;
}

.kanban-summary {
  display: flex;
  gap: 18px;
  align-items: flex-end;
  padding-bottom: 2px;
}

.kanban-summary div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: flex-end;
}

.kanban-summary span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.kanban-summary strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 400;
  line-height: 1;
}

.kanban-board {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(6, minmax(200px, 1fr));
  gap: 10px;
  width: 100%;
  min-width: 0;
  min-height: 0;
  overflow-x: auto;
  overflow-y: hidden;
  padding-bottom: 2px;
}

.kanban-column {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
  transition:
    border-color 120ms var(--ease-out),
    background-color 120ms var(--ease-out);
}

.todo-kanban.is-scifi .kanban-column {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 66%, transparent);
}

.kanban-column.is-overdue {
  border-top-color: color-mix(in srgb, var(--danger) 60%, var(--line));
}

.kanban-column.is-today {
  border-top-color: color-mix(in srgb, var(--accent) 70%, var(--line));
}

.kanban-column.is-drop-ready {
  border-color: color-mix(in srgb, var(--accent) 38%, var(--line));
}

.kanban-column.is-drop-target {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 7%, var(--surface));
}

.kanban-column.is-drop-target .kanban-column__list {
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.kanban-column__head {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 11px 12px;
  border-bottom: 1px solid var(--line-soft);
}

.kanban-column__head > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.kanban-column__head strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kanban-column__head span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.kanban-column__count {
  display: grid;
  flex: 0 0 auto;
  min-width: 22px;
  height: 22px;
  border: 1px solid var(--line);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  place-items: center;
}

.kanban-column.is-overdue .kanban-column__count {
  border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
  color: var(--danger);
}

.kanban-column.is-today .kanban-column__count {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  color: var(--accent);
}

.kanban-column__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  padding: 9px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.kanban-card {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  padding: 11px;
  border: 1px solid var(--line);
  border-radius: 2px;
  background: color-mix(in srgb, var(--surface) 78%, var(--surface-hover));
  color: var(--text);
  text-align: left;
}

.todo-kanban.is-scifi .kanban-card {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 72%, transparent);
}

.kanban-card:hover {
  border-color: var(--accent);
  background: var(--surface-hover);
}

.kanban-card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.kanban-card[draggable='true'] {
  cursor: grab;
}

.kanban-card[draggable='true']:active {
  cursor: grabbing;
}

.kanban-card.is-dragging {
  opacity: 0.45;
}

.kanban-card__head {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: space-between;
}

.kanban-card__priority {
  padding: 2px 5px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.02em;
}

.kanban-card__priority.is-high {
  border-color: color-mix(in srgb, var(--danger) 55%, var(--line));
  color: var(--danger);
}

.kanban-card__priority.is-low {
  color: var(--text-faint);
}

.kanban-card__score {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  white-space: nowrap;
}

.kanban-card__title {
  overflow-wrap: anywhere;
  color: var(--text-soft);
  font-size: 15px;
  font-weight: 500;
  line-height: 1.35;
}

.kanban-card__project,
.kanban-card__due {
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kanban-card__due {
  color: var(--text-faint);
}

.kanban-card__notes {
  display: -webkit-box;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.5;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.kanban-card__open {
  display: flex;
  gap: 3px;
  align-items: center;
  margin-top: 2px;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.kanban-column__empty {
  display: grid;
  flex: 1;
  min-height: 80px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  place-items: center;
}

.kanban-add {
  display: grid;
  flex: 0 0 auto;
  width: 100%;
  min-height: 88px;
  padding: 0;
  border: 1px dashed var(--line-strong);
  border-radius: 2px;
  background: transparent;
  color: var(--accent);
  place-items: center;
  transition:
    border-color 140ms var(--ease-out),
    background-color 140ms var(--ease-out);
}

.kanban-add:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}

.kanban-add:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.todo-kanban.is-scifi .kanban-add {
  border-radius: 0;
}

.todo-kanban.is-scifi .kanban-head h1 {
  color: transparent;
  font-family: var(--font-display);
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-kanban.is-scifi .kanban-head h1 em {
  color: var(--text-muted);
  -webkit-text-stroke: 0;
}

@media (max-width: 1100px) {
  .kanban-summary {
    display: none;
  }
}
</style>
