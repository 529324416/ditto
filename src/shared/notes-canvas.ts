/**
 * JSON Canvas document model for Notes `.canvas` files.
 *
 * The persisted file is the Obsidian JSON Canvas format, so a canvas authored
 * in Obsidian opens unchanged in Ditto and a Ditto canvas can be opened in
 * Obsidian. Only the fields Ditto renders or edits are normalised; any unknown
 * node / edge field is preserved on round-trip.
 *
 * Pure module: no Vue, no DOM, no filesystem. Shared by the renderer and the
 * main-process AI Canvas tools.
 */

import { filesExtension, guessFilesMime, parseFilesRefPath } from './files'
import { mediaViewerKind } from './media'
import { isNotesFilePath } from './notes'
import { normalizeNotesTags } from './notes-tags'

export const CANVAS_DEFAULT_NODE_WIDTH = 260
export const CANVAS_DEFAULT_NODE_HEIGHT = 180
export const CANVAS_NODE_MIN_SIZE = 40
export const CANVAS_NODE_MAX_SIZE = 4000
export const CANVAS_MAX_NODES = 500
export const CANVAS_MAX_EDGES = 1000
export const CANVAS_STUB_WIDTH = 132
export const CANVAS_STUB_HEIGHT = 44
export const CANVAS_TENSION_MIN = 0.1
export const CANVAS_TENSION_MAX = 1
export const CANVAS_TENSION_DEFAULT = 0.55
export const CANVAS_SCALE_MIN = 0.25
export const CANVAS_SCALE_MAX = 2.5
/** World-space grid used by the canvas background and the SNAP GRID mode. */
export const CANVAS_GRID_SIZE = 24
const CANVAS_MAX_TEXT = 100000

/** Pan offset in screen pixels plus the zoom factor of the canvas world. */
export interface CanvasViewport {
  x: number
  y: number
  scale: number
}

export type CanvasNodeType = 'text' | 'file' | 'group' | 'link' | 'list' | (string & {})
/** How Ditto renders a JSON Canvas `file` node. */
export type CanvasFileNodeKind = 'image' | 'document' | 'file'
export type CanvasSide = 'top' | 'right' | 'bottom' | 'left'

export const CANVAS_SIDES: readonly CanvasSide[] = ['top', 'right', 'bottom', 'left']

/** A single row of a Ditto `list` card. Rows are single-line plain text. */
export interface CanvasListRow {
  id: string
  text: string
}

export const CANVAS_LIST_HEADER_HEIGHT = 24
export const CANVAS_LIST_ROW_HEIGHT = 24
/** Card border is 1px on each side; the card box is border-box. */
export const CANVAS_LIST_BORDER = 2
export const CANVAS_LIST_MAX_ROWS = 200
const CANVAS_LIST_ROW_MAX_TEXT = 500

export interface CanvasNode {
  id: string
  type: CanvasNodeType
  x: number
  y: number
  width: number
  height: number
  /** `text` nodes. */
  text?: string
  /** `list` nodes: ordered rows, each with its own outgoing port. */
  rows?: CanvasListRow[]
  /** `file` nodes: notes-relative document path or `files/ref/<fileId>.<ext>`. */
  file?: string
  subpath?: string
  /**
   * `file` nodes: Ditto document references store the live-ish title next to
   * the notes-relative `file` path. Plain image / file nodes leave it unset.
   */
  title?: string
  /** `group` nodes. */
  label?: string
  background?: string
  backgroundStyle?: string
  /** `link` nodes. */
  url?: string
  color?: string
  /** Unknown Obsidian fields survive a round-trip. */
  [extra: string]: unknown
}

export interface CanvasEdge {
  id: string
  fromNode: string
  toNode: string
  fromSide?: CanvasSide
  toSide?: CanvasSide
  toEnd?: 'none' | 'arrow'
  /**
   * Ditto-only: when an edge leaves a `list` card, the row it starts from.
   * Missing rows fall back to the card's right side.
   */
  fromRow?: string
  label?: string
  color?: string
  [extra: string]: unknown
}

export interface NotesCanvasDocument {
  nodes: CanvasNode[]
  edges: CanvasEdge[]
  /** Ditto document tags; omitted for canvases without tags. */
  tags?: string[]
}

export interface CanvasPoint {
  x: number
  y: number
}

export interface CanvasRect {
  x: number
  y: number
  width: number
  height: number
}

