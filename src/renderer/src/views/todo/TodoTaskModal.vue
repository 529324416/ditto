<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Plus, X } from '@lucide/vue'
import { normalizeExternalUrl } from '@shared/links'
import {
  buildTodoGroupOptions,
  localDateOffset,
  type NewTodoInput,
  type TodoNodeType,
  type TodoPriority,
  type TodoProject
} from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import TodoTagPicker from './TodoTagPicker.vue'
import TodoDependencyPicker from './TodoDependencyPicker.vue'

const props = defineProps<{
  open: boolean
  variant: 'business' | 'scifi'
  parentId: string | null
  parentTitle: string | null
  initialProjectId?: string | null
  initialGroupId?: string | null
  initialDueDate?: string | null
  lockProject?: boolean
  lockGroup?: boolean
  taskOnly?: boolean
}>()

const emit = defineEmits<{
  close: []
  create: [input: NewTodoInput]
}>()

const store = useTodoStore()

const selectedProjectId = ref<string | null>(null)
const selectedGroupId = ref<string | null>(null)

const projectOptions = computed(() => store.activeProjects.value)
const selectedProject = computed(() =>
  selectedProjectId.value ? (store.projectById.value.get(selectedProjectId.value) ?? null) : null
)
const groupOptions = computed(() =>
  selectedProjectId.value
    ? buildTodoGroupOptions(store.state.items, selectedProjectId.value)
    : []
)
const selectedGroup = computed(
  () => groupOptions.value.find((option) => option.id === selectedGroupId.value) ?? null
)
const selectedGroupLabel = computed(
  () => selectedGroup.value?.path || props.parentTitle || 'NO GROUP'
)
const selectedProjectLabel = computed(() => selectedProject.value?.title ?? 'NO PROJECT')

const tagTemplate = computed(() => {
  const project = selectedProject.value
  return project?.tagTemplateId
    ? (store.tagTemplateById.value.get(project.tagTemplateId) ?? null)
    : null
})
const tagOptions = computed(() => tagTemplate.value?.items ?? [])
const templateName = computed(() => tagTemplate.value?.name ?? '')
const tagSingle = computed(() => Boolean(selectedProject.value?.tagSingle))

const title = ref('')
const notes = ref('')
const link = ref('')
const nodeType = ref<TodoNodeType>('task')
const priority = ref<TodoPriority>('normal')
const dueDate = ref('')
const selectedTagIds = ref<string[]>([])
const selectedDependencyIds = ref<string[]>([])
const error = ref<string | null>(null)
const titleInput = ref<HTMLInputElement | null>(null)
const linkInput = ref<HTMLInputElement | null>(null)

const linkInvalid = computed(
  () => nodeType.value === 'task' && Boolean(link.value.trim()) && !normalizeExternalUrl(link.value)
)

function resolveInitialProject(): string | null {
  const active = store.activeProjects.value
  const requested = props.initialProjectId
  if (requested && active.some((project) => project.id === requested)) return requested
  const current = store.activeProject.value
  if (current && active.some((project) => project.id === current.id)) return current.id
  return active[0]?.id ?? null
}

function templateTags(project: TodoProject | null): string[] {
  const template = project?.taskTemplate
  if (!template) return []
  const allowed = new Set(tagOptions.value.map((tag) => tag.id))
  const tags = template.tagIds.filter((id) => allowed.has(id))
  return tagSingle.value ? tags.slice(0, 1) : tags
}

function templateDueDate(project: TodoProject | null): string {
  const offset = project?.taskTemplate.dueOffsetDays
  return offset === null || offset === undefined ? '' : localDateOffset(offset)
}

let resetting = false

function reset(): void {
  resetting = true
  title.value = ''
  notes.value = ''
  link.value = ''
  nodeType.value = 'task'
  priority.value = 'normal'
  dueDate.value = props.initialDueDate ?? ''
  selectedTagIds.value = []
  selectedDependencyIds.value = []
  selectedProjectId.value = resolveInitialProject()
  const project = selectedProject.value
  const template = project?.taskTemplate
  priority.value = template?.priority ?? 'normal'
  selectedTagIds.value = templateTags(project)
  if (!props.initialDueDate) dueDate.value = templateDueDate(project)
  const initialGroupId = props.initialGroupId ?? props.parentId ?? null
  const fallbackGroup = template?.parentId ?? null
  selectedGroupId.value = groupOptions.value.some((option) => option.id === initialGroupId)
    ? initialGroupId
    : groupOptions.value.some((option) => option.id === fallbackGroup)
      ? fallbackGroup
      : null
  error.value = null
  void nextTick(() => {
    resetting = false
  })
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    reset()
    void nextTick(() => titleInput.value?.focus())
  },
  { immediate: true }
)

