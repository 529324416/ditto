<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { FolderTree, Pencil, Plus } from '@lucide/vue'
import {
  isTodoSoftDone,
  isTodoTask,
  type NewProjectInput,
  type TodoProject
} from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import TodoProjectModal from './TodoProjectModal.vue'
import TodoRepositoryView from './TodoRepositoryView.vue'
import TodoSelect from './TodoSelect.vue'

defineProps<{
  variant: 'business' | 'scifi'
}>()

const store = useTodoStore()
const {
  state,
  collections,
  activeProjects,
  activeProject,
  projectStats,
  setActiveProject,
  createProject,
  updateProject,
  moveProject,
  archiveProject,
  restoreProject,
  removeProject,
  moveNodeToProject
} = store

const repositoryOpen = ref(false)

const modalOpen = ref(false)
const editingProject = ref<TodoProject | null>(null)
/** '' means ALL; otherwise a collection id. Session-only. */
const collectionFilter = ref('')
const defaultCollectionId = ref<string | null>(null)
const dropTargetProjectId = ref<string | null>(null)
const draggingProjectId = ref<string | null>(null)
const projectDropTarget = ref<{ id: string; mode: 'before' | 'after' } | null>(null)
let dropTimer: ReturnType<typeof window.setTimeout> | null = null

const TODO_DRAG_TYPE = 'application/x-ditto-todo'
const PROJECT_DRAG_TYPE = 'application/x-ditto-project'

onBeforeUnmount(() => {
  if (dropTimer === null) return
  window.clearTimeout(dropTimer)
  dropTimer = null
})

const scopedProjects = computed(() => activeProjects.value)
const visibleProjects = computed(() =>
  collectionFilter.value
    ? scopedProjects.value.filter((project) => project.collectionId === collectionFilter.value)
    : scopedProjects.value
)
/** Projects with at least one open Task in the IN PROGRESS (softDone) state. */
const inProgressCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const node of state.items) {
    if (!isTodoTask(node) || !isTodoSoftDone(node)) continue
    counts.set(node.projectId, (counts.get(node.projectId) ?? 0) + 1)
  }
  return counts
})

function inProgressCount(project: TodoProject): number {
  return inProgressCounts.value.get(project.id) ?? 0
}
const collectionFilterOptions = computed(() => [
  { value: '', label: `ALL COLLECTIONS (${scopedProjects.value.length})` },
  ...collections.value.map((collection) => ({
    value: collection.id,
    label: `${collection.title} (${scopedProjects.value.filter((project) => project.collectionId === collection.id).length})`
  }))
])

watch(
  () => collections.value.map((collection) => collection.id).join('|'),
  () => {
    if (
      collectionFilter.value &&
      !collections.value.some((collection) => collection.id === collectionFilter.value)
    ) {
      collectionFilter.value = ''
    }
  }
)

function projectSummary(project: TodoProject): {
  open: number
  total: number
  completion: number
} {
  const stats = projectStats.value.get(project.id)
  return {
    open: stats?.open ?? 0,
    total: stats?.total ?? 0,
    completion: stats?.completion ?? 0
  }
}

function selectProject(project: TodoProject): void {
  setActiveProject(project.id)
}

function openCreate(): void {
  editingProject.value = null
  defaultCollectionId.value = collectionFilter.value || null
  modalOpen.value = true
}

function openEdit(project: TodoProject): void {
  editingProject.value = project
  defaultCollectionId.value = null
  modalOpen.value = true
}

function closeModal(): void {
  modalOpen.value = false
}

function handleSave(input: NewProjectInput): void {
  if (editingProject.value) {
    if (!updateProject(editingProject.value.id, input)) return
  } else if (!createProject(input)) {
    return
  }
  modalOpen.value = false
}

function handleArchive(): void {
  if (!editingProject.value) return
  archiveProject(editingProject.value.id)
  modalOpen.value = false
}

function handleRestore(): void {
  if (!editingProject.value) return
  restoreProject(editingProject.value.id)
  modalOpen.value = false
}

function handleDelete(): void {
  if (!editingProject.value) return
  removeProject(editingProject.value.id)
  modalOpen.value = false
}

