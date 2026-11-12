<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  buildTodoGroupOptions,
  isTodoTask,
  type NewTodoInput,
  type TodoTask
} from '@renderer/features/todo/model'
import {
  FLOW_HANGAR_NODE_HEIGHT,
  FLOW_NODE_HEIGHT,
  FLOW_NODE_WIDTH,
  buildTodoFlowEdges,
  buildTodoFlowLayout,
  snapFlowPoint,
  todoFlowEdgePath,
  todoFlowWorldSize,
  type FlowEdge,
  type FlowLineStyle,
  type FlowPoint
} from '@renderer/features/todo/flow'
import { todoDependencyBlocker } from '@renderer/features/todo/dependencies'
import {
  flushTodoFlowViewport,
  getTodoFlowProjectId,
  getTodoFlowViewport,
  setTodoFlowProjectId,
  setTodoFlowViewport
} from '@renderer/features/todo/flow-session'
import { buildTodoFlowTimeline } from '@renderer/features/todo/flow-timeline'
import { useTodoStore } from '@renderer/features/todo/store'
import { useAppearance } from '@renderer/stores/appearance'
import { notify } from '@renderer/stores/notices'
import TodoDependencyModal from './TodoDependencyModal.vue'
import TodoFlowInspector from './TodoFlowInspector.vue'
import TodoFlowNode from './TodoFlowNode.vue'
import TodoFlowTimeline from './TodoFlowTimeline.vue'
import TodoSelect from './TodoSelect.vue'
import TodoTaskModal from './TodoTaskModal.vue'
import TodoTaskSettingsModal from './TodoTaskSettingsModal.vue'
import TodoUndoToast from './TodoUndoToast.vue'

interface FlowPreferences {
  lineStyle: FlowLineStyle
  snapToGrid: boolean
  hideFree: boolean
}

const FLOW_PREFS_KEY = 'ditto:tasks:flow-prefs'

function readFlowPreferences(): FlowPreferences {
  try {
    const raw = localStorage.getItem(FLOW_PREFS_KEY)
    const parsed = raw ? (JSON.parse(raw) as Partial<FlowPreferences>) : {}
    return {
      lineStyle:
        parsed.lineStyle === 'straight' || parsed.lineStyle === 'elbow'
          ? parsed.lineStyle
          : 'curved',
      snapToGrid: parsed.snapToGrid === true,
      hideFree: parsed.hideFree === true
    }
  } catch {
    return { lineStyle: 'curved', snapToGrid: false, hideFree: false }
  }
}

const initialPreferences = readFlowPreferences()

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  back: []
}>()

const store = useTodoStore()
const appearance = useAppearance()
const themeId = computed(() => appearance.state.themeId)
const isHangar = computed(() => themeId.value === 'hangar')
const nodeHeight = computed(() =>
  isHangar.value ? FLOW_HANGAR_NODE_HEIGHT : FLOW_NODE_HEIGHT
)
const lineStyle = ref<FlowLineStyle>(initialPreferences.lineStyle)
const snapToGrid = ref(initialPreferences.snapToGrid)
const hideFree = ref(initialPreferences.hideFree)
const viewport = ref<FlowPoint>({ x: 0, y: 0 })

function persistFlowPreferences(): void {
  try {
    localStorage.setItem(
      FLOW_PREFS_KEY,
      JSON.stringify({
        lineStyle: lineStyle.value,
        snapToGrid: snapToGrid.value,
        hideFree: hideFree.value
      } satisfies FlowPreferences)
    )
  } catch {
    // Local storage can be unavailable in a browser preview; session still works.
  }
}

function setLineStyle(next: FlowLineStyle): void {
  lineStyle.value = next
  persistFlowPreferences()
}

function toggleSnapToGrid(): void {
  snapToGrid.value = !snapToGrid.value
  persistFlowPreferences()
}

function toggleHideFree(): void {
  hideFree.value = !hideFree.value
  persistFlowPreferences()
}

function toggleTimeline(): void {
  timelineOpen.value = !timelineOpen.value
}

const project = computed(() => store.activeProject.value)
const projectOptions = computed(() =>
  store.activeProjects.value.map((entry) => ({ value: entry.id, label: entry.title }))
)
const projectValue = computed(() => project.value?.id ?? '')
const projectLabel = computed(() => project.value?.title ?? 'NO PROJECT')

// FLOW is reopened independently of EDIT, so remember the Project browsed here.
// A stale id (deleted / archived / another workspace) is ignored.
const savedFlowProjectId = getTodoFlowProjectId()
if (
  savedFlowProjectId &&
  savedFlowProjectId !== project.value?.id &&
  store.activeProjects.value.some((entry) => entry.id === savedFlowProjectId)
) {
  store.setActiveProject(savedFlowProjectId)
}

