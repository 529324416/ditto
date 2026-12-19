import {
  LEGACY_TODO_PROJECT_ID,
  TODO_SCHEMA_VERSION,
  createLegacyDefaultProject,
  createTodoId,
  defaultTodoFilterState,
  isTodoBrowseMode,
  isValidDueDate,
  localDateISO,
  sanitizeTodoDocument,
  type TodoDocument
} from './model'
import { BUILTIN_TAG_TEMPLATE_ID } from './tag-templates'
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

// Schema 4 introduces Projects. Old workspaces keep their nodes in the legacy
// default project, which the v9 → v10 step later turns into a normal project or
// drops when it is empty.
function migrateV3ToV4(data: unknown): unknown {
  return {
    projects: [createLegacyDefaultProject()],
    items: itemsFrom(data).map((item) => ({
      ...item,
      projectId: LEGACY_TODO_PROJECT_ID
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
    return {
      projects: [createLegacyDefaultProject()],
      items: [],
      filter: defaultTodoFilterState()
    }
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

// Schema 10 retires the automatic default project. Projects are user-owned from
// now on: an empty legacy default project is dropped, and one that still holds
// tasks is turned into a normal project (new id, same title/description) so no
// task is lost.
function migrateV9ToV10(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const projects = Array.isArray(source.projects) ? source.projects : []
  const legacy = projects.find(
    (raw) => raw && typeof raw === 'object' && (raw as Record<string, unknown>).id === LEGACY_TODO_PROJECT_ID
  )
  if (!legacy) return data

  const items = itemsFrom(data)
  const legacyHasTasks = items.some((item) => item.projectId === LEGACY_TODO_PROJECT_ID)
  if (!legacyHasTasks) {
    return { ...source, projects: projects.filter((raw) => raw !== legacy) }
  }

  const nextId = createTodoId()
  return {
    ...source,
    projects: projects.map((raw) => (raw === legacy ? { ...(legacy as Record<string, unknown>), id: nextId } : raw)),
    items: items.map((item) =>
      item.projectId === LEGACY_TODO_PROJECT_ID ? { ...item, projectId: nextId } : item
    )
  }
}

// Schema 11 adds tag templates. Existing projects start on the built-in
// development template so tags are usable immediately; the document gains an
// empty custom-template list and the "last used template" default.
function migrateV10ToV11(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const projects = Array.isArray(source.projects)
    ? source.projects.map((raw) =>
        raw && typeof raw === 'object'
          ? { ...(raw as Record<string, unknown>), tagTemplateId: BUILTIN_TAG_TEMPLATE_ID }
          : raw
      )
    : []
  return {
    ...source,
    projects,
    tagTemplates: Array.isArray(source.tagTemplates) ? source.tagTemplates : [],
    lastTagTemplateId: BUILTIN_TAG_TEMPLATE_ID
  }
}

// Schema 12 adds tags to tasks. Tag definitions live in the templates added by
// schema 11; existing tasks start without tags.
function migrateV11ToV12(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  return {
    ...source,
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, tagIds: Array.isArray(item.tagIds) ? item.tagIds : [] }
    )
  }
}

// Schema 13 adds the tag limit. Templates carry a reference default and each
// project stores the final rule; existing projects stay on "multiple" so the
// migration never trims tags a user already attached.
function migrateV12ToV13(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const projects = Array.isArray(source.projects)
    ? source.projects.map((raw) =>
        raw && typeof raw === 'object'
          ? { ...(raw as Record<string, unknown>), tagSingle: false }
          : raw
      )
    : []
  const tagTemplates = Array.isArray(source.tagTemplates)
    ? source.tagTemplates.map((raw) =>
        raw && typeof raw === 'object'
          ? { ...(raw as Record<string, unknown>), singleTag: false }
          : raw
      )
    : []
  return { ...source, projects, tagTemplates }
}

// Schema 14 adds the task recycle bin. Existing documents simply start with an
// empty trash; deleted nodes from before this version were never recoverable.
function migrateV13ToV14(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  return {
    ...source,
    trash: Array.isArray(source.trash) ? source.trash : []
  }
}

// Schema 15 adds an optional external link to Tasks. Existing tasks start with
// no link; only absolute http(s) URLs are accepted by sanitize.
function migrateV14ToV15(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  return {
    ...source,
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, link: typeof item.link === 'string' ? item.link : null }
    )
  }
}

// Schema 16 adds the persisted multi-select tag filter. Existing documents start
// with no selected tags and ANY matching, which is the unfiltered default.
function migrateV15ToV16(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const filter =
    source.filter && typeof source.filter === 'object'
      ? {
          ...(source.filter as Record<string, unknown>),
          tags: Array.isArray((source.filter as Record<string, unknown>).tags)
            ? (source.filter as Record<string, unknown>).tags
            : [],
          tagMatch: (source.filter as Record<string, unknown>).tagMatch === 'all' ? 'all' : 'any'
        }
      : defaultTodoFilterState()
  return { ...source, filter }
}

// Schema 17 adds flat Project collections. Existing documents start with no
// collections and every Project unfiled; the old node-level `collection` field
// from schemas 2–8 is unrelated and stays removed.
function migrateV16ToV17(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const projects = Array.isArray(source.projects)
    ? source.projects.map((raw) =>
        raw && typeof raw === 'object'
          ? { ...(raw as Record<string, unknown>), collectionId: null }
          : raw
      )
    : []
  return {
    ...source,
    collections: Array.isArray(source.collections) ? source.collections : [],
    projects
  }
}

// Schema 18 adds recurring-task templates and the Task → template reference used
// by the LOOP view. Existing documents start with no templates and no source id.
function migrateV17ToV18(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  return {
    ...source,
    loops: Array.isArray(source.loops) ? source.loops : [],
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, loopTemplateId: null }
    )
  }
}

