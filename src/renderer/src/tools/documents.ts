import type { DocumentTool, DocumentWriteOptions, JsonDocument } from '@shared/documents'

function getTool(): DocumentTool {
  if (!window.ditto?.documents) {
    throw new Error('Document tool is unavailable')
  }
  return window.ditto.documents
}

export function readDocument<T = unknown>(key: string): Promise<JsonDocument<T> | null> {
  return getTool().read<T>(key)
}

export function writeDocument<T>(
  key: string,
  data: T,
  options?: DocumentWriteOptions
): Promise<JsonDocument<T>> {
  return getTool().write(key, data, options)
}

export function deleteDocument(key: string): Promise<void> {
  return getTool().delete(key)
}

export function listDocuments(): Promise<string[]> {
  return getTool().list()
}
