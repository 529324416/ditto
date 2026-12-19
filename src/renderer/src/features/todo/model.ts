import { sanitizeExternalUrl } from '@shared/links'
import {
  BUILTIN_TAG_TEMPLATE_ID,
  BUILTIN_TAG_TEMPLATES,
  createTagItemId,
  createTagTemplateId,
  defaultTagColor,
  isBuiltinTagTemplateId,
  isTagColor
} from './tag-templates'

import {
  sanitizeTodoDependencies,
  sanitizeTodoDependencyIds
} from './dependencies'

export const TODO_DOCUMENT_KEY = 'todos'
// Schema 18 adds recurring-task templates (`loops`) and the Task → template
// reference used to keep at most one open generated instance per template.
// Schema 19 adds the per-template enabled switch. Schema 20 adds the template
// completion counter and retires completed generated Tasks. Schema 21 adds
// prerequisite Task references (`dependsOn`). Schema 22 adds the milestone flag.
// Schema 23 adds FLOW canvas coordinates (`flowX` / `flowY`). Schema 24 adds the
// FLOW-only `fixed` flag. Schema 25 adds the calendar reminder flag. Schema 26
// adds the per-Task date-change counter. Schema 27 adds Project task templates.
// Schema 28 adds the soft-completion (in-progress) flag. Schema 29 adds the
// Project repository folder tree and active/idle Project activity. Schema 30
// stores the last browse mode so each Workspace reopens on its own view.
// Schema 31 adds the LOOP `allowMulti` generation switch. Schema 32 adds
// Project versions and the Task → version reference. Schema 33 adds the version
// description used by the VERSION roadmap. Schema 34 adds the AI-pending Task
// flag used to mark a subset of open Tasks for an AI work queue.
export const TODO_SCHEMA_VERSION = 34

/**
 * Browse views in mode-switch order; also the ← / → cycle order. The persisted
 * `lastBrowseMode` is validated against this list.
 */
export const TODO_BROWSE_MODES = [
  'edit',
  'kanban',
  'version',
  'report',
  'stats',
  'gantt',
  'calendar',
  'loop',
  'flow'
] as const
export type TodoBrowseMode = (typeof TODO_BROWSE_MODES)[number]

export function isTodoBrowseMode(value: unknown): value is TodoBrowseMode {
  return typeof value === 'string' && (TODO_BROWSE_MODES as readonly string[]).includes(value)
}

/** Soft-deleted nodes are kept for this many days before they are purged. */
export const TODO_TRASH_RETENTION_DAYS = 30
/** The trash is bounded; the oldest entries fall off beyond this count. */
export const TODO_TRASH_MAX_ENTRIES = 200

export const TODO_PROJECT_TITLE_MAX = 120
export const TODO_PROJECT_DESCRIPTION_MAX = 2000
export const TODO_NODE_TITLE_MAX = 200
export const TODO_NODE_NOTES_MAX = 4000

/**
 * Legacy project id created automatically by schemas 3–9. Schema 10 no longer
 * creates a default project; the v9 → v10 migration retires this id.
 */
export const LEGACY_TODO_PROJECT_ID = 'project-default'

export type TodoNodeType = 'task' | 'group'
export type TodoStatus = 'open' | 'done'
export type TodoPriority = 'low' | 'normal' | 'high'
export type TodoStatusFilter = 'all' | TodoStatus
export type TodoPriorityFilter = 'all' | TodoPriority
export type TodoTagMatch = 'any' | 'all'

export interface TodoFilterState {
  status: TodoStatusFilter
  priority: TodoPriorityFilter
  query: string
  /** Tag ids selected for the multi-select tag filter. */
  tags: string[]
  /** `any` = at least one selected tag; `all` = every selected tag. */
  tagMatch: TodoTagMatch
  /** `null` = any Task; `true` = aiPending Tasks only; `false` = the rest. */
  aiPending: boolean | null
}

export interface TodoCollection {
  id: string
  title: string
}

export type TodoProjectActivity = 'active' | 'idle'
export type TodoProjectState = TodoProjectActivity | 'archived'

export interface TodoRepositoryFolder {
  id: string
  title: string
  /** Parent folder; `null` is the repository root. */
  parentId: string | null
  /** Mixed order among sibling folders and Projects. */
  order: number
  createdAt: string
  updatedAt: string
}

export interface TodoProject {
  id: string
  title: string
  description: string
  /** Optional flat collection; `null` means the Project is unfiled. */
  collectionId: string | null
  tagTemplateId: string | null
  /** Final rule for the project; the template only provides a reference default. */
  tagSingle: boolean
  /** Defaults applied when a new Task is created in this Project. */
  taskTemplate: TodoTaskTemplate
  /** `archivedAt` wins over this field when deriving the visible state. */
  activity: TodoProjectActivity
  /** Repository tree parent; `null` is the repository root. */
  repositoryFolderId: string | null
  /** Mixed order among sibling folders and Projects. */
  repositoryOrder: number
  archivedAt: string | null
  lastActivityAt: string | null
  createdAt: string
  updatedAt: string
}

export function todoProjectState(project: TodoProject): TodoProjectState {
  if (project.archivedAt) return 'archived'
  return project.activity
}

/**
 * Project-scoped creation defaults. Only values that are meaningful for most
 * Tasks in a Project are preset; title, notes, link and dependencies stay
 * task-specific.
 */
export interface TodoTaskTemplate {
  /** Default TaskGroup; `null` means the Project root. */
  parentId: string | null
  priority: TodoPriority
  tagIds: string[]
  /** Relative due date in days from creation; `null` disables the preset. */
  dueOffsetDays: number | null
}

export const TODO_TASK_TEMPLATE_MAX_OFFSET_DAYS = 365

