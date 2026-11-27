<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderTree,
  Link2,
  Pencil,
  Play,
  Plus,
  Trash2
} from '@lucide/vue'
import {
  todoProjectState,
  type NewProjectInput,
  type TodoProject,
  type TodoRepositoryFolder
} from '@renderer/features/todo/model'
import {
  buildTodoRepositoryTree,
  canMoveRepositoryFolder,
  flattenTodoRepositoryTree,
  repositoryFolderPath,
  type TodoRepositoryFlatItem
} from '@renderer/features/todo/repository-tree'
import { useTodoStore } from '@renderer/features/todo/store'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { notify } from '@renderer/stores/notices'
import { copyDittoLink } from '@renderer/tools/ditto-links/clipboard'
import TodoModal from './TodoModal.vue'
import TodoConfirmModal from './TodoConfirmModal.vue'
import TodoProjectModal from './TodoProjectModal.vue'

const props = withDefaults(
  defineProps<{
    variant: 'business' | 'scifi'
    open: boolean
  }>(),
  { open: false }
)

const emit = defineEmits<{
  close: []
  'open-project': [projectId: string]
}>()

const store = useTodoStore()
const workspace = useWorkspaceStore()
const tree = computed(() => buildTodoRepositoryTree(store.projects.value, store.repositoryFolders))
const activeCount = computed(() => store.activeProjects.value.length)
const idleCount = computed(() => store.idleProjects.value.length)
const archivedCount = computed(() => store.archivedProjects.value.length)
const expandedIds = reactive(new Set<string>())
const selected = ref<string>('root')
const dragging = ref<{ kind: 'folder' | 'project'; id: string } | null>(null)
const dropTarget = ref<string | null>(null)
const folderInput = ref<HTMLInputElement | null>(null)
const EXPANDED_STORAGE_PREFIX = 'ditto:tasks:repository-expanded'
let expandedInitialized = false

function expandedStorageKey(): string {
  return `${EXPANDED_STORAGE_PREFIX}:${workspace.current.value?.id ?? 'default'}`
}

function loadExpandedState(): void {
  const validIds = new Set(store.repositoryFolders.map((folder) => folder.id))
  expandedIds.clear()
  let raw: string | null = null
  try {
    raw = localStorage.getItem(expandedStorageKey())
  } catch {
    raw = null
  }
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === 'string' && validIds.has(id)) expandedIds.add(id)
        }
      }
    } catch {
      // Fall through to the default below.
    }
  }
  if (raw === null) {
    // First visit: expand only the top-level folders, not the whole tree.
    for (const folder of store.repositoryFolders) {
      if (!folder.parentId) expandedIds.add(folder.id)
    }
  }
  expandedInitialized = true
}

function persistExpandedState(): void {
  const validIds = new Set(store.repositoryFolders.map((folder) => folder.id))
  const values = [...expandedIds].filter((id) => validIds.has(id))
  try {
    localStorage.setItem(expandedStorageKey(), JSON.stringify(values))
  } catch {
    // A browser preview may not persist; the current session still works.
  }
}

function setFolderExpanded(folderId: string, expanded: boolean): void {
  if (expanded) expandedIds.add(folderId)
  else expandedIds.delete(folderId)
  persistExpandedState()
}

const menu = reactive<{
  open: boolean
  x: number
  y: number
  target: { kind: 'folder' | 'project'; id: string } | null
}>({ open: false, x: 0, y: 0, target: null })

const folderModal = reactive<{
  open: boolean
  mode: 'create' | 'rename'
  parentId: string | null
  id: string | null
  value: string
  error: string | null
}>({ open: false, mode: 'create', parentId: null, id: null, value: '', error: null })

const projectModal = reactive<{ open: boolean; folderId: string | null }>({
  open: false,
  folderId: null
})

const deleteModal = reactive<{
  open: boolean
  kind: 'folder' | 'project'
  id: string
  title: string
}>({ open: false, kind: 'folder', id: '', title: '' })

const deleteTitle = computed(() =>
  deleteModal.kind === 'folder' ? 'DELETE FOLDER' : 'DELETE PROJECT'
)
const deleteMessage = computed(() =>
  deleteModal.kind === 'folder'
    ? `Delete “${deleteModal.title}”? Its Projects and subfolders move up to the parent folder; no Project data is deleted.`
    : `Delete “${deleteModal.title}” and all of its Tasks? This cannot be undone from the repository.`
)

