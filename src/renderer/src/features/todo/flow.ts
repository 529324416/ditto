import type { TodoTask } from './model'

export const FLOW_NODE_WIDTH = 280
export const FLOW_NODE_HEIGHT = 200
/** Hangar's Path node is deliberately flatter than the token cards. */
export const FLOW_HANGAR_NODE_HEIGHT = 150
export const FLOW_NODE_GAP_X = 100
export const FLOW_NODE_GAP_Y = 54
export const FLOW_CANVAS_PAD = 80
export const FLOW_GRID_SIZE = 32

export type FlowLineStyle = 'curved' | 'straight' | 'elbow'

export interface FlowPoint {
  x: number
  y: number
}

export interface FlowEdge {
  key: string
  sourceId: string
  targetId: string
  path: string
}

function isTask(value: unknown): value is TodoTask {
  return Boolean(value && typeof value === 'object' && (value as TodoTask).type === 'task')
}

/**
 * Builds stable FLOW positions. Explicit coordinates win; tasks without a saved
 * position are placed in dependency-depth columns. A cycle cannot exist in
 * persisted data, but the visiting guard keeps malformed input finite.
 */
export function buildTodoFlowLayout(
  tasks: readonly TodoTask[],
  overrides?: ReadonlyMap<string, FlowPoint>,
  nodeHeight: number = FLOW_NODE_HEIGHT
): Map<string, FlowPoint> {
  const byId = new Map<string, TodoTask>()
  for (const task of tasks) {
    if (isTask(task)) byId.set(task.id, task)
  }

  const depthCache = new Map<string, number>()
  const visiting = new Set<string>()
  const depthOf = (taskId: string): number => {
    const cached = depthCache.get(taskId)
    if (cached !== undefined) return cached
    const task = byId.get(taskId)
    if (!task || visiting.has(taskId)) return 0
    visiting.add(taskId)
    let depth = 0
    for (const dependencyId of task.dependsOn) {
      if (!byId.has(dependencyId)) continue
      depth = Math.max(depth, depthOf(dependencyId) + 1)
    }
    visiting.delete(taskId)
    depthCache.set(taskId, depth)
    return depth
  }

  const columns = new Map<number, string[]>()
  for (const task of tasks) {
    if (!isTask(task)) continue
    const depth = depthOf(task.id)
    const column = columns.get(depth)
    if (column) column.push(task.id)
    else columns.set(depth, [task.id])
  }

  const auto = new Map<string, FlowPoint>()
  for (const depth of [...columns.keys()].sort((a, b) => a - b)) {
    const ids = columns.get(depth) ?? []
    ids.forEach((id, index) => {
      auto.set(id, {
        x: FLOW_CANVAS_PAD + depth * (FLOW_NODE_WIDTH + FLOW_NODE_GAP_X),
        y:
          FLOW_CANVAS_PAD +
          320 +
          index * (nodeHeight + FLOW_NODE_GAP_Y)
      })
    })
  }

  const positions = new Map<string, FlowPoint>()
  for (const task of tasks) {
    if (!isTask(task)) continue
    const override = overrides?.get(task.id)
    if (override) {
      positions.set(task.id, override)
      continue
    }
    if (typeof task.flowX === 'number' && typeof task.flowY === 'number') {
      positions.set(task.id, { x: task.flowX, y: task.flowY })
      continue
    }
    const fallback = auto.get(task.id)
    if (fallback) positions.set(task.id, fallback)
  }
  return positions
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

/** Snaps one canvas point to the visible grid. */
export function snapFlowPoint(point: FlowPoint): FlowPoint {
  const x = Math.round(point.x / FLOW_GRID_SIZE) * FLOW_GRID_SIZE
  const y = Math.round(point.y / FLOW_GRID_SIZE) * FLOW_GRID_SIZE
  return { x: Object.is(x, -0) ? 0 : x, y: Object.is(y, -0) ? 0 : y }
}

/** Cubic (default), straight, or right-angle elbow link from a prerequisite output to a dependent input. */
export function todoFlowEdgePath(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  style: FlowLineStyle = 'curved'
): string {
  if (style === 'straight') {
    return `M ${round(sourceX)} ${round(sourceY)} L ${round(targetX)} ${round(targetY)}`
  }
  if (style === 'elbow') {
    const corridor = targetX - 56
    return `M ${round(sourceX)} ${round(sourceY)} H ${round(corridor)} V ${round(targetY)} H ${round(targetX)}`
  }
  const control = Math.max(56, Math.abs(targetX - sourceX) * 0.45)
  return `M ${round(sourceX)} ${round(sourceY)} C ${round(sourceX + control)} ${round(sourceY)}, ${round(targetX - control)} ${round(targetY)}, ${round(targetX)} ${round(targetY)}`
}

/** Builds edges for all visible dependencies, skipping missing endpoints. */
export function buildTodoFlowEdges(
  tasks: readonly TodoTask[],
  positions: ReadonlyMap<string, FlowPoint>,
  style: FlowLineStyle = 'curved',
  nodeHeight: number = FLOW_NODE_HEIGHT
): FlowEdge[] {
  const taskById = new Map<string, TodoTask>()
  for (const task of tasks) {
    if (isTask(task) && positions.has(task.id)) taskById.set(task.id, task)
  }

  const edges: FlowEdge[] = []
  for (const target of taskById.values()) {
    const targetPosition = positions.get(target.id)
    if (!targetPosition) continue
    for (const sourceId of target.dependsOn) {
      if (!taskById.has(sourceId)) continue
      const sourcePosition = positions.get(sourceId)
      if (!sourcePosition) continue
      edges.push({
        key: `${sourceId}->${target.id}`,
        sourceId,
        targetId: target.id,
        path: todoFlowEdgePath(
          sourcePosition.x + FLOW_NODE_WIDTH,
          sourcePosition.y + nodeHeight / 2,
          targetPosition.x,
          targetPosition.y + nodeHeight / 2,
          style
        )
      })
    }
  }
  return edges
}

export function todoFlowWorldSize(
  positions: ReadonlyMap<string, FlowPoint>,
  nodeHeight: number = FLOW_NODE_HEIGHT
): { width: number; height: number } {
  let maxX = 0
  let maxY = 0
  for (const position of positions.values()) {
    maxX = Math.max(maxX, position.x + FLOW_NODE_WIDTH)
    maxY = Math.max(maxY, position.y + nodeHeight)
  }
  return {
    width: Math.max(1600, maxX + FLOW_CANVAS_PAD * 2),
    height: Math.max(1000, maxY + FLOW_CANVAS_PAD * 2)
  }
}