watch(selectedProjectId, () => {
  if (resetting) return
  const project = selectedProject.value
  const template = project?.taskTemplate
  selectedTagIds.value = templateTags(project)
  selectedDependencyIds.value = []
  priority.value = template?.priority ?? 'normal'
  if (!props.initialDueDate) dueDate.value = templateDueDate(project)
  if (
    selectedGroupId.value &&
    !groupOptions.value.some((option) => option.id === selectedGroupId.value)
  ) {
    const fallbackGroup = template?.parentId ?? null
    selectedGroupId.value = groupOptions.value.some((option) => option.id === fallbackGroup)
      ? fallbackGroup
      : null
  } else if (!selectedGroupId.value) {
    const fallbackGroup = template?.parentId ?? null
    if (groupOptions.value.some((option) => option.id === fallbackGroup)) {
      selectedGroupId.value = fallbackGroup
    }
  }
})

function requestClose(): void {
  emit('close')
}

function normalizeLinkInput(): void {
  const normalized = normalizeExternalUrl(link.value)
  if (normalized) link.value = normalized
}

function submit(): void {
  const trimmedTitle = title.value.trim()
  if (!trimmedTitle) {
    error.value = 'A title is required.'
    titleInput.value?.focus()
    return
  }

  if (!selectedProjectId.value || !selectedProject.value) {
    error.value = 'Select a project.'
    return
  }

  let normalizedLink: string | null = null
  if (nodeType.value === 'task' && link.value.trim()) {
    normalizedLink = normalizeExternalUrl(link.value)
    if (!normalizedLink) {
      error.value = 'LINK MUST BE A VALID HTTP(S) URL.'
      linkInput.value?.focus()
      return
    }
  }

  const input: NewTodoInput = {
    type: nodeType.value,
    projectId: selectedProjectId.value,
    parentId: selectedGroupId.value,
    title: trimmedTitle,
    notes: notes.value.trim()
  }

  if (nodeType.value === 'task') {
    input.priority = priority.value
    input.link = normalizedLink
    input.dueDate = dueDate.value || null
    input.tagIds = [...selectedTagIds.value]
    input.dependsOn = [...selectedDependencyIds.value]
  }

  emit('create', input)
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  requestClose()
}

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="todo-modal__overlay"
      @click.self="requestClose"
      @keydown.esc.stop.prevent="requestClose"
    >
      <section
        class="todo-modal"
        :class="{ 'is-scifi': variant === 'scifi', 'is-business': variant === 'business' }"
        role="dialog"
        aria-modal="true"
        aria-labelledby="todo-modal-title"
      >
        <header class="todo-modal__head">
          <div>
            <span class="todo-modal__kicker">
              {{ parentTitle ? 'TASK MATRIX / CHILD ENTRY' : 'TASK MATRIX / NEW ENTRY' }}
            </span>
            <h2 id="todo-modal-title">
              {{
                variant === 'scifi'
                  ? nodeType === 'group'
                    ? 'NEW GROUP NODE'
                    : 'NEW TASK NODE'
                  : nodeType === 'group'
                    ? 'NEW TASK GROUP'
                    : 'NEW TASK'
              }}
            </h2>
          </div>
          <button type="button" class="todo-modal__close" aria-label="Close new task" @click="requestClose">
            <X :size="15" :stroke-width="1.6" />
          </button>
        </header>

        <form class="todo-modal__form" @submit.prevent="submit">
          <div v-if="!taskOnly" class="todo-modal__type">
            <span>CREATE AS</span>
            <div class="todo-modal__type-toggle" role="group" aria-label="Create as">
              <button
                type="button"
                :class="{ 'is-active': nodeType === 'task' }"
                :aria-pressed="nodeType === 'task'"
                @click="nodeType = 'task'"
              >
                TASK
              </button>
              <button
                type="button"
                :class="{ 'is-active': nodeType === 'group' }"
                :aria-pressed="nodeType === 'group'"
                @click="nodeType = 'group'"
              >
                TASK GROUP
              </button>
            </div>
          </div>

          <div class="todo-modal__pair">
            <div class="todo-modal__field">
              <span>PROJECT</span>
              <div v-if="lockProject" class="todo-modal__readonly">
                {{ selectedProjectLabel }}
              </div>
              <select v-else v-model="selectedProjectId">
                <option v-for="project in projectOptions" :key="project.id" :value="project.id">
                  {{ project.title }}
                </option>
              </select>
            </div>
            <div class="todo-modal__field">
              <span>TASK GROUP</span>
              <div v-if="lockGroup" class="todo-modal__readonly">
                {{ selectedGroupLabel }}
              </div>
              <select v-else v-model="selectedGroupId">
                <option :value="null">NO GROUP</option>
                <option v-for="group in groupOptions" :key="group.id" :value="group.id">
                  {{ group.path }}
                </option>
              </select>
            </div>
          </div>

          <div v-if="parentTitle" class="todo-modal__context">
            <span>PARENT</span>
            <strong>{{ parentTitle }}</strong>
          </div>

          <label class="todo-modal__field todo-modal__field--full">
            <span>{{ nodeType === 'group' ? 'GROUP TITLE' : 'TITLE' }} <em>REQUIRED</em></span>
            <input
              ref="titleInput"
              v-model="title"
              type="text"
              maxlength="200"
              spellcheck="false"
              :placeholder="nodeType === 'group' ? 'Name this task group' : 'What needs to happen?'"
              autocomplete="off"
            />
          </label>

          <label class="todo-modal__field todo-modal__field--full">
            <span>NOTES</span>
            <textarea
              v-model="notes"
              rows="4"
              maxlength="4000"
              placeholder="Optional detail, context or next step."
              @keydown.ctrl.enter.prevent="submit"
            />
          </label>

          <label v-if="nodeType === 'task'" class="todo-modal__field todo-modal__field--full">
            <span>LINK <em>OPTIONAL · HTTP(S)</em></span>
            <input
              ref="linkInput"
              v-model="link"
              class="todo-modal__link-input"
              type="text"
              maxlength="2048"
              spellcheck="false"
              placeholder="https://example.com/page"
              autocomplete="off"
              @blur="normalizeLinkInput"
            />
            <p v-if="linkInvalid" class="todo-modal__link-hint">
              Use an absolute http(s) URL.
            </p>
          </label>

          <div v-if="nodeType === 'task'" class="todo-modal__pair">
            <label class="todo-modal__field">
              <span>PRIORITY</span>
              <select v-model="priority">
                <option value="low">LOW</option>
                <option value="normal">NORMAL</option>
                <option value="high">HIGH</option>
              </select>
            </label>
            <label class="todo-modal__field">
              <span>DUE</span>
              <input v-model="dueDate" type="date" />
            </label>
          </div>

          <div v-if="nodeType === 'task'" class="todo-modal__field todo-modal__field--full">
            <span>
              TAGS
              <em>{{ tagOptions.length ? templateName : 'NO TEMPLATE' }}</em>
              <em v-if="tagSingle">SINGLE</em>
            </span>
            <TodoTagPicker
              v-model="selectedTagIds"
              :options="tagOptions"
              :single="tagSingle"
              :variant="variant"
            />
            <p v-if="!tagOptions.length" class="todo-modal__tag-hint">
              Assign a tag template to this project from the project editor.
            </p>
          </div>

          <div v-if="nodeType === 'task'" class="todo-modal__field todo-modal__field--full">
            <span>
              DEPENDS ON
              <em>PREREQUISITES · SAME PROJECT · NO CYCLES</em>
            </span>
            <TodoDependencyPicker
              :project-id="selectedProjectId"
              :owner-task-id="null"
              v-model="selectedDependencyIds"
              :variant="variant"
            />
          </div>

          <p v-if="error" class="todo-modal__error">{{ error }}</p>

          <footer class="todo-modal__foot">
            <span class="todo-modal__hint">ENTER TO ADD · ESC TO CLOSE</span>
            <div class="todo-modal__actions">
              <button type="button" class="todo-modal__cancel" @click="requestClose">CANCEL</button>
              <button type="submit" class="todo-modal__submit">
                <Plus :size="13" :stroke-width="1.8" />
                {{
                  variant === 'scifi'
                    ? nodeType === 'group'
                      ? 'ADD GROUP'
                      : 'ADD NODE'
                    : nodeType === 'group'
                      ? 'ADD GROUP'
                      : 'ADD TASK'
                }}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.todo-modal__overlay {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  padding: 24px;
  overflow: auto;
  background: color-mix(in srgb, var(--bg) 58%, transparent);
  backdrop-filter: blur(9px);
  place-items: center;
}