function openRepository(): void {
  repositoryOpen.value = true
}

function openRepositoryProject(id: string): void {
  if (!setActiveProject(id)) return
  repositoryOpen.value = false
}

/* ---- project reordering (drag a project card up/down) ---- */

function onProjectDragStart(event: DragEvent, project: TodoProject): void {
  draggingProjectId.value = project.id
  projectDropTarget.value = null
  dropTargetProjectId.value = null
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(PROJECT_DRAG_TYPE, project.id)
  }
}

function endProjectDrag(): void {
  draggingProjectId.value = null
  projectDropTarget.value = null
}

function dropMode(event: DragEvent): 'before' | 'after' {
  const entry = event.currentTarget as HTMLElement | null
  if (!entry) return 'before'
  const rect = entry.getBoundingClientRect()
  return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
}

function dragProjectOver(event: DragEvent, project: TodoProject): void {
  const dragging = draggingProjectId.value
  if (!dragging || dragging === project.id) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  projectDropTarget.value = { id: project.id, mode: dropMode(event) }
}

function dropProject(event: DragEvent, project: TodoProject): void {
  const dragging = draggingProjectId.value
  if (!dragging || dragging === project.id) {
    endProjectDrag()
    return
  }
  event.preventDefault()
  event.stopPropagation()
  const mode = projectDropTarget.value?.id === project.id ? projectDropTarget.value.mode : 'before'
  const list = visibleProjects.value
  const index = list.findIndex((candidate) => candidate.id === project.id)
  // `moveProject` inserts before the given project; "after" uses the next card.
  const beforeId = mode === 'before' ? project.id : (list[index + 1]?.id ?? null)
  moveProject(dragging, beforeId)
  endProjectDrag()
}

/* ---- moving tasks onto another project ---- */

function canDropOnProject(project: TodoProject): boolean {
  return (
    state.loaded &&
    !project.archivedAt &&
    project.id !== activeProject.value?.id
  )
}

function onProjectDragOver(project: TodoProject, event: DragEvent): void {
  if (!canDropOnProject(project)) return
  if (!event.dataTransfer?.types.includes(TODO_DRAG_TYPE)) return
  event.preventDefault()
  event.dataTransfer.dropEffect = 'move'
  dropTargetProjectId.value = project.id
}

function onProjectDragLeave(project: TodoProject, event: DragEvent): void {
  const related = event.relatedTarget
  const entry = event.currentTarget as HTMLElement | null
  if (related instanceof Node && entry?.contains(related)) return
  if (dropTargetProjectId.value === project.id) dropTargetProjectId.value = null
  if (projectDropTarget.value?.id === project.id) projectDropTarget.value = null
}

function onProjectDrop(project: TodoProject, event: DragEvent): void {
  const nodeId =
    event.dataTransfer?.getData(TODO_DRAG_TYPE) ||
    event.dataTransfer?.getData('text/plain') ||
    ''
  dropTargetProjectId.value = null
  if (!canDropOnProject(project) || !nodeId) return
  event.preventDefault()
  event.stopPropagation()
  const targetProjectId = project.id
  // Let the browser finish the drag lifecycle before the source row is removed.
  // Removing it inside `drop` can swallow `dragend` and leave HTML5 DnD stuck.
  if (dropTimer !== null) window.clearTimeout(dropTimer)
  dropTimer = window.setTimeout(() => {
    dropTimer = null
    moveNodeToProject(nodeId, targetProjectId)
  }, 0)
}

/** One set of entry handlers: project reordering or task moving. */
function onEntryDragOver(event: DragEvent, project: TodoProject): void {
  if (draggingProjectId.value) dragProjectOver(event, project)
  else onProjectDragOver(project, event)
}

function onEntryDrop(event: DragEvent, project: TodoProject): void {
  if (draggingProjectId.value) dropProject(event, project)
  else onProjectDrop(project, event)
}
</script>

