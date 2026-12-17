/**
 * JSON Canvas document diff.
 *
 * A canvas is compared by node / edge id rather than as one JSON blob:
 * - text and list nodes get line-level hunks tagged with `nodeId`; a list's
 *   rows are its lines (row ids are structural metadata, not diff lines)
 * - node / edge additions, removals and field updates are reported separately
 *   in `structural`
 * - layout / styling changes (position, size, colour, background) are ignored
 * - every node type is visible; unlike Lucy's text-only canvas tools, Ditto's
 *   file / group / link nodes are part of the AI-visible document as well
 */

import { diffLines } from 'diff'
import type {
  CanvasEdge,
  CanvasNode,
  NotesCanvasDocument
} from '../../../../shared/notes-canvas'
import {
  attachContext,
  splitLines,
  toHunks,
  withTrailingNewline,
  type Hunk
} from './hunk'

export type CanvasStructuralChange = {
  kind:
    | 'node_added'
    | 'node_removed'
    | 'node_updated'
    | 'edge_added'
    | 'edge_removed'
    | 'edge_updated'
  /** Node id or edge id. */
  id: string
  /** Node type for `node_*` changes. */
  nodeType?: string
  /** Fields that changed for `node_updated` / `edge_updated`. */
  fields?: string[]
  /** Edge endpoints for `edge_*` changes. */
  fromNode?: string
  toNode?: string
  /** Ditto list-row anchor for an added / removed edge. */
  fromRow?: string
}

export type CanvasDiff = {
  /** Line hunks grouped under the node whose text changed. */
  changes: Hunk[]
  /** Node and edge structure changes. */
  structural: CanvasStructuralChange[]
}

const NODE_LAYOUT_FIELDS = new Set([
  'id',
  'type',
  'x',
  'y',
  'width',
  'height',
  'color',
  'background',
  'backgroundStyle'
])

const EDGE_LAYOUT_FIELDS = new Set(['id', 'color'])

function isLineNode(node: CanvasNode): boolean {
  return node.type === 'text' || node.type === 'list'
}

function nodeText(node: CanvasNode): string {
  if (node.type === 'text') return typeof node.text === 'string' ? node.text : ''
  if (node.type === 'list') {
    return (node.rows ?? []).map((row) => (typeof row.text === 'string' ? row.text : '')).join('\n')
  }
  return ''
}

function stableValue(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableValue(record[key])}`)
    .join(',')}}`
}

function fieldValue(object: Record<string, unknown>, field: string): unknown {
  return Object.prototype.hasOwnProperty.call(object, field) ? object[field] : undefined
}

function changedFields(
  oldObject: Record<string, unknown>,
  newObject: Record<string, unknown>,
  ignored: ReadonlySet<string>
): string[] {
  const fields = new Set([...Object.keys(oldObject), ...Object.keys(newObject)])
  const result: string[] = []
  for (const field of [...fields].sort()) {
    if (ignored.has(field)) continue
    if (stableValue(fieldValue(oldObject, field)) === stableValue(fieldValue(newObject, field))) {
      continue
    }
    result.push(field)
  }
  return result
}

function tagNodeId(hunks: Hunk[], nodeId: string): Hunk[] {
  return hunks.map((hunk) => ({ ...hunk, nodeId }))
}

function nodeHunks(oldText: string, newText: string): Hunk[] {
  if (oldText === newText) return []
  return toHunks(
    diffLines(withTrailingNewline(oldText), withTrailingNewline(newText))
  )
}

function attachCanvasContext(
  changes: Hunk[],
  newNodes: ReadonlyMap<string, CanvasNode>,
  contextLength: number
): void {
  const byNode = new Map<string, Hunk[]>()
  for (const hunk of changes) {
    if (!hunk.nodeId) continue
    const list = byNode.get(hunk.nodeId)
    if (list) list.push(hunk)
    else byNode.set(hunk.nodeId, [hunk])
  }
  for (const [nodeId, hunks] of byNode) {
    const node = newNodes.get(nodeId)
    if (!node) continue // Removed nodes have no new text to provide context.
    attachContext(hunks, splitLines(nodeText(node)), contextLength)
  }
}

