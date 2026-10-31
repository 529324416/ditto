<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check, Search } from '@lucide/vue'
import {
  buildTodoGroupOptions,
  isTodoTask,
  type TodoTask
} from '@renderer/features/todo/model'
import { todoDependencyBlocker, TODO_DEPENDENCY_LIMIT } from '@renderer/features/todo/dependencies'
import { useTodoStore } from '@renderer/features/todo/store'

const props = withDefaults(
  defineProps<{
    projectId: string | null
    /** `null` while creating a Task; the Task has no id or descendants yet. */
    ownerTaskId: string | null
    modelValue: readonly string[]
    variant?: 'business' | 'scifi'
    disabled?: boolean
  }>(),
  { variant: 'business', disabled: false }
)

const emit = defineEmits<{
  'update:modelValue': [ids: string[]]
}>()

const store = useTodoStore()
const query = ref('')

const owner = computed<TodoTask | null>(() => {
  if (!props.ownerTaskId) return null
  const node = store.nodeById.value.get(props.ownerTaskId)
  return node && isTodoTask(node) ? node : null
})

const groupPaths = computed(() => {
  if (!props.projectId) return new Map<string, string>()
  return new Map(
    buildTodoGroupOptions(store.state.items, props.projectId).map((option) => [
      option.id,
      option.path
    ])
  )
})

interface Candidate {
  task: TodoTask
  path: string
  selected: boolean
  blocked: boolean
  blocker: string
}

const candidates = computed<Candidate[]>(() => {
  if (!props.projectId) return []
  const term = query.value.trim().toLocaleLowerCase()
  const rows: Candidate[] = []
  for (const node of store.state.items) {
    if (!isTodoTask(node) || node.projectId !== props.projectId) continue
    if (node.id === props.ownerTaskId) continue
    if (term && !`${node.title} ${node.notes}`.toLocaleLowerCase().includes(term)) continue
    const selected = props.modelValue.includes(node.id)
    const blocker = todoDependencyBlocker(
      node.id,
      owner.value,
      props.projectId,
      store.nodeById.value
    )
    const blocked = !selected && (blocker !== null || atLimit.value)
    rows.push({
      task: node,
      path: node.parentId ? (groupPaths.value.get(node.parentId) ?? '') : '',
      selected,
      blocked,
      blocker: blocker ? blockerLabel(blocker) : !selected && atLimit.value ? 'LIMIT' : ''
    })
  }
  return rows
})

const selectedCount = computed(() => props.modelValue.length)
const atLimit = computed(() => selectedCount.value >= TODO_DEPENDENCY_LIMIT)

watch(
  () => props.projectId,
  () => {
    query.value = ''
  }
)

function blockerLabel(blocker: string): string {
  switch (blocker) {
    case 'descendant':
      return 'OWN SUBTASK'
    case 'cycle':
      return 'CYCLE'
    case 'self':
      return 'SELF'
    case 'project':
      return 'OTHER PROJECT'
    case 'group':
      return 'GROUP'
    default:
      return 'MISSING'
  }
}

function toggle(candidate: Candidate): void {
  if (props.disabled || candidate.blocked) return
  const ownerTaskId = candidate.task.id
  if (candidate.selected) {
    emit(
      'update:modelValue',
      props.modelValue.filter((id) => id !== ownerTaskId)
    )
    return
  }
  if (props.modelValue.includes(ownerTaskId)) return
  emit('update:modelValue', [...props.modelValue, ownerTaskId])
}

function nodeProjectTitle(task: TodoTask): string {
  return store.projectById.value.get(task.projectId)?.title ?? 'PROJECT'
}

function statusLabel(task: TodoTask): string {
  return task.status === 'done' ? 'DONE' : 'OPEN'
}
</script>