const visibleItems = computed(() => flattenTodoRepositoryTree(tree.value, expandedIds))
const selectedFolder = computed<TodoRepositoryFolder | null>(() => {
  if (!selected.value.startsWith('folder:')) return null
  const id = selected.value.slice('folder:'.length)
  return store.repositoryFolders.find((folder) => folder.id === id) ?? null
})
const selectedProject = computed<TodoProject | null>(() => {
  if (!selected.value.startsWith('project:')) return null
  return store.projectById.value.get(selected.value.slice('project:'.length)) ?? null
})
const selectedProjectState = computed(() =>
  selectedProject.value ? todoProjectState(selectedProject.value) : null
)
const selectedProjectStats = computed(() => {
  if (!selectedProject.value) return null
  return store.projectStats.value.get(selectedProject.value.id) ?? null
})
const selectedProjectCollection = computed(() => {
  const id = selectedProject.value?.collectionId
  return id ? (store.collectionById.value.get(id)?.title ?? null) : null
})
const selectedProjectLocation = computed(() =>
  selectedProject.value
    ? repositoryFolderPath(store.repositoryFolders, selectedProject.value.repositoryFolderId)
    : []
)
const selectedFolderPath = computed(() =>
  selectedFolder.value
    ? repositoryFolderPath(store.repositoryFolders, selectedFolder.value.id)
    : []
)
const activeParentId = computed(
  () => selectedFolder.value?.id ?? selectedProject.value?.repositoryFolderId ?? null
)
const folderStats = computed(() => {
  const folders = new Map<string, { folders: number; projects: number }>()
  for (const folder of store.repositoryFolders) {
    const bucket = folders.get(folder.id) ?? { folders: 0, projects: 0 }
    if (folder.parentId) {
      const parent = folders.get(folder.parentId) ?? { folders: 0, projects: 0 }
      parent.folders += 1
      folders.set(folder.parentId, parent)
    }
    folders.set(folder.id, bucket)
  }
  for (const project of store.projects.value) {
    if (!project.repositoryFolderId) continue
    const bucket = folders.get(project.repositoryFolderId) ?? { folders: 0, projects: 0 }
    bucket.projects += 1
    folders.set(project.repositoryFolderId, bucket)
  }
  return folders
})

watch(
  () => store.repositoryFolders.length,
  (length) => {
    if (!expandedInitialized && length > 0) {
      loadExpandedState()
      return
    }
    if (!expandedInitialized) return
    const validIds = new Set(store.repositoryFolders.map((folder) => folder.id))
    for (const id of expandedIds) {
      if (!validIds.has(id)) expandedIds.delete(id)
    }
  },
  { immediate: true }
)

watch(
  () => workspace.current.value?.id,
  () => {
    expandedInitialized = false
    if (store.repositoryFolders.length > 0) loadExpandedState()
  },
  { immediate: true }
)

function closeMenu(): void {
  menu.open = false
  menu.target = null
}

function contextCopyLink(): void {
  const project = contextProject()
  closeMenu()
  if (!project) return
  void copyDittoLink({ module: 'tasks', kind: 'project', id: project.id })
}

function onDocumentPointerDown(event: PointerEvent): void {
  const target = event.target as HTMLElement | null
  if (target?.closest('.todo-repo__menu')) return
  closeMenu()
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && menu.open) {
    event.preventDefault()
    closeMenu()
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeydown)
})

function statusLabel(project: TodoProject): string {
  return todoProjectState(project).toUpperCase()
}

function statusClass(project: TodoProject): string {
  return `is-${todoProjectState(project)}`
}

function itemKey(item: TodoRepositoryFlatItem): string {
  return `${item.kind}:${item.id}`
}

function selectItem(item: TodoRepositoryFlatItem): void {
  selected.value = itemKey(item)
}

function toggleFolder(item: TodoRepositoryFlatItem): void {
  if (item.kind !== 'folder') return
  setFolderExpanded(item.id, !expandedIds.has(item.id))
}

function folderItemCount(folderId: string): number {
  const stats = folderStats.value.get(folderId)
  return (stats?.folders ?? 0) + (stats?.projects ?? 0)
}

function openFolderModal(mode: 'create' | 'rename', parentId: string | null, folder?: TodoRepositoryFolder): void {
  folderModal.mode = mode
  folderModal.parentId = parentId
  folderModal.id = folder?.id ?? null
  folderModal.value = folder?.title ?? ''
  folderModal.error = null
  folderModal.open = true
  void nextTick(() => folderInput.value?.focus())
}

function submitFolderModal(): void {
  const title = folderModal.value.trim()
  if (!title) {
    folderModal.error = 'FOLDER NAME IS REQUIRED'
    return
  }
  if (folderModal.mode === 'create') {
    const folder = store.createRepositoryFolder(folderModal.parentId, title)
    if (!folder) {
      folderModal.error = 'A FOLDER WITH THAT NAME ALREADY EXISTS'
      return
    }
    expandedIds.add(folder.id)
    if (folder.parentId) expandedIds.add(folder.parentId)
    persistExpandedState()
    selected.value = `folder:${folder.id}`
  } else if (folderModal.id) {
    if (!store.renameRepositoryFolder(folderModal.id, title)) {
      folderModal.error = 'A FOLDER WITH THAT NAME ALREADY EXISTS'
      return
    }
    selected.value = `folder:${folderModal.id}`
  }
  folderModal.open = false
}

