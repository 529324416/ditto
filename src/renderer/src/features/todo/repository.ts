import { readDocument, writeDocument } from '@renderer/tools/documents'
import { migrateModuleDocument } from '@renderer/features/data/module-migrations'
import './migration'
import {
  TODO_DOCUMENT_KEY,
  TODO_SCHEMA_VERSION,
  createEmptyTodoDocument,
  sanitizeTodoDocument,
  type TodoDocument,
  type TodoCollection,
  type TodoFilterState,
  type TodoLoop,
  type TodoNode,
  type TodoProject,
  type TodoRepositoryFolder,
  type TodoTagTemplate,
  type TodoTrashEntry
} from './model'
import { isTodoBrowseMode, readLegacyTodoBrowseMode } from './browse-mode'

export async function loadTodos(): Promise<TodoDocument> {
  const document = await readDocument<TodoDocument>(TODO_DOCUMENT_KEY)
  if (!document) {
    const fresh = createEmptyTodoDocument()
    await saveTodos(
      fresh.projects,
      fresh.collections,
      fresh.repositoryFolders,
      fresh.items,
      fresh.filter,
      fresh.lastBrowseMode,
      fresh.tagTemplates,
      fresh.lastTagTemplateId,
      fresh.trash,
      fresh.loops
    )
    return fresh
  }

  const storedBrowseMode = (document.data as { lastBrowseMode?: unknown } | null)?.lastBrowseMode
  const migrated = migrateModuleDocument('todos', document.schemaVersion, document.data)
  const data = migrated.data as TodoDocument
  // A workspace created before schema 30 has no stored view. Seed it once from
  // the old machine-local value so the update does not jump back to EDIT.
  if (!isTodoBrowseMode(storedBrowseMode)) {
    const legacyMode = readLegacyTodoBrowseMode()
    if (legacyMode) data.lastBrowseMode = legacyMode
  }
  if (migrated.schemaVersion !== document.schemaVersion) {
    // Main-process backup is created when schemaVersion increases.
    await writeDocument<TodoDocument>(TODO_DOCUMENT_KEY, data, {
      schemaVersion: migrated.schemaVersion
    })
  } else if (!sameDocumentShape(document.data, data)) {
    // Sanitizing can create the permanent project or repair invalid nodes.
    await writeDocument<TodoDocument>(TODO_DOCUMENT_KEY, data, {
      schemaVersion: TODO_SCHEMA_VERSION
    })
  }
  return data
}

export async function saveTodos(
  projects: readonly TodoProject[],
  collections: readonly TodoCollection[],
  repositoryFolders: readonly TodoRepositoryFolder[],
  items: readonly TodoNode[],
  filter: TodoFilterState,
  lastBrowseMode: TodoDocument['lastBrowseMode'],
  tagTemplates: readonly TodoTagTemplate[],
  lastTagTemplateId: string,
  trash: readonly TodoTrashEntry[],
  loops: readonly TodoLoop[]
): Promise<string> {
  const payload: TodoDocument = {
    projects: projects.map((project) => ({ ...project })),
    collections: collections.map((collection) => ({ ...collection })),
    repositoryFolders: repositoryFolders.map((folder) => ({ ...folder })),
    items: items.map((item) => ({ ...item })),
    filter: { ...filter },
    lastBrowseMode,
    tagTemplates: tagTemplates.map((template) => ({
      ...template,
      items: template.items.map((tag) => ({ ...tag }))
    })),
    lastTagTemplateId,
    trash: trash.map((entry) => ({
      ...entry,
      nodes: entry.nodes.map((node) => ({ ...node }))
    })),
    loops: loops.map((loop) => ({ ...loop, tagIds: [...loop.tagIds], weekdays: [...loop.weekdays] }))
  }
  // IPC uses structured clone, which rejects Vue's reactive Proxy objects
  // (nested arrays such as task tagIds are proxies too). Normalize to plain JSON.
  const data = JSON.parse(JSON.stringify(payload)) as TodoDocument
  const document = await writeDocument<TodoDocument>(TODO_DOCUMENT_KEY, data, {
    schemaVersion: TODO_SCHEMA_VERSION
  })
  return document.updatedAt
}

function sameDocumentShape(original: unknown, sanitized: TodoDocument): boolean {
  if (!original || typeof original !== 'object') return false
  const source = original as Partial<TodoDocument>
  if (!Array.isArray(source.projects) || source.projects.length !== sanitized.projects.length) {
    return false
  }
  if (!Array.isArray(source.items) || source.items.length !== sanitized.items.length) return false
  if (!Array.isArray(source.tagTemplates)) return false
  if (source.tagTemplates.length !== sanitized.tagTemplates.length) return false
  if (!Array.isArray(source.collections) || source.collections.length !== sanitized.collections.length) {
    return false
  }
  if (
    !Array.isArray(source.repositoryFolders) ||
    source.repositoryFolders.length !== sanitized.repositoryFolders.length
  ) {
    return false
  }
  if (source.lastTagTemplateId !== sanitized.lastTagTemplateId) return false
  if (!Array.isArray(source.trash) || source.trash.length !== sanitized.trash.length) return false
  if (!Array.isArray(source.loops) || source.loops.length !== sanitized.loops.length) return false
  return true
}
