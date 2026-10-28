<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight } from '@lucide/vue'
import type { TodoFocusItem } from '@renderer/features/todo/focus'
import { formatTodoDue, todoPriorityLabel } from '@renderer/features/todo/model'
import { useTodoFocus } from '@renderer/features/todo/useTodoFocus'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const { data } = useTodoFocus()

const items = computed(() => data.value.items.slice(0, 3))

function timing(item: TodoFocusItem): string {
  if (item.dueDate) return `DUE ${formatTodoDue(item.dueDate)}`
  if (item.startedToday) return 'START TODAY'
  return `START ${formatTodoDue(item.effectiveStart)}`
}
</script>

<template>
  <article class="task-focus-widget" :class="`is-${props.variant}`">
    <header class="task-focus-widget__head">
      <div>
        <span class="task-focus-widget__kicker">TASK FOCUS</span>
        <span class="task-focus-widget__zh">今日任务</span>
      </div>
      <span class="task-focus-widget__open">{{ data.open }} OPEN</span>
    </header>

    <div class="task-focus-widget__metrics">
      <div class="is-overdue"><span>OVERDUE</span><strong>{{ data.overdue }}</strong></div>
      <div class="is-today"><span>DUE TODAY</span><strong>{{ data.dueToday }}</strong></div>
      <div class="is-start"><span>START TODAY</span><strong>{{ data.startToday }}</strong></div>
      <div class="is-done"><span>DONE TODAY</span><strong>{{ data.completedToday }}</strong></div>
    </div>

    <div v-if="items.length" class="task-focus-widget__list">
      <div v-for="item in items" :key="item.id" class="task-focus-widget__item">
        <span class="task-focus-widget__priority" :class="`is-${item.priority}`">
          {{ todoPriorityLabel(item.priority) }}
        </span>
        <div class="task-focus-widget__copy">
          <strong>{{ item.title }}</strong>
          <span>{{ item.projectTitle }} / {{ timing(item) }}</span>
        </div>
      </div>
    </div>
    <div v-else class="task-focus-widget__empty">
      <strong>NO DATED TASKS</strong>
      <span>Use KANBAN to review the unscheduled backlog.</span>
    </div>

    <footer class="task-focus-widget__foot">
      <span class="task-focus-widget__action">
        OPEN KANBAN
        <ArrowUpRight :size="12" :stroke-width="1.6" />
      </span>
      <span>{{ data.next7 }} NEXT 7D</span>
    </footer>
  </article>
</template>

<style scoped>
.task-focus-widget {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  min-height: 0;
  padding: 15px 16px;
}

.task-focus-widget__head {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: baseline;
  justify-content: space-between;
}

.task-focus-widget__head > div {
  display: flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}

.task-focus-widget__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
  white-space: nowrap;
}

.task-focus-widget__zh {
  color: var(--text-faint);
  font-size: 10px;
  white-space: nowrap;
}

.task-focus-widget__open {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
  white-space: nowrap;
}

.task-focus-widget__metrics {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.task-focus-widget__metrics div {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  padding: 7px 9px;
  border: 1px solid var(--line-soft);
  background: color-mix(in srgb, var(--surface) 65%, transparent);
}

.task-focus-widget__metrics span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.task-focus-widget__metrics strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 400;
  line-height: 1;
}

.task-focus-widget__metrics .is-overdue strong {
  color: var(--danger);
}

.task-focus-widget__metrics .is-today strong {
  color: var(--accent);
}

.task-focus-widget__metrics .is-start strong {
  color: var(--accent-focus);
}

.task-focus-widget__metrics .is-done strong {
  color: var(--success);
}

.task-focus-widget__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border-top: 1px solid var(--line-soft);
}

.task-focus-widget__item {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  padding: 8px 0;
  border-bottom: 1px solid var(--line-soft);
}

.task-focus-widget__priority {
  flex: 0 0 auto;
  padding: 2px 5px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.02em;
}

.task-focus-widget__priority.is-high {
  border-color: color-mix(in srgb, var(--danger) 50%, var(--line));
  color: var(--danger);
}

.task-focus-widget__priority.is-low {
  color: var(--text-faint);
}

.task-focus-widget__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.task-focus-widget__copy strong {
  overflow: hidden;
  color: var(--text-soft);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-focus-widget__copy span {
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-focus-widget__empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-height: 72px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-muted);
  text-align: center;
}

.task-focus-widget__empty strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.task-focus-widget__empty span {
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1.5;
}

.task-focus-widget__foot {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding-top: 2px;
}

.task-focus-widget__action {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.task-focus-widget__foot > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.task-focus-widget.is-scifi .task-focus-widget__kicker,
.task-focus-widget.is-scifi .task-focus-widget__action {
  color: var(--accent);
}

.task-focus-widget.is-scifi .task-focus-widget__metrics div {
  border-color: color-mix(in srgb, var(--text) 12%, transparent);
  background: color-mix(in srgb, var(--surface) 52%, transparent);
}

.task-focus-widget.is-scifi .task-focus-widget__metrics strong {
  font-family: var(--font-mono);
  font-weight: 400;
}

.task-focus-widget.is-scifi .task-focus-widget__item:nth-child(3) {
  display: none;
}

@media (max-height: 760px) {
  .task-focus-widget {
    gap: 8px;
  }

  .task-focus-widget__item {
    padding: 5px 0;
  }

  .task-focus-widget__item:nth-child(3) {
    display: none;
  }
}
</style>
