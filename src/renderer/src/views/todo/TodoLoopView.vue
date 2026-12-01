<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Plus, Trash2 } from '@lucide/vue'
import {
  TODO_LOOP_WEEKDAY_LABELS,
  buildTodoGroupOptions,
  createTodoLoop,
  formatTodoDue,
  isTodoTask,
  localDateISO,
  todoWeekday,
  type NewTodoLoopInput,
  type TodoLoop,
  type TodoLoopFrequency,
  type TodoPriority
} from '@renderer/features/todo/model'
import { describeTodoLoop, nextTodoLoopOccurrence } from '@renderer/features/todo/loop'
import { useTodoStore } from '@renderer/features/todo/store'
import UiInput from '@renderer/ui/UiInput.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import UiTextarea from '@renderer/ui/UiTextarea.vue'
import TodoTagPicker from './TodoTagPicker.vue'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const store = useTodoStore()

const today = ref(localDateISO())
let timer: ReturnType<typeof setInterval> | null = null

const loops = computed(() => store.state.loops)
const projectById = computed(() => store.projectById.value)
const nodeById = computed(() => store.nodeById.value)

const openInstances = computed(() => {
  const templateIds = new Set(loops.value.map((loop) => loop.id))
  return store.state.items.filter(
    (node) =>
      isTodoTask(node) &&
      node.status === 'open' &&
      node.loopTemplateId !== null &&
      templateIds.has(node.loopTemplateId)
  ).length
})

const nextDue = computed(() => {
  const dates = loops.value
    .filter((loop) => loop.enabled)
    .map((loop) => nextTodoLoopOccurrence(loop, today.value))
    .filter((date): date is string => date !== null)
    .sort()
  return dates[0] ?? null
})

const projectOptions = computed(() => {
  const active = store.activeProjects.value
  if (!projectId.value) return active
  const selected = projectById.value.get(projectId.value)
  if (!selected || !selected.archivedAt) return active
  return [...active, selected]
})

const groupOptions = computed(() =>
  projectId.value ? buildTodoGroupOptions(store.state.items, projectId.value) : []
)

const selectedProject = computed(() =>
  projectId.value ? (projectById.value.get(projectId.value) ?? null) : null
)
const selectedProjectArchived = computed(() => Boolean(selectedProject.value?.archivedAt))
const tagTemplate = computed(() =>
  selectedProject.value?.tagTemplateId
    ? (store.tagTemplateById.value.get(selectedProject.value.tagTemplateId) ?? null)
    : null
)
const tagOptions = computed(() => tagTemplate.value?.items ?? [])
const tagSingle = computed(() => Boolean(selectedProject.value?.tagSingle))

const editingId = ref<string | null>(null)
const editorOpen = ref(false)
const title = ref('')
const notes = ref('')
const projectId = ref('')
const parentId = ref<string | null>(null)
const priority = ref<TodoPriority>('normal')
const selectedTagIds = ref<string[]>([])
const draftEnabled = ref(true)
const allowMulti = ref(false)
const frequency = ref<TodoLoopFrequency>('daily')
const interval = ref(1)
const weekdays = ref<number[]>([])
const monthDay = ref(1)
const startDate = ref(localDateISO())
const error = ref<string | null>(null)
const status = ref<string | null>(null)
const deleteArmed = ref(false)

// Autosave: every editor change is persisted after a short pause, without a
// SAVE button. `hydrating` suppresses the watcher while an existing template
// (or a fresh draft) is being loaded into the form.
let persistTimer: ReturnType<typeof setTimeout> | null = null
let hydrating = false

const maxInterval = computed(() =>
  frequency.value === 'daily' ? 365 : frequency.value === 'weekly' ? 52 : 24
)

