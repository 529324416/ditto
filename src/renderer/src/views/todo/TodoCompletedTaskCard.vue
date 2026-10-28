<script setup lang="ts">
import { computed } from 'vue'
import { todoPriorityLabel, type TodoTask } from '@renderer/features/todo/model'

const props = defineProps<{
  task: TodoTask
  variant: 'business' | 'scifi'
  projectTitle: string
  collection: string | null
  archived: boolean
}>()

const emit = defineEmits<{
  reopen: []
}>()

const priority = computed(() => todoPriorityLabel(props.task.priority))
const expectedStart = computed(() => props.task.dueStartDate ?? 'CREATED DATE')
</script>

<template>
  <article class="completed-task" :class="`is-${props.variant}`">
    <header class="completed-task__head">
      <span class="completed-task__badge">COMPLETED / READ-ONLY</span>
      <h3>{{ props.task.title }}</h3>
      <p v-if="props.task.notes" class="completed-task__notes">{{ props.task.notes }}</p>
      <p v-else class="completed-task__notes is-empty">NO NOTES</p>
    </header>

    <dl class="completed-task__meta">
      <div><dt>PRIORITY</dt><dd>{{ priority }}</dd></div>
      <div><dt>PROJECT</dt><dd>{{ props.projectTitle || 'NO PROJECT' }}</dd></div>
      <div><dt>COLLECTION</dt><dd>{{ props.collection ?? 'NO COLLECTION' }}</dd></div>
      <div><dt>CREATED</dt><dd>{{ props.task.createdDate }}</dd></div>
      <div><dt>EXPECTED START</dt><dd>{{ expectedStart }}</dd></div>
      <div><dt>EXPECTED END</dt><dd>{{ props.task.dueDate ?? '—' }}</dd></div>
      <div><dt>COMPLETED</dt><dd>{{ props.task.completedDate ?? '—' }}</dd></div>
    </dl>

    <footer class="completed-task__foot">
      <button
        v-if="!props.archived"
        type="button"
        class="completed-task__reopen"
        @click="emit('reopen')"
      >
        REOPEN TO EDIT
      </button>
      <span v-else class="completed-task__archived">ARCHIVED PROJECT / VIEW ONLY</span>
    </footer>
  </article>
</template>

<style scoped>
.completed-task {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--surface) 82%, var(--surface-hover));
}

.completed-task.is-scifi {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 70%, transparent);
}

.completed-task__head {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.completed-task__badge {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.completed-task__head h3 {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--text);
  font-size: 15px;
  font-weight: 500;
  line-height: 1.4;
}

.completed-task__notes {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--text-soft);
  font-size: 11px;
  line-height: 1.6;
  white-space: pre-wrap;
}

.completed-task__notes.is-empty {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
}

.completed-task__meta {
  display: flex;
  flex-direction: column;
  margin: 0;
  border-top: 1px solid var(--line-soft);
}

.completed-task__meta div {
  display: flex;
  gap: 10px;
  align-items: baseline;
  justify-content: space-between;
  padding: 7px 0;
  border-bottom: 1px solid var(--line-soft);
}

.completed-task__meta dt {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.completed-task__meta dd {
  margin: 0;
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.completed-task__foot {
  display: flex;
  justify-content: flex-end;
  padding-top: 2px;
}

.completed-task__reopen {
  width: 100%;
  min-height: 32px;
  border: 1px solid var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.completed-task__reopen:hover {
  border-color: var(--accent-fill-hover);
  background: var(--accent-fill-hover);
}

.completed-task.is-scifi .completed-task__reopen {
  border-radius: 0;
  border-color: var(--accent);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.completed-task__archived {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}
</style>
