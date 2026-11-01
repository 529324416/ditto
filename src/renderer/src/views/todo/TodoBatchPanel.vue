<script setup lang="ts">
import { computed, ref } from 'vue'
import { Trash2, X } from '@lucide/vue'
import { isTodoTask, type TodoTag, type TodoTask } from '@renderer/features/todo/model'
import {
  todoCommonDependencyIds,
  todoCommonDueDate,
  todoCommonPriority,
  todoCommonTagIds,
  todoTagDelta
} from '@renderer/features/todo/batch'
import { findTag } from '@renderer/features/todo/tag-templates'
import { useTodoStore } from '@renderer/features/todo/store'
import { notify } from '@renderer/stores/notices'
import TodoDatePicker from './TodoDatePicker.vue'
import TodoTagPicker from './TodoTagPicker.vue'

const props = defineProps<{
  tasks: readonly TodoTask[]
  variant: 'business' | 'scifi'
  archived: boolean
}>()

const emit = defineEmits<{
  clear: []
  delete: []
}>()

const store = useTodoStore()

const openTasks = computed(() => props.tasks.filter((task) => task.status === 'open'))
const doneCount = computed(() => props.tasks.length - openTasks.value.length)
const editable = computed(() => !props.archived && openTasks.value.length > 0)

const commonPriority = computed(() => todoCommonPriority(openTasks.value))
const priorityValue = computed(() => commonPriority.value ?? '')
const priorityMixed = computed(
  () => openTasks.value.length > 0 && commonPriority.value === undefined
)

const commonDueDate = computed(() => todoCommonDueDate(openTasks.value))
const dueValue = computed(() => commonDueDate.value ?? '')
const dueMixed = computed(
  () => openTasks.value.length > 0 && commonDueDate.value === undefined
)

const commonTagIds = computed(() => todoCommonTagIds(openTasks.value))
const tagOptions = computed<TodoTag[]>(() => {
  const template = store.activeProjectTagTemplate.value
  const base = template?.items ?? []
  const known = new Set(base.map((tag) => tag.id))
  const extraIds = new Set(openTasks.value.flatMap((task) => task.tagIds))
  const extra = [...extraIds]
    .map((id) => findTag(store.tagTemplates.value, id))
    .filter((tag): tag is TodoTag => Boolean(tag && !known.has(tag.id)))
  return [...base, ...extra]
})
const tagSingle = computed(() => Boolean(store.activeProject.value?.tagSingle))

const commonDependencies = computed(() => {
  const ids = todoCommonDependencyIds(openTasks.value)
  return ids.flatMap((id) => {
    const node = store.nodeById.value.get(id)
    return node && isTodoTask(node) ? [node] : []
  })
})

const selectedIdSet = computed(() => new Set(props.tasks.map((task) => task.id)))
const dependencyToAdd = ref('')
const dependencyOptions = computed(() => {
  const common = new Set(commonDependencies.value.map((task) => task.id))
  const projectId = store.activeProject.value?.id
  const options: Array<{ value: string; label: string }> = []
  for (const node of store.state.items) {
    if (!isTodoTask(node)) continue
    if (node.projectId !== projectId) continue
    if (selectedIdSet.value.has(node.id) || common.has(node.id)) continue
    options.push({
      value: node.id,
      label: `${node.title}${node.status === 'done' ? ' · DONE' : ''}`
    })
  }
  return options
})

const hasAnyDependencies = computed(() =>
  openTasks.value.some((task) => task.dependsOn.length > 0)
)

function applyPriority(value: string): void {
  if (!editable.value || (value !== 'low' && value !== 'normal' && value !== 'high')) return
  for (const task of openTasks.value) store.updateNode(task.id, { priority: value })
}

function onPriorityChange(event: Event): void {
  const select = event.target as HTMLSelectElement | null
  if (select) applyPriority(select.value)
}

function applyDueDate(value: string): void {
  if (!editable.value) return
  const dueDate = value || null
  for (const task of openTasks.value) store.updateNode(task.id, { dueDate })
}

function applyTags(nextIds: string[]): void {
  if (!editable.value) return
  const { added, removed } = todoTagDelta(commonTagIds.value, nextIds)
  if (added.length === 0 && removed.length === 0) return
  for (const task of openTasks.value) {
    const next = task.tagIds.filter((id) => !removed.includes(id))
    for (const id of added) if (!next.includes(id)) next.push(id)
    store.setTaskTags(task.id, next)
  }
}

