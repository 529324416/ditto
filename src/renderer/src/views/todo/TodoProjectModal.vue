<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Archive, Folder, Plus, RotateCcw, Tags, Trash2 } from '@lucide/vue'
import type {
  NewProjectInput,
  TodoPriority,
  TodoProject,
  TodoTaskTemplate,
  TodoVersion
} from '@renderer/features/todo/model'
import { buildTodoGroupOptions } from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import TodoCollectionModal from './TodoCollectionModal.vue'
import TodoModal from './TodoModal.vue'
import TodoSelect from './TodoSelect.vue'
import TodoTagPicker from './TodoTagPicker.vue'
import TodoTagTemplateModal from './TodoTagTemplateModal.vue'

const props = defineProps<{
  open: boolean
  variant: 'business' | 'scifi'
  project: TodoProject | null
  defaultCollectionId?: string | null
}>()

const emit = defineEmits<{
  close: []
  save: [input: NewProjectInput]
  archive: []
  restore: []
  delete: []
}>()

const store = useTodoStore()

const title = ref('')
const description = ref('')
const collectionId = ref('')
const creatingCollection = ref(false)
const newCollectionTitle = ref('')
const collectionError = ref<string | null>(null)
const collectionManagerOpen = ref(false)
const tagTemplateId = ref('')
const tagSingle = ref(false)
const error = ref<string | null>(null)
const confirmingDelete = ref(false)
const tagManagerOpen = ref(false)
const titleInput = ref<HTMLInputElement | null>(null)
const templateGroupId = ref('')
const templatePriority = ref<TodoPriority>('normal')
const templateTagIds = ref<string[]>([])
const templateDueOffset = ref('')
const newVersionTitle = ref('')
const newVersionDueDate = ref('')
const versionError = ref<string | null>(null)

const isEditing = computed(() => Boolean(props.project))
const isArchived = computed(() => Boolean(props.project?.archivedAt))
const collectionOptions = computed(() => [
  { value: '', label: 'NO COLLECTION' },
  ...store.collections.value.map((collection) => ({
    value: collection.id,
    label: collection.title
  }))
])
const tagTemplateOptions = computed(() => [
  { value: '', label: 'NO TEMPLATE' },
  ...store.tagTemplates.value.map((template) => ({ value: template.id, label: template.name }))
])
const selectedTemplate = computed(() =>
  tagTemplateId.value ? (store.tagTemplateById.value.get(tagTemplateId.value) ?? null) : null
)
const templateDefaultLabel = computed(() =>
  selectedTemplate.value ? (selectedTemplate.value.singleTag ? 'SINGLE' : 'MULTIPLE') : '—'
)
const templateTagOptions = computed(() => selectedTemplate.value?.items ?? [])
const templateName = computed(() => selectedTemplate.value?.name ?? '')
const projectGroupOptions = computed(() => {
  const project = props.project
  if (!project) return []
  return buildTodoGroupOptions(store.state.items, project.id).map((option) => ({
    value: option.id,
    label: option.path
  }))
})
const templateGroupOptions = computed(() => [
  { value: '', label: 'NO GROUP' },
  ...projectGroupOptions.value
])
const templatePriorityOptions = [
  { value: 'low', label: 'LOW' },
  { value: 'normal', label: 'NORMAL' },
  { value: 'high', label: 'HIGH' }
]
const templatePriorityValue = computed<string>({
  get: () => templatePriority.value,
  set: (value) => {
    templatePriority.value = value as TodoPriority
  }
})
const projectVersions = computed(() =>
  props.project
    ? store.state.versions.filter((version) => version.projectId === props.project?.id)
    : []
)