const schedulePreview = computed(() => {
  const base =
    interval.value === 1
      ? `EVERY ${frequency.value === 'daily' ? 'DAY' : frequency.value === 'weekly' ? 'WEEK' : 'MONTH'}`
      : `EVERY ${interval.value} ${
          frequency.value === 'daily' ? 'DAYS' : frequency.value === 'weekly' ? 'WEEKS' : 'MONTHS'
        }`
  if (frequency.value === 'weekly') {
    const labels = weekdays.value
      .slice()
      .sort((a, b) => a - b)
      .map((weekday) => TODO_LOOP_WEEKDAY_LABELS[weekday - 1])
      .join(' ')
    return `${base} · ${labels || 'PICK A WEEKDAY'}`
  }
  if (frequency.value === 'monthly') return `${base} · DAY ${monthDay.value}`
  return base
})

const editorCompletedCount = computed(() => {
  const id = editingId.value
  return id ? (loops.value.find((loop) => loop.id === id)?.completedCount ?? 0) : 0
})

const nextPreview = computed(() => {
  const draft = createTodoLoop({
    title: title.value.trim() || 'DRAFT',
    notes: notes.value,
    priority: priority.value,
    tagIds: selectedTagIds.value,
    projectId: projectId.value || 'draft',
    parentId: parentId.value,
    frequency: frequency.value,
    interval: interval.value,
    weekdays: weekdays.value,
    monthDay: frequency.value === 'monthly' ? monthDay.value : null,
    startDate: startDate.value
  })
  return draft ? nextTodoLoopOccurrence(draft, today.value) : null
})

function findLoop(id: string | null): TodoLoop | null {
  return id ? (loops.value.find((loop) => loop.id === id) ?? null) : null
}

function projectName(loop: TodoLoop): string {
  return projectById.value.get(loop.projectId)?.title ?? 'MISSING PROJECT'
}

function groupName(loop: TodoLoop): string {
  if (!loop.parentId) return 'ROOT'
  return nodeById.value.get(loop.parentId)?.title ?? 'ROOT'
}

function isLoopPaused(loop: TodoLoop): boolean {
  return Boolean(projectById.value.get(loop.projectId)?.archivedAt)
}

function loopNext(loop: TodoLoop): string | null {
  return nextTodoLoopOccurrence(loop, today.value)
}

function schedulePreviewFor(loop: TodoLoop): string {
  return describeTodoLoop(loop)
}

function loopNextLabel(loop: TodoLoop): string {
  if (!loop.enabled) return 'PAUSED · NO GENERATION'
  const next = loopNext(loop)
  return next ? `NEXT ${formatTodoDue(next)}` : 'NO NEXT DATE'
}

function completedLabel(count: number): string {
  return `COMPLETED ${count} ${count === 1 ? 'TIME' : 'TIMES'}`
}

function loadLoop(loop: TodoLoop): void {
  hydrating = true
  editingId.value = loop.id
  editorOpen.value = true
  title.value = loop.title
  notes.value = loop.notes
  projectId.value = loop.projectId
  parentId.value = loop.parentId
  priority.value = loop.priority
  selectedTagIds.value = [...loop.tagIds]
  draftEnabled.value = loop.enabled
  allowMulti.value = loop.allowMulti
  frequency.value = loop.frequency
  interval.value = loop.interval
  weekdays.value = [...loop.weekdays]
  monthDay.value = loop.monthDay ?? Number(loop.startDate.slice(8, 10))
  startDate.value = loop.startDate
  error.value = null
  status.value = null
  deleteArmed.value = false
  void nextTick(() => {
    hydrating = false
  })
}

function resetEditor(): void {
  hydrating = true
  editingId.value = null
  editorOpen.value = true
  title.value = ''
  notes.value = ''
  const project = store.activeProject.value ?? store.activeProjects.value[0] ?? null
  projectId.value = project?.id ?? ''
  parentId.value = null
  priority.value = 'normal'
  selectedTagIds.value = []
  draftEnabled.value = true
  allowMulti.value = false
  frequency.value = 'daily'
  interval.value = 1
  weekdays.value = []
  monthDay.value = Number(localDateISO().slice(8, 10))
  startDate.value = localDateISO()
  error.value = null
  status.value = null
  deleteArmed.value = false
  void nextTick(() => {
    hydrating = false
  })
}