export interface CanvasEdgeGeometry {
  d: string
  midX: number
  midY: number
}

export function emptyCanvasDocument(): NotesCanvasDocument {
  return { nodes: [], edges: [] }
}

export function createCanvasId(): string {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return uuid.replace(/-/g, '').slice(0, 16)
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`.slice(0, 16)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function text(value: unknown, max = CANVAS_MAX_TEXT): string | undefined {
  return typeof value === 'string' ? value.slice(0, max) : undefined
}

function side(value: unknown): CanvasSide | undefined {
  return value === 'top' || value === 'right' || value === 'bottom' || value === 'left'
    ? value
    : undefined
}

function sanitizeRows(raw: unknown): CanvasListRow[] {
  if (!Array.isArray(raw)) return []
  const used = new Set<string>()
  const rows: CanvasListRow[] = []
  for (const entry of raw) {
    if (rows.length >= CANVAS_LIST_MAX_ROWS) break
    if (!isRecord(entry)) continue
    const id = typeof entry.id === 'string' ? entry.id.trim() : ''
    if (!id || id.length > 96 || used.has(id)) continue
    used.add(id)
    rows.push({
      id,
      text: typeof entry.text === 'string' ? entry.text.slice(0, CANVAS_LIST_ROW_MAX_TEXT) : ''
    })
  }
  return rows
}

function sanitizeNode(raw: unknown, usedIds: Set<string>): CanvasNode | null {
  if (!isRecord(raw)) return null
  const id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (!id || id.length > 96 || usedIds.has(id)) return null
  usedIds.add(id)

  const type = typeof raw.type === 'string' && raw.type ? raw.type : 'text'
  const node: CanvasNode = {
    ...raw,
    id,
    type,
    x: finite(raw.x, 0),
    y: finite(raw.y, 0),
    width: clamp(finite(raw.width, CANVAS_DEFAULT_NODE_WIDTH), CANVAS_NODE_MIN_SIZE, CANVAS_NODE_MAX_SIZE),
    height: clamp(finite(raw.height, CANVAS_DEFAULT_NODE_HEIGHT), CANVAS_NODE_MIN_SIZE, CANVAS_NODE_MAX_SIZE)
  }

  if (type === 'text') node.text = text(raw.text) ?? ''
  else if (type === 'list') {
    node.rows = sanitizeRows(raw.rows)
    node.height = clamp(canvasListNodeHeight(node.rows.length), CANVAS_NODE_MIN_SIZE, CANVAS_NODE_MAX_SIZE)
  } else if (type === 'file') {
    node.file = text(raw.file, 1024) ?? ''
    const subpath = text(raw.subpath, 512)
    if (subpath) node.subpath = subpath
    else delete node.subpath
    const title = text(raw.title, 512)
    if (title) node.title = title
    else delete node.title
  } else if (type === 'group') {
    node.label = text(raw.label, 1024)
  } else if (type === 'link') {
    node.url = text(raw.url, 2048) ?? ''
  }

  const color = text(raw.color, 32)
  if (color) node.color = color
  else delete node.color

  return node
}

function sanitizeEdge(raw: unknown, usedIds: Set<string>, nodeIds: Set<string>): CanvasEdge | null {
  if (!isRecord(raw)) return null
  const fromNode = typeof raw.fromNode === 'string' ? raw.fromNode : ''
  const toNode = typeof raw.toNode === 'string' ? raw.toNode : ''
  if (!fromNode || !toNode || !nodeIds.has(fromNode) || !nodeIds.has(toNode)) return null
  let id = typeof raw.id === 'string' ? raw.id.trim() : ''
  if (!id) id = createCanvasId()
  if (usedIds.has(id)) {
    id = createCanvasId()
    if (usedIds.has(id)) return null
  }
  usedIds.add(id)

  const edge: CanvasEdge = { ...raw, id, fromNode, toNode }
  const fromSide = side(raw.fromSide)
  const toSide = side(raw.toSide)
  if (fromSide) edge.fromSide = fromSide
  else delete edge.fromSide
  if (toSide) edge.toSide = toSide
  else delete edge.toSide
  edge.toEnd = raw.toEnd === 'none' ? 'none' : 'arrow'
  const fromRow = typeof raw.fromRow === 'string' ? raw.fromRow.trim() : ''
  if (fromRow && fromRow.length <= 96) edge.fromRow = fromRow
  else delete edge.fromRow
  const label = text(raw.label, 1024)
  if (label) edge.label = label
  else delete edge.label
  const color = text(raw.color, 32)
  if (color) edge.color = color
  else delete edge.color
  return edge
}

/** Tolerant normaliser: drops unusable records, keeps everything else. */
export function sanitizeCanvasDocument(input: unknown): NotesCanvasDocument {
  if (!isRecord(input)) return emptyCanvasDocument()
  const rawNodes = Array.isArray(input.nodes) ? input.nodes : []
  const rawEdges = Array.isArray(input.edges) ? input.edges : []

  const nodeIds = new Set<string>()
  const nodes: CanvasNode[] = []
  for (const raw of rawNodes) {
    if (nodes.length >= CANVAS_MAX_NODES) break
    const node = sanitizeNode(raw, nodeIds)
    if (node) nodes.push(node)
  }

  const edgeIds = new Set<string>()
  const edges: CanvasEdge[] = []
  for (const raw of rawEdges) {
    if (edges.length >= CANVAS_MAX_EDGES) break
    const edge = sanitizeEdge(raw, edgeIds, nodeIds)
    if (edge) edges.push(edge)
  }

  const tags = normalizeNotesTags(isRecord(input) ? input.tags : [])
  return tags.length ? { nodes, edges, tags } : { nodes, edges }
}

export interface CanvasParseResult {
  document: NotesCanvasDocument
  /** Set when the file exists but is not a usable JSON Canvas document. */
  error: string | null
}

export function parseCanvasDocument(raw: string): CanvasParseResult {
  if (!raw.trim()) return { document: emptyCanvasDocument(), error: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { document: emptyCanvasDocument(), error: 'This canvas is not valid JSON.' }
  }
  if (!isRecord(parsed)) {
    return { document: emptyCanvasDocument(), error: 'This canvas is not a JSON Canvas document.' }
  }
  return { document: sanitizeCanvasDocument(parsed), error: null }
}

export function serializeCanvasDocument(document: NotesCanvasDocument): string {
  const tags = normalizeNotesTags(document.tags ?? [])
  return `${JSON.stringify(
    { nodes: document.nodes, edges: document.edges, ...(tags.length ? { tags } : {}) },
    null,
    2
  )}\n`
}

export function createTextCanvasNode(
  point: CanvasPoint,
  existingIds: ReadonlySet<string>
): CanvasNode {
  let id = createCanvasId()
  while (existingIds.has(id)) id = createCanvasId()
  return {
    id,
    type: 'text',
    text: '',
    x: Math.round(point.x),
    y: Math.round(point.y),
    width: CANVAS_DEFAULT_NODE_WIDTH,
    height: CANVAS_DEFAULT_NODE_HEIGHT
  }
}

/**
 * Classify a JSON Canvas `file` node. Notes paths are document references,
 * Files image refs render as image cards, everything else stays a plain file.
 */
export function canvasFileNodeKind(file: unknown): CanvasFileNodeKind {
  if (typeof file !== 'string' || !file) return 'file'
  if (parseFilesRefPath(file)) {
    const ext = filesExtension(file)
    return mediaViewerKind(guessFilesMime(ext), ext) === 'image' ? 'image' : 'file'
  }
  return isNotesFilePath(file) ? 'document' : 'file'
}

/** New `file` node; `title` is set for document reference cards only. */
export function createFileCanvasNode(
  point: CanvasPoint,
  existingIds: ReadonlySet<string>,
  file: string,
  title?: string
): CanvasNode {
  let id = createCanvasId()
  while (existingIds.has(id)) id = createCanvasId()
  return {
    id,
    type: 'file',
    file,
    ...(title ? { title } : {}),
    x: Math.round(point.x),
    y: Math.round(point.y),
    width: CANVAS_DEFAULT_NODE_WIDTH,
    height: CANVAS_DEFAULT_NODE_HEIGHT
  }
}

export function canvasListNodeHeight(rowCount: number): number {
  return (
    CANVAS_LIST_BORDER +
    CANVAS_LIST_HEADER_HEIGHT +
    Math.max(0, rowCount) * CANVAS_LIST_ROW_HEIGHT
  )
}

export function createListNode(
  point: CanvasPoint,
  existingIds: ReadonlySet<string>
): CanvasNode {
  let id = createCanvasId()
  while (existingIds.has(id)) id = createCanvasId()
  const rows: CanvasListRow[] = [{ id: createCanvasId(), text: '' }]
  return {
    id,
    type: 'list',
    rows,
    x: Math.round(point.x),
    y: Math.round(point.y),
    width: CANVAS_DEFAULT_NODE_WIDTH,
    height: canvasListNodeHeight(rows.length)
  }
}

/** Index of a row inside a list card, or -1. */
export function canvasRowIndex(node: CanvasNode, rowId: string | null | undefined): number {
  if (!rowId || node.type !== 'list' || !Array.isArray(node.rows)) return -1
  return node.rows.findIndex((row) => row.id === rowId)
}

/** Right-edge anchor of one row; the row port and row-anchored edges use it. */
export function canvasRowAnchor(
  node: CanvasNode,
  rowId: string | null | undefined
): CanvasAnchor | null {
  const index = canvasRowIndex(node, rowId)
  if (index < 0) return null
  return {
    x: node.x + node.width,
    y:
      node.y +
      CANVAS_LIST_BORDER / 2 +
      CANVAS_LIST_HEADER_HEIGHT +
      index * CANVAS_LIST_ROW_HEIGHT +
      CANVAS_LIST_ROW_HEIGHT / 2,
    nx: 1,
    ny: 0
  }
}

export function canvasNodeRect(node: CanvasNode): CanvasRect {
  return { x: node.x, y: node.y, width: node.width, height: node.height }
}

export function canvasStubRect(node: CanvasNode): CanvasRect {
  return {
    x: node.x + (node.width - CANVAS_STUB_WIDTH) / 2,
    y: node.y + (node.height - CANVAS_STUB_HEIGHT) / 2,
    width: CANVAS_STUB_WIDTH,
    height: CANVAS_STUB_HEIGHT
  }
}

export function canvasNodeCenter(rect: CanvasRect): CanvasPoint {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

export interface CanvasAnchor {
  x: number
  y: number
  /** Unit vector pointing out of the rectangle on this side. */
  nx: number
  ny: number
}

export function canvasAnchor(rect: CanvasRect, target: CanvasSide): CanvasAnchor {
  if (target === 'top') return { x: rect.x + rect.width / 2, y: rect.y, nx: 0, ny: -1 }
  if (target === 'bottom') return { x: rect.x + rect.width / 2, y: rect.y + rect.height, nx: 0, ny: 1 }
  if (target === 'left') return { x: rect.x, y: rect.y + rect.height / 2, nx: -1, ny: 0 }
  return { x: rect.x + rect.width, y: rect.y + rect.height / 2, nx: 1, ny: 0 }
}

/** Nearest side of `rect` for a free point, used while dragging a new link. */
export function canvasSideTowards(rect: CanvasRect, point: CanvasPoint): CanvasSide {
  const center = canvasNodeCenter(rect)
  const dx = point.x - center.x
  const dy = point.y - center.y
  const horizontal = dx / Math.max(1, rect.width / 2)
  const vertical = dy / Math.max(1, rect.height / 2)
  if (Math.abs(horizontal) >= Math.abs(vertical)) return horizontal >= 0 ? 'right' : 'left'
  return vertical >= 0 ? 'bottom' : 'top'
}

/** Facing side of the source node when the edge does not store one. */
export function canvasAutoFromSide(from: CanvasRect, to: CanvasRect): CanvasSide {
  return canvasSideTowards(from, canvasNodeCenter(to))
}

export function canvasAutoToSide(from: CanvasRect, to: CanvasRect): CanvasSide {
  return canvasSideTowards(to, canvasNodeCenter(from))
}

export function clampCanvasTension(value: unknown): number {
  return clamp(finite(value, CANVAS_TENSION_DEFAULT), CANVAS_TENSION_MIN, CANVAS_TENSION_MAX)
}

export function clampCanvasScale(value: unknown): number {
  return clamp(finite(value, 1), CANVAS_SCALE_MIN, CANVAS_SCALE_MAX)
}

/** Round a world coordinate / size to the nearest grid line. */
export function snapCanvasValue(value: number, size = CANVAS_GRID_SIZE): number {
  const step = size > 0 ? size : CANVAS_GRID_SIZE
  const snapped = Math.round(finite(value, 0) / step) * step
  // Avoid returning -0, which strict comparisons and JSON round-trips dislike.
  return snapped === 0 ? 0 : snapped
}

export function snapCanvasPoint(point: CanvasPoint, size = CANVAS_GRID_SIZE): CanvasPoint {
  return { x: snapCanvasValue(point.x, size), y: snapCanvasValue(point.y, size) }
}

/**
 * Discrete zoom ladder. One wheel notch / toolbar press moves exactly one entry,
 * so 100% is always reachable and the percentage never drifts (the old
 * multiplicative factor could never return to exactly 1).
 */
export const CANVAS_ZOOM_LEVELS = [
  0.25, 0.33, 0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5
] as const

export const CANVAS_ZOOM_DEFAULT_INDEX = CANVAS_ZOOM_LEVELS.indexOf(1)

export function canvasZoomLevel(index: number): number {
  const clamped = Math.min(
    CANVAS_ZOOM_LEVELS.length - 1,
    Math.max(0, Math.round(finite(index, CANVAS_ZOOM_DEFAULT_INDEX)))
  )
  return CANVAS_ZOOM_LEVELS[clamped] as number
}

/** Index of the ladder entry nearest to `scale` (used to snap free values). */
export function canvasZoomIndex(scale: number): number {
  const value = clampCanvasScale(scale)
  let best = 0
  let bestDistance = Infinity
  for (let index = 0; index < CANVAS_ZOOM_LEVELS.length; index += 1) {
    const distance = Math.abs((CANVAS_ZOOM_LEVELS[index] as number) - value)
    if (distance < bestDistance) {
      bestDistance = distance
      best = index
    }
  }
  return best
}

/** Next ladder value in `direction`; stays put at either end of the ladder. */
export function canvasZoomStep(scale: number, direction: 1 | -1): number {
  const index = canvasZoomIndex(scale) + (direction >= 0 ? 1 : -1)
  return canvasZoomLevel(index)
}

/** Largest ladder value not above `scale`, for snapping a fitted view. */
export function canvasZoomLevelBelow(scale: number): number {
  const value = clampCanvasScale(scale)
  let result = CANVAS_ZOOM_LEVELS[0] as number
  for (const level of CANVAS_ZOOM_LEVELS) {
    if (level <= value + 1e-6) result = level
  }
  return result
}

/**
 * Zooms around a container-relative anchor: the world point under `anchor`
 * stays under it, so Ctrl+wheel zooms towards the cursor.
 */
export function zoomCanvasViewport(
  viewport: CanvasViewport,
  anchor: CanvasPoint,
  nextScale: number
): CanvasViewport {
  const scale = clampCanvasScale(nextScale)
  if (scale === viewport.scale) return { ...viewport }
  const ratio = scale / viewport.scale
  return {
    scale,
    x: anchor.x - (anchor.x - viewport.x) * ratio,
    y: anchor.y - (anchor.y - viewport.y) * ratio
  }
}

/** World rectangle currently visible in a container of `size` screen pixels. */
export function canvasViewportWorldRect(
  viewport: CanvasViewport,
  size: { width: number; height: number }
): CanvasRect {
  return {
    x: -viewport.x / viewport.scale,
    y: -viewport.y / viewport.scale,
    width: size.width / viewport.scale,
    height: size.height / viewport.scale
  }
}

/** Bounding box of a set of rectangles, expanded by `padding` on every side. */
export function canvasContentBounds(
  rects: readonly CanvasRect[],
  padding = 0
): CanvasRect | null {
  if (rects.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const rect of rects) {
    minX = Math.min(minX, rect.x)
    minY = Math.min(minY, rect.y)
    maxX = Math.max(maxX, rect.x + rect.width)
    maxY = Math.max(maxY, rect.y + rect.height)
  }
  return {
    x: minX - padding,
    y: minY - padding,
    width: maxX - minX + padding * 2,
    height: maxY - minY + padding * 2
  }
}

export function canvasRectsIntersect(a: CanvasRect, b: CanvasRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

/** Ids of the rectangles that overlap `rect`, used by the marquee selection. */
export function canvasIdsInRect(
  rects: ReadonlyMap<string, CanvasRect>,
  rect: CanvasRect
): string[] {
  const ids: string[] = []
  for (const [id, candidate] of rects) {
    if (canvasRectsIntersect(candidate, rect)) ids.push(id)
  }
  return ids
}

/**
 * Viewport that fits every rectangle inside `size` with `padding` around it.
 * Fit never zooms past 100%; a tiny board is only centred. With
 * `snapToLevels` the resulting scale is rounded down to the zoom ladder so the
 * fitted state still reports a clean percentage.
 */
export function canvasFitViewport(
  rects: readonly CanvasRect[],
  size: { width: number; height: number },
  padding = 80,
  snapToLevels = false
): CanvasViewport | null {
  const bounds = canvasContentBounds(rects, padding)
  if (!bounds || size.width <= 0 || size.height <= 0) return null
  const exact = clamp(
    Math.min(1, size.width / bounds.width, size.height / bounds.height),
    CANVAS_SCALE_MIN,
    1
  )
  const scale = snapToLevels ? canvasZoomLevelBelow(exact) : exact
  // Centre with the final scale so a snapped fit stays centred.
  return {
    scale,
    x: size.width / 2 - (bounds.x + bounds.width / 2) * scale,
    y: size.height / 2 - (bounds.y + bounds.height / 2) * scale
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * Cubic Bézier between two anchors. Control points leave each anchor along its
 * normal, so the curve always exits and enters perpendicular to the card edge.
 * `tension` (0.1–1) scales how far the handles reach.
 */
export function canvasEdgeGeometryFromAnchors(
  start: CanvasAnchor,
  end: CanvasAnchor,
  tension: number
): CanvasEdgeGeometry {
  const pull = clampCanvasTension(tension)
  const distance = Math.hypot(end.x - start.x, end.y - start.y)
  const reach = Math.max(36, distance * (0.12 + pull * 0.55))

  const c1x = start.x + start.nx * reach
  const c1y = start.y + start.ny * reach
  const c2x = end.x + end.nx * reach
  const c2y = end.y + end.ny * reach

  return {
    d: `M ${round(start.x)} ${round(start.y)} C ${round(c1x)} ${round(c1y)}, ${round(c2x)} ${round(c2y)}, ${round(end.x)} ${round(end.y)}`,
    midX: (start.x + 3 * c1x + 3 * c2x + end.x) / 8,
    midY: (start.y + 3 * c1y + 3 * c2y + end.y) / 8
  }
}

export function canvasEdgeGeometry(
  from: CanvasRect,
  to: CanvasRect,
  fromSide: CanvasSide,
  toSide: CanvasSide,
  tension: number
): CanvasEdgeGeometry {
  return canvasEdgeGeometryFromAnchors(
    canvasAnchor(from, fromSide),
    canvasAnchor(to, toSide),
    tension
  )
}

/** Anchors and path for a link that is still being dragged. */
export function canvasDraftEdgePathFromAnchor(
  start: CanvasAnchor,
  point: CanvasPoint,
  tension: number
): string {
  const pull = clampCanvasTension(tension)
  const distance = Math.hypot(point.x - start.x, point.y - start.y)
  const reach = Math.max(36, distance * (0.12 + pull * 0.55))
  const c1x = start.x + start.nx * reach
  const c1y = start.y + start.ny * reach
  return `M ${round(start.x)} ${round(start.y)} C ${round(c1x)} ${round(c1y)}, ${round(point.x)} ${round(point.y)}, ${round(point.x)} ${round(point.y)}`
}

export function canvasDraftEdgePath(
  from: CanvasRect,
  fromSide: CanvasSide,
  point: CanvasPoint,
  tension: number
): string {
  return canvasDraftEdgePathFromAnchor(canvasAnchor(from, fromSide), point, tension)
}

/** Every node reachable by following outgoing edges from `rootId`. */
export function canvasDescendants(
  edges: readonly CanvasEdge[],
  rootId: string
): Set<string> {
  const outgoing = new Map<string, string[]>()
  for (const edge of edges) {
    const list = outgoing.get(edge.fromNode)
    if (list) list.push(edge.toNode)
    else outgoing.set(edge.fromNode, [edge.toNode])
  }
  const seen = new Set<string>()
  const queue = [...(outgoing.get(rootId) ?? [])]
  while (queue.length > 0) {
    const id = queue.pop() as string
    if (seen.has(id)) continue
    seen.add(id)
    for (const next of outgoing.get(id) ?? []) {
      if (!seen.has(next)) queue.push(next)
    }
  }
  // A cycle back to the root must never hide the root itself.
  seen.delete(rootId)
  return seen
}

export interface CanvasCollapseView {
  /** Nodes hidden behind a collapsed node. */
  hidden: Set<string>
  /** Collapsed node id → hidden descendant count, for the `…` stub label. */
  stubs: Map<string, number>
}

/**
 * Collapse state is a set of node ids ({A} stays recorded while A is hidden
 * inside another collapsed subtree). A collapsed node keeps its card slot as a
 * stub so incoming edges still have an endpoint.
 */
export function canvasCollapseView(
  document: NotesCanvasDocument,
  collapsedIds: Iterable<string>
): CanvasCollapseView {
  const nodeIds = new Set(document.nodes.map((node) => node.id))
  const hidden = new Set<string>()
  const stubs = new Map<string, number>()
  for (const id of collapsedIds) {
    if (!nodeIds.has(id)) continue
    const descendants = canvasDescendants(document.edges, id)
    stubs.set(id, descendants.size)
    for (const descendant of descendants) hidden.add(descendant)
  }
  for (const id of [...stubs.keys()]) {
    if (hidden.has(id)) stubs.delete(id)
  }
  return { hidden, stubs }
}

/** Visible edges: both endpoints are on screen and are not hidden. */
export function canvasVisibleEdges(
  document: NotesCanvasDocument,
  hidden: ReadonlySet<string>
): CanvasEdge[] {
  return document.edges.filter(
    (edge) => !hidden.has(edge.fromNode) && !hidden.has(edge.toNode)
  )
}

/** One hidden card of a stashed subtree, positioned relative to its list card. */
export interface CanvasStashItem {
  id: string
  /** Offset from the owning list card's top-left when it was folded. */
  dx: number
  dy: number
}

/**
 * A subtree folded *into* a list row. Unlike `collapsed` (which keeps a `… n`
 * stub as the edge endpoint), a stash hides every node completely and records
 * the offset so a release can rebase it around the list card's current position.
 * Machine-local UI state, like collapse.
 */
export interface CanvasStash {
  /** List card that hides the subtree. */
  nodeId: string
  /** Row of that list card whose link(s) were folded. */
  rowId: string
  items: CanvasStashItem[]
}

export function canvasStashKey(nodeId: string, rowId: string): string {
  return `${nodeId}:${rowId}`
}

/**
 * Every node folded by one list row: each link target plus its whole subtree.
 * The list card itself is removed, so a cycle back to the owner never hides it.
 */
export function canvasRowSubtree(
  edges: readonly CanvasEdge[],
  nodeId: string,
  rowId: string
): Set<string> {
  const hidden = new Set<string>()
  for (const edge of edges) {
    if (edge.fromNode !== nodeId || edge.fromRow !== rowId) continue
    hidden.add(edge.toNode)
    for (const id of canvasDescendants(edges, edge.toNode)) hidden.add(id)
  }
  hidden.delete(nodeId)
  return hidden
}

export interface CanvasStashView {
  /** Nodes hidden by a stash (no stub is rendered for them). */
  hidden: Set<string>
  /** `canvasStashKey(nodeId, rowId)` → hidden card count for the `(n)` badge. */
  counts: Map<string, number>
}

/**
 * Resolves stash records against the current document. Records for deleted
 * cards are skipped (and produce no count), so a stale stash can never hide a
 * card that has since been removed.
 */
export function canvasStashView(
  document: NotesCanvasDocument,
  stashes: readonly CanvasStash[]
): CanvasStashView {
  const nodeIds = new Set(document.nodes.map((node) => node.id))
  const hidden = new Set<string>()
  const counts = new Map<string, number>()
  for (const stash of stashes) {
    if (!nodeIds.has(stash.nodeId)) continue
    let count = 0
    for (const item of stash.items) {
      if (item.id === stash.nodeId || !nodeIds.has(item.id) || hidden.has(item.id)) continue
      hidden.add(item.id)
      count += 1
    }
    if (count > 0) counts.set(canvasStashKey(stash.nodeId, stash.rowId), count)
  }
  return { hidden, counts }
}

export function canvasNodeLabel(node: CanvasNode): string {
  if (node.type === 'file') return node.file || 'FILE'
  if (node.type === 'group') return node.label || 'GROUP'
  if (node.type === 'link') return node.url || 'LINK'
  if (node.type === 'list') return node.rows?.[0]?.text || 'LIST'
  return node.text || ''
}

export function isCanvasTextNode(node: CanvasNode): boolean {
  return node.type === 'text'
}