function onDependencyChange(event: Event): void {
  const select = event.target as HTMLSelectElement | null
  addDependency(select?.value ?? '')
}

function addDependency(value: string): void {
  dependencyToAdd.value = ''
  if (!editable.value || !value) return
  const dependency = store.nodeById.value.get(value)
  if (!dependency) return

  let applied = 0
  for (const task of openTasks.value) {
    if (store.setTaskDependencies(task.id, [...task.dependsOn, value])) applied += 1
  }
  if (applied < openTasks.value.length) {
    notify({
      level: 'warning',
      title: 'BATCH DEPENDENCY SKIPPED',
      message: `${applied} of ${openTasks.value.length} tasks linked to ${dependency.title}; a cycle or the 50-link limit blocked the rest.`,
      source: 'todo-batch'
    })
  }
}

function removeDependency(dependencyId: string): void {
  if (!editable.value) return
  for (const task of openTasks.value) {
    if (!task.dependsOn.includes(dependencyId)) continue
    store.setTaskDependencies(
      task.id,
      task.dependsOn.filter((id) => id !== dependencyId)
    )
  }
}

function clearDependencies(): void {
  if (!editable.value) return
  for (const task of openTasks.value) {
    if (task.dependsOn.length > 0) store.setTaskDependencies(task.id, [])
  }
}

function requestDelete(): void {
  if (props.archived) return
  emit('delete')
}
</script>

<template>
  <section class="batch-panel" :class="[`is-${props.variant}`, { 'is-archived': props.archived }]">
    <header class="batch-panel__head">
      <span>BATCH SELECTION</span>
      <span class="batch-panel__head-actions">
        <span>{{ props.tasks.length }} TASKS</span>
        <button type="button" class="batch-panel__clear" @click="emit('clear')">CLEAR</button>
      </span>
    </header>

    <div class="batch-panel__body">
      <div class="batch-panel__summary">
        <strong>{{ props.tasks.length }}</strong>
        <span>SELECTED</span>
        <em>{{ openTasks.length }} OPEN / {{ doneCount }} DONE</em>
      </div>
      <p class="batch-panel__hint">SHIFT = RANGE · CTRL = ADD · DETAILS DISABLED</p>

      <div v-if="props.archived" class="batch-panel__readonly">
        ARCHIVED / READ ONLY
      </div>
      <p v-else-if="openTasks.length === 0" class="batch-panel__readonly">
        ALL SELECTED TASKS ARE COMPLETED · PROPERTIES READ ONLY
      </p>

      <div class="batch-panel__pair">
        <label class="batch-panel__field">
          <span>PRIORITY <em v-if="priorityMixed">MIXED</em></span>
          <select
            :value="priorityValue"
            :disabled="!editable"
            @change="onPriorityChange"
          >
            <option v-if="priorityMixed" value="" disabled>MIXED</option>
            <option value="low">LOW</option>
            <option value="normal">NORMAL</option>
            <option value="high">HIGH</option>
          </select>
        </label>
        <div class="batch-panel__field">
          <span>DUE <em v-if="dueMixed">MIXED</em></span>
          <TodoDatePicker
            :model-value="dueValue"
            :variant="props.variant"
            label="Batch due date"
            clearable
            wide
            align="right"
            :disabled="!editable"
            @update:model-value="applyDueDate"
          />
        </div>
      </div>

      <div class="batch-panel__section">
        <div class="batch-panel__section-head">
          <span>TAGS</span>
          <em>{{ tagSingle ? 'SINGLE' : 'COMMON · ADD / REMOVE' }}</em>
        </div>
        <TodoTagPicker
          :model-value="commonTagIds"
          :options="tagOptions"
          :readonly="!editable"
          :single="tagSingle"
          :variant="props.variant"
          @update:model-value="applyTags"
        />
      </div>

      <div class="batch-panel__section">
        <div class="batch-panel__section-head">
          <span>DEPENDENCIES</span>
          <em>{{ commonDependencies.length }} COMMON</em>
        </div>
        <div v-if="commonDependencies.length" class="batch-panel__deps">
          <span
            v-for="dependency in commonDependencies"
            :key="dependency.id"
            class="batch-panel__dep"
            :class="{ 'is-done': dependency.status === 'done' }"
          >
            <span>{{ dependency.title }}</span>
            <button
              type="button"
              :disabled="!editable"
              :aria-label="`Remove prerequisite ${dependency.title} from all selected tasks`"
              @click="removeDependency(dependency.id)"
            >
              <X :size="10" :stroke-width="2" />
            </button>
          </span>
        </div>
        <p v-else class="batch-panel__empty">NO COMMON PREREQUISITES</p>
        <select
          class="batch-panel__dep-select"
          :value="dependencyToAdd"
          :disabled="!editable || dependencyOptions.length === 0"
          aria-label="Add a prerequisite to every selected task"
          @change="onDependencyChange"
        >
          <option value="">ADD PREREQUISITE</option>
          <option v-for="option in dependencyOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
        <button
          v-if="hasAnyDependencies"
          type="button"
          class="batch-panel__dep-clear"
          :disabled="!editable"
          @click="clearDependencies"
        >
          CLEAR ALL DEPENDENCIES
        </button>
      </div>

      <p v-if="doneCount > 0 && openTasks.length > 0" class="batch-panel__note">
        PROPERTY CHANGES APPLY TO THE {{ openTasks.length }} OPEN TASKS ONLY
      </p>

      <button
        type="button"
        class="batch-panel__delete"
        :disabled="props.archived"
        @click="requestDelete"
      >
        <Trash2 :size="13" :stroke-width="1.6" />
        DELETE {{ props.tasks.length }} {{ props.tasks.length === 1 ? 'TASK' : 'TASKS' }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.batch-panel {
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
}

.batch-panel.is-scifi {
  border-radius: 0;
}

.batch-panel__head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-height: 32px;
  padding: 0 11px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.batch-panel__head > span:first-child {
  color: var(--text-soft);
}

.batch-panel__head-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.batch-panel__clear {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.batch-panel__clear:hover {
  color: var(--text);
}

.batch-panel__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 11px;
}

.batch-panel__summary {
  display: flex;
  gap: 7px;
  align-items: baseline;
}

.batch-panel__summary strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 500;
  line-height: 1;
}