/** NEW LOOP: keep any pending edit, then start a blank draft. */
function startNew(): void {
  flushPersist()
  resetEditor()
}

function onProjectChange(): void {
  selectedTagIds.value = []
  if (parentId.value && !groupOptions.value.some((group) => group.id === parentId.value)) {
    parentId.value = null
  }
  error.value = null
  status.value = null
}

function onProjectSelect(event: Event): void {
  const target = event.target as HTMLSelectElement | null
  if (!target) return
  projectId.value = target.value
  onProjectChange()
}

function onGroupSelect(event: Event): void {
  const target = event.target as HTMLSelectElement | null
  if (!target) return
  parentId.value = target.value || null
}

function onPrioritySelect(event: Event): void {
  const target = event.target as HTMLSelectElement | null
  if (!target) return
  priority.value = target.value as TodoPriority
}

function onMonthDaySelect(event: Event): void {
  const target = event.target as HTMLSelectElement | null
  if (!target) return
  monthDay.value = Number(target.value) || 1
}

function onIntervalInput(value: string): void {
  interval.value = Number(value) || 1
}

function setFrequency(next: TodoLoopFrequency): void {
  frequency.value = next
  interval.value = Math.min(interval.value, next === 'daily' ? 365 : next === 'weekly' ? 52 : 24)
  if (next === 'weekly' && weekdays.value.length === 0) {
    weekdays.value = [todoWeekday(startDate.value)]
  }
  if (next === 'monthly' && (!monthDay.value || monthDay.value < 1)) {
    monthDay.value = Number(startDate.value.slice(8, 10))
  }
  status.value = null
}

function toggleWeekday(weekday: number): void {
  weekdays.value = weekdays.value.includes(weekday)
    ? weekdays.value.filter((value) => value !== weekday)
    : [...weekdays.value, weekday]
  status.value = null
}

function onStartDateChange(): void {
  if (frequency.value === 'weekly' && weekdays.value.length === 0) {
    weekdays.value = [todoWeekday(startDate.value)]
  }
  status.value = null
}

function buildLoopInput(): NewTodoLoopInput {
  return {
    title: title.value.trim(),
    notes: notes.value,
    priority: priority.value,
    tagIds: [...selectedTagIds.value],
    projectId: projectId.value,
    parentId: parentId.value,
    enabled: draftEnabled.value,
    allowMulti: allowMulti.value,
    frequency: frequency.value,
    interval: interval.value,
    weekdays: frequency.value === 'weekly' ? [...weekdays.value] : [],
    monthDay: frequency.value === 'monthly' ? monthDay.value : null,
    startDate: startDate.value
  }
}

/**
 * Persist the editor without a SAVE button. A new draft becomes a template as
 * soon as it has a title and a Project; every later edit updates that template.
 */
function persistNow(): void {
  if (hydrating) return
  const trimmed = title.value.trim()
  // An empty title is an in-progress edit, not a reason to destroy the stored
  // template: keep the last persisted title until the field is filled again.
  if (!trimmed) return
  if (!projectId.value || !projectById.value.has(projectId.value)) return

  const input = buildLoopInput()
  status.value = null
  if (editingId.value) {
    if (!store.updateLoop(editingId.value, input)) {
      error.value = 'COULD NOT UPDATE THIS LOOP.'
      return
    }
    error.value = null
    return
  }

  const created = store.createLoop(input)
  if (!created) {
    error.value = 'COULD NOT CREATE THIS LOOP.'
    return
  }
  error.value = null
  editingId.value = created.id
  status.value = !created.enabled
    ? 'CREATED · PAUSED · NO TASK WILL BE GENERATED.'
    : created.lastGeneratedOn
      ? `CREATED · FIRST TASK DUE ${formatTodoDue(created.lastGeneratedOn)}`
      : 'CREATED · WAITING FOR THE NEXT DUE DATE.'
}

