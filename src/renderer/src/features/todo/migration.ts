import {
  DEFAULT_TODO_PROJECT_ID,
  TODO_SCHEMA_VERSION,
  createDefaultTodoProject,
  defaultTodoFilterState,
  isValidDueDate,
  localDateISO,
  sanitizeTodoDocument,
  type TodoDocument
} from './model'
import { registerModuleMigration } from '../data/module-migrations'

function itemsFrom(data: unknown): Record<string, unknown>[] {
  if (!data || typeof data !== 'object') return []
  const items = (data as { items?: unknown }).items
  return Array.isArray(items)
    ? items.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    : []
}

function migrateV1ToV2(data: unknown): unknown {
  // Historical step: schema 2 introduced `collection`. Schema 9 removes it
  // again, but the step stays so v1 documents keep a contiguous migration path.
  return {
    items: itemsFrom(data).map((item) => ({
      ...item,
      collection: typeof item.collection === 'string' ? item.collection : null
    }))
  }
}

function migrateV2ToV3(data: unknown): unknown {
  return {
    items: itemsFrom(data).map((item) => ({
      ...item,
      type: item.type === 'group' ? 'group' : 'task',
      parentId: typeof item.parentId === 'string' ? item.parentId : null
    }))
  }
}

// Schema 4 introduces Projects. Old workspaces keep their nodes in the
// permanent default project; this is a convenience, not a recovery guarantee.
function migrateV3ToV4(data: unknown): unknown {
  return {
    projects: [createDefaultTodoProject()],
    items: itemsFrom(data).map((item) => ({
      ...item,
      projectId: DEFAULT_TODO_PROJECT_ID
    }))
  }
}

function dateFromTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) return null
  return localDateISO(new Date(value))
}

// Schema 5 adds explicit, calendar-date fields for Tasks. Timestamps remain
// for activity metrics, while createdDate/completedDate use the same YYYY-MM-DD
// shape as dueDate.
function migrateV4ToV5(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as { projects?: unknown; items?: unknown }
  return {
    projects: Array.isArray(source.projects) ? source.projects : [],
    items: itemsFrom(data).map((item) => {
      if (item.type !== 'task') return item
      const status = item.status === 'done' ? 'done' : 'open'
      const createdDate = isValidDueDate(item.createdDate)
        ? item.createdDate
        : (dateFromTimestamp(item.createdAt) ?? localDateISO())
      const completedDate =
        status === 'done'
          ? isValidDueDate(item.completedDate)
            ? item.completedDate
            : (dateFromTimestamp(item.completedAt) ?? createdDate)
          : null
      return { ...item, createdDate, completedDate }
    })
  }
}

// Schema 6 persists the TODO view filters at the document root so the last
// filter survives an app restart.
function migrateV5ToV6(data: unknown): unknown {
  if (!data || typeof data !== 'object') {
    return { projects: [createDefaultTodoProject()], items: [], filter: defaultTodoFilterState() }
  }
  const source = data as Record<string, unknown>
  return {
    ...source,
    filter: defaultTodoFilterState()
  }
}

// Schema 7 tracks project-level task activity for the global stats browser.
// Existing projects are seeded from their tasks' creation/completion timestamps,
// which matches the events the stats page treats as activity.
function migrateV6ToV7(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const items = itemsFrom(data)
  const projects = Array.isArray(source.projects)
    ? source.projects.map((raw) => {
        if (!raw || typeof raw !== 'object') return raw
        const project = raw as Record<string, unknown>
        const projectId = typeof project.id === 'string' ? project.id : ''
        let lastActivityAt =
          typeof project.lastActivityAt === 'string' &&
          !Number.isNaN(Date.parse(project.lastActivityAt))
            ? project.lastActivityAt
            : null

        if (!lastActivityAt && projectId) {
          let latest = Number.NEGATIVE_INFINITY
          for (const item of items) {
            if (item.projectId !== projectId) continue
            for (const key of ['createdAt', 'completedAt']) {
              const value = item[key]
              if (typeof value !== 'string') continue
              const timestamp = Date.parse(value)
              if (Number.isNaN(timestamp) || timestamp <= latest) continue
              latest = timestamp
              lastActivityAt = value
            }
          }
        }

        return { ...project, lastActivityAt }
      })
    : []

  return { ...source, projects }
}

// Schema 8 adds an optional expected start date for the planned Gantt view.
// It stays null so the Gantt falls back to the task's real created date.
function migrateV7ToV8(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const items = itemsFrom(data).map((item) => ({
    ...item,
    dueStartDate:
      typeof item.dueStartDate === 'string' ? item.dueStartDate : null
  }))
  return { ...source, items }
}

// Schema 9 removes the collection attribute from nodes and from the document
// filter. TaskGroup and Project already cover the grouping the field expressed,
// so the stored values are dropped rather than mapped onto another field.
function withoutCollection(value: Record<string, unknown>): Record<string, unknown> {
  const next = { ...value }
  delete next.collection
  return next
}

function migrateV8ToV9(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const filter =
    source.filter && typeof source.filter === 'object'
      ? withoutCollection(source.filter as Record<string, unknown>)
      : source.filter
  return {
    ...source,
    items: itemsFrom(data).map(withoutCollection),
    filter
  }
}

registerModuleMigration({
  id: 'todos',
  currentVersion: TODO_SCHEMA_VERSION,
  steps: [
    { from: 1, to: 2, migrate: migrateV1ToV2 },
    { from: 2, to: 3, migrate: migrateV2ToV3 },
    { from: 3, to: 4, migrate: migrateV3ToV4 },
    { from: 4, to: 5, migrate: migrateV4ToV5 },
    { from: 5, to: 6, migrate: migrateV5ToV6 },
    { from: 6, to: 7, migrate: migrateV6ToV7 },
    { from: 7, to: 8, migrate: migrateV7ToV8 },
    { from: 8, to: 9, migrate: migrateV8ToV9 }
  ],
  normalize(data) {
    return sanitizeTodoDocument(data) satisfies TodoDocument
  }
})