.batch-panel__summary > span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.batch-panel__summary em {
  margin-left: auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.04em;
}

.batch-panel__hint {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.batch-panel__readonly,
.batch-panel__note {
  margin: 0;
  padding: 7px 9px;
  border-left: 2px solid var(--warm);
  background: color-mix(in srgb, var(--warm) 7%, transparent);
  color: var(--warm);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.batch-panel__note {
  border-left-color: var(--text-faint);
  background: transparent;
  color: var(--text-faint);
}

.batch-panel__pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px;
}

.batch-panel__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.batch-panel__field > span,
.batch-panel__section-head span {
  display: flex;
  gap: 6px;
  align-items: baseline;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.batch-panel__field > span em,
.batch-panel__section-head em {
  color: var(--text-faint);
  font-size: 6px;
  font-style: normal;
  letter-spacing: 0.04em;
  opacity: 0.8;
}

.batch-panel__field select {
  width: 100%;
  height: 34px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 12px;
}

.batch-panel__field select:disabled {
  opacity: 0.55;
}

.batch-panel__section {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 9px;
  border-top: 1px solid var(--line-soft);
}

.batch-panel__section-head {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
}

.batch-panel__deps {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.batch-panel__dep {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  min-height: 22px;
  padding: 0 4px 0 7px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.02em;
}

.batch-panel__dep.is-done {
  border-style: dashed;
  color: var(--text-faint);
}

.batch-panel__dep button {
  display: grid;
  width: 18px;
  height: 18px;
  color: var(--text-faint);
  place-items: center;
}

.batch-panel__dep button:not(:disabled):hover {
  color: var(--danger);
}

.batch-panel__dep button:disabled {
  opacity: 0.4;
}

.batch-panel__empty {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.batch-panel__dep-select {
  width: 100%;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.02em;
}

.batch-panel__dep-select:disabled {
  opacity: 0.55;
}

.batch-panel__dep-clear {
  align-self: flex-start;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.batch-panel__dep-clear:not(:disabled):hover {
  color: var(--danger);
}

.batch-panel__delete {
  display: flex;
  gap: 7px;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 34px;
  margin-top: 2px;
  border: 1px solid color-mix(in srgb, var(--danger) 55%, var(--line));
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.batch-panel__delete:not(:disabled):hover {
  border-color: var(--danger);
  background: color-mix(in srgb, var(--danger) 8%, transparent);
}

.batch-panel__delete:disabled {
  opacity: 0.45;
}
</style>
