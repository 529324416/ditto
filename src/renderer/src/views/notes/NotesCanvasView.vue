<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  ClipboardPaste,
  Copy,
  FileText,
  Grid3x3,
  Image as ImageIcon,
  List,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Redo2,
  Settings2,
  Trash2,
  Undo2
} from '@lucide/vue'
import {
  filesExtension,
  filesProtocolUrl,
  filesRefPath,
  guessFilesMime,
  parseFilesRefPath,
  type FilesEntry
} from '@shared/files'
import { mediaViewerKind } from '@shared/media'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import { openMediaViewer } from '@renderer/stores/media-viewer'
import { UndoStack } from '@renderer/tools/undo'
import { pauseInlineVideos } from '@renderer/tools/video-playback'
import {
  CANVAS_GRID_SIZE,
  CANVAS_LIST_HEADER_HEIGHT,
  CANVAS_LIST_ROW_HEIGHT,
  CANVAS_MAX_EDGES,
  CANVAS_MAX_NODES,
  CANVAS_DEFAULT_NODE_HEIGHT,
  CANVAS_DEFAULT_NODE_WIDTH,
  CANVAS_NODE_MAX_SIZE,
  CANVAS_NODE_MIN_SIZE,
  CANVAS_SIDES,
  canvasAnchor,
  canvasAutoFromSide,
  canvasAutoToSide,
  canvasCollapseView,
  canvasContentBounds,
  canvasDescendants,
  canvasDraftEdgePathFromAnchor,
  canvasEdgeGeometryFromAnchors,
  canvasFileNodeKind,
  canvasFitViewport,
  canvasIdsInRect,
  canvasListNodeHeight,
  canvasNodeCenter,
  canvasNodeRect,
  canvasRowAnchor,
  canvasRowIndex,
  canvasRowSubtree,
  canvasSideTowards,
  canvasStashKey,
  canvasStashView,
  canvasStubRect,
  canvasViewportWorldRect,
  canvasVisibleEdges,
  canvasZoomIndex,
  canvasZoomLevel,
  canvasZoomStep,
  createCanvasId,
  createFileCanvasNode,
  createListNode,
  createTextCanvasNode,
  parseCanvasDocument,
  serializeCanvasDocument,
  snapCanvasValue,
  zoomCanvasViewport,
  type CanvasEdge,
  type CanvasListRow,
  type CanvasNode,
  type CanvasPoint,
  type CanvasRect,
  type CanvasSide,
  type CanvasStash,
  type CanvasStashItem,
  type CanvasViewport,
  type NotesCanvasDocument
} from '@renderer/features/notes/canvas'
import {
  defaultCanvasSettings,
  hasCanvasView,
  readCanvasSettings,
  readCanvasView,
  writeCanvasSettings,
  writeCanvasView,
  type CanvasSettings
} from '@renderer/features/notes/canvas-storage'
import {
  readCanvasClipboard,
  writeCanvasClipboard
} from '@renderer/features/notes/canvas-clipboard'
import {
  notesDocumentDraft,
  state as notesState,
  updateDocumentDraft
} from '@renderer/features/notes/store'
import {
  hasClipboardImage,
  hasMediaTransfer,
  importClipboardImageFiles,
  mediaMarkdown,
  mediaKind,
  mediaRef,
  resolveMediaFiles,
  type MediaFile
} from '@renderer/features/notes/media-transfer'
import { renderCanvasMarkdown } from './canvas-markdown'
import CanvasCardEditor from './CanvasCardEditor.vue'
import CanvasDocumentCard from './CanvasDocumentCard.vue'
import CanvasDocumentPicker from './CanvasDocumentPicker.vue'
import NotesCanvasSettingsModal from './NotesCanvasSettingsModal.vue'
import FilePicker from '@renderer/components/FilePicker.vue'

const props = defineProps<{ documentId: string }>()

const workspace = useWorkspaceStore()
const documentDraft = computed(() => notesDocumentDraft(props.documentId))

const board = ref<NotesCanvasDocument>({ nodes: [], edges: [] })
const parseError = ref<string | null>(null)
const lastSerialized = ref('')
const viewport = reactive<CanvasViewport>({ x: 0, y: 0, scale: 1 })
const collapsed = ref<string[]>([])
/** Subtrees folded into a list row; hidden completely, no stub. */
const stashes = ref<CanvasStash[]>([])
const settings = reactive<CanvasSettings>(readCanvasSettings())
const settingsOpen = ref(false)
const selectedIds = ref<string[]>([])
const editingId = ref<string | null>(null)
const editingText = ref('')
/** Row-editing state for a `list` card. */
const listEditId = ref<string | null>(null)
const listDraft = ref<CanvasListRow[]>([])

/**
 * Card copy / paste lives in the module-scoped clipboard (see
 * `features/notes/canvas-clipboard.ts`), so switching canvas files does not lose
 * the copied payload. Only the token travels through the OS clipboard.
 */
const hasNodeClipboard = ref(Boolean(readCanvasClipboard()))
/** How many times the current clipboard was pasted, for the cascade offset. */
let pasteGeneration = 0
/** First-paste offset for the current clipboard: zero here, centred if it came from another canvas. */
let pasteToken = ''
let pasteBaseX = 0
let pasteBaseY = 0
/** Repeated `Ctrl+D` inside the same grid cell steps instead of stacking. */
let duplicatePointerKey = ''
let duplicateStep = 0
/** Normal pastes cascade only while the pointer stays in one grid cell. */
let pastePointerKey = ''
const panning = ref(false)
const spaceHeld = ref(false)
const containerRef = ref<HTMLElement | null>(null)
const minimapRef = ref<HTMLElement | null>(null)
const minimapSvgRef = ref<SVGSVGElement | null>(null)
const containerSize = reactive({ width: 0, height: 0 })
const marquee = ref<CanvasRect | null>(null)
/** Last pointer position over the canvas viewport, used as the paste anchor. */
const pointer = reactive({ x: 0, y: 0, inside: false })

interface CanvasMenuState {
  open: boolean
  x: number
  y: number
  kind: 'canvas' | 'node' | 'edge'
  nodeId: string | null
  edgeId: string | null
}

const menu = reactive<CanvasMenuState>({
  open: false,
  x: 0,
  y: 0,
  kind: 'canvas',
  nodeId: null,
  edgeId: null
})

/** The two canvas-menu pickers keep the world point they were opened at. */
const documentPicker = reactive<{ open: boolean; point: CanvasPoint }>({
  open: false,
  point: { x: 0, y: 0 }
})
const imagePicker = reactive<{ open: boolean; point: CanvasPoint }>({
  open: false,
  point: { x: 0, y: 0 }
})
/** Set on unmount so an async image-size lookup cannot edit a closed canvas. */
let disposed = false

const linking = reactive<{
  active: boolean
  fromId: string
  fromSide: CanvasSide
  /** Row of a list card the link starts from, or null for a card-side port. */
  rowId: string | null
  point: CanvasPoint
}>({ active: false, fromId: '', fromSide: 'right', rowId: null, point: { x: 0, y: 0 } })

/** Card currently under the dragged link, highlighted as the drop target. */
const linkTarget = ref<{ nodeId: string; side: CanvasSide } | null>(null)

/** How far outside a card a dragged link still snaps onto it. */
const LINK_SNAP_DISTANCE = 48

const workspaceId = computed(() => workspace.state.current?.id ?? null)
const activePath = computed(() => props.documentId)

const nodeIndex = computed(() => new Map(board.value.nodes.map((node) => [node.id, node])))

const collapseView = computed(() => canvasCollapseView(board.value, collapsed.value))
const stubCount = computed(() => collapseView.value.stubs)

const stashView = computed(() => canvasStashView(board.value, stashes.value))

/** Hidden by either mechanism: collapse keeps a stub, a stash hides it all. */
const hiddenIds = computed(
  () => new Set([...collapseView.value.hidden, ...stashView.value.hidden])
)

/** Row links and stashes indexed by `${listId}:${rowId}` for the row buttons. */
const rowLinkIndex = computed(() => {
  const index = new Map<string, CanvasEdge[]>()
  for (const edge of board.value.edges) {
    if (!edge.fromRow) continue
    const key = canvasStashKey(edge.fromNode, edge.fromRow)
    const list = index.get(key)
    if (list) list.push(edge)
    else index.set(key, [edge])
  }
  return index
})

const stashIndex = computed(() => {
  const index = new Map<string, CanvasStash>()
  for (const stash of stashes.value) index.set(canvasStashKey(stash.nodeId, stash.rowId), stash)
  return index
})

function rowLinkCount(nodeId: string, rowId: string): number {
  return rowLinkIndex.value.get(canvasStashKey(nodeId, rowId))?.length ?? 0
}

function rowStash(nodeId: string, rowId: string): CanvasStash | null {
  return stashIndex.value.get(canvasStashKey(nodeId, rowId)) ?? null
}

function rowStashCount(nodeId: string, rowId: string): number {
  return stashView.value.counts.get(canvasStashKey(nodeId, rowId)) ?? 0
}

const visibleNodes = computed(() =>
  board.value.nodes.filter(
    (node) => !hiddenIds.value.has(node.id) && !collapseView.value.stubs.has(node.id)
  )
)
const stubNodes = computed(() =>
  board.value.nodes.filter(
    (node) => collapseView.value.stubs.has(node.id) && !stashView.value.hidden.has(node.id)
  )
)

const selectedSet = computed(() => new Set(selectedIds.value))

function isSelected(id: string): boolean {
  return selectedSet.value.has(id)
}

/** Node the open context menu belongs to (card menus only). */
const menuNode = computed<CanvasNode | null>(() =>
  menu.nodeId ? (nodeIndex.value.get(menu.nodeId) ?? null) : null
)

/** Card menus expose `EDIT` only for the authored types: text and list. */
const menuCanEdit = computed(() => {
  const type = menuNode.value?.type
  return type === 'text' || type === 'list'
})

const menuEditLabel = computed(() => (menuNode.value?.type === 'list' ? 'EDIT LIST' : 'EDIT CARD'))

/** Links leaving the menu's list card; `COLLAPSE LIST` works on their targets. */
const menuListLinks = computed<CanvasEdge[]>(() => {
  const node = menuNode.value
  if (!node || node.type !== 'list') return []
  return board.value.edges.filter((edge) => edge.fromNode === node.id)
})

function rectFor(node: CanvasNode): CanvasRect {
  return collapseView.value.stubs.has(node.id) ? canvasStubRect(node) : canvasNodeRect(node)
}

const renderedEdges = computed(() =>
  canvasVisibleEdges(board.value, hiddenIds.value).flatMap((edge) => {
    const from = nodeIndex.value.get(edge.fromNode)
    const to = nodeIndex.value.get(edge.toNode)
    if (!from || !to) return []
    const fromRect = rectFor(from)
    const toRect = rectFor(to)
    const fromSide = edge.fromSide ?? canvasAutoFromSide(fromRect, toRect)
    const toSide = edge.toSide ?? canvasAutoToSide(fromRect, toRect)
    // A list row anchor wins over the card side when the edge stores one.
    const rowStart =
      from.type === 'list' && edge.fromRow ? canvasRowAnchor(from, edge.fromRow) : null
    const geometry = canvasEdgeGeometryFromAnchors(
      rowStart ?? canvasAnchor(fromRect, fromSide),
      canvasAnchor(toRect, toSide),
      settings.tension
    )
    return [{ edge, d: geometry.d }]
  })
)

const draftPath = computed(() => {
  if (!linking.active) return ''
  const node = nodeIndex.value.get(linking.fromId)
  if (!node) return ''
  const fromRect = rectFor(node)
  const startAnchor =
    (linking.rowId ? canvasRowAnchor(node, linking.rowId) : null) ??
    canvasAnchor(fromRect, linking.fromSide)
  const target = linkTarget.value ? nodeIndex.value.get(linkTarget.value.nodeId) : null
  if (target && linkTarget.value) {
    return canvasEdgeGeometryFromAnchors(
      startAnchor,
      canvasAnchor(rectFor(target), linkTarget.value.side),
      settings.tension
    ).d
  }
  return canvasDraftEdgePathFromAnchor(startAnchor, linking.point, settings.tension)
})

const panStyle = computed(() => ({
  transform: `translate3d(${Math.round(viewport.x)}px, ${Math.round(viewport.y)}px, 0)`
}))

/**
 * Zoom uses CSS `zoom` rather than `transform: scale()`: `zoom` re-lays out at
 * the target size, so text, hairlines and SVG strokes are rasterized crisply
 * instead of being an upscaled bitmap of the 100% render. Pan stays on a
 * separate wrapper so the translation is in screen pixels, not zoomed units.
 */
const worldStyle = computed(() => ({ zoom: String(viewport.scale) }))

