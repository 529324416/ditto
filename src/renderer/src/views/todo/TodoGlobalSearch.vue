<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ArrowUpRight, Search, X } from '@lucide/vue'
import {
  todoPriorityLabel,
  type TodoPriority,
  type TodoPriorityFilter,
  type TodoTagMatch
} from '@renderer/features/todo/model'
import {
  DEFAULT_TODO_SEARCH_FILTERS,
  searchTodoTasks,
  type TodoSearchFilters,
  type TodoSearchItem,
  type TodoSearchScope,
  type TodoSearchStatus
} from '@renderer/features/todo/search'
import { useTodoStore } from '@renderer/features/todo/store'
import TodoLinkChip from './TodoLinkChip.vue'
import TodoMilestoneBadge from './TodoMilestoneBadge.vue'
import TodoSelect from './TodoSelect.vue'
import TodoTagFilter from './TodoTagFilter.vue'
import TodoTagStrip from './TodoTagStrip.vue'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  focus: [taskId: string]
}>()

const store = useTodoStore()

const open = ref(false)
const queryRef = ref<HTMLInputElement | null>(null)
const selectedId = ref<string | null>(null)

const filters = reactive<TodoSearchFilters>({ ...DEFAULT_TODO_SEARCH_FILTERS })

const scopeOptions = [
  { value: 'all', label: 'ALL PROJECTS' },
  { value: 'open', label: 'OPEN PROJECTS' }
]
const statusOptions = [
  { value: 'all', label: 'ALL' },
  { value: 'open', label: 'OPEN' },
  { value: 'done', label: 'DONE' }
]
const priorityOptions = [
  { value: 'all', label: 'ALL' },
  { value: 'high', label: 'HIGH' },
  { value: 'normal', label: 'NORMAL' },
  { value: 'low', label: 'LOW' }
]

const results = computed<TodoSearchItem[]>(() =>
  searchTodoTasks(store.state.items, store.state.projects, store.tagTemplates.value, filters)
)

const selected = computed<TodoSearchItem | null>(() => {
  if (!results.value.length) return null
  return results.value.find((item) => item.task.id === selectedId.value) ?? results.value[0] ?? null
})

const openCount = computed(() => results.value.filter((item) => item.task.status === 'open').length)
const doneCount = computed(() => results.value.length - openCount.value)
const archivedCount = computed(() => results.value.filter((item) => item.archived).length)
const hasActiveFilters = computed(
  () =>
    filters.scope !== 'all' ||
    filters.query.trim().length > 0 ||
    filters.status !== 'all' ||
    filters.priority !== 'all' ||
    filters.tags.length > 0
)

const selectedDependencies = computed(() => {
  const task = selected.value?.task
  if (!task) return []
  return task.dependsOn.flatMap((id) => {
    const node = store.nodeById.value.get(id)
    return node && node.type === 'task' ? [node] : []
  })
})

function openSearch(): void {
  open.value = true
}

function close(): void {
  open.value = false
}

function setScope(value: string): void {
  const next: TodoSearchScope = value === 'open' ? 'open' : 'all'
  filters.scope = next
}

function setStatus(value: string): void {
  const next: TodoSearchStatus = value === 'open' || value === 'done' ? value : 'all'
  filters.status = next
}

function setPriority(value: string): void {
  const next: TodoPriorityFilter =
    value === 'high' || value === 'normal' || value === 'low' ? value : 'all'
  filters.priority = next
}

function setTags(value: string[]): void {
  filters.tags = value
}

function setTagMatch(value: TodoTagMatch): void {
  filters.tagMatch = value
}

function resetFilters(): void {
  Object.assign(filters, DEFAULT_TODO_SEARCH_FILTERS, { tags: [] })
  selectedId.value = null
}

function selectResult(item: TodoSearchItem): void {
  selectedId.value = item.task.id
}

function focusSelected(): void {
  const item = selected.value
  if (!item) return
  emit('focus', item.task.id)
  close()
}

function priorityLabel(value: TodoPriority): string {
  return todoPriorityLabel(value)
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!open.value || event.key !== 'Escape') return
  event.preventDefault()
  close()
}

