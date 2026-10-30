import { readDocument, writeDocument } from '@renderer/tools/documents'
import {
  TODO_HEALTH_DOCUMENT_KEY,
  TODO_HEALTH_SCHEMA_VERSION,
  createEmptyTodoHealthDocument,
  sanitizeTodoHealthDocument,
  type TodoHealthDocument
} from './model'

export async function loadTodoHealth(): Promise<TodoHealthDocument | null> {
  const document = await readDocument<TodoHealthDocument>(TODO_HEALTH_DOCUMENT_KEY)
  if (!document) return null
  return sanitizeTodoHealthDocument(document.data)
}

export async function saveTodoHealth(document: TodoHealthDocument): Promise<string> {
  const data = JSON.parse(JSON.stringify(document)) as TodoHealthDocument
  const written = await writeDocument<TodoHealthDocument>(TODO_HEALTH_DOCUMENT_KEY, data, {
    schemaVersion: TODO_HEALTH_SCHEMA_VERSION
  })
  return written.updatedAt
}

export function emptyTodoHealthDocument(): TodoHealthDocument {
  return createEmptyTodoHealthDocument()
}