const tasks = computed<TodoTask[]>(() => {
  if (!project.value) return []
  return store.state.items.filter(
    (node): node is TodoTask => isTodoTask(node) && node.projectId === project.value?.id
  )
})

const groupPaths = computed(() => {
  if (!project.value) return new Map<string, string>()
  return new Map(
    buildTodoGroupOptions(store.state.items, project.value.id).map((option) => [
      option.id,
      option.path
    ])
  )
})

const groupPathFor = (task: TodoTask): string =>
  task.parentId ? (groupPaths.value.get(task.parentId) ?? '') : ''

const taskGroupPaths = computed(() => {
  const paths = new Map<string, string>()
  for (const task of tasks.value) paths.set(task.id, groupPathFor(task))
  return paths
})

const timelineEntries = computed(() =>
  buildTodoFlowTimeline(tasks.value, taskGroupPaths.value)
)

const dependentCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const task of tasks.value) {
    for (const dependencyId of task.dependsOn) {
      counts.set(dependencyId, (counts.get(dependencyId) ?? 0) + 1)
    }
  }
  return counts
})

const overrides = reactive(new Map<string, FlowPoint>())
const positions = computed(() => {
  const base = buildTodoFlowLayout(tasks.value, overrides, nodeHeight.value)
  if (!snapToGrid.value) return base
  const snapped = new Map<string, FlowPoint>()
  for (const [id, point] of base) snapped.set(id, snapFlowPoint(point))
  return snapped
})
const world = computed(() => todoFlowWorldSize(positions.value, nodeHeight.value))
const edges = computed(() =>
  buildTodoFlowEdges(tasks.value, positions.value, lineStyle.value, nodeHeight.value)
)

function isFreeTask(task: TodoTask): boolean {
  return task.dependsOn.length === 0 && (dependentCounts.value.get(task.id) ?? 0) === 0
}

const visibleTasks = computed(() =>
  hideFree.value ? tasks.value.filter((task) => !isFreeTask(task)) : tasks.value
)

const nodes = computed(() =>
  visibleTasks.value.flatMap((task) => {
    const position = positions.value.get(task.id)
    return position ? [{ task, position }] : []
  })
)

const selectedTaskId = ref<string | null>(null)
const timelineOpen = ref(false)
const nodeMenu = ref<{
  clientX: number
  clientY: number
  taskId: string
} | null>(null)
const selectedTask = computed<TodoTask | null>(() => {
  if (!selectedTaskId.value) return null
  const node = store.nodeById.value.get(selectedTaskId.value)
  return node && isTodoTask(node) ? node : null
})
const settingsTaskId = ref<string | null>(null)
const settingsOpen = ref(false)
const dependencyTaskId = ref<string | null>(null)
const dependencyOpen = ref(false)

watch(
  hideFree,
  (hidden) => {
    if (!hidden || !selectedTask.value) return
    if (isFreeTask(selectedTask.value)) selectedTaskId.value = null
  }
)

const worldStyle = computed(() => ({
  width: `${world.value.width}px`,
  height: `${world.value.height}px`,
  transform: `translate3d(${viewport.value.x}px, ${viewport.value.y}px, 0)`
}))

const canvasStyle = computed(() => ({
  backgroundPosition: `${viewport.value.x}px ${viewport.value.y}px`
}))

const canvasRef = ref<HTMLElement | null>(null)
const viewportProjectId = ref<string | null>(null)

function hasVisibleNodeInViewport(candidate: FlowPoint): boolean {
  const canvas = canvasRef.value
  if (!canvas) return true
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  return nodes.value.some(({ position }) => {
    const left = position.x + candidate.x
    const top = position.y + candidate.y
    return left < width && left + FLOW_NODE_WIDTH > 0 && top < height && top + nodeHeight.value > 0
  })
}

function viewportForFirstNode(): FlowPoint {
  const first = nodes.value[0]
  if (!first) return { x: 0, y: 0 }
  const canvas = canvasRef.value
  const width = canvas?.clientWidth ?? 1200
  const targetX = Math.min(360, Math.max(80, width - FLOW_NODE_WIDTH - 80))
  return {
    x: targetX - first.position.x,
    y: 120 - first.position.y
  }
}

function ensureProjectViewport(force = false): void {
  const projectId = project.value?.id
  if (!projectId) {
    viewport.value = { x: 0, y: 0 }
    viewportProjectId.value = null
    return
  }
  if (!force && viewportProjectId.value === projectId) return

  const saved = getTodoFlowViewport(projectId)
  const savedIsVisible = saved ? hasVisibleNodeInViewport(saved) : false
  let next: FlowPoint
  if (saved && savedIsVisible) {
    next = saved
  } else if (nodes.value.length > 0) {
    next = viewportForFirstNode()
  } else {
    next = saved ?? { x: 0, y: 0 }
  }
  viewport.value = next
  viewportProjectId.value = projectId
  if (!saved || !savedIsVisible) setTodoFlowViewport(projectId, next)
}