function schedulePersist(): void {
  if (hydrating) return
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = null
    persistNow()
  }, 450)
}

function cancelPersist(): void {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = null
}

function flushPersist(): void {
  cancelPersist()
  persistNow()
}

function requestDelete(): void {
  if (!editingId.value) return
  if (!deleteArmed.value) {
    deleteArmed.value = true
    return
  }
  // Drop the pending autosave before the template disappears.
  cancelPersist()
  if (!store.deleteLoop(editingId.value)) {
    error.value = 'COULD NOT DELETE THIS LOOP.'
    return
  }
  const next = loops.value[0] ?? null
  if (next) loadLoop(next)
  else resetEditor()
}

function selectLoop(loop: TodoLoop): void {
  if (editingId.value === loop.id) {
    flushPersist()
    return
  }
  flushPersist()
  loadLoop(loop)
}

watch(
  [
    title,
    notes,
    projectId,
    parentId,
    priority,
    selectedTagIds,
    draftEnabled,
    allowMulti,
    frequency,
    interval,
    weekdays,
    monthDay,
    startDate
  ],
  () => schedulePersist(),
  { deep: true }
)

watch(loops, (next) => {
  // A workspace reload or a remote removal can invalidate the selected row.
  if (editingId.value && !next.some((loop) => loop.id === editingId.value)) {
    cancelPersist()
    if (next[0]) loadLoop(next[0])
    else resetEditor()
  }
})

onMounted(() => {
  timer = setInterval(() => {
    today.value = localDateISO()
  }, 60_000)
  const first = loops.value[0]
  if (first) loadLoop(first)
  else resetEditor()
})

onBeforeUnmount(() => {
  flushPersist()
  if (timer) clearInterval(timer)
  timer = null
})
</script>

