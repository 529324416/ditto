import { createTodoId, sanitizeTodoDocument, type TodoDocument } from './model'
import { createTagItemId, createTagTemplateId } from './tag-templates'
import { registerModuleMerge } from '../data/module-merges'

export function mergeTodoDocuments(
  current: TodoDocument | unknown,
  incoming: TodoDocument | unknown
): TodoDocument {
  const currentDoc = sanitizeTodoDocument(current)
  const incomingDoc = sanitizeTodoDocument(incoming)

  // Custom templates come with fresh ids so two workspaces cannot collide on a
  // template (or item) id; task tag references map through the same table.
  const tagIdMap = new Map<string, string>()
  const templateIdMap = new Map<string, string>()
  const importedTemplates = incomingDoc.tagTemplates.map((template) => {
    const id = createTagTemplateId()
    templateIdMap.set(template.id, id)
    return {
      ...template,
      id,
      items: template.items.map((item) => {
        const tagId = createTagItemId()
        tagIdMap.set(item.id, tagId)
        return { ...item, id: tagId }
      })
    }
  })

  // Projects are user-owned with no shared identity across workspaces, so every
  // incoming project becomes a new project instead of folding into a default.
  const projectIdMap = new Map<string, string>()
  const importedProjects = incomingDoc.projects.map((project) => {
    const id = createTodoId()
    projectIdMap.set(project.id, id)
    return {
      ...project,
      id,
      tagTemplateId: project.tagTemplateId
        ? (templateIdMap.get(project.tagTemplateId) ?? project.tagTemplateId)
        : null
    }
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
        parentId: node.parentId ? (idMap.get(node.parentId) ?? null) : null,
        ...(node.type === 'task'
          ? { tagIds: node.tagIds.map((tagId) => tagIdMap.get(tagId) ?? tagId) }
          : {})
      }
    ]
  })

  return sanitizeTodoDocument({
    projects: [...currentDoc.projects, ...importedProjects],
    items: [...currentDoc.items, ...imported],
    filter: currentDoc.filter,
    tagTemplates: [...currentDoc.tagTemplates, ...importedTemplates],
    lastTagTemplateId: currentDoc.lastTagTemplateId
  })
}

registerModuleMerge({
  id: 'todos',
  merge(current, incoming) {
    return mergeTodoDocuments(current, incoming)
  }
})
