import { computed, reactive } from 'vue'
import { sanitizeExternalUrl } from '@shared/links'
import { notify } from '@renderer/stores/notices'
import {
  TODO_TRASH_MAX_ENTRIES,
  createTodoId,
  createTodoLoop,
  defaultTodoFilterState,
  isTodoDueToday,
  isTodoGroup,
  isTodoOverdue,
  isTodoPriority,
  isTodoTask,
  isValidDueDate,
  localDateISO,
  localDateOffset,
  patchTodoLoop,
  pruneTodoTrash,
  sanitizeTagIds,
  sanitizeTodoFilter,
  sanitizeTodoTagTemplate,
  type NewProjectInput,
  type NewTodoInput,
  type NewTodoLoopInput,
  type TodoFilterState,
  type TodoNode,
  type TodoPatch,
  type TodoProject,
  type TodoProjectPatch,
  type TodoCollection,
  type TodoLoop,
  type TodoLoopPatch,
  type TodoTagTemplate,
  type TodoTask,
  type TodoTrashEntry
} from './model'
import { planTodoLoopRefresh } from './loop'
import {
  dropTodoDependencyReferences,
  sanitizeTodoDependencies,
  sanitizeTodoDependencySelection,
  todoCompletedDependents,
  todoIncompletePrerequisites
} from './dependencies'
import {
  BUILTIN_TAG_TEMPLATE_ID,
  allTagTemplates as combineTagTemplates,
  createTagItemId,
  createTagTemplateId,
  inferTagIdFromTitle
} from './tag-templates'
import { loadTodos, saveTodos } from './repository'
import {
  flushTodoHealth,
  hydrateTodoHealth,
  notifyTodoHealthDataChanged,
  recordTodoCompletion,
  recordTodoReopen,
  resetTodoHealth
} from './health/store'

export interface TodoState {
  projects: TodoProject[]
  collections: TodoCollection[]
  items: TodoNode[]
  filter: TodoFilterState
  tagTemplates: TodoTagTemplate[]
  lastTagTemplateId: string
  trash: TodoTrashEntry[]
  loops: TodoLoop[]
  activeProjectId: string | null
  showArchivedProjects: boolean
  loaded: boolean
  loading: boolean
  saving: boolean
  error: string | null
  lastSavedAt: string | null
}

/** Ephemeral "last delete" state behind the Undo toast; never persisted. */
export interface TodoUndoState {
  token: number
  entryIds: string[]
  message: string
}

export interface GroupStats {
  total: number
  done: number
  complete: boolean
}

export interface TodoStats {
  total: number
  open: number
  done: number
  completion: number
  dueToday: number
  overdue: number
  activity: number[]
}

const state = reactive<TodoState>({
  projects: [],
  collections: [],
  items: [],
  filter: defaultTodoFilterState(),
  tagTemplates: [],
  lastTagTemplateId: BUILTIN_TAG_TEMPLATE_ID,
  trash: [],
  loops: [],
  activeProjectId: null,
  showArchivedProjects: false,
  loaded: false,
  loading: false,
  saving: false,
  error: null,
  lastSavedAt: null
})

const collapsedIds = reactive(new Set<string>())
const undoState = reactive<{ value: TodoUndoState | null }>({ value: null })
let undoToken = 0

const projects = computed(() => state.projects)

const tagTemplates = computed(() => combineTagTemplates(state.tagTemplates))

const tagTemplateById = computed(
  () => new Map(tagTemplates.value.map((template) => [template.id, template]))
)

const knownTagIds = computed(
  () => new Set(tagTemplates.value.flatMap((template) => template.items.map((tag) => tag.id)))
)

function projectTemplateTagIds(projectId: string | null): Set<string> {
  const project = projectId ? projectById.value.get(projectId) : activeProject.value
  const template = project?.tagTemplateId
    ? tagTemplateById.value.get(project.tagTemplateId)
    : null
  return new Set(template?.items.map((tag) => tag.id) ?? [])
}

function projectTagTemplate(projectId: string | null): TodoTagTemplate | null {
  const project = projectId ? projectById.value.get(projectId) : activeProject.value
  return project?.tagTemplateId
    ? (tagTemplateById.value.get(project.tagTemplateId) ?? null)
    : null
}

/**
 * Title-derived tag for a Task that carries no tag yet. New Tasks are tagged on
 * creation and an untagged Task picks the tag up when its title is edited; a
 * Task that already has tags is never touched.
 */
function inferredTagIdForTitle(projectId: string, title: string): string | null {
  return inferTagIdFromTitle(title, projectTagTemplate(projectId))
}

function stripTagReferences(tagIds: ReadonlySet<string>): void {
  if (tagIds.size === 0) return
  const now = new Date().toISOString()
  for (const node of state.items) {
    if (!isTodoTask(node)) continue
    const next = node.tagIds.filter((id) => !tagIds.has(id))
    if (next.length === node.tagIds.length) continue
    node.tagIds = next
    node.updatedAt = now
  }
  const nextFilterTags = state.filter.tags.filter((id) => !tagIds.has(id))
  if (nextFilterTags.length !== state.filter.tags.length) {
    state.filter = { ...state.filter, tags: nextFilterTags }
  }
}

const projectById = computed(() => new Map(state.projects.map((project) => [project.id, project])))
const collections = computed(() => state.collections)
const collectionById = computed(
  () => new Map(state.collections.map((collection) => [collection.id, collection]))
)

const activeProjects = computed(() => state.projects.filter((project) => !project.archivedAt))

const archivedProjects = computed(() =>
  state.projects.filter((project) => Boolean(project.archivedAt))
)

const trashCount = computed(() => state.trash.length)
const lastUndo = computed(() => undoState.value)

const activeProject = computed(() => {
  const byId = state.activeProjectId ? projectById.value.get(state.activeProjectId) : undefined
  if (byId) return byId
  return state.projects.find((project) => !project.archivedAt) ?? null
})

const activeProjectArchived = computed(() => Boolean(activeProject.value?.archivedAt))

const activeProjectTagTemplate = computed(() =>
  activeProject.value?.tagTemplateId
    ? (tagTemplateById.value.get(activeProject.value.tagTemplateId) ?? null)
    : null
)

const nodeById = computed(() => new Map(state.items.map((node) => [node.id, node])))

const childrenByParent = computed(() => {
  const map = new Map<string | null, TodoNode[]>()
  for (const node of state.items) {
    const key = node.parentId
    const bucket = map.get(key)
    if (bucket) bucket.push(node)
    else map.set(key, [node])
  }
  return map
})

const rootNodes = computed(() =>
  (childrenByParent.value.get(null) ?? []).filter(
    (node) => node.projectId === state.activeProjectId
  )
)