watch(
  () => project.value?.id,
  async (id) => {
    if (id) setTodoFlowProjectId(id)
    overrides.clear()
    selectedTaskId.value = null
    timelineOpen.value = false
    nodeMenu.value = null
    dependencyOpen.value = false
    settingsOpen.value = false
    viewportProjectId.value = null
    if (!id) {
      viewport.value = { x: 0, y: 0 }
      return
    }
    await nextTick()
    ensureProjectViewport(true)
  },
  { immediate: true }
)

watch(
  nodes,
  () => {
    if (project.value?.id && viewportProjectId.value !== project.value.id) {
      ensureProjectViewport()
    }
  },
  { flush: 'post' }
)

watch(
  () => store.activeProjects.value.map((entry) => entry.id).join('|'),
  () => {
    if (!store.activeProjects.value.length) return
    const currentId = project.value?.id
    if (!currentId || !store.activeProjects.value.some((entry) => entry.id === currentId)) {
      store.setActiveProject(store.activeProjects.value[0].id)
    }
  },
  { immediate: true }
)

function selectProject(id: string): void {
  if (id && id !== project.value?.id) store.setActiveProject(id)
}

function clientToWorld(clientX: number, clientY: number): FlowPoint {
  const canvas = canvasRef.value
  if (!canvas) return { x: 0, y: 0 }
  const rect = canvas.getBoundingClientRect()
  return {
    x: clientX - rect.left - viewport.value.x,
    y: clientY - rect.top - viewport.value.y
  }
}

let pointerCleanup: (() => void) | null = null

function bindPointer(
  move: (event: PointerEvent) => void,
  up: (event: PointerEvent) => void
): void {
  pointerCleanup?.()
  const onMove = (event: PointerEvent): void => move(event)
  const onUp = (event: PointerEvent): void => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    pointerCleanup = null
    up(event)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  pointerCleanup = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    pointerCleanup = null
  }
}

/* Canvas panning ---------------------------------------------------------- */

const panState = ref<{
  pointerId: number
  startX: number
  startY: number
  offsetX: number
  offsetY: number
} | null>(null)

/** Set when a right-drag actually moved; the following contextmenu is consumed. */
let suppressCanvasMenu = false

function startCanvasPan(event: PointerEvent): void {
  event.preventDefault()
  selectedTaskId.value = null
  suppressCanvasMenu = false
  let moved = false
  panState.value = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: viewport.value.x,
    offsetY: viewport.value.y
  }
  bindPointer(
    (moveEvent) => {
      const pan = panState.value
      if (!pan) return
      const dx = moveEvent.clientX - pan.startX
      const dy = moveEvent.clientY - pan.startY
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true
      const next = { x: pan.offsetX + dx, y: pan.offsetY + dy }
      viewport.value = next
      const id = project.value?.id
      if (id) setTodoFlowViewport(id, next)
    },
    () => {
      panState.value = null
      // Windows fires `contextmenu` after pointerup; keep the flag until then.
      suppressCanvasMenu = moved
    }
  )
}

function onCanvasPointerDown(event: PointerEvent): void {
  const target = event.target as Element | null
  if (
    target?.closest(
      '.flow-node, .flow-panel, .flow-context-menu, .flow-edge-menu, .flow-link-hit'
    )
  ) {
    return
  }
  // Panning is a right-drag; a right-click without movement still opens the
  // create menu through the contextmenu handler below.
  if (event.button === 2) {
    startCanvasPan(event)
    return
  }
  if (event.button !== 0) return
  selectedTaskId.value = null
}

/* Node dragging ----------------------------------------------------------- */

const nodeDrag = ref<{
  id: string
  startX: number
  startY: number
  origin: FlowPoint
  moved: boolean
} | null>(null)

function startNodeDrag(event: PointerEvent, task: TodoTask): void {
  if (event.button !== 0) return
  if ((event.target as Element | null)?.closest('.flow-port')) return
  if (task.fixed) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  const origin = positions.value.get(task.id)
  if (!origin) return
  event.preventDefault()
  event.stopPropagation()
  selectedTaskId.value = task.id
  nodeDrag.value = {
    id: task.id,
    startX: event.clientX,
    startY: event.clientY,
    origin: { ...origin },
    moved: false
  }
  bindPointer(
    (moveEvent) => {
      const drag = nodeDrag.value
      if (!drag) return
      const dx = moveEvent.clientX - drag.startX
      const dy = moveEvent.clientY - drag.startY
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true
      const next = {
        x: drag.origin.x + dx,
        y: drag.origin.y + dy
      }
      overrides.set(drag.id, snapToGrid.value ? snapFlowPoint(next) : next)
    },
    () => {
      const drag = nodeDrag.value
      if (drag?.moved) {
        const position = overrides.get(drag.id)
        if (position) store.setTaskFlowPosition(drag.id, position.x, position.y)
      }
      if (drag) overrides.delete(drag.id)
      nodeDrag.value = null
    }
  )
}

