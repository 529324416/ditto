<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Sparkles } from '@lucide/vue'
import { normalizeExternalUrl } from '@shared/links'
import {
  buildTodoGroupOptions,
  isTodoTask,
  isValidDueDate,
  type TodoPriority,
  type TodoTask
} from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import { copyDittoLink } from '@renderer/tools/ditto-links/clipboard'
import AppIcon from '@renderer/components/AppIcon.vue'
import TodoModal from './TodoModal.vue'
import TodoDatePicker from './TodoDatePicker.vue'
import TodoSelect from './TodoSelect.vue'
import TodoDependencyPicker from './TodoDependencyPicker.vue'
import TodoTagEditor from './TodoTagEditor.vue'

const props = defineProps<{
  open: boolean
  variant: 'business' | 'scifi'
  taskId: string | null
}>()

const emit = defineEmits<{
  close: []
}>()

const store = useTodoStore()

const task = computed<TodoTask | null>(() => {
  if (!props.taskId) return null
  const node = store.nodeById.value.get(props.taskId)
  return node && isTodoTask(node) ? node : null
})

const project = computed(() =>
  task.value ? (store.projectById.value.get(task.value.projectId) ?? null) : null
)
const projectTitle = computed(() => project.value?.title ?? 'NO PROJECT')
const groupOptions = computed(() =>
  task.value ? buildTodoGroupOptions(store.state.items, task.value.projectId) : []
)
const groupPath = computed(() => {
  if (!task.value?.parentId) return 'NO GROUP'
  return (
    groupOptions.value.find((option) => option.id === task.value?.parentId)?.path ?? 'NO GROUP'
  )
})

const title = ref('')
const notes = ref('')
const link = ref('')
const priority = ref<TodoPriority>('normal')
const dueStartDate = ref('')
const dueDate = ref('')
const isMilestone = ref(false)
const isMarkCalendar = ref(false)
const error = ref<string | null>(null)

const readOnly = computed(
  () => !task.value || task.value.status === 'done' || Boolean(project.value?.archivedAt)
)

const groupSelectOptions = computed(() => [
  { value: '', label: 'NO GROUP / PROJECT ROOT' },
  ...groupOptions.value.map((group) => ({ value: group.id, label: group.path }))
])
const versionSelectOptions = computed(() => [
  { value: '', label: 'NO VERSION' },
  ...store.state.versions
    .filter((version) => version.projectId === task.value?.projectId)
    .map((version) => ({ value: version.id, label: version.title }))
])
const prioritySelectOptions = [
  { value: 'low', label: 'LOW' },
  { value: 'normal', label: 'NORMAL' },
  { value: 'high', label: 'HIGH' }
]
const prioritySelectValue = computed<string>({
  get: () => priority.value,
  set: (value) => {
    priority.value = value as TodoPriority
    commitPriority()
  }
})

function resetFromTask(): void {
  const value = task.value
  error.value = null
  if (!value) {
    title.value = ''
    notes.value = ''
    link.value = ''
    priority.value = 'normal'
    dueStartDate.value = ''
    dueDate.value = ''
    isMilestone.value = false
    isMarkCalendar.value = false
    return
  }
  title.value = value.title
  notes.value = value.notes
  link.value = value.link ?? ''
  priority.value = value.priority
  dueStartDate.value = value.dueStartDate ?? ''
  dueDate.value = value.dueDate ?? ''
  isMilestone.value = value.isMilestone
  isMarkCalendar.value = value.markCalendar
}

watch(
  () => [props.open, props.taskId] as const,
  ([open]) => {
    if (!open) return
    resetFromTask()
    if (!task.value) emit('close')
  },
  { immediate: true }
)

watch(task, (value) => {
  if (props.open && !value) emit('close')
})

function commitTitle(): boolean {
  const value = task.value
  if (!value || readOnly.value) return true
  const next = title.value.trim()
  if (!next) {
    title.value = value.title
    error.value = 'TITLE CANNOT BE EMPTY.'
    return false
  }
  if (next !== value.title) store.updateNode(value.id, { title: next })
  title.value = next
  error.value = null
  return true
}

function commitNotes(): void {
  const value = task.value
  if (!value || readOnly.value) return
  const next = notes.value.trim().length === 0 ? '' : notes.value
  if (next !== value.notes) store.updateNode(value.id, { notes: next })
  notes.value = next
}