/**
 * Compare two sanitized canvas documents.
 *
 * `contextLength` is the total before + after budget per hunk, clamped by
 * `attachContext` to 32–128 lines and taken from the changed node's new text.
 */
export function diffCanvas(
  oldDocument: NotesCanvasDocument,
  newDocument: NotesCanvasDocument,
  contextLength?: number
): CanvasDiff {
  const changes: Hunk[] = []
  const structural: CanvasStructuralChange[] = []
  const oldNodes = new Map(oldDocument.nodes.map((node) => [node.id, node]))
  const newNodes = new Map(newDocument.nodes.map((node) => [node.id, node]))

  for (const node of newDocument.nodes) {
    const oldNode = oldNodes.get(node.id)
    const lineNode = isLineNode(node)
    if (!oldNode || oldNode.type !== node.type) {
      structural.push({ kind: 'node_added', id: node.id, nodeType: node.type })
      if (lineNode) {
        const text = nodeText(node)
        if (text) changes.push(...tagNodeId(nodeHunks('', text), node.id))
      }
      continue
    }

    if (lineNode) {
      const oldText = nodeText(oldNode)
      const newText = nodeText(node)
      if (oldText !== newText) {
        changes.push(...tagNodeId(nodeHunks(oldText, newText), node.id))
      }
    }

    const ignored = new Set(NODE_LAYOUT_FIELDS)
    // Text / list content is represented by the line hunks above.
    if (lineNode) {
      ignored.add('text')
      ignored.add('rows')
    }
    const fields = changedFields(oldNode, node, ignored)
    if (fields.length > 0) {
      structural.push({
        kind: 'node_updated',
        id: node.id,
        nodeType: node.type,
        fields
      })
    }
  }

  for (const oldNode of oldDocument.nodes) {
    const newNode = newNodes.get(oldNode.id)
    if (newNode && newNode.type === oldNode.type) continue
    structural.push({ kind: 'node_removed', id: oldNode.id, nodeType: oldNode.type })
    if (isLineNode(oldNode)) {
      const text = nodeText(oldNode)
      if (text) changes.push(...tagNodeId(nodeHunks(text, ''), oldNode.id))
    }
  }

  const oldEdges = new Map(oldDocument.edges.map((edge) => [edge.id, edge]))
  const newEdges = new Map(newDocument.edges.map((edge) => [edge.id, edge]))

  for (const edge of newDocument.edges) {
    const oldEdge = oldEdges.get(edge.id)
    if (!oldEdge) {
      structural.push({
        kind: 'edge_added',
        id: edge.id,
        fromNode: edge.fromNode,
        toNode: edge.toNode,
        ...(edge.fromRow ? { fromRow: edge.fromRow } : {})
      })
      continue
    }
    const fields = changedFields(
      oldEdge as unknown as Record<string, unknown>,
      edge as unknown as Record<string, unknown>,
      EDGE_LAYOUT_FIELDS
    )
    if (fields.length > 0) {
      structural.push({
        kind: 'edge_updated',
        id: edge.id,
        fromNode: edge.fromNode,
        toNode: edge.toNode,
        fields
      })
    }
  }

  for (const oldEdge of oldDocument.edges) {
    if (newEdges.has(oldEdge.id)) continue
    structural.push({
      kind: 'edge_removed',
      id: oldEdge.id,
      fromNode: oldEdge.fromNode,
      toNode: oldEdge.toNode,
      ...(oldEdge.fromRow ? { fromRow: oldEdge.fromRow } : {})
    })
  }

  if (typeof contextLength === 'number' && contextLength > 0) {
    attachCanvasContext(changes, newNodes, contextLength)
  }

  return { changes, structural }
}