export const DEFAULT_TODO_TASK_TEMPLATE: TodoTaskTemplate = {
  parentId: null,
  priority: 'normal',
  tagIds: [],
  dueOffsetDays: null
}

export function sanitizeTodoTaskTemplate(
  raw: unknown,
  validTagIds?: ReadonlySet<string>,
  tagSingle = false
): TodoTaskTemplate {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const tagIds = sanitizeTagIds(value.tagIds, validTagIds)
  const dueOffset =
    typeof value.dueOffsetDays === 'number' && Number.isFinite(value.dueOffsetDays)
      ? Math.min(
          TODO_TASK_TEMPLATE_MAX_OFFSET_DAYS,
          Math.max(0, Math.round(value.dueOffsetDays))
        )
      : null
  return {
    parentId:
      typeof value.parentId === 'string' && value.parentId.length > 0
        ? value.parentId.slice(0, 120)
        : null,
    priority: isTodoPriority(value.priority) ? value.priority : 'normal',
    tagIds: tagSingle ? tagIds.slice(0, 1) : tagIds,
    dueOffsetDays: dueOffset
  }
}

export interface TodoTag {
  id: string
  title: string
  iconId: string | null
  color: string
}

export interface TodoTagTemplate {
  id: string
  name: string
  builtin: boolean
  /** Reference default for new projects; a project's own tagSingle wins. */
  singleTag: boolean
  items: TodoTag[]
}

export type TodoLoopFrequency = 'daily' | 'weekly' | 'monthly'

export const TODO_LOOP_WEEKDAY_LABELS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const

export interface TodoLoop {
  id: string
  title: string
  notes: string
  priority: TodoPriority
  tagIds: string[]
  projectId: string
  /** Target TaskGroup; `null` creates at the Project root. */
  parentId: string | null
  /** Paused templates keep their history but generate no Tasks. */
  enabled: boolean
  /**
   * Generate an occurrence even while earlier generated Tasks are still open.
   * Off keeps one open instance at a time; on lets daily increments stack up.
   */
  allowMulti: boolean
  frequency: TodoLoopFrequency
  /** Every N days / weeks / months; always >= 1. */
  interval: number
  /** ISO weekdays (1 = Monday … 7 = Sunday) for weekly templates. */
  weekdays: number[]
  /** Day of month (1–31) for monthly templates; short months are skipped. */
  monthDay: number | null
  /** First local date that may generate an occurrence. */
  startDate: string
  /** Last occurrence date for which a Task was generated. */
  lastGeneratedOn: string | null
  /** Last local date this template was evaluated. */
  lastCheckedOn: string | null
  /** Number of generated Tasks completed and retired by this template. */
  completedCount: number
  createdAt: string
  updatedAt: string
}

export interface NewTodoLoopInput {
  title: string
  notes?: string
  priority?: TodoPriority
  tagIds?: string[]
  projectId: string
  parentId?: string | null
  enabled?: boolean
  allowMulti?: boolean
  frequency: TodoLoopFrequency
  interval?: number
  weekdays?: number[]
  monthDay?: number | null
  startDate?: string
}

export interface TodoLoopPatch {
  title?: string
  notes?: string
  priority?: TodoPriority
  tagIds?: string[]
  projectId?: string
  parentId?: string | null
  enabled?: boolean
  allowMulti?: boolean
  frequency?: TodoLoopFrequency
  interval?: number
  weekdays?: number[]
  monthDay?: number | null
  startDate?: string
}

/**
 * A Project release series. The title is the identifier shown to the user and
 * must stay unique inside its Project; Tasks reference the version by id.
 * `completeDate` is never stored: it is derived from the Tasks of the version.
 */
export interface TodoVersion {
  id: string
  projectId: string
  title: string
  /** Free-form release notes shown in the roadmap block. */
  description: string
  dueDate: string | null
  createdAt: string
  updatedAt: string
}

export const TODO_VERSION_TITLE_MAX = 40
export const TODO_VERSION_DESCRIPTION_MAX = 2000

export interface TodoVersionPatch {
  title?: string
  description?: string
  dueDate?: string | null
}

export interface TodoNodeBase {
  id: string
  projectId: string
  type: TodoNodeType
  title: string
  notes: string
  parentId: string | null
  createdAt: string
  updatedAt: string
}

export interface TodoTask extends TodoNodeBase {
  type: 'task'
  status: TodoStatus
  /**
   * Soft completion: the Task is being worked on but is not finished. It stays
   * open for lists / completion, while TODO AI Helper omits it from its brief.
   */
  softDone: boolean
  /**
   * Work-queue flag used by external AI agents. Only open Tasks can carry it;
   * completion clears it (like softDone), and reopen does not restore it.
   */
  aiPending: boolean
  priority: TodoPriority
  tagIds: string[]
  /** Optional external reference; only absolute http(s) URLs are stored. */
  link: string | null
  dueStartDate: string | null
  dueDate: string | null
  createdDate: string
  completedDate: string | null
  completedAt: string | null
  /** Source LOOP template for generated Tasks; stays after the template is deleted. */
  loopTemplateId: string | null
  /** Release series this Task belongs to; `null` means no version planning. */
  versionId: string | null
  /** Task ids this Task requires; same project only and always acyclic. */
  dependsOn: string[]
  /** Milestones are normal Tasks with a visual marker; no completion semantics. */
  isMilestone: boolean
  /** Date-focused Tasks surface their title inside the Calendar month grid. */
  markCalendar: boolean
  /**
   * Number of times `dueStartDate` / `dueDate` were changed after creation.
   * Date churn feeds the Project health `dateChurn` dimension.
   */
  dateChangeCount: number
  /** FLOW canvas position; `null` means the view auto-lays the node out. */
  flowX: number | null
  flowY: number | null
  /** FLOW-only lock; fixed nodes cannot be dragged on the canvas. */
  fixed: boolean
}