<template>
  <div class="dep-picker" :class="[`is-${variant}`, { 'is-disabled': disabled }]">
    <label class="dep-picker__search">
      <Search :size="12" :stroke-width="1.7" aria-hidden="true" />
      <input
        v-model="query"
        type="text"
        maxlength="120"
        spellcheck="false"
        placeholder="Search tasks in this project…"
        aria-label="Search prerequisite tasks"
        :disabled="disabled"
      />
    </label>

    <div v-if="candidates.length" class="dep-picker__list" role="group" aria-label="Prerequisite tasks">
      <button
        v-for="candidate in candidates"
        :key="candidate.task.id"
        type="button"
        class="dep-picker__row"
        :class="{
          'is-selected': candidate.selected,
          'is-blocked': candidate.blocked
        }"
        :aria-pressed="candidate.selected"
        :disabled="disabled || candidate.blocked"
        :title="candidate.blocker || nodeProjectTitle(candidate.task)"
        @click="toggle(candidate)"
      >
        <span class="dep-picker__check" aria-hidden="true">
          <Check v-if="candidate.selected" :size="11" :stroke-width="2.2" />
        </span>
        <span class="dep-picker__copy">
          <span class="dep-picker__title">{{ candidate.task.title }}</span>
          <span class="dep-picker__meta">
            <span>{{ statusLabel(candidate.task) }}</span>
            <span v-if="candidate.path">{{ candidate.path }}</span>
          </span>
        </span>
        <span v-if="candidate.blocker" class="dep-picker__blocker">{{ candidate.blocker }}</span>
        <span v-else-if="candidate.task.status === 'done'" class="dep-picker__done">DONE</span>
      </button>
    </div>

    <p v-else class="dep-picker__empty">
      {{
        !projectId
          ? 'SELECT A PROJECT FIRST'
          : query.trim()
            ? `NO TASKS MATCH “${query.trim()}”`
            : 'NO OTHER TASKS IN THIS PROJECT'
      }}
    </p>

    <div class="dep-picker__foot">
      <span>PREREQUISITES · {{ selectedCount }} / {{ TODO_DEPENDENCY_LIMIT }}</span>
      <span v-if="disabled">READ ONLY</span>
      <span v-else-if="atLimit">LIMIT REACHED</span>
    </div>
  </div>
</template>

<style scoped>
.dep-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.dep-picker__search {
  position: relative;
  display: flex;
  align-items: center;
}

.dep-picker__search > svg {
  position: absolute;
  left: 10px;
  color: var(--text-faint);
  pointer-events: none;
}

.dep-picker__search input {
  width: 100%;
  height: 36px;
  padding: 0 10px 0 30px;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 12px;
}

.dep-picker__search input:focus {
  border-color: var(--accent);
}

.dep-picker__list {
  max-height: 238px;
  overflow: auto;
  border: 1px solid var(--line);
  background: var(--bg);
  scrollbar-width: thin;
}

.dep-picker__row {
  display: flex;
  gap: 9px;
  align-items: center;
  width: 100%;
  min-height: 42px;
  padding: 7px 10px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-soft);
  text-align: left;
}

.dep-picker__row:last-child {
  border-bottom: 0;
}

.dep-picker__row:not(:disabled):hover {
  background: var(--surface-hover);
}

.dep-picker__row.is-selected {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  box-shadow: inset 2px 0 0 var(--accent);
  color: var(--text);
}

.dep-picker__row.is-blocked {
  opacity: 0.45;
  cursor: default;
}

.dep-picker__check {
  display: grid;
  flex: none;
  width: 16px;
  height: 16px;
  border: 1px solid var(--line-strong);
  color: var(--on-accent);
  place-items: center;
}

.dep-picker__row.is-selected .dep-picker__check {
  border-color: var(--accent);
  background: var(--accent);
}

.dep-picker__copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}

.dep-picker__title {
  overflow: hidden;
  color: inherit;
  font-size: 12px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dep-picker__meta {
  display: flex;
  gap: 8px;
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.dep-picker__meta span:last-child {
  overflow: hidden;
  text-overflow: ellipsis;
}

.dep-picker__blocker,
.dep-picker__done {
  flex: none;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.dep-picker__blocker {
  color: var(--warm);
}

.dep-picker__done {
  color: var(--accent);
}

.dep-picker__empty {
  margin: 0;
  padding: 14px 10px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  text-align: center;
}

.dep-picker__foot {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.dep-picker.is-scifi .dep-picker__search input,
.dep-picker.is-scifi .dep-picker__list,
.dep-picker.is-scifi .dep-picker__empty {
  border-radius: 0;
}

.dep-picker.is-scifi .dep-picker__row.is-selected {
  box-shadow: inset 2px 0 0 var(--accent);
}

.dep-picker.is-disabled {
  opacity: 0.7;
}
</style>