/* Connections ------------------------------------------------------------- */

const connection = ref<{
  taskId: string
  port: 'input' | 'output'
  start: FlowPoint
  cursor: FlowPoint
} | null>(null)

function portPoint(task: TodoTask, port: 'input' | 'output'): FlowPoint | null {
  const position = positions.value.get(task.id)
  if (!position) return null
  return port === 'input'
    ? { x: position.x, y: position.y + nodeHeight.value / 2 }
    : { x: position.x + FLOW_NODE_WIDTH, y: position.y + nodeHeight.value / 2 }
}

function startConnection(event: PointerEvent, task: TodoTask, port: 'input' | 'output'): void {
  if (event.button !== 0) return
  const start = portPoint(task, port)
  if (!start) return
  event.preventDefault()
  connection.value = {
    taskId: task.id,
    port,
    start,
    cursor: { ...start }
  }
  bindPointer(
    (moveEvent) => {
      if (!connection.value) return
      connection.value = {
        ...connection.value,
        cursor: clientToWorld(moveEvent.clientX, moveEvent.clientY)
      }
    },
    (upEvent) => {
      const active = connection.value
      connection.value = null
      if (!active) return
      const element = document.elementFromPoint(upEvent.clientX, upEvent.clientY)
      const portElement = element?.closest('[data-flow-port]') as HTMLElement | null
      if (!portElement) {
        if (active.port === 'output') {
          const blocked = element?.closest(
            '.flow-node, .flow-panel, .flow-context-menu, .flow-edge-menu, .flow-link-hit'
          )
          if (!blocked && element?.closest('.flow-canvas')) {
            openCanvasMenuAt(upEvent.clientX, upEvent.clientY, active.taskId)
          }
        }
        return
      }
      const endPort = portElement.dataset.flowPort as 'input' | 'output' | undefined
      const endNodeId = portElement.dataset.flowNode
      if (!endPort || !endNodeId) return
      if (active.port === 'output' && endPort === 'input') {
        connectNodes(active.taskId, endNodeId)
        return
      }
      if (active.port === 'input' && endPort === 'output') {
        connectNodes(endNodeId, active.taskId)
        return
      }
      notify({
        level: 'warning',
        title: 'CANNOT LINK',
        message: 'Connect an output port to an input port.',
        source: 'tasks'
      })
    }
  )
}

const tempPath = computed(() =>
  connection.value
    ? todoFlowEdgePath(
        connection.value.start.x,
        connection.value.start.y,
        connection.value.cursor.x,
        connection.value.cursor.y,
        lineStyle.value
      )
    : ''
)

const connectionActive = computed(() => Boolean(connection.value))

function blockerMessage(blocker: string): string {
  switch (blocker) {
    case 'cycle':
      return 'That link would create a dependency cycle.'
    case 'descendant':
      return 'A task cannot depend on its own subtask.'
    case 'project':
      return 'Dependencies must stay inside this project.'
    case 'self':
      return 'A task cannot depend on itself.'
    case 'group':
      return 'Only tasks can be dependencies.'
    default:
      return 'That link cannot be created.'
  }
}

function connectNodes(sourceId: string, targetId: string): void {
  if (sourceId === targetId) return
  const source = store.nodeById.value.get(sourceId)
  const target = store.nodeById.value.get(targetId)
  if (!source || !target || !isTodoTask(source) || !isTodoTask(target)) return
  if (target.status === 'done') {
    notify({
      level: 'warning',
      title: 'COMPLETED TASK',
      message: 'Reopen the task before changing its dependencies.',
      source: 'tasks'
    })
    return
  }
  if (target.dependsOn.includes(sourceId)) return
  const blocker = todoDependencyBlocker(sourceId, target, target.projectId, store.nodeById.value)
  if (blocker) {
    notify({
      level: 'warning',
      title: 'CANNOT LINK',
      message: blockerMessage(blocker),
      source: 'tasks'
    })
    return
  }
  store.setTaskDependencies(target.id, [...target.dependsOn, sourceId])
}

/* Context menus ----------------------------------------------------------- */

const contextMenu = ref<{
  clientX: number
  clientY: number
  worldX: number
  worldY: number
  sourceId: string | null
} | null>(null)

const edgeMenu = ref<{
  clientX: number
  clientY: number
  sourceId: string
  targetId: string
} | null>(null)