// Schema 19 adds the per-template enabled switch. Existing templates start
// enabled so nothing that was generating before suddenly stops.
function migrateV18ToV19(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const loops = Array.isArray(source.loops)
    ? source.loops.map((raw) =>
        raw && typeof raw === 'object'
          ? { ...(raw as Record<string, unknown>), enabled: true }
          : raw
      )
    : []
  return { ...source, loops }
}

// Schema 20 retires completed recurring instances. Each done Task with a
// loopTemplateId is counted into its template's completedCount and removed from
// the live task list; open instances remain. Existing loops start at the number
// of retired completed tasks.
function migrateV19ToV20(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const loops = Array.isArray(source.loops)
    ? source.loops.map((raw): unknown =>
        raw && typeof raw === 'object'
          ? { ...(raw as Record<string, unknown>), completedCount: 0 }
          : raw
      )
    : []
  const loopById = new Map<string, Record<string, unknown>>()
  for (const raw of loops) {
    if (!raw || typeof raw !== 'object') continue
    const loop = raw as Record<string, unknown>
    if (typeof loop.id === 'string') loopById.set(loop.id, loop)
  }

  const kept: Record<string, unknown>[] = []
  for (const item of itemsFrom(data)) {
    const loopId = item.loopTemplateId
    if (
      item.type === 'task' &&
      item.status === 'done' &&
      typeof loopId === 'string' &&
      loopId.length > 0
    ) {
      const loop = loopById.get(loopId)
      if (loop) {
        loop.completedCount = Math.min(
          1_000_000_000,
          (typeof loop.completedCount === 'number' ? loop.completedCount : 0) + 1
        )
      }
      continue
    }
    kept.push(item)
  }

  return { ...source, loops, items: kept }
}

// Schema 21 adds prerequisite Task references. Existing Tasks start with an
// empty dependency list; the documents are validated by `sanitizeTodoDocument`.
function migrateV20ToV21(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  return {
    ...(data as Record<string, unknown>),
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, dependsOn: [] }
    )
  }
}

// Schema 22 adds the milestone flag to Tasks. Existing Tasks are not milestones
// until the user turns the flag on.
function migrateV21ToV22(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  return {
    ...(data as Record<string, unknown>),
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, isMilestone: false }
    )
  }
}

// Schema 23 adds FLOW canvas coordinates. Existing Tasks start with no saved
// position and are auto-laid out by the view until dragged.
function migrateV22ToV23(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  return {
    ...(data as Record<string, unknown>),
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, flowX: null, flowY: null }
    )
  }
}

// Schema 24 adds the FLOW-only fixed flag; everything starts unlocked.
function migrateV23ToV24(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  return {
    ...(data as Record<string, unknown>),
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, fixed: false }
    )
  }
}

// Schema 25 adds the Calendar reminder flag. Existing Tasks are not date-focused
// until the user turns the flag on in Task Settings.
function migrateV24ToV25(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  return {
    ...(data as Record<string, unknown>),
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, markCalendar: false }
    )
  }
}

// Schema 26 adds the per-Task date-change counter. Existing Tasks start at 0;
// there is no history for changes made before the counter existed.
function migrateV25ToV26(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  return {
    ...(data as Record<string, unknown>),
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, dateChangeCount: 0 }
    )
  }
}

// Schema 27 adds per-Project task creation templates. Existing Projects start
// with the neutral template (no group, normal priority, no tags, no due preset).
function migrateV26ToV27(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const projects = Array.isArray(source.projects)
    ? source.projects.map((raw) =>
        raw && typeof raw === 'object'
          ? {
              ...(raw as Record<string, unknown>),
              taskTemplate: {
                parentId: null,
                priority: 'normal',
                tagIds: [],
                dueOffsetDays: null
              }
            }
          : raw
      )
    : []
  return { ...source, projects }
}