function reset(): void {
  title.value = props.project?.title ?? ''
  description.value = props.project?.description ?? ''
  const initialCollection = props.project
    ? (props.project.collectionId ?? '')
    : (props.defaultCollectionId ?? '')
  collectionId.value = store.collectionById.value.has(initialCollection) ? initialCollection : ''
  creatingCollection.value = false
  newCollectionTitle.value = ''
  collectionError.value = null
  collectionManagerOpen.value = false
  tagTemplateId.value = props.project
    ? (props.project.tagTemplateId ?? '')
    : store.state.lastTagTemplateId
  tagSingle.value = props.project
    ? props.project.tagSingle
    : Boolean(selectedTemplate.value?.singleTag)
  const template = props.project?.taskTemplate
  const allowedTagIds = new Set(templateTagOptions.value.map((tag) => tag.id))
  templateTagIds.value = template
    ? template.tagIds
        .filter((id) => allowedTagIds.has(id))
        .slice(0, tagSingle.value ? 1 : undefined)
    : []
  templatePriority.value = template?.priority ?? 'normal'
  templateGroupId.value =
    template?.parentId &&
    projectGroupOptions.value.some((option) => option.value === template.parentId)
      ? template.parentId
      : ''
  templateDueOffset.value =
    template?.dueOffsetDays === null || template?.dueOffsetDays === undefined
      ? ''
      : String(template.dueOffsetDays)
  error.value = null
  confirmingDelete.value = false
  tagManagerOpen.value = false
  newVersionTitle.value = ''
  newVersionDueDate.value = ''
  versionError.value = null
}

watch(
  () => store.collections.value.map((collection) => collection.id).join('|'),
  () => {
    if (
      collectionId.value &&
      !store.collections.value.some((collection) => collection.id === collectionId.value)
    ) {
      collectionId.value = ''
    }
  }
)

watch(tagTemplateId, (id) => {
  if (!isEditing.value) {
    tagSingle.value = Boolean(store.tagTemplateById.value.get(id)?.singleTag)
  }
  const allowedTagIds = new Set(
    (store.tagTemplateById.value.get(id)?.items ?? []).map((tag) => tag.id)
  )
  templateTagIds.value = templateTagIds.value
    .filter((tagId) => allowedTagIds.has(tagId))
    .slice(0, tagSingle.value ? 1 : undefined)
})

watch(tagSingle, (single) => {
  if (single) templateTagIds.value = templateTagIds.value.slice(0, 1)
})

watch(
  () => projectGroupOptions.value.map((option) => option.value).join('|'),
  () => {
    if (
      templateGroupId.value &&
      !projectGroupOptions.value.some((option) => option.value === templateGroupId.value)
    ) {
      templateGroupId.value = ''
    }
  }
)

function createCollectionInline(): void {
  const collection = store.createCollection(newCollectionTitle.value)
  if (!collection) {
    collectionError.value = 'COLLECTION NAME IS EMPTY OR ALREADY USED.'
    return
  }
  collectionId.value = collection.id
  newCollectionTitle.value = ''
  creatingCollection.value = false
  collectionError.value = null
}

function openCollectionManager(): void {
  collectionManagerOpen.value = true
}

function addVersion(): void {
  const project = props.project
  if (!project) return
  const created = store.createVersion(
    project.id,
    newVersionTitle.value,
    newVersionDueDate.value || null
  )
  if (!created) {
    versionError.value = 'VERSION TITLE IS EMPTY OR ALREADY USED IN THIS PROJECT.'
    return
  }
  newVersionTitle.value = ''
  newVersionDueDate.value = ''
  versionError.value = null
}

function renameVersion(version: TodoVersion, event: Event): void {
  const input = event.target as HTMLInputElement
  if (!store.updateVersion(version.id, { title: input.value })) {
    input.value = version.title
    versionError.value = 'VERSION TITLE IS EMPTY OR ALREADY USED IN THIS PROJECT.'
    return
  }
  versionError.value = null
}

function setVersionDueDate(version: TodoVersion, event: Event): void {
  const input = event.target as HTMLInputElement
  store.updateVersion(version.id, { dueDate: input.value || null })
}

function setVersionDescription(version: TodoVersion, event: Event): void {
  const input = event.target as HTMLTextAreaElement
  if (input.value === version.description) return
  store.updateVersion(version.id, { description: input.value })
}

function removeVersion(version: TodoVersion): void {
  if (!store.deleteVersion(version.id)) return
  versionError.value = null
}

function requestClose(): void {
  emit('close')
}

