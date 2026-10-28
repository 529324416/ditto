import { randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  isValidDocumentKey,
  type DocumentWriteOptions,
  type JsonDocument
} from '../../shared/documents'

const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024
const MAX_SCHEMA_VERSION = 1_000_000

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && 'code' in error
}

/**
 * A deliberately small JSON document store for feature state.
 *
 * - flat, validated keys under one root
 * - 2 MB serialized limit
 * - best-effort `.bak` copy of the previous document
 * - temp-file write then rename, with copy fallback for Windows
 */
export class JsonDocumentStore {
  constructor(private readonly root: string) {}

  private pathFor(key: string): string {
    if (!isValidDocumentKey(key)) {
      throw new Error('Invalid document key')
    }
    return join(this.root, `${key}.json`)
  }

  async read<T = unknown>(key: string): Promise<JsonDocument<T> | null> {
    const target = this.pathFor(key)

    let raw: string
    try {
      raw = await readFile(target, 'utf8')
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') return null
      throw error
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw)
    } catch {
      throw new Error(`Document "${key}" is not valid JSON`)
    }

    if (!this.isDocument(parsed)) {
      throw new Error(`Document "${key}" has an invalid envelope`)
    }

    return {
      key,
      schemaVersion: parsed.schemaVersion,
      updatedAt: parsed.updatedAt,
      data: parsed.data as T
    }
  }

  async write<T>(
    key: string,
    data: T,
    options: DocumentWriteOptions = {}
  ): Promise<JsonDocument<T>> {
    const target = this.pathFor(key)
    const schemaVersion = options.schemaVersion ?? 1
    if (
      !Number.isInteger(schemaVersion) ||
      schemaVersion < 1 ||
      schemaVersion > MAX_SCHEMA_VERSION
    ) {
      throw new Error('Invalid schema version')
    }

    const document: JsonDocument<T> = {
      key,
      schemaVersion,
      updatedAt: new Date().toISOString(),
      data
    }

    let serialized: string
    try {
      serialized = JSON.stringify(document, null, 2)
    } catch {
      throw new Error(`Document "${key}" is not JSON serializable`)
    }

    if (Buffer.byteLength(serialized, 'utf8') > MAX_DOCUMENT_BYTES) {
      throw new Error(`Document "${key}" exceeds the 2 MB limit`)
    }

    await mkdir(this.root, { recursive: true })

    const tempPath = `${target}.${randomUUID()}.tmp`
    await writeFile(tempPath, serialized, 'utf8')

    try {
      await copyFile(target, `${target}.bak`)
    } catch (error) {
      if (!isNodeError(error) || error.code !== 'ENOENT') {
        // A failed backup should not prevent the primary write.
        console.warn('[ditto] document backup failed', error)
      }
    }

    try {
      await rename(tempPath, target)
    } catch {
      // Windows can reject replacing an existing target; copy is the fallback.
      await copyFile(tempPath, target)
      await rm(tempPath, { force: true })
    }

    return document
  }

  async delete(key: string): Promise<void> {
    const target = this.pathFor(key)
    await rm(target, { force: true })
    await rm(`${target}.bak`, { force: true })
  }

  async list(): Promise<string[]> {
    try {
      await mkdir(this.root, { recursive: true })
      const entries = await readdir(this.root, { withFileTypes: true })
      return entries
        .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
        .map((entry) => entry.name.slice(0, -'.json'.length))
        .filter(isValidDocumentKey)
        .sort()
    } catch (error) {
      if (isNodeError(error) && error.code === 'ENOENT') return []
      throw error
    }
  }

  private isDocument(value: unknown): value is JsonDocument {
    if (typeof value !== 'object' || value === null) return false
    const document = value as Record<string, unknown>
    return (
      typeof document.schemaVersion === 'number' &&
      Number.isInteger(document.schemaVersion) &&
      typeof document.updatedAt === 'string' &&
      'data' in document
    )
  }
}