const groupStats = computed(() => {
  const result = new Map<string, GroupStats>()
  const walk = (node: TodoNode): GroupStats => {
    if (isTodoTask(node)) {
      const done = node.status === 'done'
      return { total: 1, done: done ? 1 : 0, complete: done }
    }
    let total = 0
    let done = 0
    for (const child of childrenByParent.value.get(node.id) ?? []) {
      const childStats = walk(child)
      total += childStats.total
      done += childStats.done
    }
    const stats = { total, done, complete: total === 0 || done === total }
    result.set(node.id, stats)
    return stats
  }
  for (const root of childrenByParent.value.get(null) ?? []) {
    if (isTodoGroup(root)) walk(root)
  }
  return result
})

function emptyStats(): TodoStats {
  return {
    total: 0,
    open: 0,
    done: 0,
    completion: 0,
    dueToday: 0,
    overdue: 0,
    activity: [0, 0, 0, 0, 0, 0, 0]
  }
}

function buildStats(tasks: readonly TodoTask[]): TodoStats {
  const total = tasks.length
  const done = tasks.filter((task) => task.status === 'done').length
  const open = total - done
  const dueToday = tasks.filter(isTodoDueToday).length
  const overdue = tasks.filter(isTodoOverdue).length
  const activity = Array.from({ length: 7 }, (_, index) => {
    const day = localDateOffset(index - 6)
    return tasks.filter((task) => {
      if (!task.completedAt) return false
      return localDateISO(new Date(task.completedAt)) === day
    }).length
  })

  return {
    total,
    open,
    done,
    completion: total === 0 ? 0 : Math.round((done / total) * 100),
    dueToday,
    overdue,
    activity
  }
}

const projectStats = computed(() => {
  const result = new Map<string, TodoStats>()
  for (const project of state.projects) {
    result.set(
      project.id,
      buildStats(
        state.items.filter(isTodoTask).filter((node) => node.projectId === project.id)
      )
    )
  }
  return result
})

const activeProjectStats = computed(
  () => projectStats.value.get(state.activeProjectId ?? '') ?? emptyStats()
)

// Dashboard/ticker metrics cover open (non-archived) projects only.
const stats = computed(() => {
  const projectIds = new Set(activeProjects.value.map((project) => project.id))
  return buildStats(
    state.items.filter(isTodoTask).filter((node) => projectIds.has(node.projectId))
  )
})

let hydrated = false
let hydration: Promise<void> | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
let saving = false
let saveQueued = false
let loopClock: ReturnType<typeof setInterval> | null = null

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown document error'
}

function scheduleSave(): void {
  if (!state.loaded) return
  notifyTodoHealthDataChanged(state.projects, state.items)
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void persist()
  }, 220)
}

async function persist(): Promise<void> {
  if (saving) {
    saveQueued = true
    return
  }

  saving = true
  state.saving = true
  try {
    const updatedAt = await saveTodos(
      state.projects,
      state.collections,
      state.items,
      state.filter,
      state.tagTemplates,
      state.lastTagTemplateId,
      state.trash,
      state.loops
    )
    state.lastSavedAt = updatedAt
    state.error = null
  } catch (error) {
    state.error = errorMessage(error)
  } finally {
    saving = false
    state.saving = false
    if (saveQueued) {
      saveQueued = false
      await persist()
    }
  }
}

export function hydrateTodoStore(): Promise<void> {
  if (hydrated) return hydration ?? Promise.resolve()
  hydrated = true
  hydration = (async () => {
    state.loading = true
    let trashPruned = false
    try {
      const document = await loadTodos()
      state.projects = document.projects
      state.collections = document.collections
      state.items = document.items
      state.filter = document.filter
      state.tagTemplates = document.tagTemplates
      state.lastTagTemplateId = document.lastTagTemplateId
      const nextTrash = pruneTodoTrash(document.trash)
      trashPruned = nextTrash.length !== document.trash.length
      state.trash = nextTrash
      state.loops = document.loops
      undoState.value = null
      const hasActiveProject = document.projects.some((project) => !project.archivedAt)
      const hasArchivedProject = document.projects.some((project) => Boolean(project.archivedAt))
      state.activeProjectId = hasActiveProject
        ? initialProjectId(document.projects)
        : (document.projects[0]?.id ?? null)
      // A workspace with only archived projects opens straight into that view.
      state.showArchivedProjects = !hasActiveProject && hasArchivedProject
      state.error = null
      await hydrateTodoHealth(state.projects, state.items)
    } catch (error) {
      state.projects = []
      state.collections = []
      state.items = []
      state.filter = defaultTodoFilterState()
      state.tagTemplates = []
      state.lastTagTemplateId = BUILTIN_TAG_TEMPLATE_ID
      state.trash = []
      state.loops = []
      undoState.value = null
      state.activeProjectId = null
      state.showArchivedProjects = false
      state.error = errorMessage(error)
    } finally {
      state.loading = false
      state.loaded = true
      if (trashPruned) scheduleSave()
      refreshTodoLoops()
    }
  })()
  return hydration
}