export interface TodoGroup extends TodoNodeBase {
  type: 'group'
}

export type TodoNode = TodoTask | TodoGroup

export interface TodoTrashEntry {
  id: string
  projectId: string
  /** Project title at deletion time, used when the project is renamed. */
  projectTitle: string
  kind: 'node' | 'clear-completed'
  title: string
  /** Root of the deleted subtree; `null` for a completed-task batch. */
  rootId: string | null
  deletedAt: string
  /** Flat subtree snapshot; ids and parent links are the originals. */
  nodes: TodoNode[]
}

export interface TodoDocument {
  projects: TodoProject[]
  /** Flat user-created Project collections; array order is display order. */
  collections: TodoCollection[]
  /** Repository file tree; folders are flat and parentId forms the hierarchy. */
  repositoryFolders: TodoRepositoryFolder[]
  items: TodoNode[]
  filter: TodoFilterState
  /** Browse mode restored when the Tasks page is entered for this Workspace. */
  lastBrowseMode: TodoBrowseMode
  /** Custom templates only; built-in templates live in `tag-templates.ts`. */
  tagTemplates: TodoTagTemplate[]
  /** Template preselected when a new project is created. */
  lastTagTemplateId: string
  /** Soft-deleted nodes, most recent first. */
  trash: TodoTrashEntry[]
  /** Recurring-task templates, in creation order. */
  loops: TodoLoop[]
  /** Project release series, in creation order. */
  versions: TodoVersion[]
}

export interface NewProjectInput {
  title: string
  description?: string
  collectionId?: string | null
  tagTemplateId?: string | null
  tagSingle?: boolean
  taskTemplate?: TodoTaskTemplate
  repositoryFolderId?: string | null
  activity?: TodoProjectActivity
}

export interface TodoProjectPatch {
  title?: string
  description?: string
  collectionId?: string | null
  tagTemplateId?: string | null
  tagSingle?: boolean
  taskTemplate?: TodoTaskTemplate
}

export interface NewTodoInput {
  type?: TodoNodeType
  /** Target project; defaults to the active project when omitted. */
  projectId?: string | null
  parentId?: string | null
  title: string
  notes?: string
  priority?: TodoPriority
  tagIds?: string[]
  link?: string | null
  dueStartDate?: string | null
  dueDate?: string | null
  loopTemplateId?: string | null
  versionId?: string | null
  dependsOn?: string[]
  isMilestone?: boolean
  markCalendar?: boolean
}

export interface TodoPatch {
  title?: string
  notes?: string
  priority?: TodoPriority
  tagIds?: string[]
  link?: string | null
  dueStartDate?: string | null
  dueDate?: string | null
  isMilestone?: boolean
  markCalendar?: boolean
  softDone?: boolean
  aiPending?: boolean
  versionId?: string | null
}

export function isTodoTask(node: TodoNode): node is TodoTask {
  return node.type === 'task'
}

export function isTodoSoftDone(task: TodoTask): boolean {
  return task.status === 'open' && task.softDone
}

export function isTodoGroup(node: TodoNode): node is TodoGroup {
  return node.type === 'group'
}

export interface TodoGroupOption {
  id: string
  title: string
  /** Flattened display path, e.g. "A/A1". */
  path: string
  depth: number
}

/**
 * Flatten one project's group tree for a select control. Groups whose parent
 * belongs to another project (or is not a group) are treated as roots; cycles
 * are guarded so a malformed document can never hang the picker.
 */
export function buildTodoGroupOptions(
  nodes: readonly TodoNode[],
  projectId: string
): TodoGroupOption[] {
  const groups = nodes.filter(
    (node): node is TodoGroup => isTodoGroup(node) && node.projectId === projectId
  )
  const groupIds = new Set(groups.map((group) => group.id))
  const byParent = new Map<string | null, TodoGroup[]>()

  for (const group of groups) {
    const parentId = group.parentId && groupIds.has(group.parentId) ? group.parentId : null
    const bucket = byParent.get(parentId)
    if (bucket) bucket.push(group)
    else byParent.set(parentId, [group])
  }

  const options: TodoGroupOption[] = []
  const visited = new Set<string>()
  const walk = (parentId: string | null, prefix: string, depth: number): void => {
    for (const group of byParent.get(parentId) ?? []) {
      if (visited.has(group.id)) continue
      visited.add(group.id)
      const path = prefix ? `${prefix}/${group.title}` : group.title
      options.push({ id: group.id, title: group.title, path, depth })
      walk(group.id, path, depth + 1)
    }
  }

  walk(null, '', 0)

  // Defensive fallback for cycles or orphaned parent links: still expose the
  // remaining groups rather than hiding them from the picker.
  for (const group of groups) {
    if (visited.has(group.id)) continue
    visited.add(group.id)
    options.push({ id: group.id, title: group.title, path: group.title, depth: 0 })
    walk(group.id, group.title, 1)
  }

  return options
}

/**
 * Legacy project used by the v3 → v4 and v5 → v6 migration steps. New documents
 * never contain it; v9 → v10 retires it (see migration.ts).
 */
export function createLegacyDefaultProject(now = new Date().toISOString()): TodoProject {
  return {
    id: LEGACY_TODO_PROJECT_ID,
    title: 'Default Project',
    description: 'Permanent project for this workspace.',
    collectionId: null,
    tagTemplateId: BUILTIN_TAG_TEMPLATE_ID,
    tagSingle: false,
    taskTemplate: { ...DEFAULT_TODO_TASK_TEMPLATE, tagIds: [] },
    activity: 'active',
    repositoryFolderId: null,
    repositoryOrder: 0,
    archivedAt: null,
    lastActivityAt: null,
    createdAt: now,
    updatedAt: now
  }
}

