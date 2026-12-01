<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  formatTodoDue,
  isTodoTask,
  localDateISO,
  type TodoPriority,
  type TodoTask,
  type TodoVersion
} from '@renderer/features/todo/model'
import {
  TODO_VERSION_SCALES,
  addTodoVersionDays,
  buildTodoVersionTimeline,
  todoVersionDayDiff,
  type TodoVersionBlock,
  type TodoVersionScale
} from '@renderer/features/todo/version-timeline'
import { useTodoStore } from '@renderer/features/todo/store'
import { useTodoBrowseMode } from '@renderer/features/todo/browse-mode'
import { todoVersionTasks } from '@renderer/features/todo/version'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { notify } from '@renderer/stores/notices'
import { copyTextToClipboard } from '@renderer/tools/ditto-links/clipboard'
import TodoSelect from './TodoSelect.vue'
import TodoTaskSettingsModal from './TodoTaskSettingsModal.vue'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  addTask: [projectId: string, versionId: string | null]
}>()

const store = useTodoStore()
const workspaceStore = useWorkspaceStore()
const workspaceId = computed(() => workspaceStore.current.value?.id ?? '')
const { setMode } = useTodoBrowseMode()

const today = ref(localDateISO())
let clock: ReturnType<typeof setInterval> | null = null
let lastVersionDragAt = 0

const scale = ref<TodoVersionScale>('month')
type TodoVersionDrawMode = 'normal' | 'detail'
const drawMode = ref<TodoVersionDrawMode>('normal')
const projectId = ref<string | null>(null)

const timelineScroll = ref<HTMLElement | null>(null)
const timelineContent = ref<HTMLElement | null>(null)

const project = computed(() =>
  projectId.value ? (store.projectById.value.get(projectId.value) ?? null) : null
)
const archived = computed(() => Boolean(project.value?.archivedAt))
const projectOptions = computed(() => {
  const active = store.activeProjects.value.map((item) => ({ value: item.id, label: item.title }))
  const selected = project.value
  if (selected && !active.some((item) => item.value === selected.id)) {
    return [
      ...active,
      {
        value: selected.id,
        label: selected.archivedAt ? `${selected.title} (ARCHIVED)` : `${selected.title} (IDLE)`
      }
    ]
  }
  return active.length ? active : [{ value: '', label: 'NO PROJECT' }]
})

const VERSION_PROJECT_KEY = 'ditto:tasks:version-project:'

function rememberVersionProject(id: string | null): void {
  const workspace = workspaceId.value
  if (!workspace) return
  try {
    if (id && store.projectById.value.has(id)) {
      localStorage.setItem(`${VERSION_PROJECT_KEY}${workspace}`, id)
    } else {
      localStorage.removeItem(`${VERSION_PROJECT_KEY}${workspace}`)
    }
  } catch {
    // localStorage can be unavailable; the view then falls back to the active Project.
  }
}

function resolveInitialVersionProject(): string | null {
  const workspace = workspaceId.value
  if (workspace) {
    try {
      const saved = localStorage.getItem(`${VERSION_PROJECT_KEY}${workspace}`)
      if (saved && store.projectById.value.has(saved)) return saved
    } catch {
      // Fall through to the active Project.
    }
  }
  return store.activeProject.value?.id ?? store.activeProjects.value[0]?.id ?? null
}

const VERSION_SCALE_KEY = 'ditto:tasks:version-scale:'

function rememberVersionScale(value: TodoVersionScale): void {
  const workspace = workspaceId.value
  if (!workspace) return
  try {
    localStorage.setItem(`${VERSION_SCALE_KEY}${workspace}`, value)
  } catch {
    // View preference only; ignoring a failed write is safe.
  }
}

function resolveInitialVersionScale(): TodoVersionScale {
  const workspace = workspaceId.value
  if (workspace) {
    try {
      const saved = localStorage.getItem(`${VERSION_SCALE_KEY}${workspace}`)
      if (TODO_VERSION_SCALES.some((option) => option.value === saved)) {
        return saved as TodoVersionScale
      }
    } catch {
      // Fall through to the default scale.
    }
  }
  return 'month'
}

const VERSION_DRAWMODE_KEY = 'ditto:tasks:version-drawmode:'

function rememberVersionDrawMode(value: TodoVersionDrawMode): void {
  const workspace = workspaceId.value
  if (!workspace) return
  try {
    localStorage.setItem(`${VERSION_DRAWMODE_KEY}${workspace}`, value)
  } catch {
    // View preference only; ignoring a failed write is safe.
  }
}

function resolveInitialVersionDrawMode(): TodoVersionDrawMode {
  const workspace = workspaceId.value
  if (workspace) {
    try {
      const saved = localStorage.getItem(`${VERSION_DRAWMODE_KEY}${workspace}`)
      if (saved === 'normal' || saved === 'detail') return saved
    } catch {
      // Fall through to NORMAL.
    }
  }
  return 'normal'
}

function openProjectInEdit(): void {
  const id = projectId.value
  if (!id) return
  store.setArchivedView(archived.value)
  store.setActiveProject(id)
  setMode('edit')
}

const projectVersions = computed(() =>
  projectId.value
    ? store.state.versions.filter((version) => version.projectId === projectId.value)
    : []
)
const timeline = computed(() =>
  buildTodoVersionTimeline(projectVersions.value, store.state.items, scale.value, today.value)
)

const BLOCK_TASK_PREVIEW = 3
const measuredHeights = ref<Record<string, number>>({})

/**
 * Estimated layout: blocks of one side never overlap. A block pushed down keeps
 * its axis anchor, and the connector becomes a diagonal line to that date.
 */