function submit(): void {
  const trimmedTitle = title.value.trim()
  if (!trimmedTitle) {
    error.value = 'A project name is required.'
    titleInput.value?.focus()
    return
  }

  const offsetText = String(templateDueOffset.value ?? '').trim()
  let dueOffsetDays: number | null = null
  if (offsetText) {
    const parsed = Number(offsetText)
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 365) {
      error.value = 'DUE IN must be a whole number between 0 and 365.'
      return
    }
    dueOffsetDays = parsed
  }

  const allowedTagIds = new Set(templateTagOptions.value.map((tag) => tag.id))
  const tagIds = templateTagIds.value
    .filter((id) => allowedTagIds.has(id))
    .slice(0, tagSingle.value ? 1 : undefined)

  const taskTemplate: TodoTaskTemplate = {
    parentId:
      templateGroupId.value &&
      projectGroupOptions.value.some((option) => option.value === templateGroupId.value)
        ? templateGroupId.value
        : null,
    priority: templatePriority.value,
    tagIds,
    dueOffsetDays
  }

  emit('save', {
    title: trimmedTitle,
    description: description.value.trim(),
    collectionId: collectionId.value || null,
    tagTemplateId: tagTemplateId.value || null,
    tagSingle: tagSingle.value,
    taskTemplate
  })
}

function openTagManager(): void {
  tagManagerOpen.value = true
}

function handleTemplateSelected(id: string): void {
  tagTemplateId.value = id
  tagManagerOpen.value = false
}

function requestArchive(): void {
  emit('archive')
}

function requestRestore(): void {
  emit('restore')
}