<template>
  <aside class="project-rail" :class="`is-${variant}`">
    <header class="project-rail__head">
      <span>PROJECTS</span>
      <span>{{ visibleProjects.length }}</span>
    </header>

    <div class="project-rail__filter">
      <TodoSelect
        v-model="collectionFilter"
        :options="collectionFilterOptions"
        :variant="variant"
        label="Filter projects by collection"
      />
    </div>

    <div class="project-rail__list">
      <div
        v-for="project in visibleProjects"
        :key="project.id"
        class="project-entry"
        draggable="true"
        :class="{
          'is-drop-target': dropTargetProjectId === project.id,
          'is-dragging': draggingProjectId === project.id,
          'is-drop-before': projectDropTarget?.id === project.id && projectDropTarget.mode === 'before',
          'is-drop-after': projectDropTarget?.id === project.id && projectDropTarget.mode === 'after'
        }"
        @dragstart="onProjectDragStart($event, project)"
        @dragend="endProjectDrag"
        @dragover="onEntryDragOver($event, project)"
        @dragleave="onProjectDragLeave(project, $event)"
        @drop="onEntryDrop($event, project)"
      >
        <button
          type="button"
          class="project-card"
          :class="{
            'is-active': project.id === activeProject?.id,
            'is-progressing': inProgressCount(project) > 0
          }"
          @click="selectProject(project)"
        >
          <span class="project-card__title">{{ project.title }}</span>
          <span class="project-card__meta">
            <span>{{ projectSummary(project).open }} OPEN / {{ projectSummary(project).total }}</span>
            <span v-if="inProgressCount(project) > 0" class="project-card__tag is-progressing">
              IN PROGRESS {{ inProgressCount(project) }}
            </span>
          </span>
          <span class="project-card__bar">
            <i :style="{ width: `${projectSummary(project).completion}%` }" />
          </span>
        </button>
        <button
          type="button"
          class="project-card__edit"
          :aria-label="`Edit ${project.title}`"
          title="Edit project"
          @click.stop="openEdit(project)"
        >
          <Pencil :size="11" :stroke-width="1.5" />
        </button>
      </div>

      <p v-if="visibleProjects.length === 0" class="project-rail__empty">
        {{
          collectionFilter
            ? 'NO PROJECTS IN THIS COLLECTION'
            : 'NO ACTIVE PROJECTS'
        }}
      </p>
    </div>

    <footer class="project-rail__foot">
      <button
        type="button"
        class="project-rail__new"
        :disabled="!state.loaded"
        @click="openCreate"
      >
        <Plus :size="12" :stroke-width="1.7" />
        NEW PROJECT
      </button>
      <button type="button" class="project-rail__toggle" @click="openRepository">
        <FolderTree :size="11" :stroke-width="1.5" />
        PROJECT REPOSITORY
      </button>
    </footer>

    <TodoProjectModal
      :open="modalOpen"
      :variant="variant"
      :project="editingProject"
      :default-collection-id="defaultCollectionId"
      @close="closeModal"
      @save="handleSave"
      @archive="handleArchive"
      @restore="handleRestore"
      @delete="handleDelete"
    />

    <TodoRepositoryView
      :open="repositoryOpen"
      :variant="variant"
      @close="repositoryOpen = false"
      @open-project="openRepositoryProject"
    />
  </aside>
</template>

<style scoped>
.project-rail {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
  overflow: visible;
}

.project-rail.is-scifi {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 68%, transparent);
}

.project-rail__head {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-height: 36px;
  padding: 0 11px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.project-rail__head span:first-child {
  color: var(--text-soft);
  font-weight: 500;
}

.project-rail__filter {
  flex: 0 0 auto;
  padding: 7px 8px 0;
}

.project-rail__filter :deep(.todo-select) {
  width: 100%;
}

.project-rail__filter :deep(.todo-select__button) {
  height: 27px;
  padding: 0 7px;
  font-size: 8px;
}

.project-rail__filter :deep(.todo-select__menu) {
  width: max(100%, 220px);
}

.project-rail__filter :deep(.todo-select__menu button) {
  min-height: 30px;
  font-size: 9px;
}

.project-rail__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-height: 0;
  padding: 7px;
  overflow: auto;
}

.project-entry {
  position: relative;
  flex: 0 0 auto;
  cursor: grab;
}

.project-entry.is-dragging {
  opacity: 0.42;
  cursor: grabbing;
}

