<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  buildTodoGroupOptions,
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
import {
  todoVersionTasks,
  todoVersionTaskSections,
  type TodoVersionTaskSection
} from '@renderer/features/todo/version'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { notify } from '@renderer/stores/notices'
import { copyTextToClipboard } from '@renderer/tools/ditto-links/clipboard'
import { Check, ChevronLeft, ChevronRight, GripVertical, Sparkles } from '@lucide/vue'
import TodoSelect from './TodoSelect.vue'
import TodoTaskSettingsModal from './TodoTaskSettingsModal.vue'
import TodoVersionChangelogModal from './TodoVersionChangelogModal.vue'
import type { TodoVersionChangelogTask } from '@renderer/features/todo/version-changelog'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  addTask: [projectId: string, versionId: string | null, groupId?: string | null]
}>()

const store = useTodoStore()
const workspaceStore = useWorkspaceStore()
const workspaceId = computed(() => workspaceStore.current.value?.id ?? '')
const { setMode } = useTodoBrowseMode()

const today = ref(localDateISO())
let clock: ReturnType<typeof setInterval> | null = null
let lastVersionDragAt = 0

const scale = ref<TodoVersionScale>('month')
type TodoVersionDrawMode = 'normal' | 'detail' | 'brief'
const VERSION_DRAW_MODES: readonly { value: TodoVersionDrawMode; label: string }[] = [
  { value: 'normal', label: 'NORMAL' },
  { value: 'detail', label: 'DETAIL' },
  { value: 'brief', label: 'BRIEF' }
]
const drawMode = ref<TodoVersionDrawMode>('normal')
const projectId = ref<string | null>(null)

type TodoVersionDetailMode = 'floating' | 'pinned'
/** The detail drawer floats over the timeline or is docked as a third column. */
const detailMode = ref<TodoVersionDetailMode>('floating')
/** Docked mode only: collapses the detail column to a narrow strip. */
const detailCollapsed = ref(false)
const railCollapsed = ref(false)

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
const VERSION_SCALE_KEY = 'ditto:tasks:version-scale:'
const VERSION_DRAWMODE_KEY = 'ditto:tasks:version-drawmode:'
const VERSION_RAIL_KEY = 'ditto:tasks:version-rail:'
const VERSION_DETAIL_MODE_KEY = 'ditto:tasks:version-detail-mode:'
const VERSION_DETAIL_COLLAPSED_KEY = 'ditto:tasks:version-detail-collapsed:'

/** View preferences are machine-local and per Workspace; a failed read just falls back. */
function readVersionPref(key: string): string | null {
  const workspace = workspaceId.value
  if (!workspace) return null
  try {
    return localStorage.getItem(`${key}${workspace}`)
  } catch {
    return null
  }
}

function writeVersionPref(key: string, value: string | null): void {
  const workspace = workspaceId.value
  if (!workspace) return
  try {
    if (value === null) localStorage.removeItem(`${key}${workspace}`)
    else localStorage.setItem(`${key}${workspace}`, value)
  } catch {
    // View preference only; ignoring a failed write is safe.
  }
}

function rememberVersionProject(id: string | null): void {
  writeVersionPref(VERSION_PROJECT_KEY, id && store.projectById.value.has(id) ? id : null)
}

function resolveInitialVersionProject(): string | null {
  const saved = readVersionPref(VERSION_PROJECT_KEY)
  if (saved && store.projectById.value.has(saved)) return saved
  return store.activeProject.value?.id ?? store.activeProjects.value[0]?.id ?? null
}

function rememberVersionScale(value: TodoVersionScale): void {
  writeVersionPref(VERSION_SCALE_KEY, value)
}

function resolveInitialVersionScale(): TodoVersionScale {
  const saved = readVersionPref(VERSION_SCALE_KEY)
  return TODO_VERSION_SCALES.some((option) => option.value === saved)
    ? (saved as TodoVersionScale)
    : 'month'
}

function rememberVersionDrawMode(value: TodoVersionDrawMode): void {
  writeVersionPref(VERSION_DRAWMODE_KEY, value)
}

function resolveInitialVersionDrawMode(): TodoVersionDrawMode {
  const saved = readVersionPref(VERSION_DRAWMODE_KEY)
  return VERSION_DRAW_MODES.some((option) => option.value === saved)
    ? (saved as TodoVersionDrawMode)
    : 'normal'
}

function resolveInitialRailCollapsed(): boolean {
  return readVersionPref(VERSION_RAIL_KEY) === 'collapsed'
}