const laidOutBlocks = computed(() => {
  const detailed = drawMode.value === 'detail'
  const bySide: Record<'left' | 'right', TodoVersionBlock[]> = { left: [], right: [] }
  for (const block of timeline.value.blocks) bySide[block.side].push(block)

  const layouts = new Map<string, { top: number; height: number; linkY: number; tasks: TodoTask[]; more: number }>()
  for (const side of ['left', 'right'] as const) {
    let cursor = 0
    for (const block of bySide[side].slice().sort((a, b) => a.y - b.y)) {
      const tasks = detailed ? block.tasks : block.tasks.slice(0, BLOCK_TASK_PREVIEW)
      const more = block.total - tasks.length
      const descriptionLines = block.version.description
        ? Math.min(3, Math.max(1, Math.ceil(block.version.description.length / 42)))
        : 0
      let estimated = 68
      if (descriptionLines) estimated += descriptionLines * 16 + 5
      if (tasks.length) estimated += tasks.length * 18 + 5
      else estimated += 12
      if (block.completeDate) estimated += 14
      if (more > 0) estimated += 10
      const height = Math.max(estimated, measuredHeights.value[block.version.id] ?? 0)
      const top = Math.max(block.y - height / 2, cursor)
      const linkY = Math.min(Math.max(block.y, top + 12), top + height - 12)
      layouts.set(block.version.id, { top, height, linkY, tasks, more })
      cursor = top + height + 10
    }
  }
  return layouts
})

function measureBlockHeights(): void {
  const content = timelineContent.value
  if (!content) return
  let changed = false
  const next = { ...measuredHeights.value }
  for (const element of content.querySelectorAll<HTMLElement>('.version-block[data-version-id]')) {
    const id = element.dataset.versionId
    if (!id) continue
    const height = element.offsetHeight
    if (height > 0 && Math.abs((next[id] ?? 0) - height) > 0.5) {
      next[id] = height
      changed = true
    }
  }
  if (changed) measuredHeights.value = next
}

const laidOutBlockList = computed(() =>
  timeline.value.blocks.map((block) => {
    const layout = laidOutBlocks.value.get(block.version.id)
    return {
      block,
      top: layout?.top ?? block.y,
      linkY: layout?.linkY ?? block.y,
      tasks: layout?.tasks ?? block.tasks,
      more: layout?.more ?? 0
    }
  })
)

const contentHeight = computed(() => {
  let height = timeline.value.height
  for (const entry of laidOutBlockList.value) {
    height = Math.max(height, entry.top + (laidOutBlocks.value.get(entry.block.version.id)?.height ?? 0) + 32)
  }
  return height
})
const undatedVersions = computed(() =>
  projectVersions.value
    .filter((version) => version.dueDate === null)
    .slice()
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }))
)
const railTasks = computed(() => {
  if (!projectId.value) return []
  return store.state.items
    .filter(
      (node): node is TodoTask =>
        isTodoTask(node) &&
        node.projectId === projectId.value &&
        node.status === 'open' &&
        node.versionId === null
    )
    .slice()
    .sort(compareRailTasks)
})
const plannedTasks = computed(() =>
  store.state.items.reduce(
    (count, node) =>
      isTodoTask(node) &&
      node.projectId === projectId.value &&
      node.versionId !== null
        ? count + 1
        : count,
    0
  )
)
const nextDue = computed(() => {
  const dates = projectVersions.value
    .map((version) => version.dueDate)
    .filter((date): date is string => date !== null)
    .sort()
  return dates[0] ?? null
})

/* Version detail ----------------------------------------------------------- */

const selectedVersionId = ref<string | null>(null)
const selectedVersion = computed(
  () =>
    projectVersions.value.find((version) => version.id === selectedVersionId.value) ?? null
)
const versionTasks = computed(() => {
  if (!selectedVersion.value) return []
  return todoVersionTasks(selectedVersion.value.id, store.state.items)
    .slice()
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1
      return b.createdAt.localeCompare(a.createdAt) || a.title.localeCompare(b.title)
    })
})
const selectedVersionStatus = computed(() => {
  if (!selectedVersion.value) return ''
  if (!versionTasks.value.length) return 'UNKNOWN'
  return versionTasks.value.every((task) => task.status === 'done') ? 'COMPLETE' : 'IN PROGRESS'
})
const selectedCompleteDate = computed(() => {
  if (!selectedVersion.value) return null
  const id = selectedVersion.value.id
  return versionTasks.value.length > 0 &&
    versionTasks.value.every((task) => task.status === 'done')
    ? versionTasks.value.reduce<string | null>((latest, task) => {
        if (!task.completedDate) return latest
        return !latest || task.completedDate > latest ? task.completedDate : latest
      }, null)
    : null
})

const versionTitleDraft = ref('')
const versionDescriptionDraft = ref('')
const versionError = ref<string | null>(null)

const newVersionOpen = ref(false)
const newVersionTitle = ref('')
const newVersionDueDate = ref('')
const newVersionError = ref<string | null>(null)

function syncVersionDrafts(): void {
  versionTitleDraft.value = selectedVersion.value?.title ?? ''
  versionDescriptionDraft.value = selectedVersion.value?.description ?? ''
  versionError.value = null
}

function selectVersion(version: TodoVersion): void {
  if (Date.now() - lastVersionDragAt < 250) return
  selectedVersionId.value = version.id
  syncVersionDrafts()
}

function closeVersionDetail(): void {
  selectedVersionId.value = null
  versionError.value = null
}

function commitVersionTitle(): void {
  const version = selectedVersion.value
  if (!version) return
  const next = versionTitleDraft.value.trim()
  if (!next) {
    versionTitleDraft.value = version.title
    versionError.value = 'VERSION CODE CANNOT BE EMPTY.'
    return
  }
  if (next === version.title) {
    versionError.value = null
    return
  }
  if (!store.updateVersion(version.id, { title: next })) {
    versionTitleDraft.value = version.title
    versionError.value = 'VERSION CODE IS ALREADY USED IN THIS PROJECT.'
    return
  }
  versionTitleDraft.value = next
  versionError.value = null
}

function commitVersionDescription(): void {
  const version = selectedVersion.value
  if (!version) return
  if (versionDescriptionDraft.value === version.description) return
  store.updateVersion(version.id, { description: versionDescriptionDraft.value })
}

function removeTaskFromVersion(task: TodoTask): void {
  if (!selectedVersion.value) return
  store.clearTaskVersion(task.id)
}

