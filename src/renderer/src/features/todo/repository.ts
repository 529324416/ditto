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
  type TodoProject
} from './model'

export async function loadTodos(): Promise<TodoDocument> {
  const document = await readDocument<TodoDocument>(TODO_DOCUMENT_KEY)
  if (!document) {
    const fresh = createEmptyTodoDocument()
    await saveTodos(fresh.projects, fresh.items, fresh.filter)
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
  filter: TodoFilterState
): Promise<string> {
  const document = await writeDocument<TodoDocument>(
    TODO_DOCUMENT_KEY,
    {
      projects: projects.map((project) => ({ ...project })),
      items: items.map((item) => ({ ...item })),
      filter: { ...filter }
    },
    { schemaVersion: TODO_SCHEMA_VERSION }
  )
  return document.updatedAt
}

function sameDocumentShape(original: unknown, sanitized: TodoDocument): boolean {
  if (!original || typeof original !== 'object') return false
  const source = original as Partial<TodoDocument>
  if (!Array.isArray(source.projects) || source.projects.length !== sanitized.projects.length) {
    return false
  }
  if (!Array.isArray(source.items) || source.items.length !== sanitized.items.length) return false
  return true
}