watch(open, (value) => {
  if (!value) return
  void nextTick(() => queryRef.value?.focus())
})

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <button
    type="button"
    class="todo-gsearch-trigger"
    :class="`is-${props.variant}`"
    title="Search all tasks"
    aria-label="Search all tasks"
    @click="openSearch"
  >
    <Search :size="13" :stroke-width="1.7" />
  </button>

  <Teleport to="body">
    <div
      v-if="open"
      class="todo-gsearch__overlay"
      @click.self="close"
      @keydown.esc.stop.prevent="close"
    >
      <section
        class="todo-gsearch"
        :class="`is-${props.variant}`"
        role="dialog"
        aria-modal="true"
        aria-labelledby="todo-gsearch-title"
      >
        <header class="todo-gsearch__head">
          <div>
            <span class="todo-gsearch__kicker">// GLOBAL SEARCH / TASK INDEX</span>
            <h2 id="todo-gsearch-title">Task Search <em>跨项目任务检索</em></h2>
          </div>
          <button
            type="button"
            class="todo-gsearch__close"
            aria-label="Close global search"
            @click="close"
          >
            <X :size="16" :stroke-width="1.6" />
          </button>
        </header>

        <div class="todo-gsearch__filters">
          <label class="todo-gsearch__query">
            <Search :size="12" :stroke-width="1.7" />
            <input
              ref="queryRef"
              v-model="filters.query"
              type="text"
              placeholder="FILTER BY TITLE"
              aria-label="Filter tasks by title"
            />
          </label>

          <div class="todo-gsearch__field is-scope">
            <span>SCOPE <em>ALL INCLUDES ARCHIVED</em></span>
            <TodoSelect
              :model-value="filters.scope"
              :options="scopeOptions"
              :variant="props.variant"
              label="Search scope"
              @update:model-value="setScope"
            />
          </div>

          <div class="todo-gsearch__field">
            <span>STATUS</span>
            <TodoSelect
              :model-value="filters.status"
              :options="statusOptions"
              :variant="props.variant"
              label="Completion status"
              @update:model-value="setStatus"
            />
          </div>

          <div class="todo-gsearch__field">
            <span>PRIORITY</span>
            <TodoSelect
              :model-value="filters.priority"
              :options="priorityOptions"
              :variant="props.variant"
              label="Task priority"
              @update:model-value="setPriority"
            />
          </div>

          <TodoTagFilter
            :model-value="filters.tags"
            :match="filters.tagMatch"
            :templates="store.tagTemplates.value"
            :variant="props.variant"
            @update:model-value="setTags"
            @update:match="setTagMatch"
          />

          <button
            type="button"
            class="todo-gsearch__reset"
            :disabled="!hasActiveFilters"
            @click="resetFilters"
          >
            RESET
          </button>
        </div>

        <div class="todo-gsearch__body">
          <section class="todo-gsearch__results" aria-label="Search results">
            <header class="todo-gsearch__results-head">
              <span>{{ results.length }} TASKS</span>
              <span>
                {{ openCount }} OPEN / {{ doneCount }} DONE
                <template v-if="archivedCount > 0"> · {{ archivedCount }} ARCHIVED</template>
              </span>
            </header>

            <div v-if="results.length" class="todo-gsearch__list">
              <button
                v-for="item in results"
                :key="item.task.id"
                type="button"
                class="todo-gsearch__result"
                :class="{ 'is-selected': selected?.task.id === item.task.id }"
                @click="selectResult(item)"
              >
                <span class="todo-gsearch__status" :class="`is-${item.task.status}`">
                  {{ item.task.status === 'open' ? 'OPEN' : 'DONE' }}
                </span>
                <strong class="todo-gsearch__title">{{ item.task.title }}</strong>
                <span class="todo-gsearch__side">
                  <span class="todo-gsearch__priority" :class="`is-${item.task.priority}`">
                    {{ priorityLabel(item.task.priority) }}
                  </span>
                  <span>{{ item.task.dueDate ?? 'NO DATE' }}</span>
                </span>
                <span class="todo-gsearch__meta">
                  {{ item.project.title }}
                  <em v-if="item.archived">ARCHIVED</em>
                  <template v-if="item.groupPath"> · {{ item.groupPath }}</template>
                </span>
                <TodoTagStrip v-if="item.tags.length" class="todo-gsearch__row-tags" :tags="item.tags" :max="3" />
              </button>
            </div>

            <div v-else class="todo-gsearch__empty">
              <span>NO TASKS MATCH THIS QUERY</span>
              <button type="button" @click="resetFilters">CLEAR FILTERS</button>
            </div>
          </section>

          <aside class="todo-gsearch__detail" aria-label="Selected task details">
            <template v-if="selected">
              <div class="todo-gsearch__detail-scroll">
                <header class="todo-gsearch__detail-head">
                  <span class="todo-gsearch__detail-status" :class="`is-${selected.task.status}`">
                    {{ selected.task.status === 'open' ? 'OPEN TASK' : 'COMPLETED TASK' }}
                    <template v-if="selected.archived"> / ARCHIVED PROJECT</template>
                  </span>
                  <h3>{{ selected.task.title }}</h3>
                  <div class="todo-gsearch__detail-badges">
                    <TodoMilestoneBadge
                      v-if="selected.task.isMilestone"
                      :variant="props.variant"
                    />
                    <span class="todo-gsearch__detail-level" :class="`is-${selected.task.priority}`">
                      {{ priorityLabel(selected.task.priority) }}
                    </span>
                  </div>
                  <p v-if="selected.task.notes" class="todo-gsearch__notes">
                    {{ selected.task.notes }}
                  </p>
                  <p v-else class="todo-gsearch__notes is-empty">NO NOTES</p>
                </header>

                <dl class="todo-gsearch__meta-list">
                  <div><dt>PROJECT</dt><dd>{{ selected.project.title }}</dd></div>
                  <div><dt>TASK GROUP</dt><dd>{{ selected.groupPath || 'ROOT' }}</dd></div>
                  <div><dt>CREATED</dt><dd>{{ selected.task.createdDate }}</dd></div>
                  <div><dt>EXPECTED START</dt><dd>{{ selected.task.dueStartDate ?? 'CREATED DATE' }}</dd></div>
                  <div><dt>EXPECTED END</dt><dd>{{ selected.task.dueDate ?? 'NOT SET' }}</dd></div>
                  <div><dt>COMPLETED</dt><dd>{{ selected.task.completedDate ?? 'NOT COMPLETED' }}</dd></div>
                </dl>

                <section v-if="selected.tags.length" class="todo-gsearch__detail-section">
                  <span>TAGS</span>
                  <TodoTagStrip :tags="selected.tags" :max="12" />
                </section>

                <section v-if="selected.task.link" class="todo-gsearch__detail-section">
                  <span>LINK</span>
                  <TodoLinkChip :url="selected.task.link" :variant="props.variant" />
                </section>

                <section
                  v-if="selectedDependencies.length"
                  class="todo-gsearch__detail-section is-deps"
                >
                  <span>DEPENDS ON · {{ selectedDependencies.length }}</span>
                  <ul>
                    <li v-for="dependency in selectedDependencies" :key="dependency.id">
                      <span>{{ dependency.title }}</span>
                      <em>{{ dependency.status === 'done' ? 'DONE' : 'OPEN' }}</em>
                    </li>
                  </ul>
                </section>
              </div>

              <footer class="todo-gsearch__detail-foot">
                <span>LOCKS PROJECT + TASK IN EDIT</span>
                <button type="button" class="todo-gsearch__focus" @click="focusSelected">
                  FOCUS TASK
                  <ArrowUpRight :size="13" :stroke-width="1.8" />
                </button>
              </footer>
            </template>

            <div v-else class="todo-gsearch__detail-empty">
              <span>SELECT A TASK</span>
              <p>The right panel shows the task summary before you focus it.</p>
            </div>
          </aside>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.todo-gsearch-trigger {
  display: grid;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border: 1px solid var(--line);
  border-radius: var(--radius-chip, 2px);
  background: var(--surface);
  color: var(--text-muted);
  place-items: center;
  transition:
    border-color 120ms var(--ease-out),
    color 120ms var(--ease-out),
    background-color 120ms var(--ease-out);
}