function requestDelete(): void {
  if (!confirmingDelete.value) {
    confirmingDelete.value = true
    return
  }
  emit('delete')
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  // Nested manager modals handle their own Escape first.
  if (collectionManagerOpen.value || tagManagerOpen.value) return
  event.preventDefault()
  if (creatingCollection.value) {
    creatingCollection.value = false
    collectionError.value = null
    return
  }
  if (confirmingDelete.value) {
    confirmingDelete.value = false
    return
  }
  requestClose()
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
    :title="isEditing ? 'EDIT PROJECT' : 'NEW PROJECT'"
    :modal-class="`todo-project-modal is-${variant}`"
    overlay-class="todo-project-modal__overlay"
    head-class="todo-project-modal__head"
    close-class="todo-project-modal__close"
    body-class="todo-project-modal__body"
    footer-class="todo-project-modal__foot"
    close-title="Close project editor"
    :close-icon-size="15"
    @close="requestClose"
  >
    <template #heading>
      <div>
        <span class="todo-project-modal__kicker">
          {{
            isEditing
              ? isArchived
                ? 'PROJECT ARCHIVE / EDIT'
                : 'PROJECT / EDIT'
              : 'PROJECT MATRIX / NEW PROJECT'
          }}
        </span>
        <h2>{{ isEditing ? 'EDIT PROJECT' : 'NEW PROJECT' }}</h2>
      </div>
    </template>

    <form id="todo-project-form" class="todo-project-modal__form" @submit.prevent="submit">
          <div class="todo-project-modal__columns">
            <div class="todo-project-modal__column">
              <div v-if="isArchived" class="todo-project-modal__notice">
                <span>ARCHIVED</span>
                <p>This project is archived. Its tasks are read-only until it is restored.</p>
              </div>

          <label class="todo-project-modal__field">
            <span>PROJECT NAME <em>REQUIRED</em></span>
            <input
              ref="titleInput"
              v-model="title"
              type="text"
              maxlength="120"
              spellcheck="false"
              placeholder="What is this project about?"
              autocomplete="off"
            />
          </label>

          <label class="todo-project-modal__field">
            <span>COLLECTION <em>OPTIONAL / FLAT GROUPING</em></span>
            <div class="todo-project-modal__template-row">
              <TodoSelect
                v-model="collectionId"
                :options="collectionOptions"
                :variant="variant"
                label="Project collection"
              />
              <button
                type="button"
                class="todo-project-modal__template-manage todo-project-modal__collection-new"
                @click="creatingCollection = !creatingCollection"
              >
                <Plus :size="12" :stroke-width="1.8" />
                NEW
              </button>
              <button
                type="button"
                class="todo-project-modal__template-manage todo-project-modal__collection-manage"
                @click="openCollectionManager"
              >
                <Folder :size="12" :stroke-width="1.6" />
                MANAGE
              </button>
            </div>
            <div v-if="creatingCollection" class="todo-project-modal__collection-create">
              <input
                v-model="newCollectionTitle"
                type="text"
                maxlength="80"
                spellcheck="false"
                placeholder="New collection name"
                autocomplete="off"
                @keydown.enter.prevent="createCollectionInline"
                @input="collectionError = null"
              />
              <button type="button" @click="createCollectionInline">CREATE</button>
              <button type="button" @click="creatingCollection = false">CANCEL</button>
            </div>
            <p v-if="collectionError" class="todo-project-modal__field-hint is-error">
              {{ collectionError }}
            </p>
          </label>

          <label class="todo-project-modal__field">
            <span>TAG TEMPLATE <em>OPTIONAL</em></span>
            <div class="todo-project-modal__template-row todo-project-modal__tag-template-row">
              <TodoSelect
                v-model="tagTemplateId"
                :options="tagTemplateOptions"
                :variant="variant"
                label="Tag template"
              />
              <button
                type="button"
                class="todo-project-modal__template-manage todo-project-modal__tag-template-manage"
                @click="openTagManager"
              >
                <Tags :size="12" :stroke-width="1.6" />
                MANAGE
              </button>
            </div>
          </label>

          <div class="todo-project-modal__field">
            <span>TAG MODE <em>TEMPLATE DEFAULT: {{ templateDefaultLabel }}</em></span>
            <div class="todo-project-modal__segmented" role="group" aria-label="Tag mode">
              <button
                type="button"
                :class="{ 'is-active': !tagSingle }"
                :aria-pressed="!tagSingle"
                @click="tagSingle = false"
              >
                MULTIPLE
              </button>
              <button
                type="button"
                :class="{ 'is-active': tagSingle }"
                :aria-pressed="tagSingle"
                @click="tagSingle = true"
              >
                SINGLE
              </button>
            </div>
            <p v-if="tagSingle" class="todo-project-modal__field-hint">
              Only one tag per task; choosing another replaces it. Saving trims existing tasks in
              this project to their first tag.
            </p>
          </div>

          <label class="todo-project-modal__field">
            <span>DESCRIPTION <em>OPTIONAL</em></span>
            <textarea
              v-model="description"
              rows="4"
              maxlength="2000"
              placeholder="A short brief for this project."
              @keydown.ctrl.enter.prevent="submit"
            />
          </label>

          <div
            v-if="isEditing && project"
            class="todo-project-modal__field todo-project-modal__versions"
          >
            <span>
              VERSIONS
              <em>{{ projectVersions.length }} · TITLE IS THE UNIQUE CODE · DUE OPTIONAL</em>
            </span>
            <div v-if="projectVersions.length" class="todo-project-modal__version-list">
              <div
                v-for="version in projectVersions"
                :key="version.id"
                class="todo-project-modal__version-item"
              >
                <div class="todo-project-modal__version-row">
                  <input
                    :value="version.title"
                    type="text"
                    maxlength="40"
                    spellcheck="false"
                    class="todo-project-modal__version-title"
                    placeholder="0.1.1"
                    @change="renameVersion(version, $event)"
                    @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                  />
                  <input
                    :value="version.dueDate ?? ''"
                    type="date"
                    class="todo-project-modal__version-date"
                    aria-label="Version due date"
                    @change="setVersionDueDate(version, $event)"
                  />
                  <button
                    type="button"
                    class="todo-project-modal__version-remove"
                    :title="`Delete version ${version.title}`"
                    @click="removeVersion(version)"
                  >
                    <Trash2 :size="12" :stroke-width="1.6" />
                  </button>
                </div>
                <textarea
                  :value="version.description"
                  rows="2"
                  maxlength="2000"
                  spellcheck="false"
                  class="todo-project-modal__version-description"
                  placeholder="Optional release notes for the roadmap block."
                  @blur="setVersionDescription(version, $event)"
                />
              </div>
            </div>
            <p v-else class="todo-project-modal__field-hint">
              No versions yet. Add the first release code to start planning.
            </p>
            <div class="todo-project-modal__version-create">
              <input
                v-model="newVersionTitle"
                type="text"
                maxlength="40"
                spellcheck="false"
                placeholder="New version, e.g. 0.1.1"
                @keydown.enter.prevent="addVersion"
                @input="versionError = null"
              />
              <input
                v-model="newVersionDueDate"
                type="date"
                aria-label="New version due date"
                @keydown.enter.prevent="addVersion"
              />
              <button type="button" @click="addVersion">ADD</button>
            </div>
            <p v-if="versionError" class="todo-project-modal__field-hint is-error">
              {{ versionError }}
            </p>
            <p class="todo-project-modal__field-hint">
              A version completes when every task that carries it is done; the completion date is
              the last completed task's date.
            </p>
          </div>

          <p v-if="error" class="todo-project-modal__error">{{ error }}</p>
            </div>

            <aside class="todo-project-modal__template">
              <header class="todo-project-modal__template-head">
                <span>TASK TEMPLATE</span>
                <em>APPLIED ON CREATE</em>
              </header>
              <p class="todo-project-modal__field-hint">
                Common defaults for new tasks in this Project. Leave a field neutral to keep the
                normal default; title, notes, link and dependencies are never preset.
              </p>

              <div class="todo-project-modal__template-fields">
                <div class="todo-project-modal__field">
                  <span>DEFAULT TASK GROUP <em>OPTIONAL</em></span>
                  <TodoSelect
                    v-model="templateGroupId"
                    :options="templateGroupOptions"
                    :variant="variant"
                    label="Default task group"
                  />
                </div>

                <div class="todo-project-modal__field">
                  <span>PRIORITY</span>
                  <TodoSelect
                    v-model="templatePriorityValue"
                    :options="templatePriorityOptions"
                    :variant="variant"
                    label="Default priority"
                  />
                </div>

                <div class="todo-project-modal__field">
                  <span>TAGS <em>{{ templateName || 'NO TEMPLATE' }}</em></span>
                  <TodoTagPicker
                    v-model="templateTagIds"
                    :options="templateTagOptions"
                    :single="tagSingle"
                    :variant="variant"
                  />
                  <p v-if="!templateTagOptions.length" class="todo-project-modal__field-hint">
                    Assign a tag template to this Project to preset tags.
                  </p>
                </div>

                <label class="todo-project-modal__field">
                  <span>DUE IN <em>DAYS AFTER CREATION · OPTIONAL</em></span>
                  <input
                    v-model="templateDueOffset"
                    type="number"
                    min="0"
                    max="365"
                    step="1"
                    inputmode="numeric"
                    placeholder="NO DUE PRESET"
                  />
                </label>
              </div>
            </aside>
          </div>

          <div v-if="confirmingDelete" class="todo-project-modal__danger">
            <span>This removes the project and every task inside it. This cannot be undone.</span>
            <div>
              <button type="button" class="todo-project-modal__cancel" @click="confirmingDelete = false">
                KEEP PROJECT
              </button>
              <button type="button" class="todo-project-modal__delete" @click="requestDelete">
                <Trash2 :size="12" :stroke-width="1.6" />
                DELETE PROJECT
              </button>
            </div>
          </div>

    </form>

    <template #footer>
      <div v-if="isEditing" class="todo-project-modal__secondary">
        <button
          v-if="isArchived"
          type="button"
          class="todo-project-modal__restore"
          @click="requestRestore"
        >
          <RotateCcw :size="12" :stroke-width="1.6" />
          RESTORE
        </button>
        <button
          v-else
          type="button"
          class="todo-project-modal__archive"
          title="Archive project"
          @click="requestArchive"
        >
          <Archive :size="12" :stroke-width="1.6" />
          ARCHIVE
        </button>
        <button
          type="button"
          class="todo-project-modal__delete-text"
          title="Delete project"
          @click="requestDelete"
        >
          <Trash2 :size="12" :stroke-width="1.6" />
          DELETE
        </button>
      </div>
      <span v-else class="todo-project-modal__hint">PROJECTS HOLD TASKS / TASK GROUPS</span>

      <div class="todo-project-modal__actions">
        <button type="button" class="todo-project-modal__cancel" @click="requestClose">
          CANCEL
        </button>
        <button
          type="submit"
          form="todo-project-form"
          class="todo-project-modal__submit"
        >
          {{ isEditing ? 'SAVE PROJECT' : 'CREATE PROJECT' }}
        </button>
      </div>
    </template>
  </TodoModal>

  <TodoTagTemplateModal
    :open="tagManagerOpen"
    :variant="variant"
    :initial-template-id="tagTemplateId || null"
    @close="tagManagerOpen = false"
    @select="handleTemplateSelected"
  />

  <TodoCollectionModal
    :open="collectionManagerOpen"
    :variant="variant"
    @close="collectionManagerOpen = false"
  />
</template>

<style scoped>
.todo-project-modal__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.todo-project-modal h2 {
  margin: 8px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 27px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
}

.todo-project-modal.is-scifi h2 {
  color: transparent;
  font-size: 25px;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-project-modal__form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 22px 0;
}

.todo-project-modal__columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 22px;
  align-items: start;
}