function commitLink(): boolean {
  const value = task.value
  if (!value || readOnly.value) return true
  const raw = link.value.trim()
  if (!raw) {
    if (value.link !== null) store.updateNode(value.id, { link: null })
    link.value = ''
    error.value = null
    return true
  }
  const normalized = normalizeExternalUrl(raw)
  if (!normalized) {
    link.value = value.link ?? ''
    error.value = 'LINK MUST BE A VALID HTTP(S) URL.'
    return false
  }
  if (normalized !== value.link) store.updateNode(value.id, { link: normalized })
  link.value = normalized
  error.value = null
  return true
}

function commitPriority(): void {
  const value = task.value
  if (!value || readOnly.value) return
  if (priority.value !== value.priority) store.updateNode(value.id, { priority: priority.value })
}

function toggleMilestone(): void {
  const value = task.value
  if (!value || readOnly.value) return
  isMilestone.value = !isMilestone.value
  store.updateNode(value.id, { isMilestone: isMilestone.value })
}

function toggleMarkCalendar(): void {
  const value = task.value
  if (!value || readOnly.value) return
  isMarkCalendar.value = !isMarkCalendar.value
  store.updateNode(value.id, { markCalendar: isMarkCalendar.value })
}

function toggleAiPending(): void {
  const value = task.value
  if (!value || readOnly.value) return
  store.toggleAiPending(value.id)
}

function commitGroupValue(value: string): void {
  const taskValue = task.value
  if (!taskValue || readOnly.value) return
  const parentId = value || null
  if (parentId === taskValue.parentId) return
  store.moveNode(taskValue.id, parentId)
}

function commitVersionValue(value: string): void {
  const taskValue = task.value
  if (!taskValue || readOnly.value) return
  const versionId = value || null
  if (versionId === taskValue.versionId) return
  store.updateNode(taskValue.id, { versionId })
}

function commitDueStartDate(value: string): void {
  const taskValue = task.value
  if (!taskValue || readOnly.value) return
  const next = isValidDueDate(value) ? value : null
  if (next !== taskValue.dueStartDate) store.updateNode(taskValue.id, { dueStartDate: next })
  dueStartDate.value = next ?? ''
}

function commitDueDate(value: string): void {
  const taskValue = task.value
  if (!taskValue || readOnly.value) return
  const next = isValidDueDate(value) ? value : null
  if (next !== taskValue.dueDate) store.updateNode(taskValue.id, { dueDate: next })
  dueDate.value = next ?? ''
}

function applyDependencies(ids: string[]): void {
  if (!task.value || readOnly.value) return
  store.setTaskDependencies(task.value.id, ids)
}

function requestClose(): void {
  if (!commitTitle() || !commitLink()) return
  commitNotes()
  emit('close')
}

function copyLink(): void {
  if (!props.taskId) return
  void copyDittoLink({ module: 'tasks', kind: 'task', id: props.taskId })
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  requestClose()
}

onMounted(() => document.addEventListener('keydown', onDocumentKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onDocumentKeydown))
</script>

