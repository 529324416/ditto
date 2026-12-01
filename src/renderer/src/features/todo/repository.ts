import { readDocument, writeDocument } from '@renderer/tools/documents'

const DOCUMENT_GUARD_PREFIX = 'ditto:tasks:doc-guard:'

interface TodoDocumentGuard {
  schemaVersion: number
  itemCount: number
}

function readDocumentGuard(workspaceId: string): TodoDocumentGuard | null {
  if (!workspaceId) return null
  try {
    const raw = localStorage.getItem(`${DOCUMENT_GUARD_PREFIX}${workspaceId}`)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<TodoDocumentGuard>
    if (!Number.isInteger(value.schemaVersion) || !Number.isInteger(value.itemCount)) return null
    return {
      schemaVersion: value.schemaVersion as number,
      itemCount: value.itemCount as number
    }
  } catch {
    return null
  }
}

/** Machine-level high-water mark for this Workspace's Tasks document. */
export function writeTodoDocumentGuard(
  workspaceId: string,
  schemaVersion: number,
  itemCount: number
): void {
  if (!workspaceId) return
  try {
    localStorage.setItem(
      `${DOCUMENT_GUARD_PREFIX}${workspaceId}`,
      JSON.stringify({ schemaVersion, itemCount })
    )
  } catch {
    // localStorage can be unavailable or full; the guard is best-effort.
  }
}

function documentItemCount(data: unknown): number {
  if (!data || typeof data !== 'object') return 0
  const items = (data as { items?: unknown }).items
  return Array.isArray(items) ? items.length : 0
}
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
  type TodoTrashEntry,
  type TodoVersion
} from './model'
import { isTodoBrowseMode, readLegacyTodoBrowseMode } from './browse-mode'

export async function loadTodos(workspaceId = ''): Promise<TodoDocument> {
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
      fresh.loops,
      fresh.versions
    )
    return fresh
  }

  // A downgrade save from an older build can replace a populated document with
  // an empty one. The machine-level high-water mark makes that state refuse to
  // hydrate, so the app can never migrate/normalize the empty file as if it were
  // legitimate. Recovery stays explicit (Settings -> Data & Storage -> Backups).
  const guard = readDocumentGuard(workspaceId)
  const currentItems = documentItemCount(document.data)
  if (guard && guard.itemCount > 0 && currentItems === 0) {
    throw new Error(
      `Tasks data was replaced by an older Ditto build (expected ${guard.itemCount} items, found 0). ` +
        'Restore a backup from Settings → Data & Storage before editing.'
    )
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
  loops: readonly TodoLoop[],
  versions: readonly TodoVersion[]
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
    loops: loops.map((loop) => ({ ...loop, tagIds: [...loop.tagIds], weekdays: [...loop.weekdays] })),
    versions: versions.map((version) => ({ ...version }))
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
  if (!Array.isArray(source.versions) || source.versions.length !== sanitized.versions.length) {
    return false
  }
  return true
}
