import {
  CANVAS_MAX_NODES,
  createCanvasId,
  sanitizeCanvasDocument,
  type CanvasListRow,
  type CanvasNode,
  type NotesCanvasDocument
} from './notes-canvas'

function normalizeText(text: string): string {
  return text.replace(/\r\n|\r/g, '\n')
}

function textLines(text: string): string[] {
  if (!text) return []
  const lines = normalizeText(text).split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

function uniqueCanvasId(used: Set<string>): string {
  let id = createCanvasId()
  while (used.has(id)) id = createCanvasId()
  used.add(id)
  return id
}

function optionalFiniteNumber(value: unknown, label: string): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number.`)
  }
  return value
}

function optionalString(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string') throw new Error(`${label} must be a string.`)
  return value
}

export interface CanvasTextNodeInput {
  type?: 'text' | 'list'
  text?: string
  id?: string
  x?: number
  y?: number
  width?: number
  height?: number
  color?: string
}

export interface CanvasTextNodeChange {
  document: NotesCanvasDocument
  node: CanvasNode
}

export interface CanvasNodeTextAppend extends CanvasTextNodeChange {
  addedRowIds?: string[]
}

function findNode(document: NotesCanvasDocument, nodeId: string): CanvasNode {
  const node = document.nodes.find((entry) => entry.id === nodeId)
  if (!node) throw new Error(`Node '${nodeId}' does not exist in the canvas.`)
  return node
}

function replaceNode(
  document: NotesCanvasDocument,
  nodeId: string,
  raw: Record<string, unknown>,
  edges = document.edges
): CanvasTextNodeChange {
  const sanitized = sanitizeCanvasDocument({
    nodes: document.nodes.map((entry) => (entry.id === nodeId ? { ...entry, ...raw } : entry)),
    edges,
    ...(document.tags?.length ? { tags: document.tags } : {})
  })
  const node = sanitized.nodes.find((entry) => entry.id === nodeId)
  if (!node) throw new Error('The node could not be updated; check its fields.')
  return { document: sanitized, node }
}

export function addCanvasTextNode(
  document: NotesCanvasDocument,
  input: CanvasTextNodeInput
): CanvasTextNodeChange {
  if (document.nodes.length >= CANVAS_MAX_NODES) {
    throw new Error('The canvas already has the maximum number of nodes.')
  }
  const type = input.type === 'list' ? 'list' : 'text'
  const used = new Set(document.nodes.map((node) => node.id))
  let id = typeof input.id === 'string' ? input.id.trim() : ''
  if (id.length > 96) throw new Error('id must be at most 96 characters.')
  if (id && used.has(id)) throw new Error(`A node with id '${id}' already exists.`)
  if (!id) id = uniqueCanvasId(used)
  used.add(id)

  const x = optionalFiniteNumber(input.x, 'x')
  const y = optionalFiniteNumber(input.y, 'y')
  const width = optionalFiniteNumber(input.width, 'width')
  const height = optionalFiniteNumber(input.height, 'height')
  const color = optionalString(input.color, 'color')
  const text = normalizeText(input.text ?? '')
  const raw: Record<string, unknown> = {
    id,
    type,
    ...(x !== undefined ? { x } : {}),
    ...(y !== undefined ? { y } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(color !== undefined ? { color } : {})
  }
  if (type === 'text') {
    raw.text = text
  } else {
    const lines = textLines(text)
    const rows: CanvasListRow[] =
      lines.length > 0
        ? lines.map((line) => ({ id: uniqueCanvasId(used), text: line }))
        : [{ id: uniqueCanvasId(used), text: '' }]
    raw.rows = rows
  }
  const sanitized = sanitizeCanvasDocument({
    nodes: [...document.nodes, raw],
    edges: document.edges,
    ...(document.tags?.length ? { tags: document.tags } : {})
  })
  const node = sanitized.nodes.find((entry) => entry.id === id)
  if (!node || sanitized.nodes.length !== document.nodes.length + 1) {
    throw new Error('The node could not be added; check its id and fields.')
  }
  return { document: sanitized, node }
}

function nodeRowsForLines(
  existing: readonly CanvasListRow[],
  lines: readonly string[],
  used: Set<string>
): CanvasListRow[] {
  const rows: CanvasListRow[] = []
  for (const [index, line] of lines.entries()) {
    const candidate = existing[index]?.id
    const id = candidate && !used.has(candidate) ? candidate : uniqueCanvasId(used)
    used.add(id)
    rows.push({ id, text: line })
  }
  return rows
}

export function replaceCanvasNodeText(
  document: NotesCanvasDocument,
  nodeId: string,
  text: string
): CanvasTextNodeChange {
  const node = findNode(document, nodeId)
  const normalized = normalizeText(text)
  if (node.type === 'text') {
    if ((node.text ?? '') === normalized) return { document, node }
    return replaceNode(document, nodeId, { text: normalized })
  }
  if (node.type === 'list') {
    const lines = textLines(normalized)
    const used = new Set<string>()
    const rows = nodeRowsForLines(node.rows ?? [], lines, used)
    const oldIds = new Set((node.rows ?? []).map((row) => row.id))
    const kept = new Set(rows.map((row) => row.id))
    const removed = new Set([...oldIds].filter((rowId) => !kept.has(rowId)))
    const edges = document.edges.filter(
      (edge) =>
        !(
          edge.fromNode === nodeId &&
          edge.fromRow &&
          removed.has(edge.fromRow)
        )
    )
    return replaceNode(document, nodeId, { rows }, edges)
  }
  throw new Error('Only text and list nodes support replacing node text.')
}

export function appendCanvasNodeText(
  document: NotesCanvasDocument,
  nodeId: string,
  text: string
): CanvasNodeTextAppend {
  const node = findNode(document, nodeId)
  const addition = normalizeText(text)
  if (!addition) return { document, node }
  if (node.type === 'text') {
    const current = node.text ?? ''
    const next =
      current === '' || current.endsWith('\n')
        ? `${current}${addition}`
        : `${current}\n${addition}`
    if (next === current) return { document, node }
    return replaceNode(document, nodeId, { text: next })
  }
  if (node.type === 'list') {
    const lines = textLines(addition)
    if (lines.length === 0) return { document, node }
    const used = new Set((node.rows ?? []).map((row) => row.id))
    const addedRows = lines.map((line) => ({ id: uniqueCanvasId(used), text: line }))
    return {
      ...replaceNode(document, nodeId, {
        rows: [...(node.rows ?? []), ...addedRows]
      }),
      addedRowIds: addedRows.map((row) => row.id)
    }
  }
  throw new Error('Only text and list nodes support appending node text.')
}