<template>
  <section class="todo-loop" :class="`is-${props.variant}`">
    <header class="loop-head">
      <div>
        <div class="loop-kicker">
          <span>// LOOP / RECURRING WORK</span>
          <span>DAILY · WEEKLY · MONTHLY</span>
        </div>
        <h1>Loop<em>周期任务</em></h1>
        <p>
          为重复工作保存模板，到达周期后自动在指定 Project / TaskGroup 生成一条任务；默认同一模板只保留一个未完成实例，ALLOW MULTI 会让每个到期日各生成一条并持续累积；编辑会自动保存。
        </p>
      </div>
      <div class="loop-summary">
        <div>
          <span>TEMPLATES</span>
          <strong>{{ loops.length }}</strong>
        </div>
        <div>
          <span>OPEN INSTANCES</span>
          <strong>{{ openInstances }}</strong>
        </div>
        <div>
          <span>NEXT DUE</span>
          <strong>{{ nextDue ? formatTodoDue(nextDue) : '—' }}</strong>
        </div>
      </div>
    </header>

    <div class="loop-body">
      <aside class="loop-list">
        <header class="loop-list__head">
          <span>LOOP TEMPLATES</span>
          <button type="button" class="loop-new" @click="startNew">
            <Plus :size="12" :stroke-width="1.8" />
            NEW LOOP
          </button>
        </header>

        <div class="loop-list__scroll">
          <button
            v-for="loop in loops"
            :key="loop.id"
            type="button"
            class="loop-card"
            :class="{ 'is-active': editingId === loop.id }"
            @click="selectLoop(loop)"
          >
            <span class="loop-card__top">
              <strong class="loop-card__title">{{ loop.title }}</strong>
              <span
                class="loop-card__open"
                :class="{
                  'is-open': store.loopOpenTaskCount(loop.id) > 0,
                  'is-off': !loop.enabled
                }"
              >
                {{
                  !loop.enabled
                    ? 'OFF'
                    : store.loopOpenTaskCount(loop.id) > 0
                      ? 'OPEN'
                      : 'IDLE'
                }}
              </span>
            </span>
            <span class="loop-card__schedule">{{ schedulePreviewFor(loop) }}</span>
            <span class="loop-card__meta">
              {{ projectName(loop) }} / {{ groupName(loop) }}
              <em v-if="loop.allowMulti" class="is-multi">MULTI</em>
              <em v-if="!loop.enabled">OFF</em>
              <em v-else-if="isLoopPaused(loop)">PAUSED</em>
            </span>
            <span class="loop-card__next">{{ loopNextLabel(loop) }}</span>
            <span class="loop-card__done">{{ completedLabel(loop.completedCount) }}</span>
          </button>

          <p v-if="loops.length === 0" class="loop-empty">
            No loops yet. Create one to schedule recurring work.
          </p>
        </div>
      </aside>

      <section v-if="editorOpen" class="loop-editor" :class="{ 'is-new': !editingId }">
        <header class="loop-editor__head">
          <div>
            <span>{{ editingId ? 'LOOP CONFIGURATION' : 'NEW LOOP TEMPLATE' }}</span>
            <h2>{{ editingId ? title || 'UNTITLED LOOP' : 'Define the next recurring task' }}</h2>
          </div>
          <span v-if="editingId" class="loop-editor__id">{{ editingId.slice(0, 8) }}</span>
        </header>

        <div class="loop-editor__body">
          <div class="loop-section">
            <span class="loop-section__title">01 / CONTENT</span>
            <div class="loop-field">
              <span>
                STATUS
                <em>{{ draftEnabled ? 'GENERATES ON SCHEDULE' : 'NO GENERATION · TASKS KEPT' }}</em>
              </span>
              <div class="loop-frequency" role="group" aria-label="Loop status">
                <button
                  type="button"
                  :class="{ 'is-active': draftEnabled }"
                  :aria-pressed="draftEnabled"
                  @click="draftEnabled = true"
                >
                  ENABLED
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': !draftEnabled }"
                  :aria-pressed="!draftEnabled"
                  @click="draftEnabled = false"
                >
                  PAUSED
                </button>
              </div>
              <p class="loop-hint">
                {{ completedLabel(editorCompletedCount) }} · COMPLETING A GENERATED TASK RETIRES IT
                AND INCREMENTS THIS COUNTER.
              </p>
            </div>
            <div class="loop-field">
              <span>
                ALLOW MULTI
                <em>{{ allowMulti ? 'NEW TASK ON EVERY DUE DATE' : 'ONE OPEN TASK AT A TIME' }}</em>
              </span>
              <div class="loop-frequency" role="group" aria-label="Allow multi">
                <button
                  type="button"
                  :class="{ 'is-active': !allowMulti }"
                  :aria-pressed="!allowMulti"
                  @click="allowMulti = false"
                >
                  OFF
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': allowMulti }"
                  :aria-pressed="allowMulti"
                  @click="allowMulti = true"
                >
                  ON
                </button>
              </div>
              <p class="loop-hint">
                OFF: a due date is skipped while an earlier generated task is still open. ON: every
                due date gets its own task even when older ones are unfinished, so daily increments
                stack up.
              </p>
            </div>
            <label class="loop-field">
              <span>TITLE <em>REQUIRED</em></span>
              <UiInput
                v-model="title"
                type="text"
                maxlength="200"
                spellcheck="false"
                placeholder="What repeats?"
                :focus-ring="false"
              />
            </label>
            <label class="loop-field">
              <span>NOTES</span>
              <UiTextarea
                v-model="notes"
                :rows="3"
                maxlength="4000"
                placeholder="Optional detail copied to every generated task."
                :focus-ring="false"
              />
            </label>
          </div>

          <div class="loop-section">
            <span class="loop-section__title">02 / TARGET</span>
            <div class="loop-pair">
              <label class="loop-field">
                <span>PROJECT</span>
                <UiSelect :value="projectId" @change="onProjectSelect">
                  <option v-if="!projectOptions.length" value="">NO ACTIVE PROJECT</option>
                  <option v-for="project in projectOptions" :key="project.id" :value="project.id">
                    {{ project.title }}{{ project.archivedAt ? ' (ARCHIVED)' : '' }}
                  </option>
                </UiSelect>
              </label>
              <label class="loop-field">
                <span>TASK GROUP</span>
                <UiSelect :value="parentId ?? ''" @change="onGroupSelect">
                  <option value="">ROOT OF PROJECT</option>
                  <option v-for="group in groupOptions" :key="group.id" :value="group.id">
                    {{ group.path }}
                  </option>
                </UiSelect>
              </label>
            </div>
            <p v-if="selectedProjectArchived" class="loop-warning">
              TARGET PROJECT IS ARCHIVED · GENERATION IS PAUSED UNTIL IT IS RESTORED OR RETARGETED.
            </p>
          </div>

          <div class="loop-section">
            <span class="loop-section__title">03 / TASK FIELDS</span>
            <div class="loop-pair">
              <label class="loop-field">
                <span>PRIORITY</span>
                <UiSelect :value="priority" @change="onPrioritySelect">
                  <option value="low">LOW</option>
                  <option value="normal">NORMAL</option>
                  <option value="high">HIGH</option>
                </UiSelect>
              </label>
              <label class="loop-field">
                <span>START DATE</span>
                <UiInput
                  v-model="startDate"
                  type="date"
                  :focus-ring="false"
                  @change="onStartDateChange"
                />
              </label>
            </div>
            <div class="loop-field">
              <span>
                TAGS
                <em>{{ tagOptions.length ? (tagTemplate?.name ?? '') : 'NO TEMPLATE' }}</em>
                <em v-if="tagSingle">SINGLE</em>
              </span>
              <TodoTagPicker
                v-model="selectedTagIds"
                :options="tagOptions"
                :single="tagSingle"
                :variant="props.variant"
              />
            </div>
          </div>

          <div class="loop-section">
            <span class="loop-section__title">04 / SCHEDULE</span>
            <div class="loop-frequency" role="group" aria-label="Loop frequency">
              <button
                v-for="option in ([
                  { value: 'daily', label: 'DAILY' },
                  { value: 'weekly', label: 'WEEKLY' },
                  { value: 'monthly', label: 'MONTHLY' }
                ] as const)"
                :key="option.value"
                type="button"
                :class="{ 'is-active': frequency === option.value }"
                :aria-pressed="frequency === option.value"
                @click="setFrequency(option.value)"
              >
                {{ option.label }}
              </button>
            </div>

            <div class="loop-pair">
              <label class="loop-field">
                <span>EVERY</span>
                <div class="loop-interval">
                  <UiInput
                    :model-value="interval"
                    type="number"
                    min="1"
                    :max="maxInterval"
                    :focus-ring="false"
                    @update:model-value="onIntervalInput"
                  />
                  <span>{{ frequency === 'daily' ? 'DAYS' : frequency === 'weekly' ? 'WEEKS' : 'MONTHS' }}</span>
                </div>
              </label>
              <div class="loop-field">
                <span>PREVIEW</span>
                <div class="loop-preview">{{ schedulePreview }}</div>
              </div>
            </div>

            <div v-if="frequency === 'weekly'" class="loop-field">
              <span>WEEKDAYS <em>MULTI-SELECT · WEIGHTED TOWARD THE START DATE</em></span>
              <div class="loop-weekdays">
                <button
                  v-for="(label, index) in TODO_LOOP_WEEKDAY_LABELS"
                  :key="label"
                  type="button"
                  :class="{ 'is-active': weekdays.includes(index + 1) }"
                  :aria-pressed="weekdays.includes(index + 1)"
                  @click="toggleWeekday(index + 1)"
                >
                  {{ label }}
                </button>
              </div>
            </div>

            <label v-if="frequency === 'monthly'" class="loop-field">
              <span>DAY OF MONTH <em>1–31 · SHORT MONTHS ARE SKIPPED</em></span>
              <UiSelect :value="monthDay" @change="onMonthDaySelect">
                <option v-for="day in 31" :key="day" :value="day">{{ day }}</option>
              </UiSelect>
            </label>

            <p class="loop-hint">
              NEXT OCCURRENCE:
              <strong>{{ nextPreview ? formatTodoDue(nextPreview) : 'NONE FROM THIS RULE' }}</strong>
              · Generated tasks inherit this content and set the occurrence date as their due date.
            </p>
          </div>

          <p v-if="error" class="loop-error">{{ error }}</p>
          <p v-if="status" class="loop-status">{{ status }}</p>
          <p v-if="deleteArmed" class="loop-warning">
            CLICK CONFIRM DELETE AGAIN TO REMOVE THIS TEMPLATE. TASKS ALREADY GENERATED WILL STAY.
          </p>
        </div>

        <footer class="loop-editor__foot">
          <button
            v-if="editingId"
            type="button"
            class="loop-delete"
            :class="{ 'is-armed': deleteArmed }"
            @click="requestDelete"
          >
            <Trash2 :size="13" :stroke-width="1.7" />
            {{ deleteArmed ? 'CONFIRM DELETE' : 'DELETE' }}
          </button>
          <span class="loop-editor__note">
            {{
              editingId
                ? 'CHANGES SAVE AUTOMATICALLY · DELETING A TEMPLATE NEVER DELETES ITS TASKS'
                : 'A NEW LOOP IS CREATED AS SOON AS A TITLE IS ENTERED'
            }}
          </span>
          <button v-if="deleteArmed" type="button" class="loop-cancel" @click="deleteArmed = false">
            CANCEL
          </button>
        </footer>
      </section>

      <section v-else class="loop-editor loop-editor--empty">
        <p>Select a LOOP template or create a new one.</p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.todo-loop {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}