function openCreateProject(folderId: string | null): void {
  projectModal.folderId = folderId
  projectModal.open = true
}

function saveProject(input: NewProjectInput): void {
  const project = store.createProject({
    ...input,
    repositoryFolderId: projectModal.folderId
  })
  if (!project) return
  projectModal.open = false
  if (projectModal.folderId) {
    expandedIds.add(projectModal.folderId)
    persistExpandedState()
  }
  selected.value = `project:${project.id}`
}

function openProjectTasks(project: TodoProject): void {
  emit('open-project', project.id)
}

function askDelete(item: { kind: 'folder' | 'project'; id: string; title: string }): void {
  deleteModal.kind = item.kind
  deleteModal.id = item.id
  deleteModal.title = item.title
  deleteModal.open = true
}

function confirmDelete(): void {
  if (deleteModal.kind === 'folder') {
    const folder = store.repositoryFolders.find((candidate) => candidate.id === deleteModal.id)
    const parentId = folder?.parentId ?? null
    if (store.deleteRepositoryFolder(deleteModal.id)) {
      expandedIds.delete(deleteModal.id)
      if (parentId) expandedIds.add(parentId)
      persistExpandedState()
      selected.value = parentId ? `folder:${parentId}` : 'root'
    }
  } else if (store.removeProject(deleteModal.id)) {
    selected.value = 'root'
  }
  deleteModal.open = false
}

function setState(project: TodoProject, state: 'active' | 'idle' | 'archived'): void {
  store.setProjectState(project.id, state)
}

function openContextMenu(
  event: MouseEvent,
  target: { kind: 'folder' | 'project'; id: string }
): void {
  event.preventDefault()
  event.stopPropagation()
  menu.target = target
  menu.x = Math.min(event.clientX, window.innerWidth - 236)
  menu.y = Math.min(event.clientY, window.innerHeight - 260)
  menu.open = true
  selected.value = `${target.kind}:${target.id}`
}

function contextFolder(): TodoRepositoryFolder | null {
  if (!menu.target || menu.target.kind !== 'folder') return null
  return store.repositoryFolders.find((folder) => folder.id === menu.target?.id) ?? null
}

function contextProject(): TodoProject | null {
  if (!menu.target || menu.target.kind !== 'project') return null
  return store.projectById.value.get(menu.target.id) ?? null
}

function contextNewFolder(): void {
  const folder = contextFolder()
  openFolderModal('create', folder?.id ?? null)
  closeMenu()
}

function contextNewProject(): void {
  const folder = contextFolder()
  openCreateProject(folder?.id ?? null)
  closeMenu()
}

function contextRename(): void {
  const folder = contextFolder()
  if (folder) openFolderModal('rename', folder.parentId, folder)
  closeMenu()
}

function contextOpen(): void {
  const project = contextProject()
  if (project) openProjectTasks(project)
  closeMenu()
}

function contextMoveRoot(): void {
  if (!menu.target) return
  if (menu.target.kind === 'folder') store.moveRepositoryFolder(menu.target.id, null)
  else store.moveProjectToRepository(menu.target.id, null)
  closeMenu()
}

function contextDelete(): void {
  if (!menu.target) return
  const folder = contextFolder()
  const project = contextProject()
  if (folder) askDelete({ kind: 'folder', id: folder.id, title: folder.title })
  else if (project) askDelete({ kind: 'project', id: project.id, title: project.title })
  closeMenu()
}

const PROJECT_DRAG = 'application/x-ditto-repo-project'
const FOLDER_DRAG = 'application/x-ditto-repo-folder'

function onDragStart(event: DragEvent, item: TodoRepositoryFlatItem): void {
  dragging.value = { kind: item.kind, id: item.id }
  dropTarget.value = null
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData(item.kind === 'folder' ? FOLDER_DRAG : PROJECT_DRAG, item.id)
  if (item.kind === 'folder' && item.folder.parentId) {
    event.dataTransfer.setData('text/plain', item.folder.title)
  }
}

function onDragEnd(): void {
  dragging.value = null
  dropTarget.value = null
}

function canDropOn(targetFolderId: string | null): boolean {
  if (!dragging.value) return false
  if (targetFolderId && dragging.value.kind === 'folder') {
    return canMoveRepositoryFolder(store.repositoryFolders, dragging.value.id, targetFolderId)
  }
  return true
}