export function defaultTodoFilterState(): TodoFilterState {
  return {
    status: 'all',
    priority: 'all',
    query: '',
    tags: [],
    tagMatch: 'any',
    aiPending: null
  }
}

export function createEmptyTodoDocument(): TodoDocument {
  return {
    projects: [],
    collections: [],
    repositoryFolders: [],
    items: [],
    filter: defaultTodoFilterState(),
    lastBrowseMode: 'edit',
    tagTemplates: [],
    lastTagTemplateId: BUILTIN_TAG_TEMPLATE_ID,
    trash: [],
    loops: [],
    versions: []
  }
}

const PRIORITY_RANK: Record<TodoPriority, number> = {
  high: 0,
  normal: 1,
  low: 2
}

export function isTodoPriority(value: unknown): value is TodoPriority {
  return value === 'low' || value === 'normal' || value === 'high'
}

export function isTodoStatus(value: unknown): value is TodoStatus {
  return value === 'open' || value === 'done'
}

export function localDateISO(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function localDateOffset(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return localDateISO(date)
}

export function isValidDueDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  // Round-trip through Date so impossible dates such as 2026-02-31 are rejected
  // instead of silently rolling into the next month.
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  )
}

export function isTodoOverdue(item: TodoTask): boolean {
  return item.status === 'open' && Boolean(item.dueDate && item.dueDate < localDateISO())
}

export function isTodoDueToday(item: TodoTask): boolean {
  return item.status === 'open' && item.dueDate === localDateISO()
}

export function formatTodoDue(value: string | null): string {
  if (!value) return 'NO DATE'
  if (value === localDateISO()) return 'TODAY'
  if (value === localDateOffset(1)) return 'TOMORROW'
  const [, month, day] = value.split('-')
  return `${month}.${day}`
}

export function todoNotesPreview(notes: string, maxLength = 160): string {
  const normalized = notes.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLength) return normalized
  return `${normalized.slice(0, maxLength).trimEnd()}…`
}

export function todoPriorityLabel(priority: TodoPriority): string {
  if (priority === 'high') return 'HIGH'
  if (priority === 'low') return 'LOW'
  return 'NORMAL'
}

export function todoPriorityRank(priority: TodoPriority): number {
  return PRIORITY_RANK[priority]
}