.project-entry.is-drop-before::before,
.project-entry.is-drop-after::after {
  position: absolute;
  right: 0;
  left: 0;
  z-index: 2;
  height: 2px;
  background: var(--accent);
  content: '';
}

.project-entry.is-drop-before::before {
  top: -1px;
}

.project-entry.is-drop-after::after {
  bottom: -1px;
}

.project-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  padding: 10px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text);
  text-align: left;
  transition:
    background-color 130ms var(--ease-out),
    border-color 130ms var(--ease-out);
}

.project-entry:hover .project-card {
  border-color: var(--line);
  background: var(--surface-hover);
}

.project-card.is-active {
  border-color: var(--line-strong);
  background: var(--surface-hover);
  box-shadow: inset 2px 0 0 var(--accent);
}

/* "Pushing forward": a project with at least one IN PROGRESS Task. */
.project-card.is-progressing {
  border-color: color-mix(in srgb, var(--accent) 26%, var(--line));
  background: color-mix(in srgb, var(--accent) 7%, var(--surface));
}

.project-entry:hover .project-card.is-progressing {
  background: color-mix(in srgb, var(--accent) 9%, var(--surface-hover));
}

.project-card.is-active.is-progressing {
  background: color-mix(in srgb, var(--accent) 9%, var(--surface-hover));
}

.project-entry.is-drop-target .project-card {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--surface-hover));
  box-shadow: inset 0 0 0 1px var(--accent);
}

.project-entry.is-drop-target .project-card__title {
  color: var(--accent);
}

.project-card.is-archived {
  opacity: 0.78;
}

.project-card__title {
  display: -webkit-box;
  overflow: hidden;
  padding-right: 24px;
  overflow-wrap: anywhere;
  color: var(--text);
  font-family: var(--font-body);
  font-size: 14px;
  line-height: 1.35;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.project-card.is-archived .project-card__title {
  color: var(--text-muted);
}

.project-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.02em;
  line-height: 1.4;
}

.project-card__tag {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-size: 8px;
}

.project-card__tag.is-archived {
  border-color: color-mix(in srgb, var(--accent) 42%, transparent);
  color: var(--accent);
}

.project-card__tag.is-progressing {
  border-color: color-mix(in srgb, var(--accent) 42%, transparent);
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
}

.project-card__bar {
  display: block;
  width: 100%;
  height: 3px;
  background: var(--line-soft);
}

.project-card__bar i {
  display: block;
  height: 100%;
  background: var(--accent);
}

.project-card__edit {
  position: absolute;
  top: 5px;
  right: 5px;
  display: grid;
  width: 24px;
  height: 24px;
  color: var(--text-faint);
  opacity: 0.35;
  place-items: center;
  transition:
    opacity 120ms var(--ease-out),
    color 120ms var(--ease-out);
}

.project-entry:hover .project-card__edit,
.project-card__edit:focus-visible {
  opacity: 1;
}

.project-card__edit:hover {
  color: var(--text);
}

.project-rail__empty {
  margin: 0;
  padding: 12px 9px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  line-height: 1.6;
}

.project-rail__foot {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 5px;
  padding: 8px;
  border-top: 1px solid var(--line);
}

.project-rail__new,
.project-rail__toggle {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 34px;
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.03em;
}

.project-rail__new {
  border: 1px solid var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.project-rail.is-scifi .project-rail__new {
  border-color: var(--accent);
  background: var(--accent);
}

.project-rail__new:hover {
  border-color: var(--text);
  background: var(--text);
  color: var(--bg);
}

.project-rail__new:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.project-rail__toggle {
  border: 1px solid transparent;
  color: var(--text-muted);
}

.project-rail__toggle:hover {
  border-color: var(--line);
  color: var(--text-soft);
}

.project-rail__toggle:disabled {
  cursor: not-allowed;
  opacity: 0.38;
}

@media (max-width: 900px) {
  .project-rail__list {
    flex-direction: row;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .project-entry {
    min-width: 200px;
  }

  .project-rail__foot {
    flex-direction: row;
  }

  .project-rail__new,
  .project-rail__toggle {
    flex: 1;
  }
}
</style>