.loop-head {
  display: flex;
  flex: 0 0 auto;
  gap: 22px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 2px 0 12px;
  border-bottom: 1px solid var(--line);
}

.loop-kicker {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.05em;
}

.loop-kicker span:first-child {
  color: var(--accent);
}

.loop-head h1 {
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

.loop-head h1 em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 14px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.loop-head p {
  max-width: 720px;
  margin: 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.7;
}

.loop-summary {
  display: flex;
  flex: 0 0 auto;
  gap: 18px;
  align-items: flex-end;
  padding-bottom: 2px;
}

.loop-summary div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: flex-end;
}

.loop-summary span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.loop-summary strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 400;
  line-height: 1;
}

.loop-body {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(260px, 330px) minmax(0, 1fr);
  gap: 12px;
  min-width: 0;
  min-height: 0;
}

.loop-list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.loop-list__head {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.loop-new {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  min-height: 26px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.loop-new:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 7%, transparent);
}

.loop-list__scroll {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  padding: 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.loop-card {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  padding: 11px;
  border: 1px solid var(--line);
  border-radius: 2px;
  background: color-mix(in srgb, var(--surface) 82%, var(--surface-hover));
  color: var(--text);
  text-align: left;
}

.loop-card:hover {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
}

.loop-card.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 7%, var(--surface));
}