export async function flushTodoStore(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  if (!state.loaded) return
  await persist()
  while (saving) {
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  if (state.error) throw new Error(state.error)
  await flushTodoHealth()
}

export async function reloadTodoStore(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  while (saving) {
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  resetTodoHealth()
  hydrated = false
  hydration = null
  saveQueued = false
  collapsedIds.clear()
  state.projects = []
  state.collections = []
  state.items = []
  state.filter = defaultTodoFilterState()
  state.tagTemplates = []
  state.lastTagTemplateId = BUILTIN_TAG_TEMPLATE_ID
  state.trash = []
  state.loops = []
  undoState.value = null
  state.activeProjectId = null
  state.showArchivedProjects = false
  state.loaded = false
  state.loading = false
  state.saving = false
  state.error = null
  state.lastSavedAt = null
  await hydrateTodoStore()
}

function initialProjectId(projects: readonly TodoProject[]): string | null {
  return projects.find((project) => !project.archivedAt)?.id ?? null
}

function fallbackProjectId(): string | null {
  return state.projects.find((project) => !project.archivedAt)?.id ?? null
}

function isProjectArchived(projectId: string): boolean {
  return Boolean(projectById.value.get(projectId)?.archivedAt)
}

function touchProjectActivity(projectId: string, at = new Date().toISOString()): void {
  const project = projectById.value.get(projectId)
  if (project) project.lastActivityAt = at
}

export function updateFilter(patch: Partial<TodoFilterState>): void {
  state.filter = sanitizeTodoFilter({ ...state.filter, ...patch }, knownTagIds.value)
  scheduleSave()
}

export function resetFilter(): void {
  state.filter = defaultTodoFilterState()
  scheduleSave()
}

function defaultTagTemplateId(): string {
  return tagTemplateById.value.has(state.lastTagTemplateId)
    ? state.lastTagTemplateId
    : BUILTIN_TAG_TEMPLATE_ID
}

function resolveTagTemplateId(value: string | null | undefined): string | null {
  if (value === null) return null
  if (!value) return defaultTagTemplateId()
  return tagTemplateById.value.has(value) ? value : defaultTagTemplateId()
}

function projectTagSingle(projectId: string | null): boolean {
  const project = projectId ? projectById.value.get(projectId) : activeProject.value
  return Boolean(project?.tagSingle)
}

function trimProjectTaskTags(projectId: string): void {
  const now = new Date().toISOString()
  for (const node of state.items) {
    if (!isTodoTask(node) || node.projectId !== projectId) continue
    if (node.tagIds.length <= 1) continue
    node.tagIds = node.tagIds.slice(0, 1)
    node.updatedAt = now
  }
}

export function createProject(input: NewProjectInput): TodoProject | null {
  if (!state.loaded) return null
  const title = input.title.trim()
  if (!title) return null

  const now = new Date().toISOString()
  const tagTemplateId = resolveTagTemplateId(input.tagTemplateId)
  const template = tagTemplateId ? tagTemplateById.value.get(tagTemplateId) : null
  const tagSingle =
    input.tagSingle === undefined ? Boolean(template?.singleTag) : input.tagSingle
  const collectionId =
    input.collectionId && collectionById.value.has(input.collectionId) ? input.collectionId : null
  const project: TodoProject = {
    id: createTodoId(),
    title: title.slice(0, 120),
    description: input.description?.trim().slice(0, 2000) ?? '',
    collectionId,
    tagTemplateId,
    tagSingle,
    archivedAt: null,
    lastActivityAt: null,
    createdAt: now,
    updatedAt: now
  }

  state.projects.push(project)
  state.activeProjectId = project.id
  state.showArchivedProjects = false
  if (tagTemplateId) state.lastTagTemplateId = tagTemplateId
  scheduleSave()
  return project
}

/**
 * Reorders projects. The `projects` array order is the persisted order, so this
 * only moves one entry; every task stays attached to its project id.
 */
export function moveProject(id: string, beforeId: string | null = null): boolean {
  const project = projectById.value.get(id)
  if (!project) return false
  if (beforeId === id) return true

  const before = beforeId ? projectById.value.get(beforeId) : null
  const rest = state.projects.filter((candidate) => candidate.id !== id)
  if (before) {
    const index = rest.findIndex((candidate) => candidate.id === before.id)
    if (index >= 0) rest.splice(index, 0, project)
    else rest.push(project)
  } else {
    rest.push(project)
  }
  state.projects = rest
  scheduleSave()
  return true
}

export function updateProject(id: string, patch: TodoProjectPatch): boolean {
  const project = projectById.value.get(id)
  if (!project) return false

  if (patch.title !== undefined) {
    const title = patch.title.trim()
    if (!title) return false
    project.title = title.slice(0, 120)
  }
  if (patch.description !== undefined) {
    project.description = patch.description.slice(0, 2000)
  }
  if (patch.collectionId !== undefined) {
    project.collectionId =
      patch.collectionId && collectionById.value.has(patch.collectionId)
        ? patch.collectionId
        : null
  }
  if (patch.tagTemplateId !== undefined) {
    const tagTemplateId = patch.tagTemplateId === null ? null : resolveTagTemplateId(patch.tagTemplateId)
    project.tagTemplateId = tagTemplateId
    if (tagTemplateId) state.lastTagTemplateId = tagTemplateId
  }
  if (patch.tagSingle !== undefined) {
    project.tagSingle = patch.tagSingle
    // The project rule is final: turning it on trims existing tasks to one tag.
    if (project.tagSingle) trimProjectTaskTags(project.id)
  }
  project.updatedAt = new Date().toISOString()
  scheduleSave()
  return true
}

/* ---- project collections ---- */

function collectionTitleTaken(title: string, exceptId: string | null = null): boolean {
  const key = title.trim().toLocaleLowerCase()
  return state.collections.some(
    (collection) =>
      collection.id !== exceptId && collection.title.toLocaleLowerCase() === key
  )
}

export function createCollection(title: string): TodoCollection | null {
  if (!state.loaded) return null
  const trimmed = title.trim()
  if (!trimmed || collectionTitleTaken(trimmed)) return null
  const collection: TodoCollection = {
    id: createTodoId(),
    title: trimmed.slice(0, 80)
  }
  state.collections.push(collection)
  scheduleSave()
  return collection
}

export function renameCollection(id: string, title: string): boolean {
  const collection = collectionById.value.get(id)
  const trimmed = title.trim()
  if (!collection || !trimmed || collectionTitleTaken(trimmed, id)) return false
  collection.title = trimmed.slice(0, 80)
  scheduleSave()
  return true
}

export function deleteCollection(id: string): boolean {
  const index = state.collections.findIndex((collection) => collection.id === id)
  if (index < 0) return false
  state.collections.splice(index, 1)
  const now = new Date().toISOString()
  for (const project of state.projects) {
    if (project.collectionId !== id) continue
    project.collectionId = null
    project.updatedAt = now
  }
  scheduleSave()
  return true
}

export function collectionUsage(id: string): number {
  return state.projects.filter((project) => project.collectionId === id).length
}

/* ---- tag templates ---- */

export function createTagTemplate(name = 'New template'): TodoTagTemplate | null {
  if (!state.loaded) return null
  const template: TodoTagTemplate = {
    id: createTagTemplateId(),
    name: name.trim().slice(0, 80) || 'New template',
    builtin: false,
    singleTag: false,
    items: []
  }
  state.tagTemplates.push(template)
  scheduleSave()
  return template
}

export function saveTagTemplate(template: TodoTagTemplate): TodoTagTemplate | null {
  if (!state.loaded) return null
  const sanitized = sanitizeTodoTagTemplate(template)
  if (!sanitized) return null
  const index = state.tagTemplates.findIndex((candidate) => candidate.id === sanitized.id)
  const previous = index >= 0 ? state.tagTemplates[index] : null
  if (previous) {
    const nextIds = new Set(sanitized.items.map((item) => item.id))
    stripTagReferences(
      new Set(previous.items.filter((item) => !nextIds.has(item.id)).map((item) => item.id))
    )
    state.tagTemplates[index] = sanitized
  } else {
    state.tagTemplates.push(sanitized)
  }
  scheduleSave()
  return sanitized
}

export function duplicateTagTemplate(id: string): TodoTagTemplate | null {
  const source = tagTemplateById.value.get(id)
  if (!source) return null
  const copy: TodoTagTemplate = {
    id: createTagTemplateId(),
    name: `${source.name} copy`.slice(0, 80),
    builtin: false,
    singleTag: source.singleTag,
    items: source.items.map((item) => ({ ...item, id: createTagItemId() }))
  }
  state.tagTemplates.push(copy)
  scheduleSave()
  return copy
}

export function tagTemplateUsage(id: string): number {
  return state.projects.filter((project) => project.tagTemplateId === id).length
}

export function tagUsage(tagId: string): number {
  return state.items.filter(isTodoTask).filter((node) => node.tagIds.includes(tagId)).length
}

export function deleteTagTemplate(id: string): boolean {
  const index = state.tagTemplates.findIndex((template) => template.id === id)
  if (index < 0) return false
  stripTagReferences(new Set(state.tagTemplates[index].items.map((item) => item.id)))
  state.tagTemplates.splice(index, 1)
  for (const project of state.projects) {
    if (project.tagTemplateId === id) project.tagTemplateId = BUILTIN_TAG_TEMPLATE_ID
  }
  if (state.lastTagTemplateId === id) state.lastTagTemplateId = BUILTIN_TAG_TEMPLATE_ID
  scheduleSave()
  return true
}

export function archiveProject(id: string): boolean {
  const project = projectById.value.get(id)
  if (!project || project.archivedAt) return false

  project.archivedAt = new Date().toISOString()
  project.updatedAt = project.archivedAt
  if (state.activeProjectId === id) state.activeProjectId = fallbackProjectId()
  scheduleSave()
  return true
}

export function restoreProject(id: string): boolean {
  const project = projectById.value.get(id)
  if (!project || !project.archivedAt) return false

  project.archivedAt = null
  project.updatedAt = new Date().toISOString()
  state.activeProjectId = id
  state.showArchivedProjects = false
  scheduleSave()
  return true
}

export function removeProject(id: string): boolean {
  const project = projectById.value.get(id)
  if (!project) return false

  const removedNodeIds = new Set(
    state.items.filter((node) => node.projectId === id).map((node) => node.id)
  )
  state.projects = state.projects.filter((candidate) => candidate.id !== id)
  state.items = state.items.filter((node) => node.projectId !== id)
  // The trash belongs to the project: removing the project would make every
  // snapshot unrestorable, so its entries are dropped with it.
  state.trash = state.trash.filter((entry) => entry.projectId !== id)
  // A LOOP must always point at a live Project; its generated Tasks are removed
  // with the Project, but the template itself cannot survive without a target.
  state.loops = state.loops.filter((loop) => loop.projectId !== id)
  if (
    undoState.value &&
    undoState.value.entryIds.some((entryId) => !state.trash.some((entry) => entry.id === entryId))
  ) {
    undoState.value = null
  }
  for (const nodeId of removedNodeIds) collapsedIds.delete(nodeId)
  if (state.activeProjectId === id) {
    state.activeProjectId = fallbackProjectId()
    state.showArchivedProjects = false
  }
  if (state.showArchivedProjects && archivedProjects.value.length === 0) {
    state.showArchivedProjects = false
  }
  scheduleSave()
  return true
}

export function setActiveProject(id: string): boolean {
  if (!projectById.value.has(id)) return false
  state.activeProjectId = id
  return true
}

export function setArchivedView(showArchived: boolean): void {
  state.showArchivedProjects = showArchived
  if (showArchived) {
    if (!activeProjectArchived.value && archivedProjects.value.length > 0) {
      state.activeProjectId = archivedProjects.value[0].id
    }
    return
  }
  if (activeProjectArchived.value) {
    state.activeProjectId = fallbackProjectId()
  }
}

export function createNode(input: NewTodoInput): TodoNode | null {
  if (!state.loaded) return null
  const project = input.projectId
    ? (projectById.value.get(input.projectId) ?? null)
    : activeProject.value
  if (!project || project.archivedAt) return null
  const title = input.title.trim()
  if (!title) return null

  const parentId = input.parentId ?? null
  let parent: TodoNode | null = null
  if (parentId) {
    parent = nodeById.value.get(parentId) ?? null
    if (
      !parent ||
      !isTodoGroup(parent) ||
      parent.projectId !== project.id ||
      isProjectArchived(parent.projectId)
    ) {
      return null
    }
  }

  const type = input.type === 'group' ? 'group' : 'task'
  const nowDate = new Date()
  const now = nowDate.toISOString()
  const base = {
    id: createTodoId(),
    projectId: project.id,
    title: title.slice(0, 200),
    notes: input.notes?.trim().slice(0, 4000) ?? '',
    parentId,
    createdAt: now,
    updatedAt: now
  }

  let node: TodoNode
  if (type === 'group') {
    node = { ...base, type: 'group' }
  } else {
    const tagIds = sanitizeTagIds(input.tagIds, projectTemplateTagIds(project.id))
    const inferredTagId =
      tagIds.length === 0 ? inferredTagIdForTitle(project.id, base.title) : null
    const resolvedTagIds = inferredTagId ? [inferredTagId] : tagIds
    node = {
      ...base,
      type: 'task',
      status: 'open',
      priority: isTodoPriority(input.priority) ? input.priority : 'normal',
      tagIds: project.tagSingle ? resolvedTagIds.slice(0, 1) : resolvedTagIds,
      link: sanitizeExternalUrl(input.link),
      dueStartDate: isValidDueDate(input.dueStartDate) ? input.dueStartDate : null,
      dueDate: isValidDueDate(input.dueDate) ? input.dueDate : null,
      createdDate: localDateISO(nowDate),
      completedDate: null,
      completedAt: null,
      loopTemplateId: input.loopTemplateId ? input.loopTemplateId.slice(0, 120) : null,
      dependsOn: sanitizeTodoDependencySelection(
        input.dependsOn,
        null,
        project.id,
        nodeById.value
      ),
      isMilestone: input.isMilestone === true,
      markCalendar: input.markCalendar === true,
      flowX: null,
      flowY: null,
      fixed: false
    }
  }

  state.items.push(node)
  touchProjectActivity(project.id, now)
  if (parentId) collapsedIds.delete(parentId)
  scheduleSave()
  return node
}

export function updateNode(id: string, patch: TodoPatch): boolean {
  const node = nodeById.value.get(id)
  if (!node || isProjectArchived(node.projectId)) return false
  // Completed tasks are intentionally immutable in the UI. Reopen first.
  if (isTodoTask(node) && node.status === 'done') return false

  if (patch.title !== undefined) {
    const title = patch.title.trim()
    if (!title) return false
    node.title = title.slice(0, 200)
  }
  if (patch.notes !== undefined) node.notes = patch.notes.slice(0, 4000)
  if (isTodoTask(node)) {
    if (patch.priority !== undefined) node.priority = patch.priority
    if (patch.link !== undefined) {
      if (patch.link === null || patch.link.trim() === '') {
        node.link = null
      } else {
        const link = sanitizeExternalUrl(patch.link)
        if (!link) return false
        node.link = link
      }
    }
    if (patch.tagIds !== undefined) {
      const next = sanitizeTagIds(patch.tagIds, knownTagIds.value)
      node.tagIds = projectTagSingle(node.projectId) ? next.slice(0, 1) : next
    }
    if (patch.dueStartDate !== undefined) {
      node.dueStartDate = isValidDueDate(patch.dueStartDate)
        ? patch.dueStartDate
        : null
    }
    if (patch.dueDate !== undefined) {
      node.dueDate = isValidDueDate(patch.dueDate) ? patch.dueDate : null
    }
    if (patch.isMilestone !== undefined) {
      node.isMilestone = patch.isMilestone === true
    }
    if (patch.markCalendar !== undefined) {
      node.markCalendar = patch.markCalendar === true
    }
  }
  // An untagged Task picks its title-derived tag up on a title edit; a Task that
  // already carries a tag, or whose tags are being written in the same patch, is
  // never rewritten here.
  if (
    isTodoTask(node) &&
    patch.title !== undefined &&
    patch.tagIds === undefined &&
    node.tagIds.length === 0
  ) {
    const inferredTagId = inferredTagIdForTitle(node.projectId, node.title)
    if (inferredTagId) node.tagIds = [inferredTagId]
  }
  node.updatedAt = new Date().toISOString()
  scheduleSave()
  return true
}

/**
 * Replaces a task's tag list. Tag ids are validated against the workspace's
 * templates (not just the project's current one), so switching a project to
 * another template never strips tags the task already carries.
 */
export function setTaskTags(id: string, tagIds: readonly string[]): boolean {
  const node = nodeById.value.get(id)
  if (!node || !isTodoTask(node) || isProjectArchived(node.projectId)) return false
  if (node.status === 'done') return false
  const next = sanitizeTagIds(tagIds, knownTagIds.value)
  node.tagIds = projectTagSingle(node.projectId) ? next.slice(-1) : next
  node.updatedAt = new Date().toISOString()
  scheduleSave()
  return true
}

function resolveLoopParentId(projectId: string, parentId: string | null): string | null {
  if (!parentId) return null
  const parent = nodeById.value.get(parentId)
  return parent && isTodoGroup(parent) && parent.projectId === projectId ? parent.id : null
}

/**
 * Replaces a Task's prerequisite list. The same-project, no-cycle and
 * no-descendant rules are enforced in the pure dependency helper; completed
 * Tasks and archived Projects stay read-only.
 */
export function setTaskDependencies(id: string, dependencyIds: readonly string[]): boolean {
  const node = nodeById.value.get(id)
  if (!node || !isTodoTask(node) || isProjectArchived(node.projectId)) return false
  if (node.status === 'done') return false
  const next = sanitizeTodoDependencySelection(
    dependencyIds,
    node,
    node.projectId,
    nodeById.value
  )
  node.dependsOn = next
  node.updatedAt = new Date().toISOString()
  scheduleSave()
  return true
}

/** Persists a FLOW node position without treating a layout move as activity. */
export function setTaskFlowPosition(id: string, x: number, y: number): boolean {
  const node = nodeById.value.get(id)
  if (!node || !isTodoTask(node)) return false
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  node.flowX = Math.round(Math.min(1_000_000, Math.max(-1_000_000, x)))
  node.flowY = Math.round(Math.min(1_000_000, Math.max(-1_000_000, y)))
  scheduleSave()
  return true
}

/** FLOW-only lock. Layout state, so it does not touch `updatedAt`. */
export function setTaskFixed(id: string, fixed: boolean): boolean {
  const node = nodeById.value.get(id)
  if (!node || !isTodoTask(node)) return false
  node.fixed = fixed === true
  scheduleSave()
  return true
}

export function loopOpenTaskCount(loopId: string): number {
  return state.items.reduce(
    (count, node) =>
      isTodoTask(node) && node.loopTemplateId === loopId && node.status === 'open'
        ? count + 1
        : count,
    0
  )
}

/**
 * Evaluates every LOOP template once per local day. At most one Task is
 * generated per template: it is skipped while an open generated instance
 * exists, and a multi-day gap only backfills the latest occurrence.
 */
export function refreshTodoLoops(today = localDateISO()): number {
  if (!state.loaded) return 0
  let generated = 0
  let changed = false
  const now = new Date().toISOString()

  for (const loop of state.loops) {
    if (!loop.enabled) continue
    if (loop.lastCheckedOn === today) continue
    changed = true

    const project = projectById.value.get(loop.projectId)
    if (!project || project.archivedAt) {
      loop.lastCheckedOn = today
      loop.updatedAt = now
      continue
    }

    // Plan against the stored check date; only write today's stamp afterwards.
    const hasOpen = loopOpenTaskCount(loop.id) > 0
    const plan = planTodoLoopRefresh(loop, today, hasOpen)
    loop.lastCheckedOn = plan.lastCheckedOn
    loop.updatedAt = now
    if (!plan.occurrence) continue

    const created = createNode({
      type: 'task',
      projectId: loop.projectId,
      parentId: resolveLoopParentId(loop.projectId, loop.parentId),
      title: loop.title,
      notes: loop.notes,
      priority: loop.priority,
      tagIds: [...loop.tagIds],
      dueDate: plan.occurrence,
      loopTemplateId: loop.id
    })
    if (!created) continue
    loop.lastGeneratedOn = plan.lastGeneratedOn
    generated += 1
  }

  if (changed) scheduleSave()
  return generated
}

export function createLoop(input: NewTodoLoopInput): TodoLoop | null {
  if (!state.loaded) return null
  const project = projectById.value.get(input.projectId)
  if (!project || project.archivedAt) return null

  const loop = createTodoLoop(input)
  if (!loop) return null
  loop.parentId = resolveLoopParentId(loop.projectId, loop.parentId)
  loop.tagIds = sanitizeTagIds(loop.tagIds, knownTagIds.value)
  state.loops.push(loop)
  if (loop.enabled) refreshTodoLoops()
  scheduleSave()
  return loop
}

export function updateLoop(id: string, patch: TodoLoopPatch): boolean {
  const index = state.loops.findIndex((loop) => loop.id === id)
  if (index < 0) return false
  const previous = state.loops[index]
  const wasEnabled = previous.enabled
  const next = patchTodoLoop(previous, patch)
  if (!next) return false
  // Editing a paused template whose Project is archived stays allowed; the
  // generator itself skips archived targets.
  if (!projectById.value.has(next.projectId)) return false
  next.parentId = resolveLoopParentId(next.projectId, next.parentId)
  next.tagIds = sanitizeTagIds(next.tagIds, knownTagIds.value)

  if (!next.enabled) {
    state.loops[index] = next
    scheduleSave()
    return true
  }

  // Re-enabling forces one fresh evaluation. lastGeneratedOn is preserved, so
  // an occurrence that was already generated (or completed) is not repeated.
  if (!wasEnabled) next.lastCheckedOn = null
  state.loops[index] = next
  refreshTodoLoops()
  scheduleSave()
  return true
}

/** Removing a template never removes Tasks it already generated. */
export function deleteLoop(id: string): boolean {
  const index = state.loops.findIndex((loop) => loop.id === id)
  if (index < 0) return false
  state.loops.splice(index, 1)
  scheduleSave()
  return true
}

export function startTodoLoopClock(): void {
  if (loopClock) return
  loopClock = setInterval(() => {
    if (!state.loaded) return
    refreshTodoLoops()
  }, 60_000)
}

function notifyBlockedCompletion(node: TodoTask, blockers: readonly TodoTask[]): void {
  const names = blockers
    .slice(0, 3)
    .map((blocker) => `“${blocker.title}”`)
    .join(', ')
  const rest = blockers.length > 3 ? ` and ${blockers.length - 3} more` : ''
  const verb = blockers.length === 1 ? 'is' : 'are'
  notify({
    level: 'warning',
    title: 'TASK BLOCKED',
    message: `“${node.title}” cannot be completed until ${names}${rest} ${verb} done.`,
    source: 'tasks'
  })
}

export function toggleTask(id: string): boolean {
  const node = nodeById.value.get(id)
  if (!node || !isTodoTask(node) || isProjectArchived(node.projectId)) return false
  const nowDate = new Date()
  const now = nowDate.toISOString()
  const wasDone = node.status === 'done'
  const previousCompletedAt = node.completedAt
  const completedDependents = wasDone
    ? todoCompletedDependents(node.id, state.items)
    : []

  // A Task cannot be finished before every direct prerequisite is finished.
  // The rule lives in the store so row checkboxes, future surfaces and the LOOP
  // retirement path all share the same gate.
  if (!wasDone) {
    const blockers = todoIncompletePrerequisites(node, nodeById.value)
    if (blockers.length > 0) {
      notifyBlockedCompletion(node, blockers)
      return false
    }
  }

  // A completed recurring instance is retired: it is counted on the template
  // and removed from the live document instead of becoming a DONE Task. The
  // completion history is recorded first so health still sees the event.
  if (!wasDone && node.loopTemplateId) {
    const loop = state.loops.find((candidate) => candidate.id === node.loopTemplateId)
    if (loop) {
      loop.completedCount = Math.min(1_000_000_000, loop.completedCount + 1)
      loop.updatedAt = now
    }
    recordTodoCompletion(node.projectId, localDateISO(nowDate))
    touchProjectActivity(node.projectId, now)
    state.items = state.items.filter((item) => item.id !== node.id)
    dropTodoDependencyReferences(state.items, new Set([node.id]))
    scheduleSave()
    return true
  }

  node.status = node.status === 'open' ? 'done' : 'open'
  node.completedAt = node.status === 'done' ? now : null
  node.completedDate = node.status === 'done' ? localDateISO(nowDate) : null
  node.updatedAt = now
  if (wasDone) {
    recordTodoReopen(node.projectId, previousCompletedAt)
    for (const dependent of completedDependents) {
      const dependentCompletedAt = dependent.completedAt
      dependent.status = 'open'
      dependent.completedAt = null
      dependent.completedDate = null
      dependent.updatedAt = now
      recordTodoReopen(dependent.projectId, dependentCompletedAt)
    }
    if (completedDependents.length > 0) {
      notify({
        level: 'info',
        title: 'DEPENDENTS REOPENED',
        message: `${completedDependents.length} completed downstream task${completedDependents.length === 1 ? '' : 's'} reopened with their prerequisite.`,
        source: 'tasks'
      })
    }
  } else {
    recordTodoCompletion(node.projectId, localDateISO(nowDate))
  }
  touchProjectActivity(node.projectId, now)
  scheduleSave()
  return true
}

function cloneNode(node: TodoNode): TodoNode {
  return JSON.parse(JSON.stringify(node)) as TodoNode
}

function pushTrashEntry(entry: TodoTrashEntry): void {
  state.trash = [entry, ...state.trash].slice(0, TODO_TRASH_MAX_ENTRIES)
}

function setUndo(entryIds: string[], message: string): void {
  undoToken += 1
  undoState.value = { token: undoToken, entryIds: [...entryIds], message }
}

export function dismissUndo(): void {
  undoState.value = null
}

/**
 * Reinserts trash snapshots. A restored node keeps its parent when that group is
 * part of the same snapshot or still exists in the project; otherwise the node
 * becomes a root, so a deleted parent can never leave an unreachable subtree.
 * Live ids win: colliding snapshot nodes are skipped instead of overwriting.
 */
function restoreTrashEntries(ids: readonly string[]): number {
  if (!state.loaded || ids.length === 0) return 0
  const wanted = new Set(ids)
  const entries = state.trash.filter((entry) => wanted.has(entry.id))
  if (entries.length === 0) return 0

  const now = new Date().toISOString()
  const restoredEntryIds = new Set<string>()
  const touchedProjects = new Set<string>()
  let restored = 0

  for (const entry of entries) {
    if (!projectById.value.has(entry.projectId)) continue
    const snapshotIds = new Set(entry.nodes.map((node) => node.id))
    const copies = new Map<string, TodoNode>()
    for (const node of entry.nodes) {
      if (nodeById.value.has(node.id) || copies.has(node.id)) continue
      copies.set(node.id, cloneNode(node))
    }
    if (copies.size === 0) continue

    for (const node of copies.values()) {
      const parentId = node.parentId
      if (!parentId) continue
      const parent =
        snapshotIds.has(parentId) && copies.has(parentId)
          ? copies.get(parentId)
          : nodeById.value.get(parentId)
      if (!parent || !isTodoGroup(parent) || parent.projectId !== node.projectId) {
        node.parentId = null
      }
    }

    // A hand-edited snapshot must not introduce a parent cycle.
    for (const node of copies.values()) {
      const seen = new Set<string>([node.id])
      let parentId = node.parentId
      while (parentId) {
        if (seen.has(parentId)) {
          node.parentId = null
          break
        }
        seen.add(parentId)
        const parent = copies.get(parentId) ?? nodeById.value.get(parentId)
        parentId = parent?.parentId ?? null
      }
    }

    state.items.push(...Array.from(copies.values()))
    // Restored snapshots may reference Tasks that no longer exist or Tasks that
    // stayed in another project; the dependency graph is re-validated after the
    // merge so a restore can never break the same-project / acyclic rules.
    sanitizeTodoDependencies(state.items)
    restored += copies.size
    restoredEntryIds.add(entry.id)
    touchedProjects.add(entry.projectId)
  }

  if (restored === 0) return 0

  state.trash = state.trash.filter((entry) => !restoredEntryIds.has(entry.id))
  for (const projectId of touchedProjects) touchProjectActivity(projectId, now)
  if (
    undoState.value &&
    !undoState.value.entryIds.some((entryId) =>
      state.trash.some((entry) => entry.id === entryId)
    )
  ) {
    undoState.value = null
  }
  scheduleSave()
  return restored
}

export function undoLastDelete(): boolean {
  if (!state.loaded || !undoState.value) return false
  const entryIds = [...undoState.value.entryIds]
  undoState.value = null
  return restoreTrashEntries(entryIds) > 0
}

export function restoreTrashEntry(id: string): boolean {
  return restoreTrashEntries([id]) > 0
}

export function deleteTrashEntry(id: string): boolean {
  const index = state.trash.findIndex((entry) => entry.id === id)
  if (index < 0) return false
  state.trash.splice(index, 1)
  if (undoState.value?.entryIds.includes(id)) undoState.value = null
  scheduleSave()
  return true
}

export function emptyTrash(): number {
  const removed = state.trash.length
  if (removed === 0) return 0
  state.trash = []
  undoState.value = null
  scheduleSave()
  return removed
}

export function removeNode(id: string): boolean {
  const node = nodeById.value.get(id)
  if (!node || isProjectArchived(node.projectId)) return false

  const doomed = new Set<string>([id])
  let changed = true
  while (changed) {
    changed = false
    for (const candidate of state.items) {
      if (candidate.parentId && doomed.has(candidate.parentId) && !doomed.has(candidate.id)) {
        doomed.add(candidate.id)
        changed = true
      }
    }
  }

  const snapshot = state.items
    .filter((candidate) => doomed.has(candidate.id))
    .map(cloneNode)
  const entry: TodoTrashEntry = {
    id: createTodoId(),
    projectId: node.projectId,
    projectTitle: projectById.value.get(node.projectId)?.title ?? 'Unknown project',
    kind: 'node',
    title: node.title,
    rootId: node.id,
    deletedAt: new Date().toISOString(),
    nodes: snapshot
  }

  state.items = state.items.filter((candidate) => !doomed.has(candidate.id))
  dropTodoDependencyReferences(state.items, doomed)
  for (const removedId of doomed) collapsedIds.delete(removedId)
  pushTrashEntry(entry)
  touchProjectActivity(node.projectId)
  setUndo([entry.id], `MOVED TO TRASH · ${node.title}`)
  scheduleSave()
  return true
}

/**
 * Moves several selected nodes to the recycle bin as one undoable operation.
 * The UI only batches Tasks from one Project, but entries are grouped by Project
 * so a future caller cannot mix trash scopes.
 */
export function removeTasks(ids: readonly string[]): number {
  if (!state.loaded) return 0
  const requested = new Set(ids)
  const doomed = new Set<string>()

  for (const node of state.items) {
    if (requested.has(node.id) && !isProjectArchived(node.projectId)) doomed.add(node.id)
  }
  if (doomed.size === 0) return 0

  // Defensive subtree closure: Tasks have no children today, but a caller could
  // pass a TaskGroup once batch selection grows.
  let changed = true
  while (changed) {
    changed = false
    for (const candidate of state.items) {
      if (candidate.parentId && doomed.has(candidate.parentId) && !doomed.has(candidate.id)) {
        doomed.add(candidate.id)
        changed = true
      }
    }
  }

  const nodesByProject = new Map<string, TodoNode[]>()
  for (const node of state.items) {
    if (!doomed.has(node.id)) continue
    const bucket = nodesByProject.get(node.projectId)
    if (bucket) bucket.push(node)
    else nodesByProject.set(node.projectId, [node])
  }

  const deletedAt = new Date().toISOString()
  const entries: TodoTrashEntry[] = []
  for (const [projectId, nodes] of nodesByProject) {
    const single = nodes.length === 1
    entries.push({
      id: createTodoId(),
      projectId,
      projectTitle: projectById.value.get(projectId)?.title ?? 'Unknown project',
      kind: single ? 'node' : 'clear-completed',
      title: single ? nodes[0].title : `${nodes.length} tasks`,
      rootId: single ? nodes[0].id : null,
      deletedAt,
      nodes: nodes.map(cloneNode)
    })
  }

  state.items = state.items.filter((candidate) => !doomed.has(candidate.id))
  dropTodoDependencyReferences(state.items, doomed)
  for (const removedId of doomed) collapsedIds.delete(removedId)
  for (const entry of entries) pushTrashEntry(entry)

  const touchedProjects = new Set(entries.map((entry) => entry.projectId))
  for (const projectId of touchedProjects) touchProjectActivity(projectId)
  setUndo(
    entries.map((entry) => entry.id),
    `MOVED TO TRASH · ${doomed.size} ${doomed.size === 1 ? 'TASK' : 'TASKS'}`
  )
  scheduleSave()
  return doomed.size
}

export function clearCompletedTasks(): number {
  const project = activeProject.value
  if (!project || project.archivedAt) return 0

  const isDoomed = (node: TodoNode): boolean =>
    node.projectId === project.id && isTodoTask(node) && node.status === 'done'
  const doomedNodes = state.items.filter(isDoomed)
  const removed = doomedNodes.length
  if (removed === 0) return 0

  const entry: TodoTrashEntry = {
    id: createTodoId(),
    projectId: project.id,
    projectTitle: project.title,
    kind: 'clear-completed',
    title: `${removed} completed ${removed === 1 ? 'task' : 'tasks'}`,
    rootId: null,
    deletedAt: new Date().toISOString(),
    nodes: doomedNodes.map(cloneNode)
  }

  const doomedIds = new Set(doomedNodes.map((node) => node.id))
  state.items = state.items.filter((node) => !doomedIds.has(node.id))
  dropTodoDependencyReferences(state.items, doomedIds)
  for (const removedId of doomedIds) collapsedIds.delete(removedId)
  pushTrashEntry(entry)
  touchProjectActivity(project.id)
  setUndo(
    [entry.id],
    `${removed} COMPLETED ${removed === 1 ? 'TASK' : 'TASKS'} MOVED TO TRASH`
  )
  scheduleSave()
  return removed
}

export function canMoveNode(nodeId: string, parentId: string | null): boolean {
  const node = nodeById.value.get(nodeId)
  if (!node || isProjectArchived(node.projectId)) return false
  if (parentId === null) return true
  if (parentId === nodeId) return false

  const parent = nodeById.value.get(parentId)
  if (!parent || !isTodoGroup(parent) || parent.projectId !== node.projectId) return false

  let cursor: string | null = parentId
  while (cursor) {
    if (cursor === nodeId) return false
    cursor = nodeById.value.get(cursor)?.parentId ?? null
  }
  return true
}

export function moveNode(
  nodeId: string,
  parentId: string | null,
  beforeId: string | null = null
): boolean {
  const node = nodeById.value.get(nodeId)
  if (!node || !canMoveNode(nodeId, parentId)) return false
  if (beforeId === nodeId) return true

  const before = beforeId ? nodeById.value.get(beforeId) : null
  const targetBeforeId =
    before && before.parentId === parentId && before.projectId === node.projectId
      ? beforeId
      : null

  state.items = state.items.filter((candidate) => candidate.id !== nodeId)
  node.parentId = parentId
  node.updatedAt = new Date().toISOString()

  if (targetBeforeId) {
    const index = state.items.findIndex((candidate) => candidate.id === targetBeforeId)
    if (index >= 0) state.items.splice(index, 0, node)
    else state.items.push(node)
  } else {
    state.items.push(node)
  }

  if (parentId !== null) collapsedIds.delete(parentId)
  // Moving a node can make an existing dependency point at one of its new
  // descendants; drop those edges instead of letting the tree and the
  // dependency graph disagree.
  sanitizeTodoDependencies(state.items)
  scheduleSave()
  return true
}

export function moveNodeToProject(nodeId: string, projectId: string): boolean {
  const node = nodeById.value.get(nodeId)
  const source = node ? projectById.value.get(node.projectId) : undefined
  const target = projectById.value.get(projectId)
  if (!node || !source || !target) return false
  if (node.projectId === projectId) return false
  if (source.archivedAt || target.archivedAt) return false

  const subtree = new Set<string>([node.id])
  const collect = (id: string): void => {
    for (const child of childrenByParent.value.get(id) ?? []) {
      if (subtree.has(child.id)) continue
      subtree.add(child.id)
      collect(child.id)
    }
  }
  collect(node.id)

  const now = new Date().toISOString()
  for (const item of state.items) {
    if (!subtree.has(item.id)) continue
    item.projectId = projectId
    item.updatedAt = now
  }
  node.parentId = null
  state.items = state.items.filter((item) => item.id !== node.id)
  state.items.push(node)
  // Dependencies are project-scoped. A move drops edges that now cross the
  // project boundary, including edges from the old project into the subtree.
  sanitizeTodoDependencies(state.items)
  source.updatedAt = now
  target.updatedAt = now
  scheduleSave()
  return true
}

export function toggleGroupCollapsed(id: string): boolean {
  const node = nodeById.value.get(id)
  if (!node || !isTodoGroup(node)) return false
  if (collapsedIds.has(id)) collapsedIds.delete(id)
  else collapsedIds.add(id)
  return true
}

export function isGroupCollapsed(id: string): boolean {
  return collapsedIds.has(id)
}

export function isNodeCollapsed(id: string): boolean {
  return collapsedIds.has(id)
}

/** Expands every group; used when the filter changes so matches stay visible. */
export function expandAllGroups(): void {
  if (collapsedIds.size === 0) return
  collapsedIds.clear()
}

function taskNodes(): TodoTask[] {
  return state.items.filter(isTodoTask)
}

export function useTodoStore(): {
  state: TodoState
  stats: typeof stats
  activeProjectStats: typeof activeProjectStats
  projectStats: typeof projectStats
  rootNodes: typeof rootNodes
  childrenByParent: typeof childrenByParent
  nodeById: typeof nodeById
  groupStats: typeof groupStats
  projects: typeof projects
  tagTemplates: typeof tagTemplates
  tagTemplateById: typeof tagTemplateById
  activeProjectTagTemplate: typeof activeProjectTagTemplate
  activeProjects: typeof activeProjects
  archivedProjects: typeof archivedProjects
  activeProject: typeof activeProject
  activeProjectArchived: typeof activeProjectArchived
  projectById: typeof projectById
  collections: typeof collections
  collectionById: typeof collectionById
  trashCount: typeof trashCount
  lastUndo: typeof lastUndo
  taskNodes: typeof taskNodes
  createNode: typeof createNode
  updateNode: typeof updateNode
  createLoop: typeof createLoop
  updateLoop: typeof updateLoop
  deleteLoop: typeof deleteLoop
  refreshTodoLoops: typeof refreshTodoLoops
  loopOpenTaskCount: typeof loopOpenTaskCount
  toggleTask: typeof toggleTask
  removeNode: typeof removeNode
  removeTasks: typeof removeTasks
  clearCompletedTasks: typeof clearCompletedTasks
  undoLastDelete: typeof undoLastDelete
  dismissUndo: typeof dismissUndo
  restoreTrashEntry: typeof restoreTrashEntry
  deleteTrashEntry: typeof deleteTrashEntry
  emptyTrash: typeof emptyTrash
  canMoveNode: typeof canMoveNode
  moveNode: typeof moveNode
  moveNodeToProject: typeof moveNodeToProject
  toggleGroupCollapsed: typeof toggleGroupCollapsed
  isGroupCollapsed: typeof isGroupCollapsed
  isNodeCollapsed: typeof isNodeCollapsed
  expandAllGroups: typeof expandAllGroups
  createProject: typeof createProject
  updateProject: typeof updateProject
  moveProject: typeof moveProject
  archiveProject: typeof archiveProject
  restoreProject: typeof restoreProject
  removeProject: typeof removeProject
  createCollection: typeof createCollection
  renameCollection: typeof renameCollection
  deleteCollection: typeof deleteCollection
  collectionUsage: typeof collectionUsage
  createTagTemplate: typeof createTagTemplate
  saveTagTemplate: typeof saveTagTemplate
  duplicateTagTemplate: typeof duplicateTagTemplate
  deleteTagTemplate: typeof deleteTagTemplate
  tagTemplateUsage: typeof tagTemplateUsage
  tagUsage: typeof tagUsage
  setTaskTags: typeof setTaskTags
  setTaskDependencies: typeof setTaskDependencies
  setTaskFlowPosition: typeof setTaskFlowPosition
  setTaskFixed: typeof setTaskFixed
  setActiveProject: typeof setActiveProject
  setArchivedView: typeof setArchivedView
  updateFilter: typeof updateFilter
  resetFilter: typeof resetFilter
} {
  return {
    state,
    stats,
    activeProjectStats,
    projectStats,
    rootNodes,
    childrenByParent,
    nodeById,
    groupStats,
    projects,
    tagTemplates,
    tagTemplateById,
    activeProjectTagTemplate,
    activeProjects,
    archivedProjects,
    activeProject,
    activeProjectArchived,
    projectById,
    collections,
    collectionById,
    createCollection,
    renameCollection,
    deleteCollection,
    collectionUsage,
    trashCount,
    lastUndo,
    taskNodes,
    createNode,
    updateNode,
    createLoop,
    updateLoop,
    deleteLoop,
    refreshTodoLoops,
    loopOpenTaskCount,
    toggleTask,
    removeNode,
    removeTasks,
    clearCompletedTasks,
    undoLastDelete,
    dismissUndo,
    restoreTrashEntry,
    deleteTrashEntry,
    emptyTrash,
    canMoveNode,
    moveNode,
    moveNodeToProject,
    toggleGroupCollapsed,
    isGroupCollapsed,
    isNodeCollapsed,
    expandAllGroups,
    createProject,
    updateProject,
    moveProject,
    archiveProject,
    restoreProject,
    removeProject,
    createTagTemplate,
    saveTagTemplate,
    duplicateTagTemplate,
    deleteTagTemplate,
    tagTemplateUsage,
    tagUsage,
    setTaskTags,
    setTaskDependencies,
    setTaskFlowPosition,
    setTaskFixed,
    setActiveProject,
    setArchivedView,
    updateFilter,
    resetFilter
  }
}