// Schema 28 adds the soft-completion (in-progress) flag. Existing Tasks start
// open and unflagged; only an explicit user toggle sets it.
function migrateV27ToV28(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  return {
    ...(data as Record<string, unknown>),
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, softDone: false }
    )
  }
}

// Schema 29 adds the Project repository: a folder tree plus active/idle state.
// Existing Projects are active and sit at the repository root in rail order.
function migrateV28ToV29(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const projects = Array.isArray(source.projects)
    ? source.projects.map((raw, index) =>
        raw && typeof raw === 'object'
          ? {
              ...(raw as Record<string, unknown>),
              activity: 'active',
              repositoryFolderId: null,
              repositoryOrder: index
            }
          : raw
      )
    : []
  return { ...source, projects, repositoryFolders: [] }
}

// Schema 30 stores the browse view the Workspace was last on. Existing
// workspaces default to EDIT; `repository.ts` may seed a legacy localStorage
// value before this step's default is written back.
function migrateV29ToV30(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  return {
    ...source,
    lastBrowseMode: isTodoBrowseMode(source.lastBrowseMode) ? source.lastBrowseMode : 'edit'
  }
}

// Schema 31 adds the LOOP allow-multi generation switch. Existing templates
// keep the single-open-instance behaviour they had before the flag existed.
function migrateV30ToV31(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const loops = Array.isArray(source.loops)
    ? source.loops.map((raw) =>
        raw && typeof raw === 'object'
          ? { ...(raw as Record<string, unknown>), allowMulti: false }
          : raw
      )
    : []
  return { ...source, loops }
}

// Schema 32 adds Project versions. Existing documents start with no versions,
// and every Task starts unassigned so old data reads as "no version".
function migrateV31ToV32(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  return {
    ...(data as Record<string, unknown>),
    versions: [],
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, versionId: null }
    )
  }
}

// Schema 33 adds the version description shown in the VERSION roadmap. Existing
// versions start with an empty description.
function migrateV32ToV33(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const versions = Array.isArray(source.versions)
    ? source.versions.map((raw) =>
        raw && typeof raw === 'object'
          ? { ...(raw as Record<string, unknown>), description: '' }
          : raw
      )
    : []
  return { ...source, versions }
}

// Schema 34 adds the AI-pending Task flag. Existing Tasks start unflagged and
// the persisted filter starts showing all Tasks.
function migrateV33ToV34(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data
  const source = data as Record<string, unknown>
  const filter =
    source.filter && typeof source.filter === 'object'
      ? { ...(source.filter as Record<string, unknown>), aiPending: null }
      : defaultTodoFilterState()
  return {
    ...source,
    filter,
    items: itemsFrom(data).map((item) =>
      item.type === 'group' ? item : { ...item, aiPending: false }
    )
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
    { from: 8, to: 9, migrate: migrateV8ToV9 },
    { from: 9, to: 10, migrate: migrateV9ToV10 },
    { from: 10, to: 11, migrate: migrateV10ToV11 },
    { from: 11, to: 12, migrate: migrateV11ToV12 },
    { from: 12, to: 13, migrate: migrateV12ToV13 },
    { from: 13, to: 14, migrate: migrateV13ToV14 },
    { from: 14, to: 15, migrate: migrateV14ToV15 },
    { from: 15, to: 16, migrate: migrateV15ToV16 },
    { from: 16, to: 17, migrate: migrateV16ToV17 },
    { from: 17, to: 18, migrate: migrateV17ToV18 },
    { from: 18, to: 19, migrate: migrateV18ToV19 },
    { from: 19, to: 20, migrate: migrateV19ToV20 },
    { from: 20, to: 21, migrate: migrateV20ToV21 },
    { from: 21, to: 22, migrate: migrateV21ToV22 },
    { from: 22, to: 23, migrate: migrateV22ToV23 },
    { from: 23, to: 24, migrate: migrateV23ToV24 },
    { from: 24, to: 25, migrate: migrateV24ToV25 },
    { from: 25, to: 26, migrate: migrateV25ToV26 },
    { from: 26, to: 27, migrate: migrateV26ToV27 },
    { from: 27, to: 28, migrate: migrateV27ToV28 },
    { from: 28, to: 29, migrate: migrateV28ToV29 },
    { from: 29, to: 30, migrate: migrateV29ToV30 },
    { from: 30, to: 31, migrate: migrateV30ToV31 },
    { from: 31, to: 32, migrate: migrateV31ToV32 },
    { from: 32, to: 33, migrate: migrateV32ToV33 },
    { from: 33, to: 34, migrate: migrateV33ToV34 }
  ],
  normalize(data) {
    return sanitizeTodoDocument(data) satisfies TodoDocument
  }
})
