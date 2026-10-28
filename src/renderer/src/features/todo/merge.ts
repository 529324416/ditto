import {
  DEFAULT_TODO_PROJECT_ID,
  createTodoId,
  isDefaultTodoProject,
  sanitizeTodoDocument,
  type TodoDocument
} from './model'
import { registerModuleMerge } from '../data/module-merges'

export function mergeTodoDocuments(
  current: TodoDocument | unknown,
  incoming: TodoDocument | unknown
): TodoDocument {
  const currentDoc = sanitizeTodoDocument(current)
  const incomingDoc = sanitizeTodoDocument(incoming)
  const projectIdMap = new Map<string, string>()
  const importedProjects = []

  for (const project of incomingDoc.projects) {
    if (isDefaultTodoProject(project)) {
      projectIdMap.set(project.id, DEFAULT_TODO_PROJECT_ID)
      continue
    }
    const id = createTodoId()
    projectIdMap.set(project.id, id)
    importedProjects.push({ ...project, id })
  }

  const idMap = new Map<string, string>()
  for (const node of incomingDoc.items) idMap.set(node.id, createTodoId())

  const imported = incomingDoc.items.map((node) => ({
    ...node,
    id: idMap.get(node.id) ?? createTodoId(),
    projectId: projectIdMap.get(node.projectId) ?? DEFAULT_TODO_PROJECT_ID,
    parentId: node.parentId ? (idMap.get(node.parentId) ?? null) : null,
    collection: node.parentId ? null : node.collection
  }))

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