/**
 * Completes or reopens a Task straight from the roadmap detail, so finishing the
 * planned work no longer requires switching to EDIT. The store keeps the
 * dependency gate, completion history, LOOP retirement and undo behaviour.
 */
function toggleVersionTask(task: TodoTask): void {
  if (archived.value) return
  store.toggleTask(task.id)
}

/* Task detail modal -------------------------------------------------------- */

const settingsOpen = ref(false)
const settingsTaskId = ref<string | null>(null)

/** Opens the shared TASK SETTINGS modal from a roadmap task title. */
function openTaskDetails(task: TodoTask): void {
  settingsTaskId.value = task.id
  settingsOpen.value = true
}

function closeTaskDetails(): void {
  settingsOpen.value = false
  settingsTaskId.value = null
}

/** Copies every Task title, one per line, for release-note drafting. */
async function copyVersionTasks(): Promise<void> {
  if (!versionTasks.value.length) return
  const text = versionTasks.value.map((task) => task.title).join('\n')
  const copied = await copyTextToClipboard(text)
  notify(
    copied
      ? {
          level: 'success',
          title: 'VERSION TASKS COPIED',
          message: `${versionTasks.value.length} task titles copied to the clipboard.`,
          source: 'tasks'
        }
      : {
          level: 'error',
          title: 'COPY FAILED',
          message: 'The clipboard is unavailable.',
          source: 'tasks'
        }
  )
}

function startNewVersion(): void {
  if (!projectId.value || archived.value) return
  newVersionOpen.value = true
  newVersionTitle.value = ''
  newVersionDueDate.value = ''
  newVersionError.value = null
}

function cancelNewVersion(): void {
  newVersionOpen.value = false
  newVersionError.value = null
}

function createNewVersion(): void {
  if (!projectId.value || archived.value) return
  const title = newVersionTitle.value.trim()
  if (!title) {
    newVersionError.value = 'VERSION CODE IS REQUIRED.'
    return
  }
  const created = store.createVersion(projectId.value, title, newVersionDueDate.value || null)
  if (!created) {
    newVersionError.value = 'VERSION CODE IS ALREADY USED IN THIS PROJECT.'
    return
  }
  newVersionOpen.value = false
  newVersionError.value = null
  newVersionTitle.value = ''
  newVersionDueDate.value = ''
  selectVersion(created)
}

function addTaskToRoadmap(): void {
  if (!projectId.value || archived.value) return
  emit('addTask', projectId.value, selectedVersionId.value)
}

const PRIORITY_RANK: Record<TodoPriority, number> = { high: 0, normal: 1, low: 2 }

function compareRailTasks(a: TodoTask, b: TodoTask): number {
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1
    if (b.dueDate === null) return -1
    return a.dueDate.localeCompare(b.dueDate)
  }
  if (a.priority !== b.priority) return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
  return a.title.localeCompare(b.title)
}

function statusLabel(block: TodoVersionBlock): string {
  if (block.status === 'unknown') return 'UNKNOWN'
  if (block.status === 'done') return 'COMPLETE'
  return 'IN PROGRESS'
}

function versionTaskCount(version: TodoVersion): number {
  return store.versionTaskCount(version.id)
}

function onProjectSelect(value: string): void {
  projectId.value = value || null
  rememberVersionProject(projectId.value)
}

/** Roadmap dates span years, so blocks show the full ISO date. */
function formatVersionDate(value: string | null): string {
  return value ?? 'NO DATE'
}

/* Drag state --------------------------------------------------------------- */

const draggingTaskId = ref<string | null>(null)
const draggingVersionId = ref<string | null>(null)
const versionGrabOffset = ref(0)
const dropPreviewY = ref<number | null>(null)
const dropPreviewDate = ref<string | null>(null)
const blockDropTargetId = ref<string | null>(null)

function clearDragState(): void {
  draggingTaskId.value = null
  draggingVersionId.value = null
  versionGrabOffset.value = 0
  blockDropTargetId.value = null
  dropPreviewY.value = null
  dropPreviewDate.value = null
}

function contentY(event: DragEvent): number {
  const content = timelineContent.value
  if (!content) return 0
  return event.clientY - content.getBoundingClientRect().top
}

function dateAtY(y: number): string {
  const days = Math.round(y / timeline.value.pxPerDay)
  return addTodoVersionDays(timeline.value.startDate, days)
}

function clampDate(date: string): string {
  if (date < timeline.value.startDate) return timeline.value.startDate
  if (date > timeline.value.endDate) return timeline.value.endDate
  return date
}

function onTaskDragStart(task: TodoTask, event: DragEvent): void {
  if (archived.value) {
    event.preventDefault()
    return
  }
  draggingTaskId.value = task.id
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-ditto-task', task.id)
    event.dataTransfer.setData('text/plain', task.title)
  }
}

function onTaskDragEnd(): void {
  clearDragState()
}

function onVersionDragStart(
  version: TodoVersion,
  event: DragEvent,
  onTimeline: boolean
): void {
  if (archived.value) {
    event.preventDefault()
    return
  }
  draggingVersionId.value = version.id
  lastVersionDragAt = Date.now()
  versionGrabOffset.value = 0
  if (onTimeline) {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    versionGrabOffset.value = event.clientY - (rect.top + rect.height / 2)
  }
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-ditto-version', version.id)
    event.dataTransfer.setData('text/plain', version.title)
  }
}

function onVersionDragEnd(): void {
  clearDragState()
}

function onTimelineDragOver(event: DragEvent): void {
  if (!draggingVersionId.value || archived.value) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const center = contentY(event) - versionGrabOffset.value
  const date = clampDate(dateAtY(center))
  dropPreviewDate.value = date
  dropPreviewY.value = todoVersionDayDiff(timeline.value.startDate, date) * timeline.value.pxPerDay
}

function onTimelineDragLeave(event: DragEvent): void {
  const current = event.currentTarget as HTMLElement | null
  const related = event.relatedTarget as Node | null
  if (current && related && current.contains(related)) return
  dropPreviewY.value = null
  dropPreviewDate.value = null
}