function onDragOver(event: DragEvent, targetFolderId: string | null): void {
  if (!canDropOn(targetFolderId)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dropTarget.value = targetFolderId ?? '__root__'
}

function onDrop(event: DragEvent, targetFolderId: string | null): void {
  event.preventDefault()
  event.stopPropagation()
  const current = dragging.value
  dragging.value = null
  dropTarget.value = null
  if (!current) return
  if (current.kind === 'folder') {
    if (!store.moveRepositoryFolder(current.id, targetFolderId)) {
      notify({
        level: 'warning',
        title: 'MOVE BLOCKED',
        message: 'A folder cannot move into itself or a child, or collide with a sibling name.',
        source: 'tasks'
      })
    }
    return
  }
  if (!store.moveProjectToRepository(current.id, targetFolderId)) {
    notify({
      level: 'warning',
      title: 'MOVE BLOCKED',
      message: 'The Project could not be moved into that folder.',
      source: 'tasks'
    })
  }
}

function folderTitle(folder: TodoRepositoryFolder): string {
  return folder.title
}

function folderPathLabel(): string {
  const path = selectedFolderPath.value
  return path.length ? `ROOT / ${path.join(' / ')}` : 'ROOT'
}

function projectPathLabel(): string {
  const path = selectedProjectLocation.value
  return path.length ? `ROOT / ${path.join(' / ')}` : 'ROOT'
}
</script>

<template>
  <TodoModal
    :open="props.open"
    title="PROJECT REPOSITORY"
    kicker="PROJECTS / ALL PROJECTS"
    modal-class="todo-repo-modal"
    body-class="todo-repo-modal__body"
    overlay-class="todo-repo-modal__overlay"
    @close="emit('close')"
  >
    <template #heading>
      <div class="todo-repo__modal-heading">
        <span class="ui-modal__kicker">PROJECTS / ALL PROJECTS</span>
        <h2 class="ui-modal__title">PROJECT REPOSITORY</h2>
        <div class="todo-repo__headline-row">
          <p class="todo-repo__description">
            All Projects live here. The left rail only carries active Projects; idle and archived
            Projects stay in this tree.
          </p>
          <div class="todo-repo__metrics">
            <div class="todo-repo__metric">
              <span>ACTIVE</span>
              <strong>{{ activeCount }}</strong>
            </div>
            <div class="todo-repo__metric">
              <span>IDLE</span>
              <strong>{{ idleCount }}</strong>
            </div>
            <div class="todo-repo__metric">
              <span>ARCHIVED</span>
              <strong>{{ archivedCount }}</strong>
            </div>
            <div class="todo-repo__metric is-total">
              <span>TOTAL</span>
              <strong>{{ activeCount + idleCount + archivedCount }}</strong>
            </div>
          </div>
        </div>
      </div>
    </template>
    <section class="todo-repo" :class="`is-${props.variant}`">

    <div class="todo-repo__body">
      <aside class="todo-repo__tree">
        <header class="todo-repo__tree-head">
          <div>
            <span class="todo-repo__tree-title">REPOSITORY</span>
            <small>{{ store.projects.value.length }} PROJECTS / {{ store.repositoryFolders.length }} FOLDERS</small>
          </div>
          <div class="todo-repo__tree-actions">
            <button
              type="button"
              class="todo-repo__action"
              title="New folder"
              @click="openFolderModal('create', activeParentId)"
            >
              <FolderPlus :size="13" :stroke-width="1.6" />
              FOLDER
            </button>
            <button
              type="button"
              class="todo-repo__action"
              title="New Project"
              @click="openCreateProject(activeParentId)"
            >
              <Plus :size="13" :stroke-width="1.6" />
              PROJECT
            </button>
          </div>
        </header>

        <button
          type="button"
          class="todo-repo__root"
          :class="{
            'is-selected': selected === 'root',
            'is-drop-target': dropTarget === '__root__'
          }"
          @click="selected = 'root'"
          @dragover="onDragOver($event, null)"
          @dragleave="dropTarget = null"
          @drop="onDrop($event, null)"
        >
          <FolderTree :size="14" :stroke-width="1.6" />
          <span>ROOT / PROJECTS</span>
          <em>{{ store.projects.value.length }}</em>
        </button>

        <div v-if="visibleItems.length" class="todo-repo__list">
          <div
            v-for="item in visibleItems"
            :key="itemKey(item)"
            class="todo-repo__row"
            :data-repo-id="item.id"
            :data-repo-kind="item.kind"
            :class="[
              item.kind === 'folder' ? 'is-folder' : 'is-project',
              {
                'is-selected': selected === itemKey(item),
                'is-drop-target': dropTarget === item.id,
                'is-dragging': dragging?.kind === item.kind && dragging?.id === item.id
              }
            ]"
            :style="{ paddingLeft: `${12 + item.depth * 18}px` }"
            draggable="true"
            @click="selectItem(item)"
            @dblclick="item.kind === 'folder' ? toggleFolder(item) : openProjectTasks(item.project)"
            @contextmenu="openContextMenu($event, { kind: item.kind, id: item.id })"
            @dragstart="onDragStart($event, item)"
            @dragend="onDragEnd"
            @dragover="item.kind === 'folder' ? onDragOver($event, item.id) : undefined"
            @dragleave="dropTarget = null"
            @drop="item.kind === 'folder' ? onDrop($event, item.id) : undefined"
          >
            <button
              v-if="item.kind === 'folder'"
              type="button"
              class="todo-repo__twist"
              :aria-label="item.expanded ? 'Collapse folder' : 'Expand folder'"
              @click.stop="toggleFolder(item)"
            >
              <ChevronDown v-if="item.expanded" :size="12" :stroke-width="1.8" />
              <ChevronRight v-else :size="12" :stroke-width="1.8" />
            </button>
            <span v-else class="todo-repo__twist-spacer" />

            <FolderOpen
              v-if="item.kind === 'folder' && item.expanded"
              class="todo-repo__icon"
              :size="14"
              :stroke-width="1.5"
            />
            <Folder
              v-else-if="item.kind === 'folder'"
              class="todo-repo__icon"
              :size="14"
              :stroke-width="1.5"
            />
            <FolderTree v-else class="todo-repo__icon" :size="14" :stroke-width="1.5" />

            <span class="todo-repo__name">
              {{ item.kind === 'folder' ? folderTitle(item.folder) : item.project.title }}
            </span>

            <span v-if="item.kind === 'folder'" class="todo-repo__meta">
              {{ folderItemCount(item.id) }} ITEMS
            </span>
            <span
              v-else
              class="todo-repo__status"
              :class="statusClass(item.project)"
            >
              {{ statusLabel(item.project) }}
            </span>
          </div>
        </div>
        <div v-else class="todo-repo__empty">
          <FolderTree :size="20" :stroke-width="1.3" />
          <span>NO PROJECTS YET</span>
          <small>Create a folder or add the first Project to the repository.</small>
          <button type="button" class="todo-repo__action" @click="openCreateProject(null)">
            <Plus :size="12" :stroke-width="1.6" />
            NEW PROJECT
          </button>
        </div>

        <footer class="todo-repo__tree-foot">
          <span>DRAG TO MOVE / RIGHT CLICK TO MANAGE</span>
        </footer>
      </aside>

      <aside class="todo-repo__properties">
        <template v-if="selectedProject">
          <header class="todo-repo__props-head">
            <span class="todo-repo__props-kicker">SELECTED PROJECT</span>
            <div class="todo-repo__props-title">
              <strong>{{ selectedProject.title }}</strong>
              <span class="todo-repo__status" :class="statusClass(selectedProject)">
                {{ statusLabel(selectedProject) }}
              </span>
            </div>
            <small>{{ projectPathLabel() }}</small>
          </header>

          <section class="todo-repo__props-section">
            <span class="todo-repo__props-label">DETAILS</span>
            <p v-if="selectedProject.description" class="todo-repo__description-copy">
              {{ selectedProject.description }}
            </p>
            <p v-else class="todo-repo__description-copy is-empty">NO DESCRIPTION</p>
            <dl class="todo-repo__facts">
              <div><dt>COLLECTION</dt><dd>{{ selectedProjectCollection ?? 'UNFILED' }}</dd></div>
              <div><dt>LOCATION</dt><dd>{{ projectPathLabel() }}</dd></div>
              <div><dt>TASKS</dt><dd>{{ selectedProjectStats?.total ?? 0 }}</dd></div>
              <div><dt>OPEN</dt><dd>{{ selectedProjectStats?.open ?? 0 }}</dd></div>
              <div><dt>DONE</dt><dd>{{ selectedProjectStats?.done ?? 0 }}</dd></div>
              <div><dt>LAST ACTIVITY</dt><dd>{{ selectedProject.lastActivityAt ?? '—' }}</dd></div>
            </dl>
          </section>

          <section class="todo-repo__props-section">
            <span class="todo-repo__props-label">PROJECT STATE</span>
            <div class="todo-repo__state-switch" role="group" aria-label="Project state">
              <button
                type="button"
                :class="{ 'is-active': selectedProjectState === 'active' }"
                :aria-pressed="selectedProjectState === 'active'"
                @click="setState(selectedProject, 'active')"
              >
                <Play :size="12" :stroke-width="1.7" />
                ACTIVE
              </button>
              <button
                type="button"
                :class="{ 'is-active': selectedProjectState === 'idle' }"
                :aria-pressed="selectedProjectState === 'idle'"
                @click="setState(selectedProject, 'idle')"
              >
                IDLE
              </button>
              <button
                type="button"
                :class="{ 'is-active': selectedProjectState === 'archived' }"
                :aria-pressed="selectedProjectState === 'archived'"
                @click="setState(selectedProject, 'archived')"
              >
                <Archive :size="12" :stroke-width="1.7" />
                ARCHIVED
              </button>
            </div>
            <p class="todo-repo__hint">
              {{
                selectedProjectState === 'archived'
                  ? 'Archived Projects are read-only and stay outside the active rail.'
                  : selectedProjectState === 'idle'
                    ? 'Idle Projects disappear from the active rail but remain editable here.'
                    : 'Active Projects appear in the left Project rail.'
              }}
            </p>
          </section>

          <div class="todo-repo__props-actions">
            <button
              v-if="selectedProjectState === 'active'"
              type="button"
              class="todo-repo__primary"
              @click="openProjectTasks(selectedProject)"
            >
              OPEN TASKS
            </button>
            <button
              type="button"
              class="todo-repo__secondary"
              @click="openFolderModal('create', selectedProject.repositoryFolderId)"
            >
              <FolderPlus :size="12" :stroke-width="1.6" />
              NEW FOLDER HERE
            </button>
            <button
              type="button"
              class="todo-repo__secondary is-danger"
              @click="askDelete({ kind: 'project', id: selectedProject.id, title: selectedProject.title })"
            >
              <Trash2 :size="12" :stroke-width="1.6" />
              DELETE PROJECT
            </button>
          </div>
        </template>

        <template v-else-if="selectedFolder">
          <header class="todo-repo__props-head">
            <span class="todo-repo__props-kicker">SELECTED FOLDER</span>
            <div class="todo-repo__props-title">
              <strong>{{ selectedFolder.title }}</strong>
              <span class="todo-repo__status is-idle">FOLDER</span>
            </div>
            <small>{{ folderPathLabel() }}</small>
          </header>
          <section class="todo-repo__props-section">
            <span class="todo-repo__props-label">CONTENTS</span>
            <dl class="todo-repo__facts">
              <div><dt>FOLDERS</dt><dd>{{ folderStats.get(selectedFolder.id)?.folders ?? 0 }}</dd></div>
              <div><dt>PROJECTS</dt><dd>{{ folderStats.get(selectedFolder.id)?.projects ?? 0 }}</dd></div>
            </dl>
          </section>
          <div class="todo-repo__props-actions">
            <button
              type="button"
              class="todo-repo__primary"
              @click="openFolderModal('create', selectedFolder.id)"
            >
              NEW SUBFOLDER
            </button>
            <button
              type="button"
              class="todo-repo__secondary"
              @click="openCreateProject(selectedFolder.id)"
            >
              <Plus :size="12" :stroke-width="1.6" />
              NEW PROJECT HERE
            </button>
            <button
              type="button"
              class="todo-repo__secondary"
              @click="openFolderModal('rename', selectedFolder.parentId, selectedFolder)"
            >
              <Pencil :size="12" :stroke-width="1.6" />
              RENAME FOLDER
            </button>
            <button
              type="button"
              class="todo-repo__secondary is-danger"
              @click="askDelete({ kind: 'folder', id: selectedFolder.id, title: selectedFolder.title })"
            >
              <Trash2 :size="12" :stroke-width="1.6" />
              DELETE FOLDER
            </button>
          </div>
        </template>

        <template v-else>
          <header class="todo-repo__props-head">
            <span class="todo-repo__props-kicker">REPOSITORY ROOT</span>
            <div class="todo-repo__props-title">
              <strong>ALL PROJECTS</strong>
              <span class="todo-repo__status is-idle">ROOT</span>
            </div>
            <small>Folders and Projects at the repository root</small>
          </header>
          <section class="todo-repo__props-section">
            <span class="todo-repo__props-label">OVERVIEW</span>
            <dl class="todo-repo__facts">
              <div><dt>ACTIVE</dt><dd>{{ activeCount }}</dd></div>
              <div><dt>IDLE</dt><dd>{{ idleCount }}</dd></div>
              <div><dt>ARCHIVED</dt><dd>{{ archivedCount }}</dd></div>
              <div><dt>FOLDERS</dt><dd>{{ store.repositoryFolders.length }}</dd></div>
            </dl>
          </section>
          <div class="todo-repo__props-actions">
            <button type="button" class="todo-repo__primary" @click="openFolderModal('create', null)">
              NEW FOLDER
            </button>
            <button type="button" class="todo-repo__secondary" @click="openCreateProject(null)">
              <Plus :size="12" :stroke-width="1.6" />
              NEW PROJECT
            </button>
          </div>
        </template>
      </aside>
    </div>

    <Teleport to="body">
      <div
        v-if="menu.open"
        class="todo-repo__menu"
        :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
        @contextmenu.prevent
      >
        <template v-if="menu.target?.kind === 'folder'">
          <button type="button" @click="contextNewFolder">
            <FolderPlus :size="12" :stroke-width="1.6" /> NEW SUBFOLDER
          </button>
          <button type="button" @click="contextNewProject">
            <Plus :size="12" :stroke-width="1.6" /> NEW PROJECT
          </button>
          <button type="button" @click="contextRename">
            <Pencil :size="12" :stroke-width="1.6" /> RENAME
          </button>
          <button v-if="contextFolder()?.parentId" type="button" @click="contextMoveRoot">
            <FolderTree :size="12" :stroke-width="1.6" /> MOVE TO ROOT
          </button>
          <button type="button" class="is-danger" @click="contextDelete">
            <Trash2 :size="12" :stroke-width="1.6" /> DELETE FOLDER
          </button>
        </template>
        <template v-else-if="menu.target?.kind === 'project'">
          <button type="button" @click="contextOpen">
            <Play :size="12" :stroke-width="1.6" /> OPEN TASKS
          </button>
          <button type="button" @click="contextCopyLink">
            <Link2 :size="12" :stroke-width="1.6" /> COPY DITTO LINK
          </button>
          <button v-if="contextProject()?.repositoryFolderId" type="button" @click="contextMoveRoot">
            <FolderTree :size="12" :stroke-width="1.6" /> MOVE TO ROOT
          </button>
          <button type="button" class="is-danger" @click="contextDelete">
            <Trash2 :size="12" :stroke-width="1.6" /> DELETE PROJECT
          </button>
        </template>
      </div>
    </Teleport>

    <TodoModal
      :open="folderModal.open"
      :title="folderModal.mode === 'create' ? 'NEW FOLDER' : 'RENAME FOLDER'"
      kicker="PROJECT REPOSITORY"
      @close="folderModal.open = false"
    >
      <label class="todo-repo__input-label">
        <span>FOLDER NAME</span>
        <input
          ref="folderInput"
          v-model="folderModal.value"
          class="todo-repo__input"
          maxlength="120"
          @keydown.enter.prevent="submitFolderModal"
          @keydown.esc.prevent="folderModal.open = false"
        />
      </label>
      <p v-if="folderModal.error" class="todo-repo__error">{{ folderModal.error }}</p>
      <template #footer>
        <button type="button" class="todo-repo__secondary" @click="folderModal.open = false">
          CANCEL
        </button>
        <button type="button" class="todo-repo__primary" @click="submitFolderModal">
          {{ folderModal.mode === 'create' ? 'CREATE' : 'RENAME' }}
        </button>
      </template>
    </TodoModal>

    <TodoConfirmModal
      :open="deleteModal.open"
      :title="deleteTitle"
      :message="deleteMessage"
      confirm-label="DELETE"
      danger
      @close="deleteModal.open = false"
      @confirm="confirmDelete"
    />

    <TodoProjectModal
      :open="projectModal.open"
      :variant="props.variant"
      :project="null"
      @close="projectModal.open = false"
      @save="saveProject"
    />
  </section>
  </TodoModal>
