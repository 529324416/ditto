import { readDocument, writeDocument } from '@renderer/tools/documents'
import { migrateModuleDocument } from '@renderer/features/data/module-migrations'
import './migration'
import {
  TODO_DOCUMENT_KEY,
  TODO_SCHEMA_VERSION,
  createEmptyTodoDocument,
  sanitizeTodoDocument,
  type TodoDocument,
  type TodoFilterState,
  type TodoNode,
  type TodoProject,
  type TodoTagTemplate
} from './model'

export async function loadTodos(): Promise<TodoDocument> {
  const document = await readDocument<TodoDocument>(TODO_DOCUMENT_KEY)
  if (!document) {
    const fresh = createEmptyTodoDocument()
    await saveTodos(
      fresh.projects,
      fresh.items,
      fresh.filter,
      fresh.tagTemplates,
      fresh.lastTagTemplateId
    )
    return fresh
  }

  const migrated = migrateModuleDocument('todos', document.schemaVersion, document.data)
  const data = migrated.data as TodoDocument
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
  items: readonly TodoNode[],
  filter: TodoFilterState,
  tagTemplates: readonly TodoTagTemplate[],
  lastTagTemplateId: string
): Promise<string> {
  const payload: TodoDocument = {
    projects: projects.map((project) => ({ ...project })),
    items: items.map((item) => ({ ...item })),
    filter: { ...filter },
    tagTemplates: tagTemplates.map((template) => ({
      ...template,
      items: template.items.map((tag) => ({ ...tag }))
    })),
    lastTagTemplateId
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
  if (source.lastTagTemplateId !== sanitized.lastTagTemplateId) return false
  return true
}