function onTimelineDrop(event: DragEvent): void {
  if (!draggingVersionId.value) return
  event.preventDefault()
  const versionId = draggingVersionId.value
  const date = dropPreviewDate.value
  clearDragState()
  if (!versionId || !date || archived.value) return
  store.updateVersion(versionId, { dueDate: date })
}

function onBlockDragOver(version: TodoVersion, event: DragEvent): void {
  if (!draggingTaskId.value || archived.value) return
  event.preventDefault()
  event.stopPropagation()
  blockDropTargetId.value = version.id
}

function onBlockDragLeave(version: TodoVersion, event: DragEvent): void {
  const current = event.currentTarget as HTMLElement | null
  const related = event.relatedTarget as Node | null
  if (current && related && current.contains(related)) return
  if (blockDropTargetId.value === version.id) blockDropTargetId.value = null
}

function onBlockDrop(version: TodoVersion, event: DragEvent): void {
  if (!draggingTaskId.value) return
  event.preventDefault()
  event.stopPropagation()
  const taskId = draggingTaskId.value
  clearDragState()
  if (!taskId || archived.value) return
  store.updateNode(taskId, { versionId: version.id })
}

/* Scroll ------------------------------------------------------------------- */

function scrollToToday(): void {
  const scroller = timelineScroll.value
  if (!scroller) return
  const target = Math.max(0, timeline.value.todayY - scroller.clientHeight / 2)
  scroller.scrollTop = Math.min(target, Math.max(0, scroller.scrollHeight - scroller.clientHeight))
}

watch(
  workspaceId,
  () => {
    projectId.value = resolveInitialVersionProject()
    scale.value = resolveInitialVersionScale()
    drawMode.value = resolveInitialVersionDrawMode()
    selectedVersionId.value = null
    newVersionOpen.value = false
    versionError.value = null
    newVersionError.value = null
  },
  { immediate: true }
)

watch(scale, (value) => {
  rememberVersionScale(value)
})

watch(drawMode, (value) => {
  rememberVersionDrawMode(value)
})

watch(
  laidOutBlockList,
  () => {
    measureBlockHeights()
  },
  { flush: 'post' }
)

watch([projectId, scale], () => {
  void nextTick(scrollToToday)
})

watch(
  () => store.state.projects.map((item) => item.id).join('|'),
  () => {
    if (projectId.value && !store.projectById.value.has(projectId.value)) {
      const fallback =
        store.activeProject.value?.id ?? store.activeProjects.value[0]?.id ?? null
      projectId.value = fallback
      rememberVersionProject(fallback)
    }
  }
)

watch(projectId, () => {
  selectedVersionId.value = null
  newVersionOpen.value = false
  versionError.value = null
  newVersionError.value = null
})

watch(projectVersions, (list) => {
  if (selectedVersionId.value && !list.some((version) => version.id === selectedVersionId.value)) {
    selectedVersionId.value = null
  }
})