</template>

<style scoped>
.todo-repo {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0;
  min-height: 0;
  height: 100%;
}

.todo-repo__modal-heading {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.todo-repo__headline-row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
  margin-top: 5px;
}

.todo-repo__tree-title,
.todo-repo__props-kicker,
.todo-repo__props-label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.09em;
}

.todo-repo__description {
  max-width: 700px;
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 13px;
  line-height: 1.5;
}

.todo-repo__metrics {
  display: flex;
  flex: 0 0 auto;
  gap: 18px;
  align-items: flex-end;
}

.todo-repo__metric {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 48px;
}

.todo-repo__metric span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.todo-repo__metric strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 500;
  line-height: 1;
}

.todo-repo__metric.is-total strong {
  color: var(--accent);
}

.todo-repo__body {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) minmax(0, 30%);
  gap: 12px;
  min-height: 0;
}

.todo-repo__tree,
.todo-repo__properties {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border: 1px solid var(--line);
  background: var(--surface);
}

.todo-repo__tree-head {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line-soft);
}

.todo-repo__tree-head > div:first-child {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.todo-repo__tree-head small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.todo-repo__tree-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 4px;
}

.todo-repo__action {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.todo-repo__action:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-repo__root {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: center;
  min-height: 36px;
  margin: 8px 8px 0;
  padding: 9px 10px;
  border: 1px solid transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
  text-align: left;
}

.todo-repo__root em {
  margin-left: auto;
  color: var(--text-faint);
  font-style: normal;
}

.todo-repo__root:hover,
.todo-repo__root.is-selected {
  border-color: var(--line);
  background: var(--surface-hover);
}

.todo-repo__root.is-drop-target,
.todo-repo__row.is-drop-target {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.todo-repo__list {
  flex: 1;
  min-height: 0;
  padding: 4px 8px 8px;
  overflow: auto;
}

.todo-repo__row {
  display: flex;
  gap: 7px;
  align-items: center;
  min-height: 36px;
  padding: 4px 8px;
  border: 1px solid transparent;
  color: var(--text-soft);
  font-family: var(--font-body);
  font-size: 14px;
  cursor: default;
  user-select: none;
}

.todo-repo__row:hover {
  background: var(--surface-hover);
}

.todo-repo__row.is-selected {
  border-color: var(--line);
  background: var(--surface-hover);
  box-shadow: inset 2px 0 0 var(--accent);
}

.todo-repo__row.is-dragging {
  opacity: 0.45;
}

.todo-repo__twist,
.todo-repo__twist-spacer {
  display: grid;
  flex: 0 0 auto;
  width: 14px;
  height: 20px;
  color: var(--text-faint);
  place-items: center;
}

.todo-repo__twist:hover {
  color: var(--text);
}

.todo-repo__icon {
  flex: 0 0 auto;
  color: var(--text-muted);
}

.todo-repo__row.is-folder .todo-repo__icon {
  color: var(--accent);
}

.todo-repo__name {
  overflow: hidden;
  flex: 1;
  min-width: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-repo__meta {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.03em;
}

.todo-repo__status {
  flex: 0 0 auto;
  padding: 2px 5px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
  line-height: 1.5;
}

.todo-repo__status.is-active {
  border-color: color-mix(in srgb, var(--accent) 45%, transparent);
  color: var(--accent);
}

.todo-repo__status.is-idle {
  color: var(--text-muted);
}

.todo-repo__status.is-archived {
  border-color: color-mix(in srgb, var(--danger) 38%, transparent);
  color: var(--danger);
}

.todo-repo__empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  padding: 24px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
  text-align: center;
}

.todo-repo__empty small {
  max-width: 280px;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 11.5px;
  letter-spacing: 0;
  line-height: 1.5;
}

.todo-repo__tree-foot {
  flex: 0 0 auto;
  padding: 8px 14px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7.5px;
  letter-spacing: 0.05em;
}

.todo-repo__properties {
  overflow: auto;
}

.todo-repo__props-head {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 6px;
  padding: 15px 16px;
  border-bottom: 1px solid var(--line-soft);
}

.todo-repo__props-title {
  display: flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}

.todo-repo__props-title strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 500;
  line-height: 1.1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-repo__props-head small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.todo-repo__props-section {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--line-soft);
}

.todo-repo__description-copy {
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 13px;
  line-height: 1.55;
}

.todo-repo__description-copy.is-empty {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.04em;
}

.todo-repo__facts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px 14px;
  margin: 0;
}