function resolveInitialDetailMode(): TodoVersionDetailMode {
  return readVersionPref(VERSION_DETAIL_MODE_KEY) === 'pinned' ? 'pinned' : 'floating'
}

function resolveInitialDetailCollapsed(): boolean {
  return readVersionPref(VERSION_DETAIL_COLLAPSED_KEY) === 'collapsed'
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
const BLOCK_GROUP_ROW = 24
const measuredHeights = ref<Record<string, number>>({})
/** Header-centre offset inside a block; the connector ends on the title bar. */
const measuredHeaderCenters = ref<Record<string, number>>({})

/**
 * Splits the Tasks a block actually shows by their TaskGroup. Empty groups are
 * dropped: a roadmap block only lists groups that carry visible work. BRIEF shows
 * no Tasks at all, so it produces no sections.
 */
function blockSections(block: TodoVersionBlock): TodoVersionTaskSection[] {
  if (drawMode.value === 'brief') return []
  const shown =
    drawMode.value === 'detail' ? block.tasks : block.tasks.slice(0, BLOCK_TASK_PREVIEW)
  return todoVersionTaskSections(shown, store.state.items, block.version.projectId).filter(
    (section) => section.tasks.length > 0
  )
}

/**
 * Estimated layout: blocks of one side never overlap. A block pushed down keeps
 * its axis anchor, and the connector becomes a diagonal line to that date.
 */
const laidOutBlocks = computed(() => {
  const bySide: Record<'left' | 'right', TodoVersionBlock[]> = { left: [], right: [] }
  for (const block of timeline.value.blocks) bySide[block.side].push(block)

  const layouts = new Map<
    string,
    {
      top: number
      height: number
      linkY: number
      sections: TodoVersionTaskSection[]
      more: number
    }
  >()
  for (const side of ['left', 'right'] as const) {
    let cursor = 0
    for (const block of bySide[side].slice().sort((a, b) => a.y - b.y)) {
      const brief = drawMode.value === 'brief'
      const sections = blockSections(block)
      const shown = sections.reduce((count, section) => count + section.tasks.length, 0)
      const more = brief ? 0 : block.total - shown
      const headings = sections.filter((section) => section.title !== '').length
      const descriptionLines = block.version.description
        ? Math.min(3, Math.max(1, Math.ceil(block.version.description.length / 42)))
        : 0
      let estimated = brief ? 48 : 68
      if (descriptionLines) estimated += descriptionLines * 16 + 5
      if (!brief) {
        if (shown) estimated += shown * 18 + 5
        else estimated += 12
        if (headings) estimated += headings * BLOCK_GROUP_ROW
        if (block.completeDate) estimated += 14
        if (more > 0) estimated += 10
      }
      const height = Math.max(estimated, measuredHeights.value[block.version.id] ?? 0)
      const top = Math.max(block.y - height / 2, cursor)
      // The connector always ends on the middle of the title bar, never on the
      // middle of the whole block: a block grows downward as its content
      // changes, so a block-centre anchor would drift away from the header.
      const headerCenter = measuredHeaderCenters.value[block.version.id] ?? 18
      const linkY = top + headerCenter
      layouts.set(block.version.id, { top, height, linkY, sections, more })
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
  const nextHeaderCenters = { ...measuredHeaderCenters.value }
  for (const element of content.querySelectorAll<HTMLElement>('.version-block[data-version-id]')) {
    const id = element.dataset.versionId
    if (!id) continue
    const height = element.offsetHeight
    if (height > 0 && Math.abs((next[id] ?? 0) - height) > 0.5) {
      next[id] = height
      changed = true
    }
    const blockRect = element.getBoundingClientRect()
    const headerRect = element
      .querySelector<HTMLElement>('header')
      ?.getBoundingClientRect()
    const headerCenter = headerRect
      ? headerRect.top + headerRect.height / 2 - blockRect.top
      : 18
    if (Math.abs((nextHeaderCenters[id] ?? 0) - headerCenter) > 0.5) {
      nextHeaderCenters[id] = headerCenter
      changed = true
    }
  }
  if (changed) {
    measuredHeights.value = next
    measuredHeaderCenters.value = nextHeaderCenters
  }
}

const laidOutBlockList = computed(() =>
  timeline.value.blocks.map((block) => {
    const layout = laidOutBlocks.value.get(block.version.id)
    return {
      block,
      top: layout?.top ?? block.y,
      linkY: layout?.linkY ?? block.y,
      sections: layout?.sections ?? [],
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
/** A docked detail column stays on screen; the floating drawer only shows a selection. */
const detailVisible = computed(
  () => detailMode.value === 'pinned' || Boolean(selectedVersion.value)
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

/**
 * The drawer groups the version's Tasks by their owning TaskGroup, the same split
 * the roadmap block shows. A Project without groups yields one unnamed section,
 * so the flat list stays unchanged there.
 */
const versionTaskSections = computed(() => {
  const version = selectedVersion.value
  if (!version) return []
  return todoVersionTaskSections(versionTasks.value, store.state.items, version.projectId)
})
/** Only groups that actually hold a Task of this version are rendered. */
const drawerSections = computed(() =>
  versionTaskSections.value.filter((section) => section.tasks.length > 0)
)
const versionHasGroups = computed(() =>
  versionTaskSections.value.some((section) => section.groupId !== null)
)

const versionTitleDraft = ref('')
const versionDescriptionDraft = ref('')
const versionError = ref<string | null>(null)
const versionDeleteArmed = ref(false)

interface VersionChangelogTarget {
  versionId: string
  versionTitle: string
  projectTitle: string
  existingDescription: string
  tagOrder: string[]
  tasks: TodoVersionChangelogTask[]
}

const changelogOpen = ref(false)
const changelogTarget = ref<VersionChangelogTarget | null>(null)

const newVersionOpen = ref(false)
const newVersionTitle = ref('')
const newVersionDueDate = ref('')
const newVersionError = ref<string | null>(null)

function syncVersionDrafts(): void {
  versionTitleDraft.value = selectedVersion.value?.title ?? ''
  versionDescriptionDraft.value = selectedVersion.value?.description ?? ''
  versionError.value = null
  versionDeleteArmed.value = false
}

function selectVersion(version: TodoVersion): void {
  if (Date.now() - lastVersionDragAt < 250) return
  selectedVersionId.value = version.id
  // A collapsed docked panel opens on demand when the user picks a version.
  if (detailMode.value === 'pinned' && detailCollapsed.value) detailCollapsed.value = false
  syncVersionDrafts()
}

/** A docked panel is persistent; only the floating drawer dismisses on an outside click. */
function onVersionBodyClick(): void {
  if (detailMode.value === 'floating') closeVersionDetail()
}

function toggleDetailMode(): void {
  detailMode.value = detailMode.value === 'pinned' ? 'floating' : 'pinned'
  // Entering docked mode shows the panel rather than a remembered collapsed strip.
  if (detailMode.value === 'pinned') detailCollapsed.value = false
}

function closeVersionDetail(): void {
  selectedVersionId.value = null
  versionError.value = null
  versionDeleteArmed.value = false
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

function openVersionChangelog(): void {
  const version = selectedVersion.value
  if (!version || archived.value || versionTasks.value.length === 0) return
  commitVersionDescription()
  versionDeleteArmed.value = false

  const project = store.projectById.value.get(version.projectId)
  const tagTitles = new Map<string, string>()
  for (const template of store.tagTemplates.value) {
    for (const item of template.items) tagTitles.set(item.id, item.title)
  }
  const projectTemplate = project?.tagTemplateId
    ? store.tagTemplateById.value.get(project.tagTemplateId)
    : undefined
  const groupPaths = new Map(
    buildTodoGroupOptions(store.state.items, version.projectId).map((option) => [
      option.id,
      option.path
    ])
  )

  changelogTarget.value = {
    versionId: version.id,
    versionTitle: version.title,
    projectTitle: project?.title ?? '',
    existingDescription: version.description,
    tagOrder: (projectTemplate?.items ?? []).map((item) => item.title),
    tasks: versionTasks.value.map((task) => ({
      title: task.title,
      notes: task.notes,
      group: task.parentId ? (groupPaths.get(task.parentId) ?? 'ROOT') : 'ROOT',
      tags: task.tagIds.map((id) => tagTitles.get(id) ?? id)
    }))
  }
  changelogOpen.value = true
}

function applyVersionChangelog(text: string): void {
  const target = changelogTarget.value
  if (!target) return
  const version = store.versionById.value.get(target.versionId)
  if (!version || store.projectById.value.get(version.projectId)?.archivedAt) return
  if (!store.updateVersion(target.versionId, { description: text })) return
  if (selectedVersionId.value === target.versionId) {
    versionDescriptionDraft.value = version.description
    versionError.value = null
  }
}

function removeTaskFromVersion(task: TodoTask): void {
  if (!selectedVersion.value) return
  store.clearTaskVersion(task.id)
}

/**
 * The VERSION drawer can delete its version without switching to EDIT. The
 * store clears every Task's versionId, so referenced Tasks stay in place and
 * only lose their version membership.
 */
function deleteSelectedVersion(): void {
  const version = selectedVersion.value
  if (!version || archived.value) return
  if (!versionDeleteArmed.value) {
    versionDeleteArmed.value = true
    return
  }
  if (!store.deleteVersion(version.id)) return
  versionDeleteArmed.value = false
  closeVersionDetail()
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

function toggleVersionAiPending(task: TodoTask): void {
  if (archived.value || task.status !== 'open') return
  store.toggleAiPending(task.id)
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

/** Creates a Task already inside the version and the given TaskGroup (`null` = ROOT). */
function addTaskToGroup(groupId: string | null): void {
  if (!projectId.value || !selectedVersionId.value || archived.value) return
  emit('addTask', projectId.value, selectedVersionId.value, groupId)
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
  const days = Math.round((y - timeline.value.topInset) / timeline.value.pxPerDay)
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
  dropPreviewY.value =
    timeline.value.topInset +
    todoVersionDayDiff(timeline.value.startDate, date) * timeline.value.pxPerDay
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

/* Task-group drag (detail drawer) ------------------------------------------ */

const groupDragTaskId = ref<string | null>(null)
const groupDropTargetKey = ref<string | null>(null)

function groupKey(groupId: string | null): string {
  return groupId ?? 'root'
}

function clearGroupDrag(): void {
  groupDragTaskId.value = null
  groupDropTargetKey.value = null
}

/**
 * Empty groups are hidden when the drawer opens. If the version has no ungrouped
 * Task, ROOT has no header either, so a trailing drop row keeps "remove from
 * group" reachable without showing an empty heading up front.
 */
const showRootDrop = computed(
  () =>
    groupDragTaskId.value !== null &&
    !versionTaskSections.value.some(
      (section) => section.groupId === null && section.tasks.length > 0
    )
)

/** Marks the section the dragged Task currently belongs to. */
function isSectionOrigin(section: TodoVersionTaskSection): boolean {
  if (!groupDragTaskId.value || !versionHasGroups.value) return false
  const task = store.nodeById.value.get(groupDragTaskId.value)
  return (task?.parentId ?? null) === section.groupId
}

/** The grip is a separate drag payload, so it never assigns the Task to a version. */
function onGroupDragStart(task: TodoTask, event: DragEvent): void {
  if (archived.value || !versionHasGroups.value) {
    event.preventDefault()
    return
  }
  groupDragTaskId.value = task.id
  groupDropTargetKey.value = null
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-ditto-task-group', task.id)
    event.dataTransfer.setData('text/plain', task.title)
  }
}

function onGroupDragEnd(): void {
  clearGroupDrag()
}

function onGroupDragOver(groupId: string | null, event: DragEvent): void {
  if (!groupDragTaskId.value || archived.value) return
  event.preventDefault()
  event.stopPropagation()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  groupDropTargetKey.value = groupKey(groupId)
}

function onGroupDragLeave(groupId: string | null, event: DragEvent): void {
  const current = event.currentTarget as HTMLElement | null
  const related = event.relatedTarget as Node | null
  if (current && related && current.contains(related)) return
  if (groupDropTargetKey.value === groupKey(groupId)) groupDropTargetKey.value = null
}

/**
 * Moves the dragged Task into `groupId` (`null` = ROOT). The store keeps the tree
 * order, dependency sanitize, save and undo behaviour.
 */
function onGroupDrop(groupId: string | null, event: DragEvent): void {
  if (!groupDragTaskId.value) return
  event.preventDefault()
  event.stopPropagation()
  const taskId = groupDragTaskId.value
  clearGroupDrag()
  if (!taskId || archived.value) return
  const task = store.nodeById.value.get(taskId)
  if (!task || task.parentId === groupId) return
  store.moveNode(taskId, groupId)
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
    railCollapsed.value = resolveInitialRailCollapsed()
    detailMode.value = resolveInitialDetailMode()
    detailCollapsed.value = resolveInitialDetailCollapsed()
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

watch(railCollapsed, (collapsed) => {
  writeVersionPref(VERSION_RAIL_KEY, collapsed ? 'collapsed' : 'open')
})

watch(detailMode, (mode) => {
  writeVersionPref(VERSION_DETAIL_MODE_KEY, mode)
})

watch(detailCollapsed, (collapsed) => {
  writeVersionPref(VERSION_DETAIL_COLLAPSED_KEY, collapsed ? 'collapsed' : 'open')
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

    <div class="version-body" @click="onVersionBodyClick">
      <aside class="version-rail" :class="{ 'is-collapsed': railCollapsed }">
        <button
          v-if="railCollapsed"
          type="button"
          class="version-rail__strip"
          title="Expand the project / backlog rail"
          aria-label="Expand the project and backlog rail"
          @click.stop="railCollapsed = false"
        >
          <ChevronRight :size="14" :stroke-width="1.6" />
          <span>PROJECT / BACKLOG</span>
        </button>
        <div v-show="!railCollapsed" class="version-rail__project">
          <div class="version-rail__label">
            <span>PROJECT</span>
            <button
              type="button"
              class="version-rail__collapse"
              title="Collapse the project / backlog rail"
              aria-label="Collapse the project and backlog rail"
              @click.stop="railCollapsed = true"
            >
              <ChevronLeft :size="14" :stroke-width="1.6" />
            </button>
          </div>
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

        <div v-show="!railCollapsed" class="version-rail__head">
          <span>BACKLOG</span>
          <em>{{ railTasks.length }} UNASSIGNED</em>
        </div>

        <div v-show="!railCollapsed" class="version-rail__list">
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

        <template v-if="!railCollapsed">
          <p v-if="archived" class="version-rail__archived">
            ARCHIVED PROJECT · VERSION PLANNING IS VIEW ONLY
          </p>
          <p v-else class="version-rail__hint">DRAG A TASK INTO A VERSION BLOCK</p>
        </template>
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
              v-for="option in VERSION_DRAW_MODES"
              :key="option.value"
              type="button"
              :class="{ 'is-active': drawMode === option.value }"
              :aria-pressed="drawMode === option.value"
              @click="drawMode = option.value"
            >
              {{ option.label }}
            </button>
          </div>
          <button
            type="button"
            class="version-detailmode"
            :class="{ 'is-active': detailMode === 'pinned' }"
            :aria-pressed="detailMode === 'pinned'"
            :title="
              detailMode === 'pinned'
                ? 'Detail panel is docked next to the timeline — click to float it again'
                : 'Detail panel floats over the timeline — click to dock it'
            "
            @click="toggleDetailMode"
          >
            {{ detailMode === 'pinned' ? 'DETAIL DOCKED' : 'DETAIL FLOATING' }}
          </button>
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
            @click="onVersionBodyClick"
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
                  <span class="version-block__title">
                    <span
                      v-if="entry.block.status === 'done'"
                      class="version-block__done"
                      aria-label="Completed"
                    >
                      <Check :size="11" :stroke-width="2.6" aria-hidden="true" />
                    </span>
                    <strong>{{ entry.block.version.title }}</strong>
                  </span>
                  <span
                    v-if="drawMode !== 'brief'"
                    class="version-block__status"
                  >{{ statusLabel(entry.block) }}</span>
                </header>
                <div v-if="drawMode !== 'brief'" class="version-block__meta">
                  <span>{{ formatVersionDate(entry.block.version.dueDate) }}</span>
                  <span>{{ entry.block.done }} / {{ entry.block.total }} DONE</span>
                </div>
                <p v-if="entry.block.version.description" class="version-block__desc">
                  {{ entry.block.version.description }}
                </p>
                <template v-if="drawMode !== 'brief'">
                  <ul v-if="entry.sections.length" class="version-block__tasks">
                    <template
                      v-for="section in entry.sections"
                      :key="section.groupId ?? 'root'"
                    >
                      <li v-if="section.title" class="version-block__group" :title="section.path">
                        {{ section.path }}
                      </li>
                      <li
                        v-for="task in section.tasks"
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
                    </template>
                  </ul>
                  <p v-else class="version-block__empty">NO TASKS YET</p>
                  <span v-if="entry.more > 0" class="version-block__more">
                    +{{ entry.more }} MORE
                  </span>
                  <em v-if="entry.block.completeDate" class="version-block__complete">
                    COMPLETED {{ formatVersionDate(entry.block.completeDate) }}
                  </em>
                </template>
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
      </div>

      <aside
        v-if="detailVisible"
        class="version-detail"
        :class="{
          'is-floating': detailMode === 'floating',
          'is-pinned': detailMode === 'pinned',
          'is-collapsed': detailMode === 'pinned' && detailCollapsed
        }"
        @click.stop
      >
        <button
          v-if="detailMode === 'pinned' && detailCollapsed"
          type="button"
          class="version-detail__strip"
          title="Expand the version detail panel"
          aria-label="Expand the version detail panel"
          @click="detailCollapsed = false"
        >
          <ChevronLeft :size="14" :stroke-width="1.6" />
          <span>VERSION DETAIL</span>
        </button>
        <header class="version-detail__head">
          <div>
            <span>VERSION DETAIL</span>
            <span class="version-detail__title">
              <span
                v-if="selectedCompleteDate"
                class="version-block__done"
                aria-label="Completed"
              >
                <Check :size="12" :stroke-width="2.6" aria-hidden="true" />
              </span>
              <strong>{{ selectedVersion ? selectedVersion.title : 'NO VERSION' }}</strong>
            </span>
          </div>
          <button
            v-if="detailMode === 'floating'"
            type="button"
            class="version-detail__close"
            @click="closeVersionDetail"
          >
            CLOSE
          </button>
          <button
            v-else
            type="button"
            class="version-detail__close"
            title="Collapse the detail panel"
            @click="detailCollapsed = true"
          >
            COLLAPSE
          </button>
        </header>
        <div v-if="selectedVersion" class="version-detail__body">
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
          <div v-if="versionTasks.length" class="version-detail__groups">
            <section
              v-for="section in drawerSections"
              :key="section.groupId ?? 'root'"
              class="version-detail__group-section"
              :class="{
                'is-drop-target': groupDropTargetKey === (section.groupId ?? 'root'),
                'is-origin': isSectionOrigin(section)
              }"
              @dragover="onGroupDragOver(section.groupId, $event)"
              @dragleave="onGroupDragLeave(section.groupId, $event)"
              @drop="onGroupDrop(section.groupId, $event)"
            >
              <div v-if="section.title" class="version-detail__group" :title="section.path">
                <span class="version-detail__group-title">{{ section.path }}</span>
                <span class="version-detail__group-side">
                  <em>{{ section.tasks.length }}</em>
                  <button
                    type="button"
                    class="version-detail__group-add"
                    :disabled="archived"
                    :title="`New task in ${section.path}`"
                    :aria-label="`New task in ${section.path}`"
                    @click.stop="addTaskToGroup(section.groupId)"
                  >
                    +
                  </button>
                </span>
              </div>
              <ul class="version-detail__tasks">
                <li
                  v-for="task in section.tasks"
                  :key="task.id"
                  :class="{ 'is-done': task.status === 'done' }"
                >
                  <span
                    v-if="versionHasGroups"
                    class="version-detail__grip"
                    draggable="true"
                    aria-hidden="true"
                    :title="`Drag ${task.title} into another task group`"
                    @dragstart="onGroupDragStart(task, $event)"
                    @dragend="onGroupDragEnd"
                  >
                    <GripVertical :size="12" :stroke-width="1.8" />
                  </span>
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
                    v-if="task.status === 'open'"
                    type="button"
                    class="version-detail__ai"
                    :class="{ 'is-active': task.aiPending }"
                    :aria-pressed="task.aiPending"
                    :aria-label="
                      task.aiPending
                        ? `Clear AI pending mark for ${task.title}`
                        : `Mark ${task.title} for AI completion`
                    "
                    :title="
                      task.aiPending
                        ? 'AI PENDING — click to clear'
                        : 'Mark for AI completion'
                    "
                    :disabled="archived"
                    @click.stop="toggleVersionAiPending(task)"
                  >
                    <Sparkles :size="11" :stroke-width="1.7" />
                    <span>AI</span>
                  </button>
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
            </section>
          </div>
          <p v-else class="version-detail__empty">NO TASKS IN THIS VERSION</p>
          <div class="version-detail__danger">
            <button
              type="button"
              class="version-detail__delete"
              :class="{ 'is-armed': versionDeleteArmed }"
              :disabled="archived"
              @click="deleteSelectedVersion"
            >
              {{ versionDeleteArmed ? 'CONFIRM DELETE' : 'DELETE VERSION' }}
            </button>
            <small v-if="versionDeleteArmed">
              {{
                versionTasks.length
                  ? `${versionTasks.length} task(s) keep their content and lose this version.`
                  : 'No tasks reference this version.'
              }}
            </small>
          </div>
          <div
            v-if="showRootDrop"
            class="version-detail__root-drop"
            :class="{ 'is-drop-target': groupDropTargetKey === 'root' }"
            @dragover="onGroupDragOver(null, $event)"
            @dragleave="onGroupDragLeave(null, $event)"
            @drop="onGroupDrop(null, $event)"
          >
            MOVE TO ROOT
          </div>
          <div class="version-detail__changelog">
            <button
              type="button"
              class="version-detail__generate"
              :disabled="archived || versionTasks.length === 0"
              :title="
                archived
                  ? 'Archived projects are read-only'
                  : versionTasks.length === 0
                    ? 'Add tasks to this version first'
                    : 'Generate release notes from this version’s tasks with AI'
              "
              @click="openVersionChangelog"
            >
              <Sparkles :size="11" :stroke-width="1.7" />
              GENERATE CHANGELOG
            </button>
            <small v-if="archived">ARCHIVED PROJECT IS READ-ONLY.</small>
            <small v-else-if="versionTasks.length === 0">ADD TASKS TO GENERATE A CHANGELOG.</small>
            <small v-else>AI MERGES THIS VERSION'S TASKS INTO RELEASE NOTES.</small>
          </div>
        </div>
        <p v-else class="version-detail__empty-panel">
          SELECT A VERSION BLOCK TO EDIT ITS CODE, NOTES AND TASKS
        </p>
      </aside>
    </div>

    <TodoTaskSettingsModal
      :open="settingsOpen"
      :variant="variant"
      :task-id="settingsTaskId"
      @close="closeTaskDetails"
    />
    <TodoVersionChangelogModal
      v-if="changelogTarget"
      :open="changelogOpen"
      :version-title="changelogTarget.versionTitle"
      :project-title="changelogTarget.projectTitle"
      :existing-description="changelogTarget.existingDescription"
      :tag-order="changelogTarget.tagOrder"
      :tasks="changelogTarget.tasks"
      :variant="variant"
      @close="changelogOpen = false"
      @apply="applyVersionChangelog"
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
  position: relative;
  display: flex;
  flex: 1;
  gap: 12px;
  min-width: 0;
  min-height: 0;
}

.version-rail {
  display: flex;
  flex: 0 0 260px;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.version-rail.is-collapsed {
  flex-basis: 36px;
}

.version-rail__strip {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 12px 0;
  border: 0;
  background: transparent;
  color: var(--text-muted);
}

.version-rail__strip span {
  color: inherit;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.14em;
  writing-mode: vertical-rl;
}

.version-rail__strip:hover {
  color: var(--accent);
}

.version-rail__project {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-soft);
}

.version-rail__label {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: space-between;
}

.version-rail__label > span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.version-rail__collapse {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: transparent;
  color: var(--text-faint);
}

.version-rail__collapse:hover {
  background: color-mix(in srgb, var(--text) 9%, transparent);
  color: var(--accent);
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
  flex: 1 1 auto;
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
  flex-wrap: wrap;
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

/* Single toggle: off = floating drawer, on = docked detail column. */
.version-detailmode {
  min-height: 28px;
  padding: 0 11px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
  white-space: nowrap;
}

.version-detailmode:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.version-detailmode.is-active {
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
  align-items: center;
  justify-content: space-between;
  margin: -10px -11px 0;
  padding: 7px 11px;
  border-bottom: 1px solid var(--line);
  border-radius: 2px 2px 0 0;
  background: color-mix(in srgb, var(--text) 5%, transparent);
}

.version-block__title {
  display: flex;
  flex: 1 1 auto;
  gap: 6px;
  align-items: center;
  min-width: 0;
}

.version-block__done {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--success);
  color: var(--surface);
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
  white-space: pre-line;
}

.version-block__tasks {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Group heading inside a block: the same TaskGroup split as the detail drawer.
   Deliberately larger than the Task rows so a section reads as a heading. */
.version-block__group {
  margin-top: 4px;
  padding: 3px 5px;
  overflow: hidden;
  border-radius: 2px;
  background: color-mix(in srgb, var(--text) 6%, transparent);
  color: var(--text-soft);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-block__tasks > .version-block__group:first-child {
  margin-top: 0;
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
  z-index: 20;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-left: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-popover);
}

/* Render mode 1: floats over the timeline and dismisses on an outside click. */
.version-detail.is-floating {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(360px, 92%);
}

/* Render mode 2: docked third column, same card material as the project rail. */
.version-detail.is-pinned {
  flex: 0 0 340px;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  box-shadow: none;
}

.version-detail.is-pinned.is-collapsed {
  flex-basis: 36px;
}

.version-detail__strip {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 12px 0;
  border: 0;
  background: transparent;
  color: var(--text-muted);
}

.version-detail__strip span {
  color: inherit;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.14em;
  writing-mode: vertical-rl;
}

.version-detail__strip:hover {
  color: var(--accent);
}

.version-detail.is-collapsed .version-detail__head,
.version-detail.is-collapsed .version-detail__body,
.version-detail.is-collapsed .version-detail__empty-panel {
  display: none;
}

.version-detail__empty-panel {
  flex: 1;
  margin: 0;
  padding: 18px 14px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  line-height: 1.7;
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

.version-detail__head .version-detail__title {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
}

.version-detail__head .version-detail__title .version-block__done {
  color: var(--surface);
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

.version-detail__groups {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.version-detail__group-section {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.version-detail__group {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 9px;
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--text) 6%, transparent);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
}

.version-detail__group-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.version-detail__group em {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.04em;
}

.version-detail__group-side {
  display: flex;
  flex: 0 0 auto;
  gap: 7px;
  align-items: center;
}

/* Per-group NEW TASK: prefills VERSION + this TaskGroup in the shared modal. */
.version-detail__group-add {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: color-mix(in srgb, var(--text) 9%, transparent);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1;
}

.version-detail__group-add:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 16%, transparent);
  color: var(--accent);
}

.version-detail__group-add:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

/* Outline + tint instead of a border, so per-theme border materials survive. */
.version-detail__group-section.is-drop-target .version-detail__group {
  outline: 1px dashed var(--accent);
  outline-offset: -1px;
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
}

.version-detail__group-section.is-origin .version-detail__group {
  box-shadow: inset 2px 0 0 var(--accent);
}

/* Drag-only ROOT target: empty groups have no header while the drawer is idle. */
.version-detail__root-drop {
  position: sticky;
  bottom: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 9px 8px;
  border: 1px dashed var(--line-strong);
  border-radius: 2px;
  background: var(--surface);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.version-detail__root-drop.is-drop-target {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface));
  color: var(--accent);
}

.version-detail__grip {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 22px;
  color: var(--text-faint);
  cursor: grab;
}

.version-detail__grip:hover {
  color: var(--accent);
}

.version-detail__grip:active {
  cursor: grabbing;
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

.version-detail__ai {
  display: inline-flex;
  flex: none;
  gap: 4px;
  align-items: center;
  justify-content: center;
  min-width: 30px;
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
  transition:
    border-color 130ms var(--ease-out),
    background-color 130ms var(--ease-out),
    color 130ms var(--ease-out);
}

.version-detail__ai:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.version-detail__ai.is-active {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
}

.version-detail__ai:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

.version-detail__ai:focus-visible {
  outline: 1px solid var(--accent);
  outline-offset: 2px;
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

.version-detail__danger {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
}

.version-detail__danger small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
  line-height: 1.5;
}

.version-detail__changelog {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
}

.version-detail__changelog small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
  line-height: 1.5;
}

.version-detail__generate {
  display: inline-flex;
  gap: 6px;
  align-self: flex-start;
  align-items: center;
  min-height: 26px;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.version-detail__generate:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
}

.version-detail__generate:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

.version-detail__generate:focus-visible {
  outline: 2px solid var(--accent-focus);
  outline-offset: 2px;
}

.version-detail__delete {
  align-self: flex-start;
  min-height: 26px;
  padding: 0 10px;
  border: 1px solid var(--danger);
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.version-detail__delete:hover:not(:disabled),
.version-detail__delete.is-armed {
  background: color-mix(in srgb, var(--danger) 10%, transparent);
}

.version-detail__delete:disabled {
  cursor: not-allowed;
  opacity: 0.34;
}

.version-detail__delete:focus-visible {
  outline: 2px solid var(--accent-focus);
  outline-offset: 2px;
}

.todo-version.is-scifi .version-rail,
.todo-version.is-scifi .version-stage,
.todo-version.is-scifi .version-detail,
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

  .version-rail {
    flex-basis: 220px;
  }

  .version-detail.is-floating {
    width: min(340px, 96%);
  }

  .version-detail.is-pinned {
    flex-basis: 300px;
  }
}

@media (max-width: 900px) {
  .version-body {
    flex-direction: column;
  }

  .version-rail {
    flex: 0 0 auto;
    max-height: 32%;
  }

  .version-detail.is-floating {
    width: 100%;
  }

  .version-detail.is-pinned {
    flex: 0 0 auto;
    max-height: 46%;
  }
}
</style>