const zoomLabel = computed(() => `${Math.round(viewport.scale * 100)}%`)

const viewportWorldRect = computed(() =>
  canvasViewportWorldRect(viewport, { width: containerSize.width, height: containerSize.height })
)

const minimapViewBox = computed(() => {
  const rects = board.value.nodes
    .filter((node) => !hiddenIds.value.has(node.id))
    .map((node) => rectFor(node))
  const content = canvasContentBounds(rects, 120)
  const merged = content
    ? canvasContentBounds([content, viewportWorldRect.value], 0)
    : canvasContentBounds([viewportWorldRect.value], 0)
  if (!merged || merged.width <= 0 || merged.height <= 0) return '0 0 100 100'
  return `${merged.x} ${merged.y} ${merged.width} ${merged.height}`
})

const minimapNodes = computed(() =>
  board.value.nodes
    .filter((node) => !hiddenIds.value.has(node.id))
    .map((node) => ({ id: node.id, rect: rectFor(node), selected: isSelected(node.id) }))
)

const minimapEdges = computed(() =>
  canvasVisibleEdges(board.value, hiddenIds.value).flatMap((edge) => {
    const from = nodeIndex.value.get(edge.fromNode)
    const to = nodeIndex.value.get(edge.toNode)
    if (!from || !to) return []
    const a = canvasNodeCenter(rectFor(from))
    const b = canvasNodeCenter(rectFor(to))
    return [{ id: edge.id, x1: a.x, y1: a.y, x2: b.x, y2: b.y }]
  })
)

/** Markdown → HTML for text cards; cached per card text by the renderer. */
const bodyHtml = computed(() => {
  const map = new Map<string, string>()
  for (const node of board.value.nodes) {
    if (node.type !== 'text') continue
    map.set(node.id, renderCanvasMarkdown(typeof node.text === 'string' ? node.text : ''))
  }
  return map
})

