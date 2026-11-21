import type { TodoProject, TodoRepositoryFolder } from './model'

export type TodoRepositoryNode =
  | { kind: 'folder'; folder: TodoRepositoryFolder; children: TodoRepositoryNode[] }
  | { kind: 'project'; project: TodoProject }

export type TodoRepositoryFlatItem =
  | {
      kind: 'folder'
      id: string
      depth: number
      folder: TodoRepositoryFolder
      hasChildren: boolean
      expanded: boolean
    }
  | {
      kind: 'project'
      id: string
      depth: number
      project: TodoProject
      hasChildren: false
      expanded: false
    }

function compareItems(a: TodoRepositoryNode, b: TodoRepositoryNode): number {
  const aOrder = a.kind === 'folder' ? a.folder.order : a.project.repositoryOrder
  const bOrder = b.kind === 'folder' ? b.folder.order : b.project.repositoryOrder
  if (aOrder !== bOrder) return aOrder - bOrder
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
  const aTitle = a.kind === 'folder' ? a.folder.title : a.project.title
  const bTitle = b.kind === 'folder' ? b.folder.title : b.project.title
  const aId = a.kind === 'folder' ? a.folder.id : a.project.id
  const bId = b.kind === 'folder' ? b.folder.id : b.project.id
  return aTitle.localeCompare(bTitle) || aId.localeCompare(bId)
}

/**
 * Builds the folder tree used by the repository view. The data is stored flat
 * (folders have parentId, Projects have repositoryFolderId), so this is the one
 * place that turns it into nested nodes. Cycles are ignored defensively.
 */
export function buildTodoRepositoryTree(
  projects: readonly TodoProject[],
  folders: readonly TodoRepositoryFolder[]
): TodoRepositoryNode[] {
  const folderChildren = new Map<string | null, TodoRepositoryFolder[]>()
  for (const folder of folders) {
    const parentId = folder.parentId
    const bucket = folderChildren.get(parentId)
    if (bucket) bucket.push(folder)
    else folderChildren.set(parentId, [folder])
  }
  const projectChildren = new Map<string | null, TodoProject[]>()
  for (const project of projects) {
    const parentId = project.repositoryFolderId
    const bucket = projectChildren.get(parentId)
    if (bucket) bucket.push(project)
    else projectChildren.set(parentId, [project])
  }

  const visited = new Set<string>()
  const build = (parentId: string | null): TodoRepositoryNode[] => {
    const nodes: TodoRepositoryNode[] = []
    for (const folder of folderChildren.get(parentId) ?? []) {
      if (visited.has(folder.id)) continue
      visited.add(folder.id)
      nodes.push({
        kind: 'folder',
        folder,
        children: build(folder.id)
      })
    }
    for (const project of projectChildren.get(parentId) ?? []) {
      nodes.push({ kind: 'project', project })
    }
    return nodes.sort(compareItems)
  }
  return build(null)
}

export function flattenTodoRepositoryTree(
  nodes: readonly TodoRepositoryNode[],
  expanded: ReadonlySet<string>,
  depth = 0
): TodoRepositoryFlatItem[] {
  const result: TodoRepositoryFlatItem[] = []
  for (const node of nodes) {
    if (node.kind === 'project') {
      result.push({
        kind: 'project',
        id: node.project.id,
        depth,
        project: node.project,
        hasChildren: false,
        expanded: false
      })
      continue
    }
    const isExpanded = expanded.has(node.folder.id)
    result.push({
      kind: 'folder',
      id: node.folder.id,
      depth,
      folder: node.folder,
      hasChildren: node.children.length > 0,
      expanded: isExpanded
    })
    if (isExpanded) result.push(...flattenTodoRepositoryTree(node.children, expanded, depth + 1))
  }
  return result
}

export function repositoryFolderPath(
  folders: readonly TodoRepositoryFolder[],
  folderId: string | null
): string[] {
  if (!folderId) return []
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const parts: string[] = []
  const visited = new Set<string>()
  let current = byId.get(folderId)
  let guard = 0
  while (current && guard < 128) {
    if (visited.has(current.id)) break
    visited.add(current.id)
    parts.push(current.title)
    current = current.parentId ? byId.get(current.parentId) : undefined
    guard += 1
  }
  return parts.reverse()
}

export function repositoryFolderDescendants(
  folders: readonly TodoRepositoryFolder[],
  folderId: string
): Set<string> {
  const children = new Map<string | null, TodoRepositoryFolder[]>()
  for (const folder of folders) {
    const bucket = children.get(folder.parentId)
    if (bucket) bucket.push(folder)
    else children.set(folder.parentId, [folder])
  }
  const result = new Set<string>()
  const walk = (id: string): void => {
    for (const child of children.get(id) ?? []) {
      if (result.has(child.id)) continue
      result.add(child.id)
      walk(child.id)
    }
  }
  walk(folderId)
  return result
}

export function canMoveRepositoryFolder(
  folders: readonly TodoRepositoryFolder[],
  folderId: string,
  parentId: string | null
): boolean {
  if (folderId === parentId) return false
  if (!parentId) return true
  if (!folders.some((folder) => folder.id === parentId)) return false
  return !repositoryFolderDescendants(folders, folderId).has(parentId)
}

export function nextRepositoryOrder(
  projects: readonly TodoProject[],
  folders: readonly TodoRepositoryFolder[],
  parentId: string | null
): number {
  let max = -1
  for (const project of projects) {
    if (project.repositoryFolderId === parentId) {
      max = Math.max(max, project.repositoryOrder)
    }
  }
  for (const folder of folders) {
    if (folder.parentId === parentId) max = Math.max(max, folder.order)
  }
  return max + 1
}
