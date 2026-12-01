<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Plus } from '@lucide/vue'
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
import UiInput from '@renderer/ui/UiInput.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import UiTextarea from '@renderer/ui/UiTextarea.vue'
import TodoTagPicker from './TodoTagPicker.vue'
import TodoDependencyPicker from './TodoDependencyPicker.vue'
import TodoModal from './TodoModal.vue'

const props = defineProps<{
  open: boolean
  variant: 'business' | 'scifi'
  parentId: string | null
  parentTitle: string | null
  initialProjectId?: string | null
  initialGroupId?: string | null
  initialDueDate?: string | null
  initialVersionId?: string | null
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
const selectedVersionId = ref<string | null>(null)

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
const versionOptions = computed(() =>
  selectedProjectId.value
    ? store.state.versions.filter((version) => version.projectId === selectedProjectId.value)
    : []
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
const titleInput = ref<InstanceType<typeof UiInput> | null>(null)
const linkInput = ref<InstanceType<typeof UiInput> | null>(null)

const linkInvalid = computed(
  () => nodeType.value === 'task' && Boolean(link.value.trim()) && !normalizeExternalUrl(link.value)
)

const modalTitle = computed(() => {
  if (props.variant === 'scifi') {
    return nodeType.value === 'group' ? 'NEW GROUP NODE' : 'NEW TASK NODE'
  }
  return nodeType.value === 'group' ? 'NEW TASK GROUP' : 'NEW TASK'
})

const submitLabel = computed(() => {
  if (nodeType.value === 'group') return 'ADD GROUP'
  return props.variant === 'scifi' ? 'ADD NODE' : 'ADD TASK'
})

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
  const initialVersionId = props.initialVersionId ?? null
  selectedVersionId.value =
    initialVersionId && versionOptions.value.some((version) => version.id === initialVersionId)
      ? initialVersionId
      : null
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
  selectedVersionId.value = null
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
    input.versionId = selectedVersionId.value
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
  <TodoModal
    :open="open"
    :kicker="parentTitle ? 'TASK MATRIX / CHILD ENTRY' : 'TASK MATRIX / NEW ENTRY'"
    :title="modalTitle"
    :modal-class="variant === 'scifi' ? 'is-scifi is-scroll-body' : 'is-business is-scroll-body'"
    close-title="Close new task"
    @close="requestClose"
  >
        <form id="todo-task-form" class="todo-modal__form" @submit.prevent="submit">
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

          <div class="todo-modal__pair" :class="{ 'has-version': nodeType === 'task' }">
            <div class="todo-modal__field">
              <span>PROJECT</span>
              <div v-if="lockProject" class="todo-modal__readonly">
                {{ selectedProjectLabel }}
              </div>
              <UiSelect
                v-else
                :value="selectedProjectId ?? ''"
                @change="selectedProjectId = ($event.target as HTMLSelectElement).value || null"
              >
                <option v-for="project in projectOptions" :key="project.id" :value="project.id">
                  {{ project.title }}
                </option>
              </UiSelect>
            </div>
            <div v-if="nodeType === 'task'" class="todo-modal__field">
              <span>VERSION <em>OPTIONAL</em></span>
              <UiSelect
                :value="selectedVersionId ?? ''"
                @change="selectedVersionId = ($event.target as HTMLSelectElement).value || null"
              >
                <option value="">NO VERSION</option>
                <option v-for="version in versionOptions" :key="version.id" :value="version.id">
                  {{ version.title }}
                </option>
              </UiSelect>
            </div>
            <div class="todo-modal__field">
              <span>TASK GROUP</span>
              <div v-if="lockGroup" class="todo-modal__readonly">
                {{ selectedGroupLabel }}
              </div>
              <UiSelect
                v-else
                :value="selectedGroupId ?? ''"
                @change="selectedGroupId = ($event.target as HTMLSelectElement).value || null"
              >
                <option value="">NO GROUP</option>
                <option v-for="group in groupOptions" :key="group.id" :value="group.id">
                  {{ group.path }}
                </option>
              </UiSelect>
            </div>
          </div>

          <div v-if="parentTitle" class="todo-modal__context">
            <span>PARENT</span>
            <strong>{{ parentTitle }}</strong>
          </div>

          <label class="todo-modal__field todo-modal__field--full">
            <span>{{ nodeType === 'group' ? 'GROUP TITLE' : 'TITLE' }} <em>REQUIRED</em></span>
            <UiInput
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
            <UiTextarea
              v-model="notes"
              :rows="4"
              maxlength="4000"
              placeholder="Optional detail, context or next step."
              @keydown.ctrl.enter.prevent="submit"
            />
          </label>

          <label v-if="nodeType === 'task'" class="todo-modal__field todo-modal__field--full">
            <span>LINK <em>OPTIONAL · HTTP(S)</em></span>
            <UiInput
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
              <UiSelect
                :value="priority"
                @change="priority = ($event.target as HTMLSelectElement).value as TodoPriority"
              >
                <option value="low">LOW</option>
                <option value="normal">NORMAL</option>
                <option value="high">HIGH</option>
              </UiSelect>
            </label>
            <label class="todo-modal__field">
              <span>DUE</span>
              <UiInput v-model="dueDate" type="date" />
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
        </form>

    <template #footer>
      <span class="todo-modal__hint">ENTER TO ADD · ESC TO CLOSE</span>
      <div class="todo-modal__actions">
        <button type="button" class="todo-modal__cancel" @click="requestClose">CANCEL</button>
        <button type="submit" form="todo-task-form" class="todo-modal__submit">
          <Plus :size="13" :stroke-width="1.8" />
          {{ submitLabel }}
        </button>
      </div>
    </template>
  </TodoModal>
</template>

<style scoped>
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

.todo-modal__pair.has-version {
  grid-template-columns: repeat(3, minmax(0, 1fr));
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
  .todo-modal__pair,
  .todo-modal__pair.has-version {
    grid-template-columns: 1fr;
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

.todo-modal__pair {
  gap: 14px;
}

.todo-modal__error {
  font-size: 9px;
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


