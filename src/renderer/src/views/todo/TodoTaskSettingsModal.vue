<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { X } from '@lucide/vue'
import { normalizeExternalUrl } from '@shared/links'
import {
  buildTodoGroupOptions,
  isTodoTask,
  isValidDueDate,
  type TodoPriority,
  type TodoTask
} from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import AppIcon from '@renderer/components/AppIcon.vue'
import TodoDatePicker from './TodoDatePicker.vue'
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

function commitGroup(event: Event): void {
  const value = task.value
  if (!value || readOnly.value) return
  const select = event.target as HTMLSelectElement | null
  if (!select) return
  const parentId = select.value || null
  if (parentId === value.parentId) return
  if (!store.moveNode(value.id, parentId)) {
    // Restore the selector if the move was rejected.
    select.value = value.parentId ?? ''
  }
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

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  requestClose()
}

onMounted(() => document.addEventListener('keydown', onDocumentKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onDocumentKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="task-settings__overlay" @click.self="requestClose">
      <section
        class="task-settings"
        :class="{ 'is-scifi': variant === 'scifi' }"
        role="dialog"
        aria-modal="true"
        aria-label="Task settings"
      >
        <header class="task-settings__head">
          <div>
            <span class="task-settings__kicker">TASK MATRIX / FULL SETTINGS</span>
            <h2>TASK SETTINGS</h2>
            <p v-if="task">
              {{ task.title }}
              <span>· {{ projectTitle }}</span>
              <span v-if="task.parentId"> / {{ groupPath }}</span>
            </p>
          </div>
          <button type="button" class="task-settings__close" aria-label="Close task settings" @click="requestClose">
            <X :size="16" :stroke-width="1.6" />
          </button>
        </header>

        <div v-if="task" class="task-settings__body">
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
            <label class="task-settings__field">
              <span>TASK GROUP <em>MOVE TO A GROUP OR PROJECT ROOT</em></span>
              <select
                :value="task.parentId ?? ''"
                :disabled="readOnly"
                @change="commitGroup"
              >
                <option value="">NO GROUP / PROJECT ROOT</option>
                <option v-for="groupOption in groupOptions" :key="groupOption.id" :value="groupOption.id">
                  {{ groupOption.path }}
                </option>
              </select>
            </label>
          </section>

          <section class="task-settings__section">
            <header class="task-settings__section-head">
              <span>SCHEDULE</span>
              <span>{{ task.priority.toUpperCase() }}</span>
            </header>
            <div class="task-settings__grid">
              <label class="task-settings__field">
                <span>PRIORITY</span>
                <select v-model="priority" :disabled="readOnly" @change="commitPriority">
                  <option value="low">LOW</option>
                  <option value="normal">NORMAL</option>
                  <option value="high">HIGH</option>
                </select>
              </label>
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
        </div>

        <footer class="task-settings__foot">
          <span>AUTO-SAVE · TITLE / NOTES / LINK ON BLUR · DATES AND TAGS IMMEDIATE</span>
          <button type="button" class="task-settings__done" @click="requestClose">CLOSE</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.task-settings__overlay {
  position: fixed;
  inset: 0;
  z-index: 150;
  display: grid;
  padding: 24px;
  overflow: auto;
  background: color-mix(in srgb, var(--bg) 58%, transparent);
  backdrop-filter: blur(9px);
  place-items: center;
}

.task-settings {
  display: flex;
  flex-direction: column;
  width: min(720px, 100%);
  max-height: calc(100vh - 48px);
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-popover);
}

.task-settings.is-scifi {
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

.task-settings__head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px 22px 16px;
  border-bottom: 1px solid var(--line);
}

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

.task-settings__close {
  display: grid;
  flex: none;
  width: 32px;
  height: 32px;
  color: var(--text-faint);
  place-items: center;
}

.task-settings__close:hover {
  color: var(--text);
}

.task-settings__body {
  display: flex;
  flex-direction: column;
  gap: 15px;
  padding: 16px 22px;
  overflow-y: auto;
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

.task-settings__field input,
.task-settings__field select,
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

.task-settings__field input,
.task-settings__field select {
  height: 38px;
  padding: 0 10px;
}

.task-settings__field select {
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.task-settings__field textarea {
  min-height: 108px;
  padding: 9px 10px;
  resize: vertical;
  line-height: 1.6;
}

.task-settings__field input:focus,
.task-settings__field select:focus,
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

.task-settings__foot {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 22px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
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
  .task-settings__overlay {
    padding: 12px;
    place-items: start center;
  }

  .task-settings__grid,
  .task-settings__meta {
    grid-template-columns: 1fr;
  }

  .task-settings__foot {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