function nodeStyle(node: CanvasNode): Record<string, string> {
  const rect = rectFor(node)
  return {
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`
  }
}

function toWorld(clientX: number, clientY: number): CanvasPoint {
  const rect = containerRef.value?.getBoundingClientRect()
  return {
    x: (clientX - (rect?.left ?? 0) - viewport.x) / viewport.scale,
    y: (clientY - (rect?.top ?? 0) - viewport.y) / viewport.scale
  }
}

function toContainer(clientX: number, clientY: number): CanvasPoint {
  const rect = containerRef.value?.getBoundingClientRect()
  return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) }
}

function viewportCenterPoint(): CanvasPoint {
  return {
    x: (containerSize.width / 2 - viewport.x) / viewport.scale,
    y: (containerSize.height / 2 - viewport.y) / viewport.scale
  }
}

function onCanvasPointerMove(event: PointerEvent): void {
  const target = event.target as HTMLElement | null
  if (target?.closest('.notes-canvas__minimap')) {
    pointer.inside = false
    return
  }
  pointer.x = event.clientX
  pointer.y = event.clientY
  pointer.inside = true
}

function onCanvasPointerLeave(): void {
  pointer.inside = false
}

/** Current pointer position in world coordinates, or null when it is outside. */
function pointerWorldPoint(): CanvasPoint | null {
  return pointer.inside ? toWorld(pointer.x, pointer.y) : null
}

/* ----- persistence ------------------------------------------------------- */

/** Document undo / redo. Bounded by the shared undo tool, not configurable. */
const HISTORY_LIMIT = 200
const history = new UndoStack(HISTORY_LIMIT)
const canUndo = history.canUndo
const canRedo = history.canRedo
const undoDepth = history.depth
const redoDepth = history.redoDepth

let persistTimer: ReturnType<typeof setTimeout> | null = null

function persistView(): void {
  if (persistTimer) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  writeCanvasView(workspaceId.value, activePath.value, {
    viewport: { x: viewport.x, y: viewport.y, scale: viewport.scale },
    collapsed: collapsed.value,
    stashes: stashes.value
  })
}

/** Wheel panning / zooming writes on a short trailing edge instead of per tick. */
function persistViewSoon(): void {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = null
    persistView()
  }, 220)
}

function commit(label = 'Canvas edit'): void {
  const text = serializeCanvasDocument(board.value)
  // Every document mutation is one history entry. View-only changes (pan, zoom,
  // collapse, stash state) never reach `commit`, so they stay out of history.
  if (text !== lastSerialized.value) {
    const before = lastSerialized.value
    const after = text
    history.record({
      label,
      undo: () => applyHistorySnapshot(before),
      redo: () => applyHistorySnapshot(after)
    })
  }
  lastSerialized.value = text
  updateDocumentDraft(props.documentId, text)
  persistView()
}

/**
 * Applies a complete JSON Canvas document from an AI tool. The active card /
 * list editor and pointer interactions must be finished first; the change is
 * one undo step and refreshes the shared draft through `commit`.
 */
function applyCanvasDocument(
  expectedOld: string,
  text: string
): { ok: boolean; content?: string; error?: string } {
  if (editingId.value || listEditId.value) {
    return {
      ok: false,
      error: 'Finish the open card editor before AI edits the canvas.'
    }
  }
  if (drag || linking.active || marquee.value || panning.value) {
    return {
      ok: false,
      error: 'Finish the current canvas interaction before AI edits it.'
    }
  }
  if (lastSerialized.value !== expectedOld) {
    return {
      ok: false,
      error: 'The canvas changed since it was read; read it again before editing.'
    }
  }
  const parsed = parseCanvasDocument(text)
  if (parsed.error) return { ok: false, error: parsed.error }
  board.value = parsed.document
  parseError.value = null
  selectedIds.value = []
  editingId.value = null
  listEditId.value = null
  listDraft.value = []
  linking.active = false
  linking.rowId = null
  marquee.value = null
  closeMenu()
  commit('AI canvas edit')
  return { ok: true, content: lastSerialized.value }
}

/** Applies a history snapshot without recording another history entry. */
function applyHistorySnapshot(text: string): void {
  const parsed = parseCanvasDocument(text)
  board.value = parsed.document
  parseError.value = parsed.error
  lastSerialized.value = text
  selectedIds.value = []
  editingId.value = null
  listEditId.value = null
  listDraft.value = []
  linking.active = false
  linking.rowId = null
  marquee.value = null
  closeMenu()
  updateDocumentDraft(props.documentId, text)
  persistView()
}

/** An open card / list editor is committed before history moves underneath it. */
function flushEditors(): void {
  if (listEditId.value) commitListEdit()
  if (editingId.value) commitEditing()
}

function undo(): void {
  if (drag || linking.active) return
  flushEditors()
  history.undo()
}

function redo(): void {
  if (drag || linking.active) return
  flushEditors()
  history.redo()
}

let pendingFit = false

function loadFromDraft(options: { keepViewport?: boolean } = {}): void {
  const parsed = parseCanvasDocument(documentDraft.value)
  board.value = parsed.document
  parseError.value = parsed.error
  lastSerialized.value = documentDraft.value
  // A different document (canvas switch / cloud reload) starts a new history.
  history.clear()
  const stored = readCanvasView(workspaceId.value, activePath.value)
  viewport.x = stored.viewport.x
  viewport.y = stored.viewport.y
  // Snap a stored free scale (from older builds or a fitted view) onto the
  // zoom ladder so the percentage always reads a real step.
  viewport.scale = canvasZoomLevel(canvasZoomIndex(stored.viewport.scale))
  collapsed.value = stored.collapsed
  stashes.value = stored.stashes
  selectedIds.value = []
  editingId.value = null
  listEditId.value = null
  listDraft.value = []
  linking.active = false
  linking.rowId = null
  marquee.value = null
  closeMenu()
  if (!options.keepViewport && !hasCanvasView(workspaceId.value, activePath.value)) {
    pendingFit = true
    void nextTick(() => {
      if (pendingFit) fitView()
    })
  }
  void normalizeImageNodeAspects(lastSerialized.value)
}

watch(
  () => activePath.value,
  () => loadFromDraft(),
  { immediate: true }
)

// A cloud pull / conflict reload replaces the shared draft; reparse unless the
// canvas itself produced that text.
watch(
  () => documentDraft.value,
  (value) => {
    if (value === lastSerialized.value) return
    if (editingId.value || listEditId.value) {
      const parsed = parseCanvasDocument(value)
      if (!parsed.error) board.value.tags = parsed.document.tags
      return
    }
    loadFromDraft({ keepViewport: true })
  }
)

/* ----- viewport ---------------------------------------------------------- */

function measure(): void {
  const element = containerRef.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  containerSize.width = rect.width
  containerSize.height = rect.height
}

function fitView(): void {
  if (!containerRef.value) return
  measure()
  const rects = board.value.nodes
    .filter((node) => !hiddenIds.value.has(node.id))
    .map((node) => rectFor(node))
  const fitted = canvasFitViewport(
    rects,
    { width: containerSize.width, height: containerSize.height },
    80,
    true
  )
  if (!fitted) {
    viewport.x = 40
    viewport.y = 40
    viewport.scale = 1
    persistView()
    return
  }
  viewport.x = Math.round(fitted.x)
  viewport.y = Math.round(fitted.y)
  viewport.scale = fitted.scale
  persistView()
}

function applyZoom(nextScale: number, clientX: number, clientY: number): void {
  const next = zoomCanvasViewport(viewport, toContainer(clientX, clientY), nextScale)
  viewport.x = next.x
  viewport.y = next.y
  viewport.scale = next.scale
  persistViewSoon()
}

function zoomStepAt(clientX: number, clientY: number, direction: 1 | -1): void {
  const next = canvasZoomStep(viewport.scale, direction)
  if (next === viewport.scale) return
  applyZoom(next, clientX, clientY)
}

function zoomStepAtCenter(direction: 1 | -1): void {
  const rect = containerRef.value?.getBoundingClientRect()
  if (!rect) return
  zoomStepAt(rect.left + rect.width / 2, rect.top + rect.height / 2, direction)
}

function resetZoom(): void {
  const rect = containerRef.value?.getBoundingClientRect()
  if (!rect) return
  applyZoom(1, rect.left + rect.width / 2, rect.top + rect.height / 2)
}

/** Wheel deltas accumulate into whole ladder steps, one step per ~100px. */
const WHEEL_STEP_THRESHOLD = 100
let wheelAccumulator = 0
let wheelLastAt = 0

/** Card surfaces that keep their own scrollbar instead of zooming the canvas. */
const WHEEL_LOCAL_SCROLL = '.notes-canvas__node-body, pre'

/** True while `element` can still scroll in the wheel's direction. */
function canScrollWithin(element: HTMLElement, deltaX: number, deltaY: number): boolean {
  if (Math.abs(deltaY) >= Math.abs(deltaX) && deltaY !== 0) {
    if (element.scrollHeight <= element.clientHeight + 1) return false
    return deltaY < 0
      ? element.scrollTop > 0
      : element.scrollTop + element.clientHeight < element.scrollHeight - 1
  }
  if (deltaX !== 0) {
    if (element.scrollWidth <= element.clientWidth + 1) return false
    return deltaX < 0
      ? element.scrollLeft > 0
      : element.scrollLeft + element.clientWidth < element.scrollWidth - 1
  }
  return false
}

/**
 * Wheel deltas arrive in pixels, lines or pages depending on the platform /
 * device. Normalise them to pixels so the ~100px step means the same thing for
 * a mouse wheel and a trackpad.
 */
function normalizeWheelDelta(event: WheelEvent): { x: number; y: number } {
  const unit =
    event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? Math.max(1, containerSize.height) : 1
  return { x: event.deltaX * unit, y: event.deltaY * unit }
}

function onWheel(event: WheelEvent): void {
  const target = event.target as HTMLElement | null
  // A card that is being edited owns the wheel: its textarea / row list scrolls
  // natively, so the card scrollbar never fights the canvas zoom.
  if (target?.closest('.notes-canvas__node-input, .notes-canvas__rows.is-editing')) {
    event.stopPropagation()
    wheelAccumulator = 0
    return
  }
  // A long card body or a wide code block scrolls itself first; the canvas
  // zooms once that surface has reached its edge.
  const scroller = target?.closest<HTMLElement>(WHEEL_LOCAL_SCROLL)
  if (scroller && canScrollWithin(scroller, event.deltaX, event.deltaY)) {
    event.stopPropagation()
    wheelAccumulator = 0
    return
  }
  event.preventDefault()
  const delta = normalizeWheelDelta(event)
  // Shift + wheel pans (an escape hatch for trackpads).
  if (event.shiftKey) {
    viewport.x -= delta.y
    viewport.y -= delta.x
    persistViewSoon()
    return
  }
  const dominant = Math.abs(delta.y) >= Math.abs(delta.x) ? delta.y : delta.x
  if (dominant === 0) return
  // One event contributes at most one rung. A page-mode / very fast delta must
  // not leave a surplus that keeps zooming after the user reverses direction.
  const stepDelta = Math.max(
    -WHEEL_STEP_THRESHOLD,
    Math.min(WHEEL_STEP_THRESHOLD, dominant)
  )
  const now = Date.now()
  if (now - wheelLastAt > 300) wheelAccumulator = 0
  wheelLastAt = now
  wheelAccumulator += stepDelta
  if (Math.abs(wheelAccumulator) < WHEEL_STEP_THRESHOLD) return
  const direction: 1 | -1 = wheelAccumulator < 0 ? 1 : -1
  // Consume one threshold towards zero. The previous `-= direction * threshold`
  // grew the accumulator on both sides instead, which latched the wheel to a
  // single zoom direction until the 300 ms pause (the "zoom in, but it zooms
  // out" bug).
  wheelAccumulator += direction * WHEEL_STEP_THRESHOLD
  zoomStepAt(event.clientX, event.clientY, direction)
}

onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
    const observer = new ResizeObserver(() => measure())
    observer.observe(containerRef.value)
    sizeObserver = observer
  }
  if (pendingFit) {
    pendingFit = false
    fitView()
  }
  window.addEventListener('keydown', onWindowKeyDown)
  window.addEventListener('keyup', onWindowKeyUp)
  document.addEventListener('paste', onCanvasPaste)
  document.addEventListener('copy', onCanvasCopy)
})

let sizeObserver: ResizeObserver | null = null

onBeforeUnmount(() => {
  disposed = true
  detachPointerListeners()
  window.removeEventListener('keydown', onLinkKeydown, true)
  window.removeEventListener('keydown', onWindowKeyDown)
  window.removeEventListener('keyup', onWindowKeyUp)
  document.removeEventListener('paste', onCanvasPaste)
  document.removeEventListener('copy', onCanvasCopy)
  sizeObserver?.disconnect()
  sizeObserver = null
  if (persistTimer) clearTimeout(persistTimer)
})

/* ----- selection & dragging --------------------------------------------- */

type CanvasDrag =
  | { kind: 'pan'; startX: number; startY: number; originX: number; originY: number }
  /** Right-button drag: pans once it moves, otherwise the context menu opens. */
  | {
      kind: 'right-pan'
      startX: number
      startY: number
      originX: number
      originY: number
      moved: boolean
    }
  | {
      kind: 'node'
      startX: number
      startY: number
      origins: Map<string, CanvasPoint>
      moved: boolean
    }
  | {
      kind: 'resize'
      startX: number
      startY: number
      nodeId: string
      originWidth: number
      originHeight: number
    }
  | { kind: 'marquee'; startX: number; startY: number; additive: boolean }

let drag: CanvasDrag | null = null

/**
 * A right-drag pans the canvas; the context menu that the browser emits at the
 * end of the same gesture must be swallowed exactly once.
 */
let suppressContextMenu = false
/** A click that ends a card drag must not open an image node. */
let suppressImageClick = false

function setSelection(ids: string[]): void {
  selectedIds.value = [...new Set(ids)]
}

function toggleSelection(id: string): void {
  selectedIds.value = isSelected(id)
    ? selectedIds.value.filter((item) => item !== id)
    : [...selectedIds.value, id]
}

function normalizeScreenRect(start: CanvasPoint, current: CanvasPoint): CanvasRect {
  return {
    x: Math.min(start.x, current.x),
    y: Math.min(start.y, current.y),
    width: Math.abs(current.x - start.x),
    height: Math.abs(current.y - start.y)
  }
}

function marqueeWorldRect(rect: CanvasRect): CanvasRect {
  return {
    x: (rect.x - viewport.x) / viewport.scale,
    y: (rect.y - viewport.y) / viewport.scale,
    width: rect.width / viewport.scale,
    height: rect.height / viewport.scale
  }
}

function applyMarquee(rect: CanvasRect, additive: boolean): void {
  const rects = new Map<string, CanvasRect>()
  for (const node of board.value.nodes) {
    if (hiddenIds.value.has(node.id)) continue
    if (collapseView.value.stubs.has(node.id)) continue
    rects.set(node.id, canvasNodeRect(node))
  }
  const ids = canvasIdsInRect(rects, marqueeWorldRect(rect))
  setSelection(additive ? [...selectedIds.value, ...ids] : ids)
}

function onPointerMove(event: PointerEvent): void {
  if (linking.active) {
    linking.point = toWorld(event.clientX, event.clientY)
    updateLinkTarget(event.clientX, event.clientY)
    return
  }
  if (!drag) return
  const dx = event.clientX - drag.startX
  const dy = event.clientY - drag.startY
  if (drag.kind === 'pan') {
    viewport.x = drag.originX + dx
    viewport.y = drag.originY + dy
    return
  }
  if (drag.kind === 'right-pan') {
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 3) {
      drag.moved = true
      panning.value = true
    }
    if (drag.moved) {
      viewport.x = drag.originX + dx
      viewport.y = drag.originY + dy
    }
    return
  }
  if (drag.kind === 'node') {
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true
    for (const [id, origin] of drag.origins) {
      const node = nodeIndex.value.get(id)
      if (!node) continue
      const nextX = origin.x + dx / viewport.scale
      const nextY = origin.y + dy / viewport.scale
      node.x = Math.round(settings.snapGrid ? snapCanvasValue(nextX) : nextX)
      node.y = Math.round(settings.snapGrid ? snapCanvasValue(nextY) : nextY)
    }
    return
  }
  if (drag.kind === 'resize') {
    const node = nodeIndex.value.get(drag.nodeId)
    if (!node) return
    if (isImageCanvasNode(node)) {
      // Image cards scale as one piece: clamp the factor, then derive the
      // other side so the node keeps the image's aspect ratio.
      const originWidth = Math.max(1, drag.originWidth)
      const originHeight = Math.max(1, drag.originHeight)
      const widthScale = (originWidth + dx / viewport.scale) / originWidth
      const heightScale = (originHeight + dy / viewport.scale) / originHeight
      let scale =
        Math.abs(widthScale - 1) >= Math.abs(heightScale - 1) ? widthScale : heightScale
      const minScale = Math.max(
        CANVAS_NODE_MIN_SIZE / originWidth,
        CANVAS_NODE_MIN_SIZE / originHeight
      )
      const maxScale = Math.min(
        CANVAS_NODE_MAX_SIZE / originWidth,
        CANVAS_NODE_MAX_SIZE / originHeight
      )
      scale = Math.min(maxScale, Math.max(minScale, scale))
      if (originWidth >= originHeight) {
        node.width = Math.round(originWidth * scale)
        node.height = Math.max(1, Math.round(node.width * (originHeight / originWidth)))
      } else {
        node.height = Math.round(originHeight * scale)
        node.width = Math.max(1, Math.round(node.height * (originWidth / originHeight)))
      }
      return
    }
    const nextWidth = Math.max(CANVAS_NODE_MIN_SIZE, drag.originWidth + dx / viewport.scale)
    node.width = Math.round(
      Math.min(
        CANVAS_NODE_MAX_SIZE,
        settings.snapGrid ? Math.max(CANVAS_NODE_MIN_SIZE, snapCanvasValue(nextWidth)) : nextWidth
      )
    )
    // A list card's height always follows its rows; only the width is resizable.
    if (node.type === 'list') {
      node.height = canvasListNodeHeight(listRowsLength(node))
      return
    }
    const nextHeight = Math.max(CANVAS_NODE_MIN_SIZE, drag.originHeight + dy / viewport.scale)
    node.height = Math.round(
      Math.min(
        CANVAS_NODE_MAX_SIZE,
        settings.snapGrid ? Math.max(CANVAS_NODE_MIN_SIZE, snapCanvasValue(nextHeight)) : nextHeight
      )
    )
    return
  }
  marquee.value = normalizeScreenRect(
    { x: drag.startX, y: drag.startY },
    toContainer(event.clientX, event.clientY)
  )
}

function onPointerUp(event: PointerEvent): void {
  detachPointerListeners()
  panning.value = false
  if (linking.active) {
    finishLink(event)
    return
  }
  const active = drag
  drag = null
  if (!active) return
  if (active.kind === 'node') {
    suppressImageClick = active.moved
    if (active.moved) commit()
    return
  }
  if (active.kind === 'resize') {
    commit()
    return
  }
  if (active.kind === 'pan') {
    persistView()
    return
  }
  if (active.kind === 'right-pan') {
    suppressContextMenu = active.moved
    if (active.moved) persistView()
    return
  }
  const rect = marquee.value
  marquee.value = null
  if (!rect) return
  if (rect.width < 3 && rect.height < 3) return
  applyMarquee(rect, active.additive)
}

function attachPointerListeners(): void {
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

function detachPointerListeners(): void {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
}

function startPan(event: PointerEvent): void {
  drag = {
    kind: 'pan',
    startX: event.clientX,
    startY: event.clientY,
    originX: viewport.x,
    originY: viewport.y
  }
  panning.value = true
  attachPointerListeners()
}

function onBackgroundPointerDown(event: PointerEvent): void {
  if (event.button === 2) {
    // Right-drag pans; a right-click without movement opens the menu instead.
    event.preventDefault()
    closeMenu()
    suppressContextMenu = false
    if (editingId.value) commitEditing()
    drag = {
      kind: 'right-pan',
      startX: event.clientX,
      startY: event.clientY,
      originX: viewport.x,
      originY: viewport.y,
      moved: false
    }
    attachPointerListeners()
    return
  }
  if (event.button === 1 || (event.button === 0 && spaceHeld.value)) {
    event.preventDefault()
    closeMenu()
    startPan(event)
    return
  }
  if (event.button !== 0) return
  closeMenu()
  if (editingId.value) commitEditing()
  if (listEditId.value) commitListEdit()
  const additive = event.shiftKey || event.ctrlKey || event.metaKey
  if (!additive) selectedIds.value = []
  const origin = toContainer(event.clientX, event.clientY)
  drag = {
    kind: 'marquee',
    startX: origin.x,
    startY: origin.y,
    additive
  }
  marquee.value = { x: origin.x, y: origin.y, width: 0, height: 0 }
  attachPointerListeners()
}

function onNodePointerDown(event: PointerEvent, node: CanvasNode): void {
  suppressImageClick = false
  if (event.button === 2) {
    event.preventDefault()
    closeMenu()
    suppressContextMenu = false
    if (editingId.value) commitEditing()
    drag = {
      kind: 'right-pan',
      startX: event.clientX,
      startY: event.clientY,
      originX: viewport.x,
      originY: viewport.y,
      moved: false
    }
    attachPointerListeners()
    return
  }
  if (event.button !== 0) return
  // Media, links and controls inside a rendered card keep their own pointer
  // behaviour instead of starting a card drag.
  if (isInteractiveTarget(event.target as HTMLElement | null)) return
  closeMenu()
  if (editingId.value && editingId.value !== node.id) commitEditing()
  if (editingId.value === node.id) return
  if (listEditId.value && listEditId.value !== node.id) commitListEdit()
  if (listEditId.value === node.id) return
  const additive = event.shiftKey || event.ctrlKey || event.metaKey
  if (additive) {
    toggleSelection(node.id)
    return
  }
  if (!isSelected(node.id)) selectedIds.value = [node.id]
  const origins = new Map<string, CanvasPoint>()
  for (const selected of selectedIds.value) {
    const selectedNode = nodeIndex.value.get(selected)
    if (selectedNode) origins.set(selected, { x: selectedNode.x, y: selectedNode.y })
  }
  if (!origins.has(node.id)) origins.set(node.id, { x: node.x, y: node.y })
  drag = {
    kind: 'node',
    startX: event.clientX,
    startY: event.clientY,
    origins,
    moved: false
  }
  attachPointerListeners()
}

function startResize(event: PointerEvent, node: CanvasNode): void {
  if (event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()
  if (!isSelected(node.id)) selectedIds.value = [node.id]
  drag = {
    kind: 'resize',
    startX: event.clientX,
    startY: event.clientY,
    nodeId: node.id,
    originWidth: node.width,
    originHeight: node.height
  }
  attachPointerListeners()
}

/* ----- link targeting ---------------------------------------------------- */

/**
 * Resolves the card under a screen point. The DOM hit test comes first (ports,
 * cards); when the pointer is between cards, the nearest visible card within
 * LINK_SNAP_DISTANCE wins, so a link does not have to be dropped pixel-perfect.
 */
function nodeAtPoint(clientX: number, clientY: number): CanvasNode | null {
  const element = globalThis.document.elementFromPoint(clientX, clientY)
  const hit = element?.closest('[data-canvas-node-id]') as HTMLElement | null
  const hitId = hit?.dataset.canvasNodeId
  if (hitId) {
    const node = nodeIndex.value.get(hitId)
    if (node) return node
  }
  const point = toWorld(clientX, clientY)
  let best: CanvasNode | null = null
  let bestDistance = LINK_SNAP_DISTANCE / viewport.scale
  for (const node of board.value.nodes) {
    if (hiddenIds.value.has(node.id)) continue
    const rect = rectFor(node)
    const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width))
    const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height))
    const distance = Math.hypot(dx, dy)
    if (distance < bestDistance) {
      bestDistance = distance
      best = node
    }
  }
  return best
}

function updateLinkTarget(clientX: number, clientY: number): void {
  const node = nodeAtPoint(clientX, clientY)
  if (!node || node.id === linking.fromId) {
    linkTarget.value = null
    return
  }
  linkTarget.value = {
    nodeId: node.id,
    side: canvasSideTowards(rectFor(node), toWorld(clientX, clientY))
  }
}

function startLink(
  event: PointerEvent,
  node: CanvasNode,
  side: CanvasSide,
  rowId: string | null = null
): void {
  if (event.button !== 0) return
  event.preventDefault()
  closeMenu()
  setSelection([node.id])
  if (editingId.value) commitEditing()
  if (listEditId.value) commitListEdit()
  linking.active = true
  linking.fromId = node.id
  linking.fromSide = side
  linking.rowId = rowId
  linking.point = toWorld(event.clientX, event.clientY)
  linkTarget.value = null
  attachPointerListeners()
  window.addEventListener('keydown', onLinkKeydown, true)
}

function onLinkKeydown(event: KeyboardEvent): void {
  if (!linking.active || event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  cancelLink()
}

function cancelLink(): void {
  linking.active = false
  linking.rowId = null
  linkTarget.value = null
  detachPointerListeners()
  window.removeEventListener('keydown', onLinkKeydown, true)
}

function finishLink(event: PointerEvent): void {
  const fromId = linking.fromId
  const fromSide = linking.fromSide
  const fromRow = linking.rowId
  const target = linkTarget.value
  linking.active = false
  linking.rowId = null
  linkTarget.value = null
  window.removeEventListener('keydown', onLinkKeydown, true)
  const toId = target?.nodeId ?? nodeAtPoint(event.clientX, event.clientY)?.id ?? null
  if (!toId || toId === fromId) return
  const from = nodeIndex.value.get(fromId)
  const to = nodeIndex.value.get(toId)
  if (!from || !to) return
  const duplicate = board.value.edges.some(
    (edge) =>
      edge.fromNode === fromId &&
      edge.toNode === toId &&
      (edge.fromRow ?? null) === (fromRow ?? null)
  )
  if (duplicate) return
  const toRect = rectFor(to)
  const toSide = target?.side ?? canvasSideTowards(toRect, toWorld(event.clientX, event.clientY))
  board.value.edges.push({
    id: createCanvasId(),
    fromNode: fromId,
    toNode: toId,
    fromSide,
    toSide,
    toEnd: 'arrow',
    ...(fromRow ? { fromRow } : {})
  })
  commit()
}

/* ----- keyboard ---------------------------------------------------------- */

function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element) return false
  const tag = element.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || element.isContentEditable === true
}

function deleteSelected(): void {
  if (selectedIds.value.length === 0) return
  const removing = new Set(selectedIds.value)
  releaseStashesWhere(
    (stash) => removing.has(stash.nodeId) || stash.items.some((item) => removing.has(item.id))
  )
  board.value.nodes = board.value.nodes.filter((node) => !removing.has(node.id))
  board.value.edges = board.value.edges.filter(
    (edge) => !removing.has(edge.fromNode) && !removing.has(edge.toNode)
  )
  collapsed.value = collapsed.value.filter((id) => !removing.has(id))
  selectedIds.value = []
  commit()
}

/* ----- copy / paste ------------------------------------------------------ */

function cloneCanvasRecord<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * Pure image selections are represented as `files/ref` lines on the OS
 * clipboard. The canvas token still preserves the card snapshot; Markdown
 * paste resolves those refs into the image nodes without importing a second
 * copy of the Files asset.
 */
function imageNodeClipboardRefs(nodes: readonly CanvasNode[]): string[] | null {
  if (nodes.length === 0) return null
  const refs: string[] = []
  for (const node of nodes) {
    if (!isImageCanvasNode(node)) return null
    const ref = node.file?.trim() ?? ''
    if (!parseFilesRefPath(ref)) return null
    refs.push(ref)
  }
  return refs
}

/** Copies the current selection plus the links that stay inside it. */
function copySelectedNodes(
  source: 'keyboard' | 'menu' | 'duplicate' = 'keyboard'
): boolean {
  if (selectedIds.value.length === 0) return false
  const ids = new Set(selectedIds.value)
  const nodes = board.value.nodes.filter((node) => ids.has(node.id))
  if (nodes.length === 0) return false
  writeCanvasClipboard({
    token: createCanvasId(),
    path: activePath.value,
    nodes: nodes.map((node) => cloneCanvasRecord(node)),
    edges: board.value.edges
      .filter((edge) => ids.has(edge.fromNode) && ids.has(edge.toNode))
      .map((edge) => cloneCanvasRecord(edge)),
    tokenless: source !== 'keyboard'
  })
  hasNodeClipboard.value = true
  pasteGeneration = 0
  return true
}

/**
 * The `copy` event is the only place that can write to the OS clipboard. Cards
 * are copied to `application/x-ditto-canvas` plus an HTML marker so the next
 * paste can recognise the copy and use the in-memory payload. A real text
 * selection inside a card preview keeps the native copy behaviour.
 */
function onCanvasCopy(event: ClipboardEvent): void {
  if (editingId.value || listEditId.value) return
  if (isTypingTarget(event.target)) return
  if (selectedIds.value.length === 0) return
  const target = event.target as Node | null
  if (
    target &&
    target !== document &&
    target !== document.body &&
    !containerRef.value?.contains(target)
  ) {
    return
  }
  const selection = window.getSelection()
  if (selection && !selection.isCollapsed && selection.toString().trim()) {
    const anchor = selection.anchorNode
    if (anchor && containerRef.value?.contains(anchor)) return
  }
  if (!copySelectedNodes('keyboard')) return
  const clipboard = readCanvasClipboard()
  const token = clipboard?.token
  if (!token) return
  event.preventDefault()
  event.clipboardData?.setData('application/x-ditto-canvas', token)
  event.clipboardData?.setData('text/html', `<!--ditto-canvas:${token}-->`)
  // Keep a non-empty plain-text entry so the clipboard is a valid write on
  // every platform. Pure image selections expose their Files refs so a
  // Markdown paste can resolve the images; the card payload itself stays in
  // memory.
  const count = clipboard?.nodes.length ?? 0
  const imageRefs = clipboard ? imageNodeClipboardRefs(clipboard.nodes) : null
  event.clipboardData?.setData(
    'text/plain',
    imageRefs
      ? imageRefs.join('\n')
      : count > 1
        ? `Ditto canvas cards (${count})`
        : 'Ditto canvas card'
  )
}

/** Token written by `onCanvasCopy`; empty for any non-card clipboard content. */
function clipboardCanvasToken(data: DataTransfer | null): string {
  if (!data) return ''
  const direct = data.getData('application/x-ditto-canvas')
  if (direct) return direct
  const html = data.getData('text/html')
  const fromHtml = /ditto-canvas:([0-9a-z]+)/i.exec(html)?.[1]
  if (fromHtml) return fromHtml
  // Menu copy has no clipboardData event; its plain text carries the marker
  // alongside the Files refs so Canvas paste can still match the snapshot.
  return /ditto-canvas:([0-9a-z]+)/i.exec(data.getData('text/plain'))?.[1] ?? ''
}

/** Menu entry: copy the node / multi-selection without an OS clipboard event. */
function copyFromMenu(): void {
  closeMenu()
  if (copySelectedNodes('menu')) {
    // Menu copy cannot populate `clipboardData`; menu / keyboard paste use the
    // in-memory snapshot, while the next native Ctrl+C overwrites it with a
    // token as usual.
    hasNodeClipboard.value = true
    const clipboard = readCanvasClipboard()
    const imageRefs = clipboard ? imageNodeClipboardRefs(clipboard.nodes) : null
    if (clipboard && imageRefs) {
      // Keep the token marker so Canvas paste still restores the snapshot,
      // while Markdown paste resolves the refs into image nodes.
      const pending = window.ditto?.clipboard?.writeText(
        `<!--ditto-canvas:${clipboard.token}-->\n${imageRefs.join('\n')}`
      )
      if (pending) void pending.catch(() => {})
    }
  }
}

/** Menu entry: paste the in-session card snapshot. */
function pasteFromMenu(): void {
  closeMenu()
  pasteNodes()
}

/**
 * `Ctrl`/`Cmd`+`D`: duplicate the selection at the current pointer. When the
 * pointer stays in the same grid cell, each further duplicate steps one cell so
 * the copies do not stack.
 */
function duplicateSelectedNodes(): void {
  if (selectedIds.value.length === 0) return
  const anchor = pointerWorldPoint()
  if (anchor) {
    const key = `${Math.round(anchor.x / CANVAS_GRID_SIZE)}:${Math.round(anchor.y / CANVAS_GRID_SIZE)}`
    if (key === duplicatePointerKey) duplicateStep += 1
    else {
      duplicatePointerKey = key
      duplicateStep = 0
    }
  }
  if (!copySelectedNodes('duplicate')) return
  pasteNodes({ anchor, step: anchor ? duplicateStep : undefined })
}

/**
 * Pastes the clipboard snapshot with fresh node / edge / row ids. When the
 * pointer is over the canvas the copied bounds are centred on it, so a copy
 * lands where the user is looking instead of at the source position. Repeated
 * pastes at one pointer cascade by a grid cell. Without a pointer the previous
 * rules apply: a same-canvas paste cascades from the original position, and a
 * paste into another canvas is centred in the viewport. Pasting is one document
 * mutation and therefore one undo step.
 */
function pasteNodes(options: { anchor?: CanvasPoint | null; step?: number } = {}): boolean {
  const clipboard = readCanvasClipboard()
  if (!clipboard || clipboard.nodes.length === 0) return false
  if (editingId.value) commitEditing()
  if (listEditId.value) commitListEdit()
  const capacity = CANVAS_MAX_NODES - board.value.nodes.length
  if (capacity <= 0) return false
  const sourceNodes = clipboard.nodes.slice(0, capacity)
  const bounds = canvasContentBounds(sourceNodes.map((node) => canvasNodeRect(node)))
  const anchor = options.anchor !== undefined ? options.anchor : pointerWorldPoint()

  if (pasteToken !== clipboard.token) {
    pasteToken = clipboard.token
    pasteGeneration = 0
    pasteBaseX = 0
    pasteBaseY = 0
    if (!anchor && clipboard.path !== activePath.value && bounds) {
      const centerX = (containerSize.width / 2 - viewport.x) / viewport.scale
      const centerY = (containerSize.height / 2 - viewport.y) / viewport.scale
      pasteBaseX = centerX - (bounds.x + bounds.width / 2)
      pasteBaseY = centerY - (bounds.y + bounds.height / 2)
    }
  }
  if (anchor) {
    const key = `${Math.round(anchor.x / CANVAS_GRID_SIZE)}:${Math.round(anchor.y / CANVAS_GRID_SIZE)}`
    if (key !== pastePointerKey) {
      pastePointerKey = key
      pasteGeneration = 0
    }
  }

  const step = options.step ?? pasteGeneration
  const offsetX = anchor
    ? anchor.x - (bounds ? bounds.x + bounds.width / 2 : 0) + CANVAS_GRID_SIZE * step
    : pasteBaseX + CANVAS_GRID_SIZE * (step + 1)
  const offsetY = anchor
    ? anchor.y - (bounds ? bounds.y + bounds.height / 2 : 0) + CANVAS_GRID_SIZE * step
    : pasteBaseY + CANVAS_GRID_SIZE * (step + 1)

  const usedNodeIds = new Set(board.value.nodes.map((node) => node.id))
  const nodeIdMap = new Map<string, string>()
  const rowIdMap = new Map<string, string>()
  const nodes = sourceNodes.map((source) => {
    const node = cloneCanvasRecord(source)
    let id = createCanvasId()
    while (usedNodeIds.has(id)) id = createCanvasId()
    usedNodeIds.add(id)
    nodeIdMap.set(source.id, id)
    node.id = id
    node.x = Math.round(source.x + offsetX)
    node.y = Math.round(source.y + offsetY)
    if (settings.snapGrid) {
      node.x = snapCanvasValue(node.x)
      node.y = snapCanvasValue(node.y)
    }
    if (Array.isArray(node.rows)) {
      node.rows = node.rows.map((row) => {
        const nextRow = { ...row, id: createCanvasId() }
        rowIdMap.set(row.id, nextRow.id)
        return nextRow
      })
    }
    return node
  })

  const usedEdgeIds = new Set(board.value.edges.map((edge) => edge.id))
  const edgeCapacity = Math.max(0, CANVAS_MAX_EDGES - board.value.edges.length)
  const edges: CanvasEdge[] = []
  for (const source of clipboard.edges) {
    if (edges.length >= edgeCapacity) break
    const fromNode = nodeIdMap.get(source.fromNode)
    const toNode = nodeIdMap.get(source.toNode)
    if (!fromNode || !toNode) continue
    const edge = cloneCanvasRecord(source)
    let id = createCanvasId()
    while (usedEdgeIds.has(id)) id = createCanvasId()
    usedEdgeIds.add(id)
    edge.id = id
    edge.fromNode = fromNode
    edge.toNode = toNode
    if (edge.fromRow) {
      const rowId = rowIdMap.get(edge.fromRow)
      if (rowId) edge.fromRow = rowId
      else delete edge.fromRow
    }
    edges.push(edge)
  }

  board.value.nodes.push(...nodes)
  board.value.edges.push(...edges)
  selectedIds.value = nodes.map((node) => node.id)
  if (options.step === undefined) pasteGeneration += 1
  closeMenu()
  commit()
  return true
}

function onWindowKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    if (listEditId.value) {
      cancelListEdit()
      return
    }
    if (editingId.value) {
      cancelEditing()
      return
    }
    if (selectedIds.value.length > 0) {
      selectedIds.value = []
      return
    }
    return
  }
  // Document history. While a text editor / textarea has focus its own undo
  // stack owns Ctrl+Z, so the canvas only reacts when the canvas has focus.
  const mod = event.ctrlKey || event.metaKey
  if (
    mod &&
    !event.altKey &&
    !isTypingTarget(event.target) &&
    !editingId.value &&
    !listEditId.value
  ) {
    const key = event.key.toLowerCase()
    if (key === 'z') {
      event.preventDefault()
      if (event.shiftKey) redo()
      else undo()
      return
    }
    if (key === 'y') {
      event.preventDefault()
      redo()
      return
    }
    if (key === 'd' && selectedIds.value.length > 0) {
      event.preventDefault()
      duplicateSelectedNodes()
      return
    }
    // Card copy lives in the `copy` event handler: it needs clipboardData to
    // tag the OS clipboard, so it cannot run from keydown.
  }
  if (isTypingTarget(event.target) || editingId.value) return
  if (event.code === 'Space' && !spaceHeld.value) {
    spaceHeld.value = true
    event.preventDefault()
    return
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && selectedIds.value.length > 0) {
    event.preventDefault()
    deleteSelected()
  }
}

function onWindowKeyUp(event: KeyboardEvent): void {
  if (event.code === 'Space') spaceHeld.value = false
}

/* ----- minimap ----------------------------------------------------------- */

function minimapToWorld(clientX: number, clientY: number): CanvasPoint | null {
  const svg = minimapSvgRef.value
  const matrix = svg?.getScreenCTM?.()
  if (!svg || !matrix) return null
  const point = svg.createSVGPoint()
  point.x = clientX
  point.y = clientY
  const world = point.matrixTransform(matrix.inverse())
  return { x: world.x, y: world.y }
}

function centerOnWorld(point: CanvasPoint): void {
  viewport.x = containerSize.width / 2 - point.x * viewport.scale
  viewport.y = containerSize.height / 2 - point.y * viewport.scale
  persistViewSoon()
}

let minimapDragging = false

function onMinimapPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()
  minimapDragging = true
  const point = minimapToWorld(event.clientX, event.clientY)
  if (point) centerOnWorld(point)
  window.addEventListener('pointermove', onMinimapPointerMove)
  window.addEventListener('pointerup', onMinimapPointerUp)
}

function onMinimapPointerMove(event: PointerEvent): void {
  if (!minimapDragging) return
  const point = minimapToWorld(event.clientX, event.clientY)
  if (point) centerOnWorld(point)
}

function onMinimapPointerUp(): void {
  minimapDragging = false
  window.removeEventListener('pointermove', onMinimapPointerMove)
  window.removeEventListener('pointerup', onMinimapPointerUp)
  persistView()
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onMinimapPointerMove)
  window.removeEventListener('pointerup', onMinimapPointerUp)
})

/* ----- editing ----------------------------------------------------------- */

/** WYSIWYG is the default card edit mode; SOURCE is the raw-Markdown fallback. */
type CanvasCardEditMode = 'wysiwyg' | 'source'
const cardEditMode = ref<CanvasCardEditMode>('wysiwyg')

function startEditing(node: CanvasNode): void {
  if (node.type !== 'text') return
  closeMenu()
  setSelection([node.id])
  editingId.value = node.id
  editingText.value = typeof node.text === 'string' ? node.text : ''
  cardEditMode.value = 'wysiwyg'
  // The source textarea lives inside a v-for, so a template ref would be an
  // array; resolve it from the canvas container instead. The WYSIWYG editor
  // focuses itself on mount.
  void nextTick(() => {
    containerRef.value
      ?.querySelector<HTMLTextAreaElement>('.notes-canvas__node-input')
      ?.focus()
  })
}

function setCardEditMode(mode: CanvasCardEditMode): void {
  if (!editingId.value || cardEditMode.value === mode) return
  cardEditMode.value = mode
  // The WYSIWYG editor focuses itself on mount; the source textarea needs a nudge.
  if (mode === 'source') {
    void nextTick(() => {
      containerRef.value
        ?.querySelector<HTMLTextAreaElement>('.notes-canvas__node-input')
        ?.focus()
    })
  }
}

function commitEditing(): void {
  const id = editingId.value
  if (!id) return
  editingId.value = null
  const node = nodeIndex.value.get(id)
  if (!node) return
  const next = editingText.value
  if ((typeof node.text === 'string' ? node.text : '') === next) return
  node.text = next
  commit()
}

function cancelEditing(): void {
  editingId.value = null
}

function onEditorKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    cancelEditing()
    return
  }
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    commitEditing()
  }
}

/* ----- list cards -------------------------------------------------------- */

function listRows(node: CanvasNode): CanvasListRow[] {
  return Array.isArray(node.rows) ? node.rows : []
}

function listRowsLength(node: CanvasNode): number {
  return Array.isArray(node.rows) ? node.rows.length : 0
}

function rowPortTop(index: number): number {
  return (
    CANVAS_LIST_HEADER_HEIGHT +
    index * CANVAS_LIST_ROW_HEIGHT +
    CANVAS_LIST_ROW_HEIGHT / 2 -
    13
  )
}

function focusRowInput(index: number): void {
  void nextTick(() => {
    containerRef.value
      ?.querySelectorAll<HTMLInputElement>('.notes-canvas__row-input')
      [index]?.focus()
  })
}

function startListEdit(node: CanvasNode, rowIndex = -1): void {
  if (node.type !== 'list') return
  closeMenu()
  setSelection([node.id])
  if (editingId.value) commitEditing()
  listEditId.value = node.id
  listDraft.value = listRows(node).map((row) => ({ ...row }))
  if (listDraft.value.length === 0) {
    listDraft.value = [{ id: createCanvasId(), text: '' }]
  }
  focusRowInput(rowIndex >= 0 ? Math.min(rowIndex, listDraft.value.length - 1) : 0)
}

function syncListHeight(): void {
  const id = listEditId.value
  const node = id ? nodeIndex.value.get(id) : null
  if (node) node.height = canvasListNodeHeight(listDraft.value.length)
}

function commitListEdit(): void {
  const id = listEditId.value
  if (!id) return
  const node = nodeIndex.value.get(id)
  listEditId.value = null
  if (!node) {
    listDraft.value = []
    return
  }
  const rows = listDraft.value.map((row) => ({
    id: row.id,
    text: row.text.slice(0, 500)
  }))
  if (rows.length === 0) rows.push({ id: createCanvasId(), text: '' })
  listDraft.value = []

  // Rows removed in this edit take their outgoing links with them.
  const kept = new Set(rows.map((row) => row.id))
  const removed = new Set(listRows(node).map((row) => row.id))
  for (const rowId of kept) removed.delete(rowId)
  if (removed.size > 0) {
    releaseStashesWhere(
      (stash) => stash.nodeId === node.id && removed.has(stash.rowId)
    )
    board.value.edges = board.value.edges.filter(
      (edge) =>
        !(edge.fromNode === node.id && edge.fromRow && removed.has(edge.fromRow))
    )
  }

  const nextHeight = canvasListNodeHeight(rows.length)
  const changed =
    JSON.stringify(listRows(node)) !== JSON.stringify(rows) || node.height !== nextHeight
  node.rows = rows
  node.height = nextHeight
  if (changed) commit()
}

function cancelListEdit(): void {
  listEditId.value = null
  listDraft.value = []
}

function onRowInput(index: number, event: Event): void {
  const row = listDraft.value[index]
  if (!row) return
  row.text = (event.target as HTMLInputElement).value
}

function onRowKeydown(event: KeyboardEvent, index: number): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    cancelListEdit()
    return
  }
  if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
    event.preventDefault()
    listDraft.value.splice(index + 1, 0, { id: createCanvasId(), text: '' })
    syncListHeight()
    focusRowInput(index + 1)
    return
  }
  if (
    (event.key === 'Backspace' || event.key === 'Delete') &&
    !listDraft.value[index]?.text &&
    listDraft.value.length > 1
  ) {
    event.preventDefault()
    listDraft.value.splice(index, 1)
    syncListHeight()
    focusRowInput(Math.max(0, index - 1))
  }
}

function addRow(): void {
  listDraft.value.push({ id: createCanvasId(), text: '' })
  syncListHeight()
  focusRowInput(listDraft.value.length - 1)
}


/** Centre the viewport on a node and select it; expands a collapsed parent. */
function focusNode(id: string): void {
  const node = nodeIndex.value.get(id)
  if (!node) return
  // A card folded into a list row is hidden entirely; release that stash first
  // so the jump lands on the real card.
  const folded = stashes.value.find((stash) => stash.items.some((item) => item.id === id))
  if (folded) {
    if (releaseStash(folded)) commit()
    else persistView()
  }
  const hiding = collapsed.value.filter((rootId) =>
    canvasDescendants(board.value.edges, rootId).has(id)
  )
  if (hiding.length > 0) {
    const removing = new Set(hiding)
    collapsed.value = collapsed.value.filter((rootId) => !removing.has(rootId))
    persistView()
  }
  setSelection([id])
  const rect = containerRef.value?.getBoundingClientRect()
  if (!rect) return
  const center = canvasNodeCenter(canvasNodeRect(node))
  viewport.x = rect.width / 2 - center.x * viewport.scale
  viewport.y = rect.height / 2 - center.y * viewport.scale
  persistViewSoon()
}

/* ----- menus ------------------------------------------------------------- */

function closeMenu(): void {
  menu.open = false
}

function openMenuAt(
  event: MouseEvent,
  kind: CanvasMenuState['kind'],
  nodeId: string | null = null,
  edgeId: string | null = null
): void {
  event.preventDefault()
  event.stopPropagation()
  menu.open = true
  menu.kind = kind
  menu.x = event.clientX
  menu.y = event.clientY
  menu.nodeId = nodeId
  menu.edgeId = edgeId
}

function consumeContextMenuSuppression(): boolean {
  if (!suppressContextMenu) return false
  suppressContextMenu = false
  return true
}

function onBackgroundContextMenu(event: MouseEvent): void {
  event.preventDefault()
  if (consumeContextMenuSuppression()) return
  if (editingId.value) commitEditing()
  openMenuAt(event, 'canvas')
}

function onNodeContextMenu(event: MouseEvent, node: CanvasNode): void {
  event.preventDefault()
  if (consumeContextMenuSuppression()) return
  if (!isSelected(node.id)) setSelection([node.id])
  openMenuAt(event, 'node', node.id)
}

function onEdgeContextMenu(event: MouseEvent, edge: CanvasEdge): void {
  event.preventDefault()
  if (consumeContextMenuSuppression()) return
  openMenuAt(event, 'edge', null, edge.id)
}

function addCard(point?: CanvasPoint): void {
  const target =
    point ?? {
      x: (containerSize.width / 2 - viewport.x) / viewport.scale,
      y: (containerSize.height / 2 - viewport.y) / viewport.scale
    }
  const node = createTextCanvasNode(target, new Set(board.value.nodes.map((item) => item.id)))
  if (settings.snapGrid) {
    node.x = snapCanvasValue(node.x)
    node.y = snapCanvasValue(node.y)
    node.width = snapCanvasValue(node.width)
    node.height = snapCanvasValue(node.height)
  }
  board.value.nodes.push(node)
  commit()
  closeMenu()
  void nextTick(() => startEditing(node))
}

function addListCard(point?: CanvasPoint): void {
  if (listEditId.value) commitListEdit()
  if (editingId.value) commitEditing()
  const target =
    point ?? {
      x: (containerSize.width / 2 - viewport.x) / viewport.scale,
      y: (containerSize.height / 2 - viewport.y) / viewport.scale
    }
  const node = createListNode(target, new Set(board.value.nodes.map((item) => item.id)))
  if (settings.snapGrid) {
    node.x = snapCanvasValue(node.x)
    node.y = snapCanvasValue(node.y)
    node.width = snapCanvasValue(node.width)
  }
  board.value.nodes.push(node)
  commit()
  closeMenu()
  void nextTick(() => startListEdit(node))
}

function addCardFromMenu(): void {
  addCard(toWorld(menu.x, menu.y))
}

function addListFromMenu(): void {
  addListCard(toWorld(menu.x, menu.y))
}

/** Natural pixel size of an image `files/ref`, resolved through the asset URL. */
function loadImageNaturalSize(ref: string): Promise<{ width: number; height: number } | null> {
  const id = parseFilesRefPath(ref)
  if (!id) return Promise.resolve(null)
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      const width = image.naturalWidth
      const height = image.naturalHeight
      resolve(width > 0 && height > 0 ? { width, height } : null)
    }
    image.onerror = () => resolve(null)
    image.src = filesProtocolUrl(id)
  })
}

/**
 * Size an image node from its natural ratio and a target longest side. The
 * short side is kept at least at the global node minimum.
 */
function imageNodeSizeForLongestSide(
  natural: { width: number; height: number },
  longestSide: number
): {
  width: number
  height: number
} {
  let scale = longestSide / Math.max(natural.width, natural.height)
  const shortSide = Math.min(natural.width, natural.height)
  if (shortSide * scale < CANVAS_NODE_MIN_SIZE) scale = CANVAS_NODE_MIN_SIZE / shortSide
  scale = Math.min(scale, CANVAS_NODE_MAX_SIZE / Math.max(natural.width, natural.height))
  return {
    width: Math.min(
      CANVAS_NODE_MAX_SIZE,
      Math.max(CANVAS_NODE_MIN_SIZE, Math.round(natural.width * scale))
    ),
    height: Math.min(
      CANVAS_NODE_MAX_SIZE,
      Math.max(CANVAS_NODE_MIN_SIZE, Math.round(natural.height * scale))
    )
  }
}

/** New image cards fit the default card footprint. */
function fitImageNodeSize(natural: { width: number; height: number }): {
  width: number
  height: number
} {
  return imageNodeSizeForLongestSide(natural, CANVAS_DEFAULT_NODE_WIDTH)
}

/**
 * Existing image nodes written before the aspect-ratio rule (or added by AI)
 * are corrected once when the canvas loads, keeping their current longest side.
 */
async function normalizeImageNodeAspects(expectedText: string): Promise<void> {
  const targets = board.value.nodes
    .filter((node) => isImageCanvasNode(node) && typeof node.file === 'string')
    .map((node) => ({
      id: node.id,
      file: node.file as string,
      width: node.width,
      height: node.height
    }))
  if (targets.length === 0) return

  const updates: { id: string; width: number; height: number; fromWidth: number; fromHeight: number }[] =
    []
  for (const target of targets) {
    const natural = await loadImageNaturalSize(target.file)
    if (disposed) return
    if (!natural) continue
    const size = imageNodeSizeForLongestSide(
      natural,
      Math.max(target.width, target.height)
    )
    if (size.width === target.width && size.height === target.height) continue
    updates.push({
      id: target.id,
      ...size,
      fromWidth: target.width,
      fromHeight: target.height
    })
  }
  if (disposed || updates.length === 0) return
  if (lastSerialized.value !== expectedText) return
  if (drag || editingId.value || listEditId.value || linking.active) return

  const byId = new Map(updates.map((update) => [update.id, update]))
  let changed = false
  for (const node of board.value.nodes) {
    const update = byId.get(node.id)
    if (!update || !isImageCanvasNode(node)) continue
    // The user changed this node while the images were loading.
    if (node.width !== update.fromWidth || node.height !== update.fromHeight) continue
    node.width = update.width
    node.height = update.height
    changed = true
  }
  if (!changed) return
  const text = serializeCanvasDocument(board.value)
  lastSerialized.value = text
  updateDocumentDraft(props.documentId, text)
}

/** Adds a `file` node for a Notes document or a Files image reference. */
function addFileNode(
  point: CanvasPoint,
  file: string,
  title?: string,
  imageSize?: { width: number; height: number }
): void {
  if (editingId.value) commitEditing()
  if (listEditId.value) commitListEdit()
  const node = createFileCanvasNode(
    point,
    new Set(board.value.nodes.map((item) => item.id)),
    file,
    title
  )
  if (imageSize) {
    node.width = imageSize.width
    node.height = imageSize.height
  }
  if (settings.snapGrid) {
    node.x = snapCanvasValue(node.x)
    node.y = snapCanvasValue(node.y)
    // An image node's size must stay proportional; only its position snaps.
    if (!imageSize) {
      node.width = snapCanvasValue(node.width)
      node.height = snapCanvasValue(node.height)
    }
  }
  board.value.nodes.push(node)
  setSelection([node.id])
  commit()
}

function referenceDocumentFromMenu(): void {
  const point = toWorld(menu.x, menu.y)
  closeMenu()
  documentPicker.point = point
  documentPicker.open = true
}

function insertDocumentFromPicker(payload: { path: string; title: string }): void {
  documentPicker.open = false
  addFileNode(documentPicker.point, payload.path, payload.title)
}

function insertImageFromMenu(): void {
  const point = toWorld(menu.x, menu.y)
  closeMenu()
  imagePicker.point = point
  imagePicker.open = true
}

async function insertImageFromPicker(entry: FilesEntry): Promise<void> {
  imagePicker.open = false
  const point = imagePicker.point
  const file = filesRefPath({ id: entry.id, ext: entry.ext })
  const natural = await loadImageNaturalSize(file)
  if (disposed) return
  addFileNode(
    point,
    file,
    undefined,
    natural ? fitImageNodeSize(natural) : undefined
  )
}

/**
 * Pasting one or more images creates image cards directly (one undo step).
 * Multiple images are laid out in one horizontal strip centred on `center`.
 */
async function addImageNodesFromFiles(files: MediaFile[], center: CanvasPoint): Promise<void> {
  const imageFiles = files.filter((file) => mediaKind(file) === 'image')
  if (imageFiles.length === 0) return
  if (editingId.value) commitEditing()
  if (listEditId.value) commitListEdit()

  const prepared: { file: string; width: number; height: number }[] = []
  for (const file of imageFiles) {
    const ref = mediaRef(file)
    const natural = await loadImageNaturalSize(ref)
    if (disposed) return
    const size = natural
      ? fitImageNodeSize(natural)
      : { width: CANVAS_DEFAULT_NODE_WIDTH, height: CANVAS_DEFAULT_NODE_HEIGHT }
    prepared.push({ file: ref, ...size })
  }
  if (prepared.length === 0) return

  const gap = CANVAS_GRID_SIZE
  const totalWidth =
    prepared.reduce((sum, item) => sum + item.width, 0) + gap * (prepared.length - 1)
  const maxHeight = Math.max(...prepared.map((item) => item.height))
  let startX = center.x - totalWidth / 2
  let startY = center.y - maxHeight / 2
  if (settings.snapGrid) {
    startX = snapCanvasValue(startX)
    startY = snapCanvasValue(startY)
  }

  const ids = new Set(board.value.nodes.map((item) => item.id))
  const nodes: CanvasNode[] = []
  let x = startX
  for (const item of prepared) {
    const node = createFileCanvasNode(
      { x, y: startY + (maxHeight - item.height) / 2 },
      ids,
      item.file
    )
    node.width = item.width
    node.height = item.height
    ids.add(node.id)
    nodes.push(node)
    x += item.width + gap
  }
  board.value.nodes.push(...nodes)
  setSelection(nodes.map((node) => node.id))
  commit()
}

function addMediaCard(point: CanvasPoint, markdown: string): void {
  if (editingId.value) commitEditing()
  if (listEditId.value) commitListEdit()
  const node = createTextCanvasNode(point, new Set(board.value.nodes.map((item) => item.id)))
  node.text = markdown
  if (settings.snapGrid) {
    node.x = snapCanvasValue(node.x)
    node.y = snapCanvasValue(node.y)
    node.width = snapCanvasValue(node.width)
    node.height = snapCanvasValue(node.height)
  }
  board.value.nodes.push(node)
  commit()
  void nextTick(() => startEditing(node))
}

function onCanvasDragOver(event: DragEvent): void {
  if (!hasMediaTransfer(event.dataTransfer)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

async function onCanvasDrop(event: DragEvent): Promise<void> {
  if (!hasMediaTransfer(event.dataTransfer)) return
  event.preventDefault()
  event.stopPropagation()
  let files: MediaFile[] = []
  try {
    files = await resolveMediaFiles(event.dataTransfer)
  } catch (error) {
    console.warn('[ditto] canvas media drop failed', error)
    return
  }
  if (files.length === 0) return
  const markdown = mediaMarkdown(files)
  const card = (event.target as HTMLElement | null)?.closest<HTMLElement>(
    '[data-canvas-node-id]'
  )
  const node = card
    ? board.value.nodes.find((item) => item.id === card.dataset.canvasNodeId)
    : null
  if (node && node.type === 'text' && editingId.value !== node.id) {
    if (editingId.value) commitEditing()
    node.text = [(node.text ?? '').trimEnd(), markdown].filter(Boolean).join('\n\n')
    commit()
    return
  }
  addMediaCard(toWorld(event.clientX, event.clientY), markdown)
}

async function onCanvasPaste(event: ClipboardEvent): Promise<void> {
  if (editingId.value || listEditId.value) return
  const target = event.target as HTMLElement | null
  if (
    target &&
    (target.closest?.('.notes-canvas__card-editor, .notes-canvas__node-input') ||
      target.isContentEditable ||
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA')
  ) {
    return
  }
  if (
    target &&
    target !== document.body &&
    !containerRef.value?.contains(target)
  ) {
    return
  }
  const token = clipboardCanvasToken(event.clipboardData)
  const clipboard = readCanvasClipboard()
  if (token) {
    // The OS clipboard identifies a card copy. Paste only when the in-memory
    // payload belongs to the same token; another window / session has none.
    if (clipboard?.token === token && pasteNodes()) event.preventDefault()
    return
  }
  if (
    clipboard?.tokenless &&
    !hasMediaTransfer(event.clipboardData) &&
    !hasClipboardImage(event.clipboardData)
  ) {
    // A menu copy cannot populate `clipboardData`; its explicit paste still
    // uses the in-memory snapshot unless the OS clipboard holds real media.
    if (pasteNodes()) event.preventDefault()
    return
  }
  const center = viewportCenterPoint()
  if (hasClipboardImage(event.clipboardData)) {
    event.preventDefault()
    let files: MediaFile[] = []
    try {
      files = await importClipboardImageFiles()
    } catch (error) {
      console.warn('[ditto] canvas clipboard image paste failed', error)
      return
    }
    if (files.length === 0) return
    await addImageNodesFromFiles(files, center)
    return
  }
  if (!hasMediaTransfer(event.clipboardData)) return
  event.preventDefault()
  let files: MediaFile[] = []
  try {
    files = await resolveMediaFiles(event.clipboardData)
  } catch (error) {
    console.warn('[ditto] canvas media paste failed', error)
    return
  }
  if (files.length === 0) return
  const images = files.filter((file) => mediaKind(file) === 'image')
  const others = files.filter((file) => mediaKind(file) !== 'image')
  if (images.length > 0) {
    await addImageNodesFromFiles(images, center)
    if (disposed) return
  }
  if (others.length > 0) addMediaCard(center, mediaMarkdown(others))
}

/** `EDIT` in the node menu: text cards edit Markdown, list cards edit rows. */
function editFromMenu(): void {
  const node = menu.nodeId ? nodeIndex.value.get(menu.nodeId) : null
  closeMenu()
  if (!node) return
  if (node.type === 'list') startListEdit(node)
  else if (node.type === 'text') startEditing(node)
}

/**
 * `COLLAPSE LIST` collapses every subtree the list card points at: one
 * `COLLAPSE DOWNSTREAM` per outgoing link, in a single action. Targets that are
 * already collapsed stay as stubs, exactly like the per-link command.
 */
function collapseListFromMenu(): void {
  const id = menu.nodeId
  closeMenu()
  if (!id) return
  const node = nodeIndex.value.get(id)
  if (!node || node.type !== 'list') return
  const roots = new Set(
    board.value.edges.filter((edge) => edge.fromNode === node.id).map((edge) => edge.toNode)
  )
  const next = [...roots].filter((rootId) => !collapsed.value.includes(rootId))
  if (next.length === 0) return
  collapsed.value = [...collapsed.value, ...next]
  persistView()
}

function deleteNodeFromMenu(): void {
  const id = menu.nodeId
  closeMenu()
  if (!id) return
  const removing = isSelected(id) && selectedIds.value.length > 1 ? new Set(selectedIds.value) : new Set([id])
  releaseStashesWhere(
    (stash) => removing.has(stash.nodeId) || stash.items.some((item) => removing.has(item.id))
  )
  board.value.nodes = board.value.nodes.filter((node) => !removing.has(node.id))
  board.value.edges = board.value.edges.filter(
    (edge) => !removing.has(edge.fromNode) && !removing.has(edge.toNode)
  )
  collapsed.value = collapsed.value.filter((item) => !removing.has(item))
  selectedIds.value = []
  commit()
}

function deleteEdgeFromMenu(): void {
  const id = menu.edgeId
  closeMenu()
  if (!id) return
  board.value.edges = board.value.edges.filter((edge) => edge.id !== id)
  commit()
}

function collapseFromMenu(): void {
  const id = menu.edgeId
  closeMenu()
  const edge = id ? board.value.edges.find((item) => item.id === id) : null
  if (!edge) return
  if (collapsed.value.includes(edge.toNode)) return
  collapsed.value = [...collapsed.value, edge.toNode]
  persistView()
}

function expandNode(node: CanvasNode): void {
  collapsed.value = collapsed.value.filter((id) => id !== node.id)
  persistView()
}

/* ----- stash (fold a list row's subtree) --------------------------------- */

/**
 * Hides the subtree linked from one list row **completely** (no stub, unlike
 * `COLLAPSE DOWNSTREAM`) and records every hidden card's offset from the list
 * card. A release rebases those offsets around the list card's position at that
 * moment, so the subtree follows the list wherever it moved in the meantime.
 */
function stashRow(node: CanvasNode, rowId: string): void {
  const targets = canvasRowSubtree(board.value.edges, node.id, rowId)
  if (targets.size === 0) return
  const reserved = new Set<string>()
  for (const stash of stashes.value) {
    for (const item of stash.items) reserved.add(item.id)
  }
  const items: CanvasStashItem[] = []
  for (const id of targets) {
    if (id === node.id || reserved.has(id)) continue
    const target = nodeIndex.value.get(id)
    if (!target) continue
    items.push({
      id,
      dx: Math.round(target.x - node.x),
      dy: Math.round(target.y - node.y)
    })
  }
  if (items.length === 0) return
  stashes.value = [...stashes.value, { nodeId: node.id, rowId, items }]
  const hidden = new Set(items.map((item) => item.id))
  selectedIds.value = selectedIds.value.filter((id) => !hidden.has(id))
  persistView()
}

/** Restores one stash and returns true when card positions changed. */
function releaseStash(stash: CanvasStash): boolean {
  const owner = nodeIndex.value.get(stash.nodeId)
  let moved = false
  for (const item of stash.items) {
    const node = nodeIndex.value.get(item.id)
    if (!node || !owner) continue
    node.x = owner.x + item.dx
    node.y = owner.y + item.dy
    moved = true
  }
  stashes.value = stashes.value.filter((entry) => entry !== stash)
  return moved
}

function toggleRowStash(node: CanvasNode, rowId: string): void {
  const existing = rowStash(node.id, rowId)
  if (existing) {
    closeMenu()
    const moved = releaseStash(existing)
    if (moved) commit()
    else persistView()
    return
  }
  stashRow(node, rowId)
}

/**
 * Releases stashes invalidated by a document edit (deleted list card, deleted
 * row, deleted hidden cards) before the edit removes their way back.
 */
function releaseStashesWhere(predicate: (stash: CanvasStash) => boolean): boolean {
  const releasing = stashes.value.filter(predicate)
  if (releasing.length === 0) return false
  let moved = false
  for (const stash of releasing) {
    if (releaseStash(stash)) moved = true
  }
  return moved
}

function resetSettings(): void {
  // The RESET button lives in the LINKS group, so it only restores link tension
  // and leaves the VIEW preferences (minimap, snap grid) alone.
  applySettings({
    tension: defaultCanvasSettings().tension,
    minimap: settings.minimap,
    snapGrid: settings.snapGrid
  })
}

function applySettings(next: CanvasSettings): void {
  settings.tension = next.tension
  settings.minimap = next.minimap
  settings.snapGrid = next.snapGrid
  writeCanvasSettings({
    tension: settings.tension,
    minimap: settings.minimap,
    snapGrid: settings.snapGrid
  })
}

function updateTension(value: number): void {
  applySettings({ tension: value, minimap: settings.minimap, snapGrid: settings.snapGrid })
}

function updateMinimap(value: boolean): void {
  applySettings({ tension: settings.tension, minimap: value, snapGrid: settings.snapGrid })
}

function toggleSnapGrid(): void {
  applySettings({
    tension: settings.tension,
    minimap: settings.minimap,
    snapGrid: !settings.snapGrid
  })
}

function nodeTypeLabel(node: CanvasNode): string {
  if (node.type === 'text') return 'CARD'
  if (node.type === 'file') {
    const kind = canvasFileNodeKind(node.file)
    if (kind === 'document') return 'DOC'
    if (kind === 'image') return 'IMAGE'
  }
  return node.type.toUpperCase()
}

/* ----- rich content ------------------------------------------------------ */

function mediaRefOf(target: HTMLElement | null): string | null {
  const media = target?.closest<HTMLElement>(
    '.notes-media[data-file-ref], img[data-file-ref], video[data-file-ref]'
  )
  return media?.getAttribute('data-file-ref') ?? null
}

/** Opens a `files/ref` target: media in the viewer, anything else externally. */
function openFileRef(ref: string, host: Element | null = null): void {
  const fileId = parseFilesRefPath(ref)
  if (!fileId) return
  const ext = filesExtension(ref)
  if (mediaViewerKind(guessFilesMime(ext), ext)) {
    pauseInlineVideos(host)
    openMediaViewer({ fileId, ext })
    return
  }
  void window.ditto?.files?.open(fileId)
}

function isImageCanvasNode(node: CanvasNode): boolean {
  return node.type === 'file' && canvasFileNodeKind(node.file) === 'image'
}

/** Renderable URL of an image `file` node, or null for any other file. */
function imageNodeSrc(node: CanvasNode): string | null {
  if (!isImageCanvasNode(node)) return null
  const id = parseFilesRefPath(node.file)
  return id ? filesProtocolUrl(id) : null
}

/** Media, links and form controls inside a card keep their native behaviour. */
function isInteractiveTarget(target: HTMLElement | null): boolean {
  return Boolean(target?.closest('a, img, video, audio, input, button, .notes-media'))
}

function onNodeBodyClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (!target) return
  const anchor = target.closest<HTMLAnchorElement>('a[href]')
  if (anchor) {
    event.preventDefault()
    event.stopPropagation()
    const href = anchor.getAttribute('href') ?? ''
    if (href.startsWith('files/ref/')) openFileRef(href)
    else if (/^https?:\/\//i.test(href)) void window.ditto?.shell.openExternal(href)
    return
  }
  const ref = mediaRefOf(target)
  if (!ref) return
  event.stopPropagation()
  openFileRef(ref, target.closest('.notes-media') ?? target)
}

function onNodeDoubleClick(event: MouseEvent, node: CanvasNode): void {
  const target = event.target as HTMLElement | null
  if (!target) return
  if (target.closest('a')) return
  const ref = mediaRefOf(target)
  if (ref) {
    openFileRef(ref)
    return
  }
  if (node.type === 'list') {
    if (listEditId.value === node.id) return
    const rowElement = target.closest<HTMLElement>('[data-canvas-row-id]')
    const rowId = rowElement?.dataset.canvasRowId ?? null
    if (rowId) {
      const edge = board.value.edges.find(
        (item) => item.fromNode === node.id && item.fromRow === rowId
      )
      if (edge) {
        focusNode(edge.toNode)
        return
      }
      startListEdit(node, canvasRowIndex(node, rowId))
      return
    }
    startListEdit(node)
    return
  }
  if (editingId.value === node.id) return
  startEditing(node)
}

function onImageNodeClick(node: CanvasNode): void {
  if (suppressImageClick) {
    suppressImageClick = false
    return
  }
  openFileRef(node.file ?? '')
}

function nodeBody(node: CanvasNode): string {
  if (node.type === 'text') return typeof node.text === 'string' ? node.text : ''
  if (node.type === 'file') return node.file || ''
  if (node.type === 'group') return node.label || ''
  if (node.type === 'link') return node.url || ''
  return ''
}

defineExpose({ applyCanvasDocument })
</script>

<template>
  <section
    class="notes-canvas"
    :class="{
      'is-panning': panning,
      'is-linking': linking.active,
      'is-space': spaceHeld,
      'is-zoomed': viewport.scale !== 1
    }"
  >
    <div
      ref="containerRef"
      class="notes-canvas__viewport"
      @pointerdown="onBackgroundPointerDown"
      @pointermove="onCanvasPointerMove"
      @pointerleave="onCanvasPointerLeave"
      @contextmenu="onBackgroundContextMenu"
      @dblclick="addCard(toWorld($event.clientX, $event.clientY))"
      @dragover="onCanvasDragOver"
      @drop="onCanvasDrop"
      @wheel="onWheel"
    >
      <div class="notes-canvas__grid" aria-hidden="true" />
      <div class="notes-canvas__pan" :style="panStyle">
        <div class="notes-canvas__world" :style="worldStyle">
        <svg class="notes-canvas__edges" aria-hidden="true">
          <defs>
            <marker
              id="notes-canvas-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path class="notes-canvas__arrow" d="M 0 0 L 10 5 L 0 10 z" />
            </marker>
          </defs>
          <g v-for="item in renderedEdges" :key="item.edge.id">
            <path
              class="notes-canvas__edge-hit"
              :d="item.d"
              @pointerdown.stop
              @contextmenu="onEdgeContextMenu($event, item.edge)"
            />
            <path
              class="notes-canvas__edge"
              :d="item.d"
              :marker-end="item.edge.toEnd === 'none' ? undefined : 'url(#notes-canvas-arrow)'"
            />
          </g>
          <path v-if="draftPath" class="notes-canvas__edge is-draft" :d="draftPath" />
        </svg>

        <article
          v-for="node in visibleNodes"
          :key="node.id"
          class="notes-canvas__node"
          :class="{
            'is-selected': isSelected(node.id),
            'is-editing': editingId === node.id,
            'is-list-editing': listEditId === node.id,
            'is-link-target': linkTarget?.nodeId === node.id,
            'is-list': node.type === 'list',
            'is-file': node.type === 'file',
            'is-doc':
              node.type === 'file' && canvasFileNodeKind(node.file) === 'document',
            'is-image': isImageCanvasNode(node),
            'is-group': node.type === 'group',
            'is-link': node.type === 'link'
          }"
          :data-canvas-node-id="node.id"
          :style="nodeStyle(node)"
          @pointerdown.stop="onNodePointerDown($event, node)"
          @dblclick.stop="onNodeDoubleClick($event, node)"
          @contextmenu="onNodeContextMenu($event, node)"
        >
          <header v-if="!isImageCanvasNode(node)" class="notes-canvas__node-head">
            <span class="notes-canvas__node-type">{{ nodeTypeLabel(node) }}</span>
            <button
              v-if="listEditId === node.id"
              type="button"
              class="notes-canvas__row-add"
              title="Add a row"
              @pointerdown.stop
              @click="addRow"
            >
              + ROW
            </button>
            <span
              v-if="editingId === node.id"
              class="notes-canvas__edit-modes"
              @pointerdown.stop
              @dblclick.stop
            >
              <button
                type="button"
                :class="{ 'is-active': cardEditMode === 'wysiwyg' }"
                title="Edit the rendered card (WYSIWYG)"
                @click="setCardEditMode('wysiwyg')"
              >
                WYSIWYG
              </button>
              <button
                type="button"
                :class="{ 'is-active': cardEditMode === 'source' }"
                title="Edit the raw Markdown"
                @click="setCardEditMode('source')"
              >
                SOURCE
              </button>
            </span>
          </header>
          <template v-if="node.type === 'list'">
            <div
              v-if="listEditId === node.id"
              class="notes-canvas__rows is-editing"
              @pointerdown.stop
            >
              <div v-for="(row, index) in listDraft" :key="row.id" class="notes-canvas__row">
                <input
                  class="notes-canvas__row-input"
                  :value="row.text"
                  :placeholder="index === 0 ? 'Row label…' : ''"
                  spellcheck="false"
                  @input="onRowInput(index, $event)"
                  @keydown="onRowKeydown($event, index)"
                  @dblclick.stop
                />
              </div>
            </div>
            <div v-else class="notes-canvas__rows">
              <div
                v-for="row in listRows(node)"
                :key="row.id"
                class="notes-canvas__row"
                :data-canvas-row-id="row.id"
              >
                <span class="notes-canvas__row-text" :class="{ 'is-empty': !row.text }">
                  {{ row.text || 'EMPTY' }}
                </span>
                <button
                  v-if="rowStash(node.id, row.id) || rowLinkCount(node.id, row.id) > 0"
                  type="button"
                  class="notes-canvas__row-stash"
                  :class="{ 'is-stashed': rowStash(node.id, row.id) }"
                  :title="
                    rowStash(node.id, row.id)
                      ? `Restore ${rowStashCount(node.id, row.id)} hidden card(s)`
                      : 'Fold the linked subtree into this row'
                  "
                  @pointerdown.stop
                  @dblclick.stop
                  @click.stop="toggleRowStash(node, row.id)"
                >
                  <Maximize2
                    v-if="rowStash(node.id, row.id)"
                    :size="11"
                    :stroke-width="1.9"
                  />
                  <Minimize2 v-else :size="11" :stroke-width="1.9" />
                  <span
                    v-if="rowStash(node.id, row.id)"
                    class="notes-canvas__row-stash-count"
                  >
                    ({{ rowStashCount(node.id, row.id) }})
                  </span>
                </button>
              </div>
            </div>
          </template>
          <CanvasCardEditor
            v-else-if="editingId === node.id && cardEditMode === 'wysiwyg'"
            :markdown="editingText"
            :tab-size="notesState.editor.tabSize"
            @update:markdown="editingText = $event"
            @commit="commitEditing"
            @cancel="cancelEditing"
          />
          <textarea
            v-else-if="editingId === node.id"
            v-model="editingText"
            class="notes-canvas__node-input"
            spellcheck="false"
            placeholder="Write Markdown…"
            @pointerdown.stop
            @dblclick.stop
            @blur="commitEditing"
            @keydown="onEditorKeydown"
          />
          <div
            v-else-if="node.type === 'text'"
            class="notes-canvas__node-body is-rich"
            @click="onNodeBodyClick($event)"
            @dblclick.stop="onNodeDoubleClick($event, node)"
            v-html="bodyHtml.get(node.id) ?? ''"
          />
          <CanvasDocumentCard
            v-else-if="
              node.type === 'file' && canvasFileNodeKind(node.file) === 'document'
            "
            :path="node.file ?? ''"
            :title="typeof node.title === 'string' ? node.title : ''"
          />
          <div
            v-else-if="isImageCanvasNode(node)"
            class="notes-canvas__node-body is-image"
            title="Click to open the image; drag to move"
            @dblclick.stop
            @click.stop="onImageNodeClick(node)"
          >
            <img
              v-if="imageNodeSrc(node)"
              :src="imageNodeSrc(node) ?? undefined"
              alt=""
              draggable="false"
            />
            <span v-else class="notes-canvas__image-fallback">{{ node.file }}</span>
          </div>
          <div v-else class="notes-canvas__node-body">{{ nodeBody(node) }}</div>
          <span
            v-if="editingId !== node.id && listEditId !== node.id"
            class="notes-canvas__resize"
            title="Resize card"
            @pointerdown="startResize($event, node)"
          />
          <span
            v-if="node.type !== 'list'"
            class="notes-canvas__ports"
            aria-hidden="true"
          >
            <span
              v-for="side in CANVAS_SIDES"
              :key="side"
              class="notes-canvas__port"
              :class="`is-${side}`"
              :data-side="side"
              @pointerdown.stop="startLink($event, node, side)"
            />
          </span>
          <span
            v-else-if="listEditId !== node.id"
            class="notes-canvas__ports"
            aria-hidden="true"
          >
            <span
              v-for="(row, index) in listRows(node)"
              :key="`port-${row.id}`"
              class="notes-canvas__port is-right notes-canvas__row-port"
              :style="{ top: `${rowPortTop(index)}px` }"
              :title="`Connect ${row.text || 'row'}`"
              @pointerdown.stop="startLink($event, node, 'right', row.id)"
            />
          </span>
        </article>

        <button
          v-for="node in stubNodes"
          :key="`stub-${node.id}`"
          type="button"
          class="notes-canvas__stub"
          :data-canvas-node-id="node.id"
          :style="nodeStyle(node)"
          :title="`Expand ${stubCount.get(node.id) ?? 0} hidden card(s)`"
          @pointerdown.stop
          @dblclick.stop="expandNode(node)"
          @click="expandNode(node)"
        >
          <span class="notes-canvas__stub-label">… {{ stubCount.get(node.id) ?? 0 }}</span>
        </button>
        </div>
      </div>

      <div
        v-if="marquee"
        class="notes-canvas__marquee"
        :style="{
          left: `${marquee.x}px`,
          top: `${marquee.y}px`,
          width: `${marquee.width}px`,
          height: `${marquee.height}px`
        }"
      />
    </div>

    <div v-if="parseError" class="notes-canvas__warning">
      <span>{{ parseError }}</span>
    </div>

    <div class="notes-canvas__toolbar">
      <button type="button" class="notes-canvas__tool" title="Add a card" @click="addCard()">
        <Plus :size="13" :stroke-width="1.8" />
        CARD
      </button>
      <button type="button" class="notes-canvas__tool" title="Add a list card" @click="addListCard()">
        <List :size="13" :stroke-width="1.8" />
        LIST
      </button>
      <button
        type="button"
        class="notes-canvas__tool is-icon"
        :disabled="!canUndo"
        :title="`Undo (Ctrl+Z)${canUndo ? ` — ${undoDepth} step(s)` : ''}`"
        @click="undo"
      >
        <Undo2 :size="13" :stroke-width="1.8" />
      </button>
      <button
        type="button"
        class="notes-canvas__tool is-icon"
        :disabled="!canRedo"
        :title="`Redo (Ctrl+Shift+Z / Ctrl+Y)${canRedo ? ` — ${redoDepth} step(s)` : ''}`"
        @click="redo"
      >
        <Redo2 :size="13" :stroke-width="1.8" />
      </button>
      <span class="notes-canvas__zoom">
        <button
          type="button"
          class="notes-canvas__tool is-icon"
          title="Zoom out"
          @click="zoomStepAtCenter(-1)"
        >
          <Minus :size="12" :stroke-width="1.9" />
        </button>
        <button
          type="button"
          class="notes-canvas__tool notes-canvas__zoom-value"
          title="Reset zoom to 100%"
          @click="resetZoom"
        >
          {{ zoomLabel }}
        </button>
        <button
          type="button"
          class="notes-canvas__tool is-icon"
          title="Zoom in"
          @click="zoomStepAtCenter(1)"
        >
          <Plus :size="12" :stroke-width="1.9" />
        </button>
      </span>
      <button type="button" class="notes-canvas__tool" title="Fit the view" @click="fitView">
        <Maximize2 :size="13" :stroke-width="1.8" />
        FIT
      </button>
      <button
        type="button"
        class="notes-canvas__tool"
        :class="{ 'is-active': settings.snapGrid }"
        :aria-pressed="settings.snapGrid"
        title="Snap card moves and sizes to the 24 px grid"
        @click="toggleSnapGrid"
      >
        <Grid3x3 :size="13" :stroke-width="1.8" />
        SNAP
      </button>
      <button
        type="button"
        class="notes-canvas__tool"
        title="Canvas settings"
        @click="settingsOpen = true"
      >
        <Settings2 :size="13" :stroke-width="1.8" />
        SETTINGS
      </button>
      <span class="notes-canvas__stat">
        {{ board.nodes.length }} CARDS / {{ board.edges.length }} LINKS
      </span>
    </div>

    <aside
      v-if="settings.minimap"
      ref="minimapRef"
      class="notes-canvas__minimap"
      title="Minimap — click or drag to move the view"
      @pointerdown.stop="onMinimapPointerDown"
      @contextmenu.stop.prevent
    >
      <svg
        ref="minimapSvgRef"
        class="notes-canvas__minimap-svg"
        :viewBox="minimapViewBox"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <line
          v-for="item in minimapEdges"
          :key="item.id"
          class="notes-canvas__minimap-edge"
          :x1="item.x1"
          :y1="item.y1"
          :x2="item.x2"
          :y2="item.y2"
        />
        <rect
          v-for="item in minimapNodes"
          :key="item.id"
          class="notes-canvas__minimap-node"
          :class="{ 'is-selected': item.selected }"
          :x="item.rect.x"
          :y="item.rect.y"
          :width="item.rect.width"
          :height="item.rect.height"
          rx="6"
        />
        <rect
          class="notes-canvas__minimap-viewport"
          :x="viewportWorldRect.x"
          :y="viewportWorldRect.y"
          :width="viewportWorldRect.width"
          :height="viewportWorldRect.height"
        />
      </svg>
    </aside>

    <Teleport to="body">
      <div v-if="menu.open" class="notes-menu__scrim" @click="closeMenu" @contextmenu.prevent />
      <div
        v-if="menu.open"
        class="notes-menu notes-canvas-menu"
        :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
        role="menu"
      >
        <template v-if="menu.kind === 'canvas'">
          <button type="button" class="notes-menu__item" @click="addCardFromMenu">
            <Plus :size="14" :stroke-width="1.7" />
            ADD CARD
          </button>
          <button type="button" class="notes-menu__item" @click="addListFromMenu">
            <List :size="14" :stroke-width="1.7" />
            ADD LIST CARD
          </button>
          <button
            type="button"
            class="notes-menu__item"
            @click="referenceDocumentFromMenu"
          >
            <FileText :size="14" :stroke-width="1.7" />
            REFERENCE DOCUMENT
          </button>
          <button type="button" class="notes-menu__item" @click="insertImageFromMenu">
            <ImageIcon :size="14" :stroke-width="1.7" />
            INSERT IMAGE
          </button>
          <button
            v-if="hasNodeClipboard"
            type="button"
            class="notes-menu__item"
            @click="pasteFromMenu"
          >
            <ClipboardPaste :size="14" :stroke-width="1.7" />
            PASTE CARDS
          </button>
        </template>
        <template v-else-if="menu.kind === 'node'">
          <button
            v-if="menuCanEdit"
            type="button"
            class="notes-menu__item"
            @click="editFromMenu"
          >
            <Maximize2 :size="14" :stroke-width="1.7" />
            {{ menuEditLabel }}
          </button>
          <button type="button" class="notes-menu__item" @click="copyFromMenu">
            <Copy :size="14" :stroke-width="1.7" />
            COPY
          </button>
          <button
            v-if="menuListLinks.length > 0"
            type="button"
            class="notes-menu__item"
            @click="collapseListFromMenu"
          >
            <Minimize2 :size="14" :stroke-width="1.7" />
            COLLAPSE LIST
          </button>
          <button type="button" class="notes-menu__item is-danger" @click="deleteNodeFromMenu">
            <Trash2 :size="14" :stroke-width="1.7" />
            {{
              selectedIds.length > 1 && menu.nodeId && isSelected(menu.nodeId)
                ? `DELETE ${selectedIds.length} CARDS`
                : 'DELETE CARD'
            }}
          </button>
        </template>
        <template v-else>
          <button type="button" class="notes-menu__item" @click="collapseFromMenu">
            <Minimize2 :size="14" :stroke-width="1.7" />
            COLLAPSE DOWNSTREAM
          </button>
          <button type="button" class="notes-menu__item is-danger" @click="deleteEdgeFromMenu">
            <Trash2 :size="14" :stroke-width="1.7" />
            DELETE LINK
          </button>
        </template>
      </div>
    </Teleport>

    <CanvasDocumentPicker
      :open="documentPicker.open"
      @select="insertDocumentFromPicker"
      @close="documentPicker.open = false"
    />

    <FilePicker
      :open="imagePicker.open"
      mode="image"
      title="Insert an image"
      empty-label="ADD FILES IN THE FILES MODULE FIRST"
      @select="insertImageFromPicker"
      @close="imagePicker.open = false"
    />

    <NotesCanvasSettingsModal
      :open="settingsOpen"
      :tension="settings.tension"
      :minimap="settings.minimap"
      @update:tension="updateTension"
      @update:minimap="updateMinimap"
      @reset="resetSettings"
      @close="settingsOpen = false"
    />
  </section>
</template>