onMounted(() => {
  window.addEventListener('resize', measureBlockHeights)
  clock = setInterval(() => {
    today.value = localDateISO()
  }, 60_000)
  void nextTick(() => {
    scrollToToday()
    measureBlockHeights()
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', measureBlockHeights)
  if (clock) clearInterval(clock)
  clock = null
})
</script>

<template>
  <section class="todo-version" :class="`is-${props.variant}`">
    <header class="version-head">
      <div>
        <div class="version-kicker">
          <span>// ROADMAP / VERSION TIMELINE</span>
          <span>PROJECT-SCOPED · DAY-SNAPPED</span>
        </div>
        <h1>Version<em>版本路线图</em></h1>
        <p>
          版本是时间轴上的节点：把任务从左侧拖进版本块即完成版本规划，拖动版本块可沿数轴调整
          dueDate。数轴密度只改变描述尺度，不限制项目真实周期。
        </p>
      </div>
      <div class="version-summary">
        <div>
          <span>VERSIONS</span>
          <strong>{{ projectVersions.length }}</strong>
        </div>
        <div>
          <span>PLANNED</span>
          <strong>{{ plannedTasks }}</strong>
        </div>
        <div>
          <span>NEXT DUE</span>
          <strong>{{ nextDue ? formatVersionDate(nextDue) : '—' }}</strong>
        </div>
      </div>
    </header>

    <div class="version-body" @click="closeVersionDetail">
      <aside class="version-rail">
        <div class="version-rail__project">
          <span>PROJECT</span>
          <div class="version-rail__project-row">
            <div class="version-rail__select">
              <TodoSelect
                :model-value="projectId ?? ''"
                :options="projectOptions"
                :variant="variant"
                label="Roadmap project"
                @update:model-value="onProjectSelect"
              />
            </div>
            <button
              type="button"
              class="version-rail__edit"
              :disabled="!project"
              title="Open this project in EDIT"
              @click="openProjectInEdit"
            >
              EDIT
            </button>
          </div>
        </div>

        <div class="version-rail__head">
          <span>BACKLOG</span>
          <em>{{ railTasks.length }} UNASSIGNED</em>
        </div>

        <div class="version-rail__list">
          <article
            v-for="task in railTasks"
            :key="task.id"
            class="version-task"
            :class="`is-${task.priority}`"
            :draggable="!archived"
            @dragstart="onTaskDragStart(task, $event)"
            @dragend="onTaskDragEnd"
          >
            <strong>{{ task.title }}</strong>
            <span>
              {{ task.dueDate ? formatTodoDue(task.dueDate) : 'NO DATE' }} ·
              {{ task.priority.toUpperCase() }}
            </span>
          </article>
          <p v-if="!project" class="version-empty">NO PROJECT SELECTED</p>
          <p v-else-if="!railTasks.length" class="version-empty">
            NO UNASSIGNED OPEN TASKS
          </p>
        </div>

        <p v-if="archived" class="version-rail__archived">
          ARCHIVED PROJECT · VERSION PLANNING IS VIEW ONLY
        </p>
        <p v-else class="version-rail__hint">DRAG A TASK INTO A VERSION BLOCK</p>
      </aside>

      <div class="version-stage">
        <div class="version-stage__bar">
          <div class="version-scale" role="group" aria-label="Timeline scale">
            <button
              v-for="option in TODO_VERSION_SCALES"
              :key="option.value"
              type="button"
              :class="{ 'is-active': scale === option.value }"
              :aria-pressed="scale === option.value"
              @click="scale = option.value"
            >
              {{ option.label }}
            </button>
          </div>
          <div class="version-drawmode" role="group" aria-label="Version block details">
            <button
              type="button"
              :class="{ 'is-active': drawMode === 'normal' }"
              :aria-pressed="drawMode === 'normal'"
              @click="drawMode = 'normal'"
            >
              NORMAL
            </button>
            <button
              type="button"
              :class="{ 'is-active': drawMode === 'detail' }"
              :aria-pressed="drawMode === 'detail'"
              @click="drawMode = 'detail'"
            >
              DETAIL
            </button>
          </div>
          <div class="version-actions">
            <button
              type="button"
              class="version-action"
              :disabled="!project || archived"
              @click="startNewVersion"
            >
              NEW VERSION
            </button>
            <button
              type="button"
              class="version-action"
              :disabled="!project || archived"
              @click="addTaskToRoadmap"
            >
              NEW TASK
            </button>
          </div>
          <span class="version-stage__hint">
            SCALE = DESCRIPTION DENSITY · VERSIONS SNAP TO DAYS
          </span>
        </div>

        <form v-if="newVersionOpen" class="version-create" @submit.prevent="createNewVersion">
          <input
            v-model="newVersionTitle"
            type="text"
            maxlength="40"
            spellcheck="false"
            placeholder="Version code, e.g. 0.2.0"
            autocomplete="off"
            @input="newVersionError = null"
          />
          <input v-model="newVersionDueDate" type="date" aria-label="New version due date" />
          <button type="submit" class="version-create__submit">CREATE</button>
          <button type="button" class="version-create__cancel" @click="cancelNewVersion">
            CANCEL
          </button>
          <span v-if="newVersionError" class="version-create__error">{{ newVersionError }}</span>
        </form>

        <div v-if="undatedVersions.length" class="version-unscheduled">
          <span class="version-unscheduled__label">UNSCHEDULED</span>
          <div class="version-unscheduled__list">
            <article
              v-for="version in undatedVersions"
              :key="version.id"
              class="version-chip"
              :class="{ 'is-drop-target': blockDropTargetId === version.id }"
              :draggable="!archived"
              @click.stop="selectVersion(version)"
              @dragstart="onVersionDragStart(version, $event, false)"
              @dragend="onVersionDragEnd"
              @dragover="onBlockDragOver(version, $event)"
              @dragleave="onBlockDragLeave(version, $event)"
              @drop="onBlockDrop(version, $event)"
            >
              <strong>{{ version.title }}</strong>
              <em>{{ versionTaskCount(version) }} TASKS</em>
            </article>
          </div>
          <span class="version-unscheduled__hint">DRAG ONTO THE AXIS TO SET A DATE</span>
        </div>

        <div ref="timelineScroll" class="version-timeline__scroll">
          <div
            ref="timelineContent"
            class="version-timeline"
            :style="{ height: `${contentHeight}px` }"
            @click="closeVersionDetail"
            @dragover="onTimelineDragOver"
            @dragleave="onTimelineDragLeave"
            @drop="onTimelineDrop"
          >
            <div class="version-axis" />

            <div
              v-for="tick in timeline.ticks"
              :key="tick.date"
              class="version-tick"
              :class="{ 'is-major': tick.major }"
              :style="{ top: `${tick.y}px` }"
            >
              <span>{{ tick.label }}</span>
            </div>

            <div class="version-today" :style="{ top: `${timeline.todayY}px` }">
              <em>TODAY</em>
            </div>

            <svg
              v-if="laidOutBlockList.length"
              class="version-links"
              :viewBox="`0 0 100 ${contentHeight}`"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <line
                v-for="entry in laidOutBlockList"
                :key="entry.block.version.id"
                x1="50"
                :y1="entry.block.y"
                :x2="entry.block.side === 'left' ? 44.5 : 55.5"
                :y2="entry.linkY"
                vector-effect="non-scaling-stroke"
              />
            </svg>

            <template v-for="entry in laidOutBlockList" :key="entry.block.version.id">
              <i class="version-anchor" :style="{ top: `${entry.block.y}px` }" />
              <article
                class="version-block"
                :data-version-id="entry.block.version.id"
                :class="[
                  `is-${entry.block.side}`,
                  `is-${entry.block.status}`,
                  {
                    'is-drop-target': blockDropTargetId === entry.block.version.id,
                    'is-selected': selectedVersionId === entry.block.version.id,
                    'is-detailed': drawMode === 'detail'
                  }
                ]"
                :style="{ top: `${entry.top}px` }"
                :draggable="!archived"
                @click.stop="selectVersion(entry.block.version)"
                @dragstart="onVersionDragStart(entry.block.version, $event, true)"
                @dragend="onVersionDragEnd"
                @dragover="onBlockDragOver(entry.block.version, $event)"
                @dragleave="onBlockDragLeave(entry.block.version, $event)"
                @drop="onBlockDrop(entry.block.version, $event)"
              >
                <header>
                  <strong>{{ entry.block.version.title }}</strong>
                  <span class="version-block__status">{{ statusLabel(entry.block) }}</span>
                </header>
                <div class="version-block__meta">
                  <span>{{ formatVersionDate(entry.block.version.dueDate) }}</span>
                  <span>{{ entry.block.done }} / {{ entry.block.total }} DONE</span>
                </div>
                <p v-if="entry.block.version.description" class="version-block__desc">
                  {{ entry.block.version.description }}
                </p>
                <ul v-if="entry.tasks.length" class="version-block__tasks">
                  <li
                    v-for="task in entry.tasks"
                    :key="task.id"
                    :class="{ 'is-done': task.status === 'done' }"
                  >
                    <button
                      type="button"
                      @click.stop="selectVersion(entry.block.version)"
                    >
                      {{ task.title }}
                    </button>
                  </li>
                </ul>
                <p v-else class="version-block__empty">NO TASKS YET</p>
                <span v-if="entry.more > 0" class="version-block__more">
                  +{{ entry.more }} MORE
                </span>
                <em v-if="entry.block.completeDate" class="version-block__complete">
                  COMPLETED {{ formatVersionDate(entry.block.completeDate) }}
                </em>
              </article>
            </template>

            <div
              v-if="dropPreviewY !== null"
              class="version-drop"
              :style="{ top: `${dropPreviewY}px` }"
            >
              <span>{{ dropPreviewDate }}</span>
            </div>

            <p v-if="!project" class="version-timeline__empty">CREATE A PROJECT TO PLAN VERSIONS</p>
            <p v-else-if="!projectVersions.length" class="version-timeline__empty">
              NO VERSIONS YET · USE NEW VERSION ABOVE
            </p>
            <p v-else-if="!timeline.blocks.length" class="version-timeline__empty">
              NO DATED VERSIONS · DRAG AN UNSCHEDULED VERSION ONTO THE AXIS
            </p>
          </div>
        </div>

        <aside v-if="selectedVersion" class="version-detail" @click.stop>
          <header class="version-detail__head">
            <div>
              <span>VERSION DETAIL</span>
              <strong>{{ selectedVersion.title }}</strong>
            </div>
            <button type="button" class="version-detail__close" @click="closeVersionDetail">
              CLOSE
            </button>
          </header>
          <div class="version-detail__body">
            <label class="version-detail__field">
              <span>VERSION CODE</span>
              <input
                v-model="versionTitleDraft"
                type="text"
                maxlength="40"
                spellcheck="false"
                :disabled="archived"
                @keydown.enter.prevent="commitVersionTitle"
                @blur="commitVersionTitle"
              />
            </label>

            <div class="version-detail__meta">
              <span>{{ formatVersionDate(selectedVersion.dueDate) }}</span>
              <span>{{ selectedVersionStatus }}</span>
              <span>{{ versionTasks.length }} TASKS</span>
            </div>
            <em v-if="selectedCompleteDate" class="version-detail__complete">
              COMPLETED {{ formatVersionDate(selectedCompleteDate) }}
            </em>

            <label class="version-detail__field">
              <span>DESCRIPTION</span>
              <textarea
                v-model="versionDescriptionDraft"
                rows="4"
                maxlength="2000"
                spellcheck="false"
                :disabled="archived"
                placeholder="Release notes shown on the roadmap block."
                @blur="commitVersionDescription"
              />
            </label>

            <p v-if="versionError" class="version-detail__error">{{ versionError }}</p>

            <div class="version-detail__tasks-head">
              <span>TASKS</span>
              <div>
                <em>{{ versionTasks.length }}</em>
                <button
                  type="button"
                  class="version-detail__copy"
                  :disabled="!versionTasks.length"
                  @click="copyVersionTasks"
                >
                  COPY
                </button>
                <button
                  type="button"
                  class="version-detail__add"
                  :disabled="archived"
                  @click="addTaskToRoadmap"
                >
                  + TASK
                </button>
              </div>
            </div>
            <ul v-if="versionTasks.length" class="version-detail__tasks">
              <li
                v-for="task in versionTasks"
                :key="task.id"
                :class="{ 'is-done': task.status === 'done' }"
              >
                <span class="version-detail__task">
                  <i />
                  <button
                    type="button"
                    class="version-detail__task-link"
                    :title="`Open task details: ${task.title}`"
                    @click.stop="openTaskDetails(task)"
                  >
                    {{ task.title }}
                  </button>
                </span>
                <button
                  type="button"
                  class="version-detail__toggle"
                  :class="{ 'is-on': task.status === 'done' }"
                  role="switch"
                  :aria-checked="task.status === 'done'"
                  :aria-label="
                    task.status === 'done'
                      ? `Reopen ${task.title}`
                      : `Complete ${task.title}`
                  "
                  :title="task.status === 'done' ? 'Reopen task' : 'Complete task'"
                  :disabled="archived"
                  @click.stop="toggleVersionTask(task)"
                />
                <button
                  type="button"
                  class="version-detail__remove"
                  title="Remove task from version"
                  :disabled="archived"
                  @click="removeTaskFromVersion(task)"
                >
                  ✕
                </button>
              </li>
            </ul>
            <p v-else class="version-detail__empty">NO TASKS IN THIS VERSION</p>
          </div>
        </aside>
      </div>
    </div>

    <TodoTaskSettingsModal
      :open="settingsOpen"
      :variant="variant"
      :task-id="settingsTaskId"
      @close="closeTaskDetails"
    />
  </section>
</template>

<style scoped>
.todo-version {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}

.version-head {
  display: flex;
  flex: 0 0 auto;
  gap: 22px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 2px 0 12px;
  border-bottom: 1px solid var(--line);
}

.version-kicker {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.05em;
}

.version-kicker span:first-child {
  color: var(--accent);
}

.version-head h1 {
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

.version-head h1 em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 14px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.version-head p {
  max-width: 720px;
  margin: 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.7;
}

.version-summary {
  display: flex;
  flex: 0 0 auto;
  gap: 18px;
  align-items: flex-end;
  padding-bottom: 2px;
}

.version-summary div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: flex-end;
}

.version-summary span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.version-summary strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 400;
  line-height: 1;
}