.todo-gsearch-trigger:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-gsearch-trigger.is-scifi {
  border-radius: 0;
}

.todo-gsearch-trigger:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.todo-gsearch__overlay {
  position: fixed;
  inset: 0;
  z-index: 150;
  display: grid;
  padding: 20px;
  background: color-mix(in srgb, var(--bg) 58%, transparent);
  backdrop-filter: blur(9px);
  place-items: center;
}

.todo-gsearch {
  display: flex;
  flex-direction: column;
  width: min(1120px, 100%);
  height: min(760px, calc(100vh - 40px));
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-popover);
}

.todo-gsearch.is-scifi {
  border-radius: 0;
  clip-path: polygon(
    0 0,
    calc(100% - 14px) 0,
    100% 14px,
    100% 100%,
    14px 100%,
    0 calc(100% - 14px)
  );
}

.todo-gsearch__head {
  display: flex;
  flex: 0 0 auto;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 18px 22px 14px;
  border-bottom: 1px solid var(--line);
}

.todo-gsearch__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.todo-gsearch h2 {
  display: flex;
  gap: 12px;
  align-items: baseline;
  margin: 8px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 27px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
}

.todo-gsearch h2 em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 12px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.todo-gsearch.is-scifi h2 {
  color: transparent;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-gsearch.is-scifi h2 em {
  color: var(--text-muted);
  -webkit-text-stroke: 0;
}

.todo-gsearch__close {
  display: grid;
  flex: none;
  width: 30px;
  height: 30px;
  color: var(--text-faint);
  place-items: center;
}

.todo-gsearch__close:hover {
  color: var(--text);
}

.todo-gsearch__filters {
  position: relative;
  z-index: 5;
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 10px;
  align-items: flex-end;
  padding: 12px 22px;
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 72%, var(--bg));
}