.todo-repo__facts div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.todo-repo__facts dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.todo-repo__facts dd {
  overflow: hidden;
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-repo__state-switch {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
}

.todo-repo__state-switch button {
  display: flex;
  gap: 4px;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  padding: 0 6px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.todo-repo__state-switch button:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-repo__state-switch button.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--accent);
}

.todo-repo__hint {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 11.5px;
  line-height: 1.45;
}

.todo-repo__props-actions {
  position: sticky;
  bottom: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 13px 16px 16px;
  border-top: 1px solid var(--line-soft);
  background: var(--surface);
}

.todo-repo__primary,
.todo-repo__secondary {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  padding: 0 10px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.todo-repo__primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.todo-repo__primary:hover {
  color: var(--on-accent);
  filter: brightness(1.06);
}

.todo-repo__secondary:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-repo__primary.is-danger,
.todo-repo__secondary.is-danger {
  border-color: var(--danger);
  color: var(--danger);
}

.todo-repo__primary.is-danger {
  background: var(--danger);
  color: var(--on-accent);
}

.todo-repo__menu {
  position: fixed;
  z-index: 1200;
  display: flex;
  flex-direction: column;
  width: 218px;
  padding: 4px;
  border: 1px solid var(--line-strong);
  background: var(--surface-raised, var(--surface));
  box-shadow: 0 18px 40px color-mix(in srgb, #000 34%, transparent);
}

.todo-repo__menu button {
  display: flex;
  gap: 7px;
  align-items: center;
  min-height: 32px;
  padding: 0 9px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  text-align: left;
}

.todo-repo__menu button:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.todo-repo__menu button.is-danger {
  color: var(--danger);
}

.todo-repo__input-label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0;
}

.todo-repo__input-label span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.06em;
}

.todo-repo__input {
  width: 100%;
  height: 38px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 14px;
}

.todo-repo__input:focus {
  border-color: var(--accent);
}

.todo-repo__error {
  margin: 6px 0 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

@media (max-width: 1100px) {
  .todo-repo__headline-row {
    gap: 12px;
    align-items: flex-end;
  }

  .todo-repo__metrics {
    gap: 10px;
  }

  .todo-repo__metric {
    min-width: 40px;
  }

  .todo-repo__metric strong {
    font-size: 21px;
  }
}
</style>

<style>
.ui-modal.todo-repo-modal {
  width: min(1180px, calc(100vw - 48px));
  height: min(88vh, 820px);
  max-height: calc(100vh - 48px);
}

.ui-modal.todo-repo-modal .ui-modal__head {
  gap: 18px;
  align-items: flex-start;
  padding: 16px 18px;
}

.ui-modal.todo-repo-modal .ui-modal__head > .todo-repo__modal-heading {
  flex: 1;
  min-width: 0;
}

.ui-modal__body.todo-repo-modal__body {
  display: flex;
  min-height: 0;
  padding: 0;
  overflow: hidden;
}

.ui-modal__overlay.todo-repo-modal__overlay {
  padding: 20px;
}
</style>