<template>
  <TodoModal
    :open="open"
    title="TASK SETTINGS"
    kicker="TASK MATRIX / FULL SETTINGS"
    :modal-class="variant === 'scifi' ? 'task-settings is-scifi' : 'task-settings'"
    overlay-class="task-settings__overlay"
    head-class="task-settings__head"
    close-class="task-settings__close"
    body-class="task-settings__body"
    footer-class="task-settings__foot"
    close-title="Close task settings"
    :close-icon-size="16"
    @close="requestClose"
  >
    <template #heading>
      <div>
        <span class="task-settings__kicker">TASK MATRIX / FULL SETTINGS</span>
        <h2>TASK SETTINGS</h2>
        <p v-if="task">
          {{ task.title }}
          <span>· {{ projectTitle }}</span>
          <span v-if="task.parentId"> / {{ groupPath }}</span>
        </p>
      </div>
    </template>

    <template v-if="task">
          <p v-if="readOnly" class="task-settings__readonly">
            READ ONLY · REOPEN THE TASK OR RESTORE THE PROJECT TO EDIT
          </p>

          <section class="task-settings__section">
            <header class="task-settings__section-head">
              <span>CONTENT</span>
              <span>{{ task.status.toUpperCase() }}</span>
            </header>
            <label class="task-settings__field">
              <span>TITLE <em>REQUIRED</em></span>
              <input
                v-model="title"
                class="task-settings__title"
                type="text"
                maxlength="200"
                spellcheck="false"
                :disabled="readOnly"
                @keydown.enter.prevent="commitTitle"
                @blur="commitTitle"
              />
            </label>
            <button
              type="button"
              class="task-settings__milestone"
              :class="{ 'is-active': isMilestone }"
              :aria-pressed="isMilestone"
              :disabled="readOnly"
              @click="toggleMilestone"
            >
              <AppIcon id="star" :size="12" />
              <span>MILESTONE</span>
              <em>{{ isMilestone ? 'ON' : 'OFF' }}</em>
            </button>
            <button
              type="button"
              class="task-settings__milestone"
              :class="{ 'is-active': isMarkCalendar }"
              :aria-pressed="isMarkCalendar"
              :disabled="readOnly"
              @click="toggleMarkCalendar"
            >
              <AppIcon id="calendar" :size="12" />
              <span>CALENDAR REMINDER</span>
              <em>{{ isMarkCalendar ? 'ON' : 'OFF' }}</em>
            </button>
            <button
              type="button"
              class="task-settings__milestone"
              :class="{ 'is-active': task.aiPending }"
              :aria-pressed="task.aiPending"
              :disabled="readOnly"
              @click="toggleAiPending"
            >
              <Sparkles :size="12" :stroke-width="1.7" />
              <span>AI PENDING</span>
              <em>{{ task.aiPending ? 'ON' : 'OFF' }}</em>
            </button>
            <label class="task-settings__field">
              <span>NOTES <em>CTRL + ENTER OR BLUR TO SAVE</em></span>
              <textarea
                v-model="notes"
                class="task-settings__notes"
                rows="5"
                maxlength="4000"
                :disabled="readOnly"
                placeholder="Optional detail, context or next step."
                @keydown.ctrl.enter.prevent="commitNotes"
                @keydown.meta.enter.prevent="commitNotes"
                @blur="commitNotes"
              />
            </label>
            <label class="task-settings__field">
              <span>LINK <em>HTTP(S) / ENTER OR BLUR TO SAVE</em></span>
              <input
                v-model="link"
                class="task-settings__link"
                type="text"
                maxlength="2048"
                spellcheck="false"
                placeholder="https://example.com/page"
                :disabled="readOnly"
                @keydown.enter.prevent="commitLink"
                @blur="commitLink"
              />
            </label>
            <div class="task-settings__field">
              <span>TASK GROUP <em>MOVE TO A GROUP OR PROJECT ROOT</em></span>
              <TodoSelect
                :model-value="task.parentId ?? ''"
                :options="groupSelectOptions"
                :variant="variant"
                label="Task group"
                :disabled="readOnly"
                @update:model-value="commitGroupValue"
              />
            </div>
            <div class="task-settings__field">
              <span>VERSION <em>OPTIONAL · RELEASE SERIES</em></span>
              <TodoSelect
                :model-value="task.versionId ?? ''"
                :options="versionSelectOptions"
                :variant="variant"
                label="Task version"
                :disabled="readOnly"
                @update:model-value="commitVersionValue"
              />
            </div>
          </section>

          <section class="task-settings__section">
            <header class="task-settings__section-head">
              <span>SCHEDULE</span>
              <span>{{ task.priority.toUpperCase() }}</span>
            </header>
            <div class="task-settings__grid">
              <div class="task-settings__field">
                <span>PRIORITY</span>
                <TodoSelect
                  v-model="prioritySelectValue"
                  :options="prioritySelectOptions"
                  :variant="variant"
                  label="Task priority"
                  :disabled="readOnly"
                />
              </div>
              <div class="task-settings__field">
                <span>EXPECTED START</span>
                <TodoDatePicker
                  :model-value="dueStartDate"
                  :variant="variant"
                  label="Task expected start date"
                  clearable
                  wide
                  :disabled="readOnly"
                  @update:model-value="commitDueStartDate"
                />
              </div>
              <div class="task-settings__field">
                <span>EXPECTED END</span>
                <TodoDatePicker
                  :model-value="dueDate"
                  :variant="variant"
                  label="Task expected end date"
                  clearable
                  wide
                  align="right"
                  :disabled="readOnly"
                  @update:model-value="commitDueDate"
                />
              </div>
              <div class="task-settings__field task-settings__field--wide">
                <span>IN PROGRESS <em>HIDDEN FROM AI HELPER</em></span>
                <button
                  type="button"
                  class="task-settings__soft"
                  :class="{ 'is-active': task.softDone }"
                  :aria-pressed="task.softDone"
                  :disabled="readOnly"
                  @click="store.toggleSoftDone(task.id)"
                >
                  {{ task.softDone ? 'ON' : 'OFF' }}
                </button>
              </div>
            </div>
          </section>

          <section class="task-settings__section">
            <header class="task-settings__section-head">
              <span>RELATIONS</span>
              <span>{{ task.dependsOn.length }} PREREQUISITES</span>
            </header>
            <TodoTagEditor :task-id="task.id" :variant="variant" />
            <div class="task-settings__field">
              <span>DEPENDENCIES <em>SAME PROJECT · NO CYCLES</em></span>
              <TodoDependencyPicker
                :project-id="task.projectId"
                :owner-task-id="task.id"
                :model-value="task.dependsOn"
                :variant="variant"
                :disabled="readOnly"
                @update:model-value="applyDependencies"
              />
            </div>
          </section>

          <section class="task-settings__section task-settings__section--meta">
            <header class="task-settings__section-head">
              <span>METADATA</span>
              <span>READ ONLY</span>
            </header>
            <dl class="task-settings__meta">
              <div><dt>PROJECT</dt><dd>{{ projectTitle }}</dd></div>
              <div><dt>CREATED</dt><dd>{{ task.createdDate }}</dd></div>
              <div><dt>COMPLETED</dt><dd>{{ task.completedDate ?? 'NOT COMPLETED' }}</dd></div>
              <div><dt>EXPECTED START</dt><dd>{{ task.dueStartDate ?? 'CREATED DATE' }}</dd></div>
              <div><dt>EXPECTED END</dt><dd>{{ task.dueDate ?? '—' }}</dd></div>
            </dl>
          </section>

          <p v-if="error" class="task-settings__error">{{ error }}</p>
    </template>

    <template #footer>
      <span>AUTO-SAVE · TITLE / NOTES / LINK ON BLUR · DATES AND TAGS IMMEDIATE</span>
      <button type="button" class="task-settings__done" @click="copyLink">COPY LINK</button>
      <button type="button" class="task-settings__done" @click="requestClose">CLOSE</button>
    </template>
  </TodoModal>
