import { createTodoId, sanitizeTodoDocument, type TodoDocument } from './model'
import { registerModuleMerge } from '../data/module-merges'

export function mergeTodoDocuments(
  current: TodoDocument | unknown,
  incoming: TodoDocument | unknown
): TodoDocument {
  const currentDoc = sanitizeTodoDocument(current)
  const incomingDoc = sanitizeTodoDocument(incoming)

  // Projects are user-owned with no shared identity across workspaces, so every
  // incoming project becomes a new project instead of folding into a default.
  const projectIdMap = new Map<string, string>()
  const importedProjects = incomingDoc.projects.map((project) => {
    const id = createTodoId()
    projectIdMap.set(project.id, id)
    return { ...project, id }
  })

  const idMap = new Map<string, string>()
  for (const node of incomingDoc.items) idMap.set(node.id, createTodoId())

  const imported = incomingDoc.items.flatMap((node) => {
    const projectId = projectIdMap.get(node.projectId)
    if (!projectId) return []
    return [
      {
        ...node,
        id: idMap.get(node.id) ?? createTodoId(),
        projectId,
        parentId: node.parentId ? (idMap.get(node.parentId) ?? null) : null
      }
    ]
  })

  return sanitizeTodoDocument({
    projects: [...currentDoc.projects, ...importedProjects],
    items: [...currentDoc.items, ...imported],
    filter: currentDoc.filter
  })
}

registerModuleMerge({
  id: 'todos',
  merge(current, incoming) {
    return mergeTodoDocuments(current, incoming)
  }
})