.version-body {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  gap: 12px;
  min-width: 0;
  min-height: 0;
}

.version-rail {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.version-rail__project {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-soft);
}

.version-rail__project > span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.version-rail__project-row {
  display: flex;
  gap: 6px;
  align-items: center;
}

.version-rail__select {
  flex: 1;
  min-width: 0;
}

.version-rail__select :deep(.todo-select),
.version-rail__select :deep(.todo-select__button) {
  width: 100%;
}

.version-rail__edit {
  flex: 0 0 auto;
  min-height: 34px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.version-rail__edit:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.version-rail__edit:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

.version-rail__head {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  padding: 9px 12px;
  border-bottom: 1px solid var(--line-soft);
}

.version-rail__head span {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
}

.version-rail__head em {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  font-style: normal;
  letter-spacing: 0.04em;
}

.version-rail__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
  padding: 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.version-task {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 4px;
  padding: 9px 10px;
  border: 1px solid var(--line);
  border-left: 2px solid var(--line-strong);
  border-radius: 2px;
  background: color-mix(in srgb, var(--surface) 82%, var(--surface-hover));
  cursor: grab;
}

.version-task:active {
  cursor: grabbing;
}

.version-task:hover {
  border-color: var(--accent);
  background: var(--surface-hover);
}

.version-task.is-high {
  border-left-color: var(--danger);
}

.version-task strong {
  overflow-wrap: anywhere;
  color: var(--text-soft);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.35;
}

.version-task span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.version-empty {
  margin: 0;
  padding: 18px 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1.6;
  letter-spacing: 0.03em;
}

.version-rail__hint,
.version-rail__archived {
  flex: 0 0 auto;
  margin: 0;
  padding: 9px 12px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  line-height: 1.5;
  letter-spacing: 0.04em;
}

.version-rail__archived {
  color: var(--danger);
}

.version-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.version-stage__bar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-bottom: 1px solid var(--line-soft);
}