.todo-gsearch__query {
  display: flex;
  flex: 1 1 230px;
  gap: 0;
  align-items: center;
  height: 34px;
  min-width: 200px;
  padding: 0 10px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text-faint);
}

.todo-gsearch__query:focus-within {
  border-color: var(--accent);
}

.todo-gsearch__query input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0 0 0 8px;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.03em;
}

.todo-gsearch__query input::placeholder {
  color: var(--text-faint);
}

.todo-gsearch__field {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 5px;
  width: 132px;
  min-width: 0;
}

.todo-gsearch__field.is-scope {
  width: 166px;
}

.todo-gsearch__field > span {
  display: flex;
  gap: 5px;
  align-items: baseline;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.todo-gsearch__field > span em {
  font-size: 6px;
  font-style: normal;
  opacity: 0.75;
}

.todo-gsearch__field :deep(.todo-select) {
  width: 100%;
}

.todo-gsearch__field :deep(.todo-select__button) {
  height: 34px;
  font-size: 9px;
}

.todo-gsearch__field :deep(.todo-select__button svg) {
  width: 11px;
  height: 11px;
}

.todo-gsearch__filters :deep(.tag-filter) {
  height: 34px;
}

.todo-gsearch__reset {
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.todo-gsearch__reset:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-gsearch__reset:disabled {
  opacity: 0.4;
}

.todo-gsearch__body {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 360px;
  min-height: 0;
}

.todo-gsearch__results {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-right: 1px solid var(--line);
}

.todo-gsearch__results-head {
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 22px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.todo-gsearch__results-head span:first-child {
  color: var(--text-soft);
}

.todo-gsearch__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  padding: 12px 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.todo-gsearch__result {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: 42px minmax(0, 1fr) auto;
  gap: 3px 10px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 82%, var(--bg));
  color: var(--text);
  text-align: left;
  transition:
    border-color 120ms var(--ease-out),
    background-color 120ms var(--ease-out);
}

.todo-gsearch.is-scifi .todo-gsearch__result {
  background: color-mix(in srgb, var(--surface) 72%, transparent);
}

.todo-gsearch__result:hover {
  border-color: var(--line-strong);
  background: var(--surface-hover);
}

.todo-gsearch__result.is-selected {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  background: var(--accent-soft);
  box-shadow: inset 3px 0 0 var(--accent);
}

.todo-gsearch__status {
  grid-row: 1 / span 3;
  align-self: start;
  padding-top: 2px;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-gsearch__status::before {
  display: block;
  width: 5px;
  height: 5px;
  margin-bottom: 5px;
  border-radius: 50%;
  background: currentColor;
  content: '';
}

.todo-gsearch__status.is-done {
  color: var(--text-faint);
}

.todo-gsearch__title {
  grid-column: 2;
  overflow: hidden;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-gsearch__side {
  display: flex;
  flex-direction: column;
  grid-column: 3;
  grid-row: 1 / span 2;
  gap: 3px;
  align-items: flex-end;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.todo-gsearch__priority {
  color: var(--text-muted);
}

.todo-gsearch__priority.is-high {
  color: var(--danger);
}

.todo-gsearch__priority.is-low {
  color: var(--text-faint);
}

.todo-gsearch__meta {
  display: flex;
  grid-column: 2;
  gap: 5px;
  align-items: baseline;
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-gsearch__meta em {
  padding: 1px 4px;
  border: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.04em;
}

.todo-gsearch__row-tags {
  grid-column: 2 / span 2;
  padding-top: 2px;
}

.todo-gsearch__empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 14px;
  align-items: center;
  justify-content: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.todo-gsearch__empty button {
  padding: 6px 12px;
  border: 1px solid var(--line);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.todo-gsearch__detail {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: color-mix(in srgb, var(--surface) 78%, var(--bg));
}

.todo-gsearch__detail-scroll {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  padding: 16px 18px;
  overflow-y: auto;
}

.todo-gsearch__detail-head {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.todo-gsearch__detail-status {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.todo-gsearch__detail-status.is-done {
  color: var(--text-faint);
}

.todo-gsearch__detail-head h3 {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--text);
  font-size: 17px;
  font-weight: 500;
  line-height: 1.35;
}

.todo-gsearch__detail-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.todo-gsearch__detail-level {
  padding: 2px 6px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.todo-gsearch__detail-level.is-high {
  border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
  color: var(--danger);
}

.todo-gsearch__notes {
  max-height: 150px;
  margin: 2px 0 0;
  overflow-y: auto;
  overflow-wrap: anywhere;
  color: var(--text-soft);
  font-size: 11.5px;
  line-height: 1.6;
  white-space: pre-wrap;
}

.todo-gsearch__notes.is-empty {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.todo-gsearch__meta-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  border-top: 1px solid var(--line-soft);
}

.todo-gsearch__meta-list div {
  display: flex;
  gap: 10px;
  align-items: baseline;
  justify-content: space-between;
  padding: 6px 0;
  border-bottom: 1px solid var(--line-soft);
}

.todo-gsearch__meta-list dt {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.todo-gsearch__meta-list dd {
  margin: 0;
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-gsearch__detail-section {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
}

.todo-gsearch__detail-section > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.todo-gsearch__detail-section ul {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.todo-gsearch__detail-section li {
  display: flex;
  gap: 10px;
  align-items: baseline;
  justify-content: space-between;
}

.todo-gsearch__detail-section li > span {
  overflow: hidden;
  color: var(--text-soft);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-gsearch__detail-section li em {
  flex: none;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  font-style: normal;
}

.todo-gsearch__detail-foot {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 9px;
  padding: 12px 18px 16px;
  border-top: 1px solid var(--line);
}

.todo-gsearch__detail-foot > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-gsearch__focus {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 38px;
  border: 1px solid var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.todo-gsearch__focus:hover {
  border-color: var(--accent-fill-hover);
  background: var(--accent-fill-hover);
}

.todo-gsearch__detail-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  align-items: center;
  justify-content: center;
  padding: 24px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  text-align: center;
}

.todo-gsearch__detail-empty p {
  max-width: 240px;
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 11px;
  line-height: 1.6;
  letter-spacing: 0;
}

@media (max-width: 980px) {
  .todo-gsearch__body {
    grid-template-columns: minmax(0, 1fr);
  }

  .todo-gsearch__detail {
    display: none;
  }
}
</style>