function onNodeContextMenu(event: MouseEvent, task: TodoTask): void {
  event.preventDefault()
  event.stopPropagation()
  contextMenu.value = null
  edgeMenu.value = null
  nodeMenu.value = {
    clientX: Math.min(event.clientX, window.innerWidth - 200),
    clientY: Math.min(event.clientY, window.innerHeight - 100),
    taskId: task.id
  }
}

const nodeMenuTask = computed<TodoTask | null>(() => {
  const id = nodeMenu.value?.taskId
  if (!id) return null
  const node = store.nodeById.value.get(id)
  return node && isTodoTask(node) ? node : null
})

function deleteNodeFromMenu(): void {
  const task = nodeMenuTask.value
  nodeMenu.value = null
  if (!task) return
  if (!store.removeNode(task.id)) {
    notify({
      level: 'warning',
      title: 'TASK NOT DELETED',
      message: 'The task is no longer editable.',
      source: 'tasks'
    })
    return
  }
  if (selectedTaskId.value === task.id) selectedTaskId.value = null
}

const modalOpen = ref(false)
const createPosition = ref<FlowPoint | null>(null)
const pendingConnectionSourceId = ref<string | null>(null)

function openCanvasMenuAt(
  clientX: number,
  clientY: number,
  sourceId: string | null = null
): void {
  if (!project.value) return
  const worldPoint = clientToWorld(clientX, clientY)
  contextMenu.value = {
    clientX: Math.min(clientX, window.innerWidth - 190),
    clientY: Math.min(clientY, window.innerHeight - 90),
    worldX: worldPoint.x,
    worldY: worldPoint.y,
    sourceId
  }
  edgeMenu.value = null
  nodeMenu.value = null
  selectedTaskId.value = null
}

function onCanvasContextMenu(event: MouseEvent): void {
  if (suppressCanvasMenu) {
    suppressCanvasMenu = false
    event.preventDefault()
    return
  }
  const target = event.target as Element | null
  if (target?.closest('.flow-node, .flow-link-hit, .flow-panel, .flow-context-menu, .flow-edge-menu, .flow-node-menu')) {
    return
  }
  if (!project.value) return
  event.preventDefault()
  openCanvasMenuAt(event.clientX, event.clientY)
}

function beginCreateFromMenu(): void {
  if (!contextMenu.value) return
  const point = {
    x: contextMenu.value.worldX,
    y: contextMenu.value.worldY
  }
  createPosition.value = snapToGrid.value ? snapFlowPoint(point) : point
  pendingConnectionSourceId.value = contextMenu.value.sourceId
  contextMenu.value = null
  modalOpen.value = true
}

function closeCreateModal(): void {
  modalOpen.value = false
  createPosition.value = null
  pendingConnectionSourceId.value = null
}

function createFromModal(input: NewTodoInput): void {
  if (!project.value) return
  const node = store.createNode({ ...input, projectId: project.value.id })
  if (!node) {
    notify({
      level: 'warning',
      title: 'TASK NOT CREATED',
      message: 'Check the title, project and task group.',
      source: 'tasks'
    })
    return
  }
  if (createPosition.value) {
    store.setTaskFlowPosition(node.id, createPosition.value.x, createPosition.value.y)
  }
  const sourceId = pendingConnectionSourceId.value
  if (sourceId) connectNodes(sourceId, node.id)
  closeCreateModal()
  selectedTaskId.value = node.id
}

const contextSourceTitle = computed(() => {
  const id = contextMenu.value?.sourceId
  if (!id) return ''
  const node = store.nodeById.value.get(id)
  return node && isTodoTask(node) ? node.title : ''
})

function openSelectedDetails(): void {
  if (!selectedTask.value) return
  settingsTaskId.value = selectedTask.value.id
  settingsOpen.value = true
}

function openSelectedDependencies(): void {
  if (!selectedTask.value) return
  dependencyTaskId.value = selectedTask.value.id
  dependencyOpen.value = true
}

function openEdgeMenu(event: MouseEvent, edge: FlowEdge): void {
  event.stopPropagation()
  edgeMenu.value = {
    clientX: Math.min(event.clientX, window.innerWidth - 210),
    clientY: Math.min(event.clientY, window.innerHeight - 96),
    sourceId: edge.sourceId,
    targetId: edge.targetId
  }
  contextMenu.value = null
  nodeMenu.value = null
}

function removeEdge(): void {
  const menu = edgeMenu.value
  edgeMenu.value = null
  if (!menu) return
  const target = store.nodeById.value.get(menu.targetId)
  if (!target || !isTodoTask(target)) return
  if (target.status === 'done') {
    notify({
      level: 'warning',
      title: 'COMPLETED TASK',
      message: 'Reopen the task before removing its dependencies.',
      source: 'tasks'
    })
    return
  }
  store.setTaskDependencies(
    target.id,
    target.dependsOn.filter((id) => id !== menu.sourceId)
  )
}