.todo-modal {
  width: min(560px, 100%);
  max-height: calc(100vh - 48px);
  overflow: auto;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-popover);
}

.todo-modal.is-scifi {
  border-color: var(--line-strong);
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

.todo-modal__head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 17px 18px 13px;
  border-bottom: 1px solid var(--line);
}

.todo-modal__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.todo-modal h2 {
  margin: 7px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
}

.todo-modal.is-scifi h2 {
  color: transparent;
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-modal__close {
  display: grid;
  width: 28px;
  height: 28px;
  color: var(--text-faint);
  place-items: center;
  transition: color 130ms var(--ease-out);
}

.todo-modal__close:hover {
  color: var(--text);
}

.todo-modal__form {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 15px 18px 17px;
}

.todo-modal__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.todo-modal__field > span {
  display: flex;
  gap: 7px;
  align-items: baseline;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.todo-modal__field em {
  color: var(--text-faint);
  font-size: 5px;
  font-style: normal;
  letter-spacing: 0.04em;
  opacity: 0.7;
}

.todo-modal__field input,
.todo-modal__field select,
.todo-modal__field textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 11px;
}

.todo-modal__field input,
.todo-modal__field select {
  height: 34px;
  padding: 0 9px;
}

.todo-modal__field select {
  color-scheme: inherit;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.todo-modal__field textarea {
  min-height: 82px;
  padding: 9px;
  resize: vertical;
  font-size: 10px;
  line-height: 1.6;
}

.todo-modal__field input:focus,
.todo-modal__field select:focus,
.todo-modal__field textarea:focus {
  border-color: var(--accent);
}

.todo-modal__readonly {
  display: flex;
  align-items: center;
  width: 100%;
  height: 40px;
  min-width: 0;
  padding: 0 11px;
  overflow: hidden;
  border: 1px dashed var(--line);
  background: var(--bg);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-modal__pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.todo-modal__error {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
}

.todo-modal__link-hint {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.03em;
}

.todo-modal__foot {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding-top: 4px;
}

.todo-modal__hint {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.todo-modal__tag-hint {
  margin: 0;
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.5;
}

.todo-modal__actions {
  display: flex;
  gap: 6px;
}

.todo-modal__cancel,
.todo-modal__submit {
  display: flex;
  gap: 6px;
  align-items: center;
  min-height: 31px;
  padding: 0 12px;
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.todo-modal__cancel {
  border: 1px solid var(--line);
  color: var(--text-muted);
}

.todo-modal__cancel:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-modal__submit {
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.todo-modal.is-business .todo-modal__submit {
  border-color: var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.todo-modal.is-business .todo-modal__submit:hover {
  border-color: var(--text);
  background: var(--text);
  color: var(--bg);
}

.todo-modal__submit:hover {
  background: var(--text);
  border-color: var(--text);
  color: var(--bg);
}

@media (max-width: 560px) {
  .todo-modal__overlay {
    padding: 12px;
    place-items: start center;
  }

  .todo-modal__pair {
    grid-template-columns: 1fr;
  }

  .todo-modal__foot {
    align-items: flex-start;
    flex-direction: column;
  }

  .todo-modal__actions {
    width: 100%;
  }

  .todo-modal__cancel,
  .todo-modal__submit {
    flex: 1;
    justify-content: center;
  }
}
/* Readability pass: larger working controls, still compact at 1120x720. */
.todo-modal__link-hint {
  font-size: 7px;
}

.todo-modal {
  width: min(640px, 100%);
}

.todo-modal__head {
  padding: 20px 22px 16px;
}

.todo-modal__kicker {
  font-size: 8px;
}

.todo-modal h2 {
  font-size: 27px;
}

.todo-modal.is-scifi h2 {
  font-size: 25px;
}

.todo-modal__close {
  width: 32px;
  height: 32px;
}

.todo-modal__form {
  gap: 14px;
  padding: 18px 22px 20px;
}

.todo-modal__field {
  gap: 7px;
}

.todo-modal__field > span {
  font-size: 8px;
}

.todo-modal__field em {
  font-size: 7px;
}

.todo-modal__field input,
.todo-modal__field select {
  height: 40px;
  font-size: 14px;
}

.todo-modal__field select {
  font-size: 10px;
}

.todo-modal__field textarea {
  min-height: 112px;
  font-size: 13px;
}

.todo-modal__pair {
  gap: 14px;
}

.todo-modal__error {
  font-size: 9px;
}

.todo-modal__foot {
  padding-top: 6px;
}

.todo-modal__hint {
  font-size: 7px;
}

.todo-modal__cancel,
.todo-modal__submit {
  min-height: 36px;
  padding: 0 15px;
  font-size: 8px;
}

.todo-modal__type {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.todo-modal__type > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.07em;
}

.todo-modal__type-toggle {
  display: flex;
  gap: 2px;
}

.todo-modal__type-toggle button {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-modal__type-toggle button.is-active {
  border-color: var(--accent);
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.todo-modal__context {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding: 8px 10px;
  border-left: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.todo-modal__context span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-modal__context strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

</style>