export function createTodoId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return `todo-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function sanitizeTodoCollection(raw: unknown): TodoCollection | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null
  return {
    id:
      typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTodoId(),
    title: title.slice(0, 80)
  }
}

export function sanitizeTodoCollections(raw: unknown): TodoCollection[] {
  const list = Array.isArray(raw) ? raw : []
  const result: TodoCollection[] = []
  const ids = new Set<string>()
  const titles = new Set<string>()
  for (const entry of list) {
    const collection = sanitizeTodoCollection(entry)
    if (!collection || ids.has(collection.id)) continue
    const titleKey = collection.title.toLocaleLowerCase()
    if (titles.has(titleKey)) continue
    ids.add(collection.id)
    titles.add(titleKey)
    result.push(collection)
    if (result.length >= 100) break
  }
  return result
}

export function sanitizeTodoRepositoryFolder(raw: unknown): TodoRepositoryFolder | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null
  const now = new Date().toISOString()
  return {
    id:
      typeof value.id === 'string' && value.id.length > 0
        ? value.id.slice(0, 120)
        : createTodoId(),
    title: title.slice(0, 120),
    parentId:
      typeof value.parentId === 'string' && value.parentId.length > 0
        ? value.parentId.slice(0, 120)
        : null,
    order: sanitizeTodoCounter(value.order),
    createdAt: validTimestamp(value.createdAt) ?? now,
    updatedAt: validTimestamp(value.updatedAt) ?? now
  }
}

export function sanitizeTodoProject(
  raw: unknown,
  templateIds?: ReadonlySet<string>,
  collectionIds?: ReadonlySet<string>,
  validTagIds?: ReadonlySet<string>,
  repositoryFolderIds?: ReadonlySet<string>
): TodoProject | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null

  const now = new Date().toISOString()
  const id =
    typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTodoId()
  const archivedAt = validTimestamp(value.archivedAt)
  const tagTemplateId =
    typeof value.tagTemplateId === 'string' && value.tagTemplateId.length > 0
      ? templateIds
        ? templateIds.has(value.tagTemplateId)
          ? value.tagTemplateId
          : null
        : value.tagTemplateId.slice(0, 120)
      : null
  const collectionId =
    typeof value.collectionId === 'string' && value.collectionId.length > 0
      ? collectionIds
        ? collectionIds.has(value.collectionId)
          ? value.collectionId
          : null
        : value.collectionId.slice(0, 120)
      : null

  return {
    id,
    title: title.slice(0, TODO_PROJECT_TITLE_MAX),
    description:
      typeof value.description === 'string'
        ? value.description.slice(0, TODO_PROJECT_DESCRIPTION_MAX)
        : '',
    collectionId,
    tagTemplateId,
    tagSingle: value.tagSingle === true,
    taskTemplate: sanitizeTodoTaskTemplate(value.taskTemplate, validTagIds, value.tagSingle === true),
    activity: value.activity === 'idle' ? 'idle' : 'active',
    repositoryFolderId:
      typeof value.repositoryFolderId === 'string' && value.repositoryFolderId.length > 0
        ? repositoryFolderIds
          ? repositoryFolderIds.has(value.repositoryFolderId)
            ? value.repositoryFolderId
            : null
          : value.repositoryFolderId.slice(0, 120)
        : null,
    repositoryOrder: sanitizeTodoCounter(value.repositoryOrder),
    archivedAt,
    lastActivityAt: validTimestamp(value.lastActivityAt),
    createdAt: validTimestamp(value.createdAt) ?? now,
    updatedAt: validTimestamp(value.updatedAt) ?? now
  }
}

export function sanitizeTodoTag(raw: unknown, index = 0): TodoTag | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null
  const iconId =
    typeof value.iconId === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/i.test(value.iconId.trim())
      ? value.iconId.trim()
      : null
  return {
    id:
      typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTagItemId(),
    title: title.slice(0, 60),
    iconId,
    color: isTagColor(value.color) ? value.color.toLowerCase() : defaultTagColor(index)
  }
}

export function sanitizeTodoTagTemplate(raw: unknown): TodoTagTemplate | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  if (!name) return null
  const id =
    typeof value.id === 'string' && value.id.length > 0
      ? value.id.slice(0, 120)
      : createTagTemplateId()
  if (isBuiltinTagTemplateId(id)) return null

  const items: TodoTag[] = []
  const seen = new Set<string>()
  const rawItems = Array.isArray(value.items) ? value.items : []
  for (const [index, rawItem] of rawItems.entries()) {
    const item = sanitizeTodoTag(rawItem, index)
    if (!item || seen.has(item.id)) continue
    seen.add(item.id)
    items.push(item)
  }

  return {
    id,
    name: name.slice(0, 80),
    builtin: false,
    singleTag: value.singleTag === true,
    items
  }
}

export function sanitizeTodoTagTemplates(raw: unknown): TodoTagTemplate[] {
  const list = Array.isArray(raw) ? raw : []
  const result: TodoTagTemplate[] = []
  const seen = new Set<string>()
  for (const entry of list) {
    const template = sanitizeTodoTagTemplate(entry)
    if (!template || seen.has(template.id)) continue
    seen.add(template.id)
    result.push(template)
  }
  return result
}

const LOOP_INTERVAL_LIMITS: Record<TodoLoopFrequency, number> = {
  daily: 365,
  weekly: 52,
  monthly: 24
}

export function isTodoLoopFrequency(value: unknown): value is TodoLoopFrequency {
  return value === 'daily' || value === 'weekly' || value === 'monthly'
}

/** ISO weekday for a calendar date: Monday = 1 … Sunday = 7. */
export function todoWeekday(date: string): number {
  if (!isValidDueDate(date)) return 1
  const [year, month, day] = date.split('-').map(Number)
  const weekday = new Date(year, month - 1, day).getDay()
  return weekday === 0 ? 7 : weekday
}

function sanitizeLoopWeekdays(raw: unknown, startDate: string): number[] {
  const source = Array.isArray(raw) ? raw : []
  const seen = new Set<number>()
  const result: number[] = []
  for (const value of source) {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 7) continue
    if (seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  result.sort((a, b) => a - b)
  return result.length > 0 ? result : [todoWeekday(startDate)]
}

export function sanitizeTodoLoop(
  raw: unknown,
  validTagIds?: ReadonlySet<string>
): TodoLoop | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null
  const projectId =
    typeof value.projectId === 'string' && value.projectId.length > 0
      ? value.projectId.slice(0, 120)
      : ''
  if (!projectId) return null

  const frequency: TodoLoopFrequency = isTodoLoopFrequency(value.frequency)
    ? value.frequency
    : 'daily'
  const startDate = isValidDueDate(value.startDate) ? value.startDate : localDateISO()
  const rawInterval =
    typeof value.interval === 'number' && Number.isFinite(value.interval)
      ? Math.round(value.interval)
      : 1
  const interval = Math.max(1, Math.min(LOOP_INTERVAL_LIMITS[frequency], rawInterval))
  const monthDay =
    frequency === 'monthly'
      ? typeof value.monthDay === 'number' &&
        Number.isInteger(value.monthDay) &&
        value.monthDay >= 1 &&
        value.monthDay <= 31
        ? value.monthDay
        : Number(startDate.slice(8, 10))
      : null
  const now = new Date().toISOString()

  return {
    id:
      typeof value.id === 'string' && value.id.length > 0
        ? value.id.slice(0, 120)
        : createTodoId(),
    title: title.slice(0, TODO_NODE_TITLE_MAX),
    notes: typeof value.notes === 'string' ? value.notes.slice(0, TODO_NODE_NOTES_MAX) : '',
    priority: isTodoPriority(value.priority) ? value.priority : 'normal',
    tagIds: sanitizeTagIds(value.tagIds, validTagIds),
    projectId,
    parentId:
      typeof value.parentId === 'string' && value.parentId.length > 0
        ? value.parentId.slice(0, 120)
        : null,
    enabled: value.enabled !== false,
    allowMulti: value.allowMulti === true,
    frequency,
    interval,
    weekdays: frequency === 'weekly' ? sanitizeLoopWeekdays(value.weekdays, startDate) : [],
    monthDay,
    startDate,
    lastGeneratedOn: isValidDueDate(value.lastGeneratedOn) ? value.lastGeneratedOn : null,
    lastCheckedOn: isValidDueDate(value.lastCheckedOn) ? value.lastCheckedOn : null,
    completedCount:
      typeof value.completedCount === 'number' &&
      Number.isInteger(value.completedCount) &&
      value.completedCount >= 0
        ? Math.min(1_000_000_000, value.completedCount)
        : 0,
    createdAt: validTimestamp(value.createdAt) ?? now,
    updatedAt: validTimestamp(value.updatedAt) ?? now
  }
}

export function sanitizeTodoLoops(
  raw: unknown,
  validTagIds?: ReadonlySet<string>
): TodoLoop[] {
  const list = Array.isArray(raw) ? raw : []
  const result: TodoLoop[] = []
  const seen = new Set<string>()
  for (const entry of list) {
    const loop = sanitizeTodoLoop(entry, validTagIds)
    if (!loop || seen.has(loop.id)) continue
    seen.add(loop.id)
    result.push(loop)
    if (result.length >= 200) break
  }
  return result
}

export function sanitizeTodoVersions(raw: unknown): TodoVersion[] {
  const list = Array.isArray(raw) ? raw : []
  const result: TodoVersion[] = []
  const seen = new Set<string>()
  for (const entry of list) {
    const version = sanitizeTodoVersion(entry)
    if (!version || seen.has(version.id)) continue
    seen.add(version.id)
    result.push(version)
    if (result.length >= 500) break
  }
  return result
}

export function sanitizeTodoVersion(raw: unknown): TodoVersion | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  const projectId =
    typeof value.projectId === 'string' && value.projectId.length > 0
      ? value.projectId.slice(0, 120)
      : ''
  if (!title || !projectId) return null
  const now = new Date().toISOString()
  return {
    id:
      typeof value.id === 'string' && value.id.length > 0
        ? value.id.slice(0, 120)
        : createTodoId(),
    projectId,
    title: title.slice(0, TODO_VERSION_TITLE_MAX),
    description:
      typeof value.description === 'string'
        ? value.description.slice(0, TODO_VERSION_DESCRIPTION_MAX)
        : '',
    dueDate: isValidDueDate(value.dueDate) ? value.dueDate : null,
    createdAt: validTimestamp(value.createdAt) ?? now,
    updatedAt: validTimestamp(value.updatedAt) ?? now
  }
}

export function createTodoLoop(input: NewTodoLoopInput): TodoLoop | null {
  const now = new Date().toISOString()
  return sanitizeTodoLoop({
    ...input,
    id: createTodoId(),
    lastGeneratedOn: null,
    lastCheckedOn: null,
    createdAt: now,
    updatedAt: now
  })
}

export function patchTodoLoop(loop: TodoLoop, patch: TodoLoopPatch): TodoLoop | null {
  return sanitizeTodoLoop({
    ...loop,
    ...patch,
    updatedAt: new Date().toISOString()
  })
}

export function sanitizeTodoFilter(
  raw: unknown,
  validTagIds?: ReadonlySet<string>
): TodoFilterState {
  if (!raw || typeof raw !== 'object') return defaultTodoFilterState()
  const value = raw as Record<string, unknown>
  const status: TodoStatusFilter = value.status === 'open' || value.status === 'done' ? value.status : 'all'
  const priority: TodoPriorityFilter = isTodoPriority(value.priority) ? value.priority : 'all'
  const query = typeof value.query === 'string' ? value.query.slice(0, 200) : ''
  const tags = sanitizeTagIds(value.tags, validTagIds)
  const tagMatch: TodoTagMatch = value.tagMatch === 'all' ? 'all' : 'any'
  const aiPending =
    value.aiPending === true || value.aiPending === false ? value.aiPending : null
  return { status, priority, query, tags, tagMatch, aiPending }
}

/**
 * Rebuilds a trash snapshot. Entries whose project has disappeared are dropped:
 * restoring them would recreate orphan nodes, and project deletion purges its
 * trash on purpose. Node ids are also deduplicated against the live document so
 * a hand-edited file cannot shadow an active task.
 */
export function sanitizeTodoTrash(
  raw: unknown,
  projects: readonly TodoProject[],
  validTagIds: ReadonlySet<string>,
  activeNodeIds: ReadonlySet<string> = new Set()
): TodoTrashEntry[] {
  const list = Array.isArray(raw) ? raw : []
  const projectById = new Map(projects.map((project) => [project.id, project]))
  const entryIds = new Set<string>()
  const seenNodeIds = new Set<string>(activeNodeIds)
  const result: TodoTrashEntry[] = []

  for (const candidate of list) {
    if (result.length >= TODO_TRASH_MAX_ENTRIES) break
    if (!candidate || typeof candidate !== 'object') continue
    const value = candidate as Record<string, unknown>
    const projectId = typeof value.projectId === 'string' ? value.projectId : ''
    const project = projectById.get(projectId)
    if (!project) continue

    const entryId =
      typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTodoId()
    if (entryIds.has(entryId)) continue

    const deletedAt = validTimestamp(value.deletedAt)
    if (!deletedAt) continue

    const rawNodes = Array.isArray(value.nodes) ? value.nodes : []
    const nodes: TodoNode[] = []
    const snapshotIds = new Set<string>()
    for (const rawNode of rawNodes) {
      const node = sanitizeTodoNode(rawNode, validTagIds)
      // A trash entry is scoped to one project; mixed or orphan nodes are dropped.
      if (!node || node.projectId !== projectId) continue
      if (seenNodeIds.has(node.id) || snapshotIds.has(node.id)) continue
      snapshotIds.add(node.id)
      nodes.push(node)
    }
    if (nodes.length === 0) continue

    const requestedRoot = typeof value.rootId === 'string' ? value.rootId : null
    const root = requestedRoot ? (nodes.find((node) => node.id === requestedRoot) ?? null) : null
    // A node entry without its subtree root is unusable; a batch legitimately
    // has no root. Anything else is treated as a completed-task batch.
    if (requestedRoot && !root) continue
    const kind: TodoTrashEntry['kind'] = root ? 'node' : 'clear-completed'
    const storedTitle = typeof value.title === 'string' ? value.title.trim() : ''
    const title = (root?.title ?? storedTitle).slice(0, 200)
    const projectTitle =
      (typeof value.projectTitle === 'string' ? value.projectTitle.trim() : '').slice(0, 120) ||
      project.title

    entryIds.add(entryId)
    result.push({
      id: entryId,
      projectId,
      projectTitle,
      kind,
      title: title || `${nodes.length} deleted items`,
      rootId: root?.id ?? null,
      deletedAt,
      nodes
    })
  }

  return result
}

/** Drops entries older than the retention window. */
export function pruneTodoTrash(
  entries: readonly TodoTrashEntry[],
  now = Date.now(),
  retentionDays = TODO_TRASH_RETENTION_DAYS
): TodoTrashEntry[] {
  const cutoff = now - retentionDays * 24 * 60 * 60 * 1000
  return entries.filter((entry) => {
    const deletedAt = Date.parse(entry.deletedAt)
    return !Number.isNaN(deletedAt) && deletedAt >= cutoff
  })
}

export function sanitizeTodoDocument(input: unknown): TodoDocument {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const rawProjects = Array.isArray(source.projects) ? source.projects : []
  const collections = sanitizeTodoCollections(source.collections)
  const collectionIds = new Set(collections.map((collection) => collection.id))
  const tagTemplates = sanitizeTodoTagTemplates(source.tagTemplates)
  const templateIds = new Set<string>([
    ...BUILTIN_TAG_TEMPLATES.map((template) => template.id),
    ...tagTemplates.map((template) => template.id)
  ])
  const knownTagIds = new Set<string>()
  for (const template of [...BUILTIN_TAG_TEMPLATES, ...tagTemplates]) {
    for (const tag of template.items) knownTagIds.add(tag.id)
  }
  const tagIdsByTemplate = new Map<string, Set<string>>()
  for (const template of [...BUILTIN_TAG_TEMPLATES, ...tagTemplates]) {
    tagIdsByTemplate.set(template.id, new Set(template.items.map((tag) => tag.id)))
  }

  const rawFolders = Array.isArray(source.repositoryFolders) ? source.repositoryFolders : []
  const repositoryFolders: TodoRepositoryFolder[] = []
  const repositoryFolderIds = new Set<string>()
  for (const raw of rawFolders) {
    const folder = sanitizeTodoRepositoryFolder(raw)
    if (!folder || repositoryFolderIds.has(folder.id)) continue
    repositoryFolderIds.add(folder.id)
    repositoryFolders.push(folder)
  }
  const folderById = new Map(repositoryFolders.map((folder) => [folder.id, folder]))
  for (const folder of repositoryFolders) {
    if (!folder.parentId) continue
    if (!folderById.has(folder.parentId) || folder.parentId === folder.id) {
      folder.parentId = null
    }
  }
  // A malformed document cannot make a cycle; break it at the higher folder.
  for (const folder of repositoryFolders) {
    const visited = new Set<string>([folder.id])
    let parentId = folder.parentId
    let guard = 0
    while (parentId && guard < 128) {
      if (visited.has(parentId)) {
        folder.parentId = null
        break
      }
      visited.add(parentId)
      parentId = folderById.get(parentId)?.parentId ?? null
      guard += 1
    }
  }

  // Projects are user-owned: no implicit default, and the stored order is kept.
  const projects: TodoProject[] = []
  const projectIds = new Set<string>()
  for (const raw of rawProjects) {
    const project = sanitizeTodoProject(
      raw,
      templateIds,
      collectionIds,
      knownTagIds,
      repositoryFolderIds
    )
    if (!project || projectIds.has(project.id)) continue
    projectIds.add(project.id)
    projects.push(project)
  }

  // Versions belong to a Project and use their title as the user-facing code:
  // duplicates inside one Project are dropped (the first entry wins).
  const versions: TodoVersion[] = []
  const versionTitleKeys = new Set<string>()
  for (const version of sanitizeTodoVersions(source.versions)) {
    if (!projectIds.has(version.projectId)) continue
    const titleKey = `${version.projectId}\u0000${version.title.toLocaleLowerCase()}`
    if (versionTitleKeys.has(titleKey)) continue
    versionTitleKeys.add(titleKey)
    versions.push(version)
  }
  const versionById = new Map(versions.map((version) => [version.id, version]))

  const rawItems = Array.isArray(source.items) ? source.items : []
  const nodes: TodoNode[] = []
  const nodeIds = new Set<string>()
  for (const raw of rawItems) {
    const node = sanitizeTodoNode(raw, knownTagIds)
    if (!node || nodeIds.has(node.id)) continue
    // A node belongs to exactly one project; without its project it is dropped.
    if (!projectIds.has(node.projectId)) continue
    nodeIds.add(node.id)
    nodes.push(node)
  }

  const byId = new Map(nodes.map((node) => [node.id, node]))

  // Validate parents, then break cycles. Only groups can be parents, and a
  // node can only live inside a group from its own project.
  for (const node of nodes) {
    if (!node.parentId) continue
    const parent = byId.get(node.parentId)
    if (
      !parent ||
      parent.type !== 'group' ||
      parent.projectId !== node.projectId ||
      parent.id === node.id
    ) {
      node.parentId = null
      continue
    }
  }

  for (const node of nodes) {
    const seen = new Set<string>([node.id])
    let parentId = node.parentId
    while (parentId) {
      if (seen.has(parentId)) {
        node.parentId = null
        break
      }
      seen.add(parentId)
      parentId = byId.get(parentId)?.parentId ?? null
    }
  }

  // Project task templates may only reference tags from the Project's current
  // tag template and a live TaskGroup of that Project.
  for (const project of projects) {
    const allowedTagIds = project.tagTemplateId
      ? tagIdsByTemplate.get(project.tagTemplateId)
      : null
    project.taskTemplate.tagIds = allowedTagIds
      ? project.taskTemplate.tagIds.filter((id) => allowedTagIds.has(id))
      : []
    if (project.tagSingle) project.taskTemplate.tagIds = project.taskTemplate.tagIds.slice(0, 1)
    if (project.taskTemplate.parentId) {
      const parent = byId.get(project.taskTemplate.parentId)
      if (
        !parent ||
        !isTodoGroup(parent) ||
        parent.projectId !== project.id ||
        parent.type !== 'group'
      ) {
        project.taskTemplate.parentId = null
      }
    }
  }

  // A Task may only reference a live version of its own Project. A stale or
  // cross-project reference becomes "no version" instead of dropping the Task.
  for (const node of nodes) {
    if (!isTodoTask(node) || !node.versionId) continue
    const version = versionById.get(node.versionId)
    if (!version || version.projectId !== node.projectId) node.versionId = null
  }

  // Dependencies are validated after the tree is stable: same-project Task
  // targets only, no self / descendant edges and no cycles.
  sanitizeTodoDependencies(nodes)

  // Stale `collection` fields from schema 8 documents are simply dropped here;
  // the type no longer has the field, so they never reach the app state.
  const lastTagTemplateId =
    typeof source.lastTagTemplateId === 'string' && templateIds.has(source.lastTagTemplateId)
      ? source.lastTagTemplateId
      : BUILTIN_TAG_TEMPLATE_ID

  // LOOP templates may only target a live Project. A stale TaskGroup reference
  // falls back to the Project root instead of dropping the template.
  const loops: TodoLoop[] = []
  for (const loop of sanitizeTodoLoops(source.loops, knownTagIds)) {
    if (!projectIds.has(loop.projectId)) continue
    if (loop.parentId) {
      const parent = byId.get(loop.parentId)
      if (!parent || parent.type !== 'group' || parent.projectId !== loop.projectId) {
        loop.parentId = null
      }
    }
    loops.push(loop)
  }

  return {
    projects,
    collections,
    repositoryFolders,
    items: nodes,
    filter: sanitizeTodoFilter(source.filter, knownTagIds),
    lastBrowseMode: isTodoBrowseMode(source.lastBrowseMode) ? source.lastBrowseMode : 'edit',
    tagTemplates,
    lastTagTemplateId,
    trash: sanitizeTodoTrash(source.trash, projects, knownTagIds, nodeIds),
    loops,
    versions
  }
}

export function sanitizeTagIds(raw: unknown, valid?: ReadonlySet<string>): string[] {
  if (!Array.isArray(raw)) return []
  const result: string[] = []
  const seen = new Set<string>()
  for (const value of raw) {
    if (typeof value !== 'string') continue
    const id = value.trim()
    if (!id || seen.has(id)) continue
    if (valid && !valid.has(id)) continue
    seen.add(id)
    result.push(id.slice(0, 120))
    if (result.length >= 12) break
  }
  return result
}

export function sanitizeTodoNode(raw: unknown, validTagIds?: ReadonlySet<string>): TodoNode | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const title = typeof value.title === 'string' ? value.title.trim() : ''
  if (!title) return null

  const now = new Date().toISOString()
  const type: TodoNodeType = value.type === 'group' ? 'group' : 'task'
  // Nodes always belong to a project; without one the node is unusable.
  const projectId =
    typeof value.projectId === 'string' && value.projectId.length > 0
      ? value.projectId.slice(0, 120)
      : ''
  if (!projectId) return null
  const base = {
    id: typeof value.id === 'string' && value.id.length > 0 ? value.id.slice(0, 120) : createTodoId(),
    projectId,
    title: title.slice(0, TODO_NODE_TITLE_MAX),
    notes: typeof value.notes === 'string' ? value.notes.slice(0, TODO_NODE_NOTES_MAX) : '',
    parentId:
      typeof value.parentId === 'string' && value.parentId.length > 0
        ? value.parentId.slice(0, 120)
        : null,
    createdAt: validTimestamp(value.createdAt) ?? now,
    updatedAt: validTimestamp(value.updatedAt) ?? now
  }

  if (type === 'group') {
    return { ...base, type: 'group' }
  }

  const status = isTodoStatus(value.status) ? value.status : 'open'
  const completedAt =
    status === 'done' ? (validTimestamp(value.completedAt) ?? base.updatedAt) : null
  const createdDate = isValidDueDate(value.createdDate)
    ? value.createdDate
    : localDateISO(new Date(base.createdAt))
  const completedDate =
    status === 'done'
      ? isValidDueDate(value.completedDate)
        ? value.completedDate
        : completedAt
          ? localDateISO(new Date(completedAt))
          : null
      : null

  return {
    ...base,
    type: 'task',
    status,
    softDone: status === 'open' && value.softDone === true,
    aiPending: status === 'open' && value.aiPending === true,
    priority: isTodoPriority(value.priority) ? value.priority : 'normal',
    tagIds: sanitizeTagIds(value.tagIds, validTagIds),
    link: sanitizeExternalUrl(value.link),
    dueStartDate: isValidDueDate(value.dueStartDate) ? value.dueStartDate : null,
    dueDate: isValidDueDate(value.dueDate) ? value.dueDate : null,
    createdDate,
    completedDate,
    completedAt,
    loopTemplateId:
      typeof value.loopTemplateId === 'string' && value.loopTemplateId.length > 0
        ? value.loopTemplateId.slice(0, 120)
        : null,
    versionId:
      typeof value.versionId === 'string' && value.versionId.length > 0
        ? value.versionId.slice(0, 120)
        : null,
    dependsOn: sanitizeTodoDependencyIds(value.dependsOn),
    isMilestone: value.isMilestone === true,
    markCalendar: value.markCalendar === true,
    dateChangeCount: sanitizeTodoCounter(value.dateChangeCount),
    flowX: sanitizeFlowCoordinate(value.flowX),
    flowY: sanitizeFlowCoordinate(value.flowY),
    fixed: value.fixed === true
  }
}

function sanitizeFlowCoordinate(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.round(Math.min(1_000_000, Math.max(-1_000_000, value)))
}

/** Non-negative integer counters (date-change churn); unknown values start at 0. */
function sanitizeTodoCounter(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0
  return Math.min(1_000_000, Math.floor(value))
}

function validTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) return null
  return value
}