function onDocumentPointerDown(event: PointerEvent): void {
  const target = event.target as Element | null
  if (!target?.closest('.flow-context-menu, .flow-edge-menu, .flow-node-menu')) {
    contextMenu.value = null
    edgeMenu.value = null
    nodeMenu.value = null
  }
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (connection.value) {
    pointerCleanup?.()
    connection.value = null
  }
  contextMenu.value = null
  edgeMenu.value = null
  nodeMenu.value = null
}

function flushFlowViewport(): void {
  const id = project.value?.id
  if (id) setTodoFlowViewport(id, viewport.value)
  flushTodoFlowViewport()
}

onMounted(() => {
  ensureProjectViewport(true)
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeydown)
  window.addEventListener('beforeunload', flushFlowViewport)
})

onBeforeUnmount(() => {
  flushFlowViewport()
  pointerCleanup?.()
  window.removeEventListener('beforeunload', flushFlowViewport)
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <section
    class="todo-flow"
    :class="[
      `is-${props.variant}`,
      `is-theme-${themeId}`,
      { 'is-panning': panState, 'is-connecting': connectionActive, 'is-timeline-open': timelineOpen }
    ]"
  >
    <div
      ref="canvasRef"
      class="flow-canvas"
      :style="canvasStyle"
      aria-label="Task dependency flow canvas"
      @pointerdown="onCanvasPointerDown"
      @contextmenu="onCanvasContextMenu"
      @wheel.prevent
    >
      <div class="flow-world" :style="worldStyle">
        <svg
          class="flow-links"
          :width="world.width"
          :height="world.height"
          aria-hidden="true"
        >
          <defs>
            <marker
              id="flow-edge-arrow"
              markerWidth="9"
              markerHeight="9"
              refX="8"
              refY="3.5"
              orient="auto"
              markerUnits="userSpaceOnUse"
            >
              <path class="flow-edge-arrow" d="M0,0 L8,3.5 L0,7 Z" />
            </marker>
          </defs>
          <g v-for="edge in edges" :key="edge.key">
            <path class="flow-link" :d="edge.path" marker-end="url(#flow-edge-arrow)" />
            <path
              class="flow-link-hit"
              :d="edge.path"
              @pointerdown.stop
              @click.stop="openEdgeMenu($event, edge)"
              @contextmenu.stop.prevent
            />
          </g>
          <path
            v-if="connection"
            class="flow-link flow-link--temp"
            :d="tempPath"
            marker-end="url(#flow-edge-arrow)"
          />
        </svg>

        <TodoFlowNode
          v-for="node in nodes"
          :key="node.task.id"
          :task="node.task"
          :position="node.position"
          :height="nodeHeight"
          :variant="props.variant"
          :group-path="groupPathFor(node.task)"
          :input-count="node.task.dependsOn.length"
          :output-count="dependentCounts.get(node.task.id) ?? 0"
          :is-hangar="isHangar"
          :selected="selectedTaskId === node.task.id"
          @drag-start="(event) => startNodeDrag(event, node.task)"
          @connect-start="(event, port) => startConnection(event, node.task, port)"
          @select="selectedTaskId = node.task.id"
          @contextmenu="(event) => onNodeContextMenu(event, node.task)"
        />
      </div>
    </div>

    <aside class="flow-panel">
      <header class="flow-panel__head">
        <span>FLOW / DEPENDENCY CANVAS</span>
        <span>{{ tasks.length }} NODES</span>
      </header>
      <div class="flow-panel__project">
        <TodoSelect
          :model-value="projectValue"
          :options="projectOptions"
          :variant="props.variant"
          label="FLOW project"
          @update:model-value="selectProject"
        />
      </div>
      <div class="flow-panel__meta">
        <span>{{ projectLabel }}</span>
        <span>{{ nodes.length }} / {{ tasks.length }} NODES · {{ edges.length }} LINKS</span>
      </div>
      <div class="flow-panel__controls">
        <div class="flow-panel__line">
          <span>LINE</span>
          <div class="flow-segment" role="group" aria-label="FLOW connection line style">
            <button
              type="button"
              :class="{ 'is-active': lineStyle === 'curved' }"
              :aria-pressed="lineStyle === 'curved'"
              @click="setLineStyle('curved')"
            >
              CURVED
            </button>
            <button
              type="button"
              :class="{ 'is-active': lineStyle === 'straight' }"
              :aria-pressed="lineStyle === 'straight'"
              @click="setLineStyle('straight')"
            >
              STRAIGHT
            </button>
            <button
              type="button"
              title="Right-angle elbow"
              :class="{ 'is-active': lineStyle === 'elbow' }"
              :aria-pressed="lineStyle === 'elbow'"
              @click="setLineStyle('elbow')"
            >
              ELBOW
            </button>
          </div>
        </div>
        <button
          type="button"
          class="flow-toggle"
          :class="{ 'is-active': snapToGrid }"
          :aria-pressed="snapToGrid"
          @click="toggleSnapToGrid"
        >
          <span>SNAP GRID</span>
          <em>{{ snapToGrid ? 'ON' : 'OFF' }}</em>
        </button>
        <button
          type="button"
          class="flow-toggle"
          :class="{ 'is-active': hideFree }"
          :aria-pressed="hideFree"
          @click="toggleHideFree"
        >
          <span>HIDE FREE</span>
          <em>{{ hideFree ? 'ON' : 'OFF' }}</em>
        </button>
        <button
          type="button"
          class="flow-toggle"
          :class="{ 'is-active': timelineOpen }"
          :aria-pressed="timelineOpen"
          @click="toggleTimeline"
        >
          <span>TIMELINE</span>
          <em>{{ timelineOpen ? 'ON' : 'OFF' }}</em>
        </button>
      </div>
      <p class="flow-panel__hint">RIGHT-DRAG TO PAN · RIGHT-CLICK TO CREATE · WHEEL OFF</p>
      <button type="button" class="flow-panel__back" @click="emit('back')">
        ← BACK TO EDIT
      </button>
    </aside>

    <div
      v-if="contextMenu"
      class="flow-context-menu"
      :style="{ left: `${contextMenu.clientX}px`, top: `${contextMenu.clientY}px` }"
      @pointerdown.stop
    >
      <span v-if="contextMenu.sourceId" class="flow-context-menu__source" :title="contextSourceTitle">
        CONNECT FROM / {{ contextSourceTitle }}
      </span>
      <span v-else>CANVAS</span>
      <button type="button" @click="beginCreateFromMenu">
        {{ contextMenu.sourceId ? 'NEW TASK + LINK' : 'NEW TASK' }}
      </button>
    </div>

    <div
      v-if="edgeMenu"
      class="flow-edge-menu"
      :style="{ left: `${edgeMenu.clientX}px`, top: `${edgeMenu.clientY}px` }"
      @pointerdown.stop
    >
      <span>DEPENDENCY</span>
      <button type="button" @click="removeEdge">REMOVE LINK</button>
    </div>

    <div
      v-if="nodeMenu"
      class="flow-node-menu"
      :style="{ left: `${nodeMenu.clientX}px`, top: `${nodeMenu.clientY}px` }"
      @pointerdown.stop
    >
      <span class="flow-node-menu__title" :title="nodeMenuTask?.title">
        {{ nodeMenuTask?.title ?? 'TASK' }}
      </span>
      <button type="button" class="is-danger" @click="deleteNodeFromMenu">
        DELETE TASK
      </button>
    </div>

    <div v-if="!project" class="flow-empty">
      <strong>NO ACTIVE PROJECT</strong>
      <span>Create a project in EDIT, then open FLOW again.</span>
    </div>

    <div class="flow-hint">DRAG TO PAN · RIGHT-CLICK EMPTY SPACE TO CREATE · WHEEL OFF</div>

    <TodoTaskModal
      :open="modalOpen"
      :variant="props.variant"
      :parent-id="null"
      :parent-title="null"
      :initial-project-id="project?.id ?? null"
      :initial-group-id="null"
      :initial-due-date="null"
      :lock-project="true"
      :lock-group="false"
      :task-only="true"
      @close="closeCreateModal"
      @create="createFromModal"
    />

    <TodoFlowInspector
      v-if="selectedTask"
      :task="selectedTask"
      :variant="props.variant"
      :project-title="project?.title ?? ''"
      @close="selectedTaskId = null"
      @details="openSelectedDetails"
      @manage-dependencies="openSelectedDependencies"
    />

    <TodoFlowTimeline
      v-if="timelineOpen"
      :entries="timelineEntries"
      :variant="props.variant"
      @close="timelineOpen = false"
    />

    <TodoTaskSettingsModal
      :open="settingsOpen"
      :variant="props.variant"
      :task-id="settingsTaskId"
      @close="settingsOpen = false"
    />

    <TodoDependencyModal
      :open="dependencyOpen"
      :variant="props.variant"
      :task-id="dependencyTaskId"
      @close="dependencyOpen = false"
    />

    <TodoUndoToast :variant="props.variant" />
  </section>
</template>

<style scoped>
.todo-flow {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--bg);
  color: var(--text);
}