</template>

<style scoped>
.task-settings__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.task-settings h2 {
  margin: 8px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 27px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
}

.task-settings.is-scifi h2 {
  color: transparent;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.task-settings__head p {
  display: flex;
  gap: 7px;
  max-width: 540px;
  margin: 10px 0 0;
  overflow: hidden;
  color: var(--text-soft);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-settings__head p span {
  color: var(--text-faint);
}

.task-settings__readonly {
  margin: 0;
  padding: 8px 10px;
  border-left: 2px solid var(--warm);
  background: color-mix(in srgb, var(--warm) 6%, transparent);
  color: var(--warm);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.task-settings__section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 82%, var(--bg));
}

.task-settings__section-head {
  display: flex;
  gap: 10px;
  align-items: baseline;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.task-settings__section-head span:first-child {
  color: var(--text-soft);
}

.task-settings__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.task-settings__field > span {
  display: flex;
  gap: 7px;
  align-items: baseline;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.task-settings__field em {
  color: var(--text-faint);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.04em;
  opacity: 0.7;
}

.task-settings__field--wide {
  grid-column: 1 / -1;
}

.task-settings__field :deep(.todo-select) {
  width: 100%;
}

.task-settings__field input,
.task-settings__field textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 13px;
}

.task-settings__field input {
  height: 38px;
  padding: 0 10px;
}

.task-settings__field textarea {
  min-height: 108px;
  padding: 9px 10px;
  resize: vertical;
  line-height: 1.6;
}

.task-settings__field input:focus,
.task-settings__field textarea:focus {
  border-color: var(--accent);
}

.task-settings__grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 10px;
}

.task-settings__milestone {
  display: flex;
  gap: 8px;
  align-items: center;
  width: 100%;
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.task-settings__milestone em {
  margin-left: auto;
  color: var(--text-faint);
  font-style: normal;
}

.task-settings__milestone:not(:disabled):hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.task-settings__milestone.is-active {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
}

.task-settings__milestone.is-active em {
  color: var(--accent);
}

.task-settings__milestone:disabled {
  cursor: default;
  opacity: 0.55;
}

.task-settings__soft {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.task-settings__soft:not(:disabled):hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.task-settings__soft.is-active {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
}

.task-settings__soft:disabled {
  cursor: default;
  opacity: 0.55;
}

.task-settings__meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 16px;
  margin: 0;
}

.task-settings__meta div {
  display: flex;
  gap: 10px;
  align-items: baseline;
  justify-content: space-between;
  min-width: 0;
  padding: 6px 0;
  border-bottom: 1px solid var(--line-soft);
}

.task-settings__meta dt {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.task-settings__meta dd {
  margin: 0;
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-settings__error {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.task-settings__done {
  flex: none;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.task-settings__done:hover {
  background: var(--accent);
  color: var(--on-accent);
}

@media (max-width: 680px) {
  .task-settings__grid,
  .task-settings__meta {
    grid-template-columns: 1fr;
  }
}
</style>