.version-scale {
  display: flex;
  gap: 2px;
}

.version-scale button {
  min-height: 28px;
  padding: 0 12px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.version-scale button.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--text);
}

.version-drawmode {
  display: flex;
  gap: 2px;
}

.version-drawmode button {
  min-height: 28px;
  padding: 0 11px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.version-drawmode button.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  color: var(--text);
}

.version-stage__hint {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.version-actions {
  display: flex;
  gap: 6px;
  margin-left: auto;
}

.version-action {
  min-height: 28px;
  padding: 0 11px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.version-action:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.version-action:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

.version-create {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 8px 10px;
  border-bottom: 1px solid var(--line-soft);
  background: color-mix(in srgb, var(--surface) 70%, var(--surface-hover));
}

.version-create input {
  height: 34px;
  padding: 0 9px;
  border: 1px solid var(--line);
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.03em;
}

.version-create input[type='text'] {
  width: 190px;
}

.version-create input[type='date'] {
  width: 144px;
  color-scheme: inherit;
  font-size: 10px;
}

.version-create input:focus {
  border-color: var(--accent);
}

.version-create__submit {
  min-height: 34px;
  padding: 0 13px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.version-create__submit:hover {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.version-create__cancel {
  min-height: 34px;
  padding: 0 11px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.version-create__error {
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.version-unscheduled {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 8px 10px;
  border-bottom: 1px solid var(--line-soft);
  background: color-mix(in srgb, var(--surface) 70%, var(--surface-hover));
}

.version-unscheduled__label {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.version-unscheduled__list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.version-chip {
  display: inline-flex;
  gap: 7px;
  align-items: baseline;
  padding: 5px 9px;
  border: 1px dashed var(--line-strong);
  border-radius: 2px;
  background: var(--surface);
  cursor: grab;
}

.version-chip:hover,
.version-chip.is-drop-target {
  border-color: var(--accent);
  border-style: solid;
}

.version-chip strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.03em;
}

.version-chip em {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.03em;
}

.version-unscheduled__hint {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.version-timeline__scroll {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
}

.version-timeline {
  position: relative;
  min-height: 100%;
}

.version-axis {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  background: var(--line-strong);
}

.version-tick {
  position: absolute;
  right: 0;
  left: 0;
  height: 0;
  border-top: 1px solid var(--line-soft);
}

.version-tick.is-major {
  border-top-color: var(--line);
}

.version-tick span {
  position: absolute;
  top: -7px;
  left: calc(50% + 12px);
  padding: 0 4px;
  background: var(--surface);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
  white-space: nowrap;
}

.version-tick.is-major span {
  color: var(--text-soft);
}

.version-today {
  position: absolute;
  right: 0;
  left: 0;
  height: 0;
  border-top: 1px dashed var(--accent);
  pointer-events: none;
}

.version-today em {
  position: absolute;
  top: -6px;
  left: calc(50% - 52px);
  padding: 0 4px;
  background: var(--surface);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  font-style: normal;
  letter-spacing: 0.08em;
}

.version-links {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.version-links line {
  stroke: var(--line-strong);
  stroke-width: 1;
}

.version-anchor {
  position: absolute;
  z-index: 3;
  left: 50%;
  width: 9px;
  height: 9px;
  border: 2px solid var(--surface);
  border-radius: 50%;
  background: var(--accent);
  transform: translate(-50%, -50%);
}

.version-block {
  position: absolute;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 42%;
  padding: 10px 11px;
  border: 1px solid var(--line);
  border-radius: 2px;
  background: var(--surface-raised);
  color: var(--text);
  cursor: grab;
}

.version-block:active {
  cursor: grabbing;
}

.version-block.is-left {
  left: 2.5%;
}

.version-block.is-right {
  left: 55.5%;
}

.version-block:hover,
.version-block.is-drop-target {
  border-color: var(--accent);
}

.version-block.is-drop-target {
  background: color-mix(in srgb, var(--accent) 8%, var(--surface-raised));
}

.version-block.is-active {
  border-left: 2px solid var(--accent);
}

.version-block.is-done {
  border-left: 2px solid var(--success);
}

.version-block.is-unknown {
  border-left: 2px solid var(--line-strong);
}

.version-block header {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
}

.version-block header strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 14px;
  font-weight: 400;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-block__status {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.version-block.is-active .version-block__status {
  color: var(--accent);
}

.version-block.is-done .version-block__status {
  color: var(--success);
}

.version-block__meta {
  display: flex;
  gap: 8px;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.version-block__desc {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.version-block__tasks {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.version-block__tasks button {
  width: 100%;
  overflow: hidden;
  padding: 0;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.45;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-block__tasks button:hover {
  color: var(--accent);
}

.version-block.is-detailed .version-block__tasks button {
  white-space: normal;
}

.version-block__tasks button::before {
  margin-right: 5px;
  color: var(--text-faint);
  content: '○';
}

.version-block__tasks li.is-done button {
  color: var(--text-faint);
  text-decoration: line-through;
}

.version-block__tasks li.is-done button::before {
  color: var(--success);
  content: '●';
}

.version-block__empty,
.version-block__more,
.version-block__complete {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.04em;
}

.version-block__complete {
  color: var(--success);
}

.version-drop {
  position: absolute;
  right: 4%;
  left: 4%;
  height: 0;
  border-top: 2px solid var(--accent);
  pointer-events: none;
}

.version-drop span {
  position: absolute;
  top: -9px;
  left: 50%;
  padding: 1px 6px;
  background: var(--accent);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  transform: translateX(-50%);
}

.version-timeline__empty {
  position: absolute;
  top: 42px;
  right: 0;
  left: 0;
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
  text-align: center;
}

.version-block.is-selected {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.version-detail {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  width: min(360px, 92%);
  border-left: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-popover);
}

.version-detail__head {
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line-soft);
}

.version-detail__head div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.version-detail__head span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.07em;
}

.version-detail__head strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 16px;
  font-weight: 400;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-detail__close {
  flex: 0 0 auto;
  min-height: 26px;
  padding: 0 8px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.version-detail__close:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.version-detail__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 12px 14px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.version-detail__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.version-detail__field > span {
  display: flex;
  gap: 7px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.version-detail__field input,
.version-detail__field textarea {
  width: 100%;
  border: 1px solid var(--line);
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 13px;
}

.version-detail__field input {
  height: 36px;
  padding: 0 9px;
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.03em;
}

.version-detail__field textarea {
  min-height: 86px;
  padding: 8px 9px;
  font-size: 12px;
  line-height: 1.55;
  resize: vertical;
}

.version-detail__field input:focus,
.version-detail__field textarea:focus {
  border-color: var(--accent);
}

.version-detail__field input:disabled,
.version-detail__field textarea:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.version-detail__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.version-detail__complete {
  color: var(--success);
  font-family: var(--font-mono);
  font-size: 8px;
  font-style: normal;
  letter-spacing: 0.03em;
}

.version-detail__error {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.version-detail__tasks-head {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
}

.version-detail__tasks-head em {
  color: var(--text-faint);
  font-style: normal;
}

.version-detail__tasks-head > div {
  display: flex;
  gap: 8px;
  align-items: center;
}

.version-detail__copy {
  min-height: 24px;
  padding: 0 8px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.version-detail__copy:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.version-detail__copy:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

.version-detail__add {
  min-height: 24px;
  padding: 0 8px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.version-detail__add:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.version-detail__add:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

.version-detail__tasks {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.version-detail__tasks li {
  display: flex;
  gap: 6px;
  align-items: center;
  border-bottom: 1px solid var(--line-soft);
}

.version-detail__task {
  display: flex;
  flex: 1;
  gap: 7px;
  align-items: baseline;
  min-width: 0;
  padding: 6px 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.4;
  text-align: left;
}

.version-detail__task:hover .version-detail__task-link {
  color: var(--accent);
}

.version-detail__task i {
  flex: none;
  width: 5px;
  height: 5px;
  border: 1px solid var(--text-faint);
  border-radius: 50%;
}

/* The title is the entry point to the shared TASK SETTINGS modal. */
.version-detail__task-link {
  flex: 1;
  min-width: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.version-detail__task-link:focus-visible {
  outline: 1px solid var(--accent-focus);
  outline-offset: 2px;
}

.version-detail__tasks li.is-done .version-detail__task {
  color: var(--text-faint);
}

.version-detail__tasks li.is-done .version-detail__task-link {
  text-decoration: line-through;
}

.version-detail__tasks li.is-done .version-detail__task i {
  border-color: var(--success);
  background: var(--success);
}

.version-detail__remove {
  flex: none;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-size: 10px;
}

.version-detail__remove:hover {
  border-color: var(--danger);
  color: var(--danger);
}

.version-detail__remove:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

/* Compact completion switch: finishing planned work stays inside VERSION. */
.version-detail__toggle {
  position: relative;
  flex: none;
  width: 28px;
  height: 16px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface-sunken);
  transition:
    background-color 140ms var(--ease-out),
    border-color 140ms var(--ease-out);
}

.version-detail__toggle::after {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--text-faint);
  content: '';
  transition:
    background-color 140ms var(--ease-out),
    transform 140ms var(--ease-out);
}

.version-detail__toggle:hover:not(:disabled) {
  border-color: var(--line-strong);
}

.version-detail__toggle.is-on {
  border-color: var(--accent);
  background: var(--accent);
}

.version-detail__toggle.is-on::after {
  background: var(--accent-contrast, #fff);
  transform: translateX(12px);
}

.version-detail__toggle:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

.version-detail__toggle:focus-visible {
  outline: 2px solid var(--accent-focus);
  outline-offset: 2px;
}

.version-detail__empty {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.todo-version.is-scifi .version-rail,
.todo-version.is-scifi .version-stage,
.todo-version.is-scifi .version-block,
.todo-version.is-scifi .version-chip,
.todo-version.is-scifi .version-task {
  border-radius: 0;
}

.todo-version.is-scifi .version-head h1 {
  color: transparent;
  font-family: var(--font-display);
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-version.is-scifi .version-head h1 em {
  color: var(--text-muted);
  -webkit-text-stroke: 0;
}

@media (max-width: 1180px) {
  .version-summary {
    display: none;
  }

  .version-stage__hint {
    display: none;
  }

  .version-detail {
    width: min(340px, 96%);
  }

  .version-body {
    grid-template-columns: minmax(190px, 230px) minmax(0, 1fr);
  }
}

@media (max-width: 900px) {
  .version-body {
    grid-template-columns: 1fr;
    grid-template-rows: minmax(160px, 32%) minmax(0, 1fr);
  }

  .version-detail {
    width: 100%;
  }
}
</style>