.flow-canvas {
  position: absolute;
  inset: 0;
  overflow: hidden;
  cursor: grab;
  overscroll-behavior: none;
  background-color: var(--bg);
  background-image:
    linear-gradient(
      to right,
      color-mix(in srgb, var(--line-soft) 68%, transparent) 1px,
      transparent 1px
    ),
    linear-gradient(
      to bottom,
      color-mix(in srgb, var(--line-soft) 68%, transparent) 1px,
      transparent 1px
    ),
    linear-gradient(
      to right,
      color-mix(in srgb, var(--line) 42%, transparent) 1px,
      transparent 1px
    ),
    linear-gradient(
      to bottom,
      color-mix(in srgb, var(--line) 42%, transparent) 1px,
      transparent 1px
    );
  background-size:
    32px 32px,
    32px 32px,
    160px 160px,
    160px 160px;
  background-position: 0 0;
}

.todo-flow.is-panning .flow-canvas {
  cursor: grabbing;
}

.todo-flow.is-connecting .flow-canvas {
  cursor: crosshair;
}

.flow-world {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
  will-change: transform;
}

.flow-links {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  overflow: visible;
  pointer-events: none;
}

.flow-link {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.6;
  stroke-linecap: round;
  opacity: 0.82;
}

.flow-link--temp {
  stroke-dasharray: 5 4;
  opacity: 0.95;
}

