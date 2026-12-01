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

  // Collections are lightweight labels, so a merge reuses an existing local
  // collection with the same title (case-insensitive) instead of duplicating it.
  const collectionIdMap = new Map<string, string>()
  const mergedCollections = [...currentDoc.collections]
  for (const collection of incomingDoc.collections) {
    const existing = mergedCollections.find(
      (candidate) => candidate.title.toLocaleLowerCase() === collection.title.toLocaleLowerCase()
    )
    if (existing) {
      collectionIdMap.set(collection.id, existing.id)
      continue
    }
    const next = { ...collection, id: createTodoId() }
    collectionIdMap.set(collection.id, next.id)
    mergedCollections.push(next)
  }

  // Projects are user-owned with no shared identity across workspaces, so every
  // incoming project becomes a new project instead of folding into a default.
  const projectIdMap = new Map<string, string>()
  const importedProjects = incomingDoc.projects.map((project, index) => {
    const id = createTodoId()
    projectIdMap.set(project.id, id)
    return {
      ...project,
      id,
      collectionId: project.collectionId
        ? (collectionIdMap.get(project.collectionId) ?? null)
        : null,
      tagTemplateId: project.tagTemplateId
        ? (templateIdMap.get(project.tagTemplateId) ?? project.tagTemplateId)
        : null,
      // Repository folders are workspace-local; incoming Projects land at root.
      repositoryFolderId: null,
      repositoryOrder: currentDoc.projects.length + index
    }
  })

  const idMap = new Map<string, string>()
  for (const node of incomingDoc.items) idMap.set(node.id, createTodoId())

  const loopIdMap = new Map<string, string>()
  for (const loop of incomingDoc.loops) loopIdMap.set(loop.id, createTodoId())

  // Versions are Project-scoped; their ids are remapped like everything else.
  const versionIdMap = new Map<string, string>()
  for (const version of incomingDoc.versions) versionIdMap.set(version.id, createTodoId())

  const importedVersions = incomingDoc.versions.flatMap((version) => {
    const projectId = projectIdMap.get(version.projectId)
    if (!projectId) return []
    return [
      {
        ...version,
        id: versionIdMap.get(version.id) ?? createTodoId(),
        projectId
      }
    ]
  })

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
          ? {
              tagIds: node.tagIds.map((tagId) => tagIdMap.get(tagId) ?? tagId),
              loopTemplateId: node.loopTemplateId
                ? (loopIdMap.get(node.loopTemplateId) ?? null)
                : null,
              versionId: node.versionId ? (versionIdMap.get(node.versionId) ?? null) : null,
              dependsOn: node.dependsOn.flatMap((dependencyId) => {
                const mapped = idMap.get(dependencyId)
                return mapped ? [mapped] : []
              })
            }
          : {})
      }
    ]
  })

  const importedLoops = incomingDoc.loops.flatMap((loop) => {
    const projectId = projectIdMap.get(loop.projectId)
    if (!projectId) return []
    return [
      {
        ...loop,
        id: loopIdMap.get(loop.id) ?? createTodoId(),
        projectId,
        parentId: loop.parentId ? (idMap.get(loop.parentId) ?? null) : null,
        tagIds: loop.tagIds.map((tagId) => tagIdMap.get(tagId) ?? tagId)
      }
    ]
  })

  return sanitizeTodoDocument({
    projects: [...currentDoc.projects, ...importedProjects],
    collections: mergedCollections,
    repositoryFolders: currentDoc.repositoryFolders,
    items: [...currentDoc.items, ...imported],
    filter: currentDoc.filter,
    // The view is per-Workspace state; an imported bundle must not move it.
    lastBrowseMode: currentDoc.lastBrowseMode,
    tagTemplates: [...currentDoc.tagTemplates, ...importedTemplates],
    lastTagTemplateId: currentDoc.lastTagTemplateId,
    // The recycle bin is local history, not module content: a merge keeps the
    // current workspace's trash and never imports another workspace's deletes.
    trash: currentDoc.trash,
    loops: [...currentDoc.loops, ...importedLoops],
    versions: [...currentDoc.versions, ...importedVersions]
  })
}

registerModuleMerge({
  id: 'todos',
  merge(current, incoming) {
    return mergeTodoDocuments(current, incoming)
  }
})