.loop-card__top {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: space-between;
}

.loop-card__title {
  overflow: hidden;
  color: var(--text-soft);
  font-size: 14px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.loop-card__open {
  flex: 0 0 auto;
  padding: 2px 5px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.loop-card__open.is-open {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  color: var(--accent);
}

.loop-card__open.is-off {
  border-color: var(--line);
  color: var(--text-faint);
  background: transparent;
}

.loop-card__schedule {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.loop-card__meta {
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.loop-card__meta em {
  margin-left: 5px;
  color: var(--danger);
  font-style: normal;
}

.loop-card__meta em.is-multi {
  color: var(--accent);
}

.loop-card__next {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.loop-card__done {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.loop-empty {
  margin: 0;
  padding: 16px 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1.6;
  letter-spacing: 0.03em;
}

.loop-editor {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.loop-editor__head {
  display: flex;
  flex: 0 0 auto;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--line-soft);
}

.loop-editor__head span {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.loop-editor__head h2 {
  margin: 6px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1.05;
}

.loop-editor__id {
  color: var(--text-faint) !important;
  font-size: 9px !important;
  letter-spacing: 0.08em !important;
}

.loop-editor__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  padding: 14px 16px;
  overflow-y: auto;
}

.loop-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 0 2px;
  border-bottom: 1px solid var(--line-soft);
}

.loop-section:last-of-type {
  border-bottom: 0;
}

.loop-section__title {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.loop-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.loop-field > span {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  align-items: baseline;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.loop-field em {
  color: var(--text-faint);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.04em;
}

.loop-field input,
.loop-field select,
.loop-field textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 13px;
}

.loop-field input,
.loop-field select {
  height: 38px;
  padding: 0 10px;
}

.loop-field select {
  color-scheme: inherit;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
}

.loop-field textarea {
  min-height: 84px;
  padding: 9px 10px;
  resize: vertical;
  font-size: 12px;
  line-height: 1.6;
}

.loop-field input:focus,
.loop-field select:focus,
.loop-field textarea:focus {
  border-color: var(--accent);
}

.loop-pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 10px;
}

.loop-interval {
  display: flex;
  align-items: center;
  height: 38px;
  border: 1px solid var(--line);
  background: var(--bg);
}

.loop-interval input {
  width: 76px;
  border: 0;
  background: transparent;
}

.loop-interval span {
  padding-right: 10px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.loop-preview {
  display: flex;
  align-items: center;
  min-height: 38px;
  padding: 0 10px;
  border: 1px dashed var(--line);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.loop-frequency {
  display: flex;
  gap: 2px;
}

.loop-frequency button {
  flex: 0 0 auto;
  min-height: 32px;
  padding: 0 13px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.loop-frequency button.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--text);
}

.loop-weekdays {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.loop-weekdays button {
  width: 52px;
  height: 32px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.loop-weekdays button.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--text);
}

.loop-hint {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1.6;
  letter-spacing: 0.03em;
}

.loop-hint strong {
  color: var(--text-soft);
  font-weight: 400;
}

.loop-warning {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1.5;
  letter-spacing: 0.03em;
}

.loop-error {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.loop-status {
  margin: 0;
  color: var(--success);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.loop-editor__foot {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: center;
  justify-content: flex-end;
  padding: 11px 16px;
  border-top: 1px solid var(--line-soft);
}

.loop-editor__note {
  margin-right: auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.loop-delete,
.loop-cancel {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  min-height: 32px;
  padding: 0 13px;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.loop-delete,
.loop-cancel {
  border: 1px solid var(--line);
  color: var(--text-muted);
}

.loop-delete:hover,
.loop-cancel:hover {
  border-color: var(--danger);
  color: var(--danger);
}

.loop-delete.is-armed {
  border-color: var(--danger);
  color: var(--danger);
}

.loop-editor--empty {
  display: grid;
  place-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
}

.todo-loop.is-scifi .loop-list,
.todo-loop.is-scifi .loop-editor,
.todo-loop.is-scifi .loop-card {
  border-radius: 0;
}

.todo-loop.is-scifi .loop-head h1 {
  color: transparent;
  font-family: var(--font-display);
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-loop.is-scifi .loop-head h1 em {
  color: var(--text-muted);
  -webkit-text-stroke: 0;
}

.todo-loop.is-scifi .loop-frequency button.is-active,
.todo-loop.is-scifi .loop-weekdays button.is-active {
  border-color: var(--accent);
  color: var(--accent);
}

.todo-loop.is-scifi .loop-card.is-active {
  border-color: var(--accent);
}

@media (max-width: 1180px) {
  .loop-body {
    grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  }

  .loop-summary {
    display: none;
  }
}

@media (max-width: 900px) {
  .loop-body {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(180px, 34%) minmax(0, 1fr);
  }
}
</style>