.flow-edge-arrow {
  fill: var(--accent);
}

.flow-link-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 14;
  pointer-events: stroke;
  cursor: pointer;
}

.flow-panel {
  position: absolute;
  top: 16px;
  left: 16px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 9px;
  width: 306px;
  padding: 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-popover);
}

.flow-panel__head {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.flow-panel__head span:first-child {
  color: var(--text-soft);
}

.flow-panel__project :deep(.todo-select__button) {
  height: 36px;
}

.flow-panel__meta {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  min-width: 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.flow-panel__meta span:first-child {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-panel__controls {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding-top: 8px;
  border-top: 1px solid var(--line-soft);
}

.flow-panel__line {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-height: 27px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.flow-segment {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--line);
  border-radius: var(--radius-chip, 2px);
  background: var(--surface);
}

.flow-segment button {
  min-width: 54px;
  height: 21px;
  padding: 0 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.flow-segment button.is-active {
  background: var(--surface-hover);
  color: var(--text);
}

.flow-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 28px;
  padding: 0 7px;
  border: 1px solid transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.flow-toggle:hover {
  background: var(--surface-hover);
  color: var(--text-soft);
}

.flow-toggle.is-active {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
  color: var(--accent);
}

.flow-toggle em {
  color: currentColor;
  font-size: 8px;
  font-style: normal;
  opacity: 0.7;
}

.flow-panel__hint {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
  line-height: 1.5;
}

.flow-panel__back {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  border: 1px solid var(--line);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.flow-panel__back:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.flow-context-menu,
.flow-edge-menu,
.flow-node-menu {
  position: fixed;
  z-index: 60;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 174px;
  padding: 6px;
  border: 1px solid var(--line-strong);
  background: var(--surface-raised);
  box-shadow: var(--shadow-popover);
}

.flow-context-menu > span,
.flow-edge-menu > span,
.flow-node-menu > span {
  padding: 4px 7px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.flow-node-menu__title {
  overflow: hidden;
  color: var(--text-soft) !important;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-context-menu__source {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-context-menu button,
.flow-edge-menu button,
.flow-node-menu button {
  min-height: 30px;
  padding: 0 8px;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  text-align: left;
}

.flow-context-menu button:hover {
  background: var(--surface-hover);
  color: var(--accent);
}

.flow-edge-menu button:hover {
  background: var(--surface-hover);
  color: var(--danger);
}

.flow-node-menu button.is-danger {
  color: var(--danger);
}

.flow-node-menu button.is-danger:hover {
  background: color-mix(in srgb, var(--danger) 12%, var(--surface-raised));
  color: var(--danger);
}

.flow-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  pointer-events: none;
}

.flow-empty strong {
  color: var(--text-soft);
  font-size: 14px;
  letter-spacing: 0.05em;
}

.flow-empty span {
  font-size: 10px;
}

.flow-hint {
  position: absolute;
  bottom: 14px;
  left: 16px;
  z-index: 10;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  pointer-events: none;
}

.todo-flow.is-scifi .flow-panel,
.todo-flow.is-scifi .flow-context-menu,
.todo-flow.is-scifi .flow-edge-menu {
  border-radius: 0;
}

.todo-flow.is-timeline-open :deep(.flow-inspector) {
  right: 372px;
}

@media (max-width: 900px) {
  .flow-panel {
    width: min(280px, calc(100vw - 32px));
  }

  .todo-flow.is-timeline-open :deep(.flow-inspector) {
    right: 342px;
  }
}
</style>
