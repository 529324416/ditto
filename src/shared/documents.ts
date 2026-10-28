/**
 * Minimal document tool contract.
 *
 * Features receive a namespaced JSON document store. Keys are flat identifiers,
 * never absolute paths. The main process owns validation, atomic writes and the
 * storage root under the app userData directory.
 */

export interface JsonDocument<T = unknown> {
  key: string
  schemaVersion: number
  updatedAt: string
  data: T
}

export interface DocumentWriteOptions {
  schemaVersion?: number
  /** Create a versioned workspace backup even when the schema version is unchanged. */
  backup?: boolean
}

export interface DocumentTool {
  read<T = unknown>(key: string): Promise<JsonDocument<T> | null>
  write<T>(key: string, data: T, options?: DocumentWriteOptions): Promise<JsonDocument<T>>
  delete(key: string): Promise<void>
  list(): Promise<string[]>
}

export const DOCUMENT_KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/

export function isValidDocumentKey(value: unknown): value is string {
  return typeof value === 'string' && DOCUMENT_KEY_PATTERN.test(value)
}