.todo-project-modal__column {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.todo-project-modal__template {
  display: flex;
  flex-direction: column;
  gap: 12px;
  align-self: stretch;
  padding: 14px;
  border: 1px solid var(--line-soft);
  background: var(--bg);
}

.todo-project-modal__template-head {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--line-soft);
}

.todo-project-modal__template-head span {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.todo-project-modal__template-head em {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.04em;
}

.todo-project-modal__template-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

@media (max-width: 900px) {
  .todo-project-modal__columns {
    grid-template-columns: minmax(0, 1fr);
  }

  .todo-project-modal__template {
    padding: 14px 0 0;
    border: 0;
    border-top: 1px solid var(--line);
    background: transparent;
  }
}

.todo-project-modal__notice {
  padding: 9px 11px;
  border-left: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}

.todo-project-modal__notice span {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.todo-project-modal__notice p {
  margin: 5px 0 0;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.55;
}

.todo-project-modal__field {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.todo-project-modal__field > span {
  display: flex;
  gap: 7px;
  align-items: baseline;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.todo-project-modal__field em {
  color: var(--text-faint);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.04em;
  opacity: 0.7;
}

.todo-project-modal__field input,
.todo-project-modal__field textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 14px;
}

.todo-project-modal__field input {
  height: 40px;
  padding: 0 9px;
}

.todo-project-modal__field textarea {
  min-height: 112px;
  padding: 9px;
  resize: vertical;
  font-size: 13px;
  line-height: 1.6;
}

.todo-project-modal__field input:focus,
.todo-project-modal__field textarea:focus {
  border-color: var(--accent);
}

.todo-project-modal__template-row {
  display: flex;
  gap: 8px;
  align-items: center;
}

.todo-project-modal__template-row :deep(.todo-select) {
  flex: 1 1 auto;
  width: auto;
  max-width: 340px;
}

.todo-project-modal__template-manage {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.todo-project-modal__template-manage:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.todo-project-modal__collection-create {
  display: flex;
  gap: 6px;
  align-items: center;
}

.todo-project-modal__collection-create input {
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 9px;
  border: 1px solid var(--line);
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-size: 12px;
}

.todo-project-modal__collection-create input:focus {
  border-color: var(--accent);
}

.todo-project-modal__collection-create button {
  flex: none;
  height: 32px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.todo-project-modal__collection-create button:first-of-type {
  border-color: var(--accent);
  color: var(--accent);
}

.todo-project-modal__collection-create button:hover {
  border-color: var(--text);
  color: var(--text);
}

.todo-project-modal__version-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.todo-project-modal__version-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.todo-project-modal__version-item .todo-project-modal__version-description {
  width: 100%;
  min-height: 44px;
  padding: 7px 9px;
  border: 1px solid var(--line);
  outline: 0;
  background: var(--bg);
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 12px;
  line-height: 1.45;
  resize: vertical;
}

.todo-project-modal__version-item .todo-project-modal__version-description:focus {
  border-color: var(--accent);
}

.todo-project-modal__version-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 132px 34px;
  gap: 6px;
  align-items: center;
}

.todo-project-modal__version-row input {
  height: 34px;
  padding: 0 9px;
  border: 1px solid var(--line);
  outline: 0;
  background: var(--bg);
  color: var(--text);
}

.todo-project-modal__version-row input:focus,
.todo-project-modal__version-create input:focus {
  border-color: var(--accent);
}

.todo-project-modal__version-title {
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.03em;
}

.todo-project-modal__version-date {
  font-family: var(--font-mono);
  font-size: 10px;
  color-scheme: inherit;
}

.todo-project-modal__version-remove {
  display: grid;
  width: 34px;
  height: 34px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  place-items: center;
}

.todo-project-modal__version-remove:hover {
  border-color: color-mix(in srgb, var(--danger) 55%, var(--line));
  color: var(--danger);
}

.todo-project-modal__version-create {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 132px auto;
  gap: 6px;
  align-items: center;
}

.todo-project-modal__version-create input {
  height: 34px;
  min-width: 0;
  padding: 0 9px;
  border: 1px solid var(--line);
  outline: 0;
  background: var(--bg);
  color: var(--text);
}

.todo-project-modal__version-create input::placeholder {
  color: var(--text-faint);
}

.todo-project-modal__version-create button {
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.todo-project-modal__version-create button:hover {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.todo-project-modal__segmented {
  display: inline-flex;
  align-self: flex-start;
  border: 1px solid var(--line);
}

.todo-project-modal__segmented button {
  min-height: 32px;
  padding: 0 14px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.todo-project-modal__segmented button:hover {
  color: var(--text);
}

.todo-project-modal__segmented button.is-active {
  background: var(--accent-soft);
  color: var(--text);
}

.todo-project-modal__field-hint {
  margin: 0;
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.5;
}

.todo-project-modal__field-hint.is-error {
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.todo-project-modal__error {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.todo-project-modal__hint {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.todo-project-modal__secondary,
.todo-project-modal__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.todo-project-modal__secondary {
  margin-right: auto;
}

.todo-project-modal__cancel,
.todo-project-modal__submit,
.todo-project-modal__archive,
.todo-project-modal__restore,
.todo-project-modal__delete-text,
.todo-project-modal__delete {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 0 15px;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.todo-project-modal__cancel {
  border: 1px solid var(--line);
  color: var(--text-muted);
}

.todo-project-modal__cancel:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-project-modal__submit {
  border: 1px solid var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.todo-project-modal.is-scifi .todo-project-modal__submit {
  border-color: var(--accent);
  background: var(--accent);
}

.todo-project-modal__submit:hover {
  border-color: var(--text);
  background: var(--text);
  color: var(--bg);
}

.todo-project-modal__archive,
.todo-project-modal__restore {
  border: 1px solid var(--line);
  color: var(--text-soft);
}

.todo-project-modal__archive:hover,
.todo-project-modal__restore:hover {
  border-color: var(--accent);
  color: var(--text);
}

.todo-project-modal__archive:disabled,
.todo-project-modal__delete-text:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

.todo-project-modal__delete-text {
  color: var(--text-faint);
}

.todo-project-modal__delete-text:not(:disabled):hover,
.todo-project-modal__delete {
  border: 1px solid color-mix(in srgb, var(--danger) 48%, transparent);
  color: var(--danger);
}

.todo-project-modal__danger {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 11px;
  border: 1px solid color-mix(in srgb, var(--danger) 42%, transparent);
  background: color-mix(in srgb, var(--danger) 5%, transparent);
}

.todo-project-modal__danger > span {
  color: var(--text-soft);
  font-size: 11px;
  line-height: 1.5;
}

.todo-project-modal__danger > div {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

@media (max-width: 560px) {
  .todo-project-modal__actions {
    width: 100%;
  }

  .todo-project-modal__cancel,
  .todo-project-modal__submit {
    flex: 1;
  }
}
</style>
