import { computed, reactive } from 'vue'
import {
  createTodoId,
  defaultTodoFilterState,
  isTodoDueToday,
  isTodoGroup,
  isTodoOverdue,
  isTodoPriority,
  isTodoTask,
  isValidDueDate,
  localDateISO,
  localDateOffset,
  sanitizeTagIds,
  sanitizeTodoFilter,
  sanitizeTodoTagTemplate,
  type NewProjectInput,
  type NewTodoInput,
  type TodoFilterState,
  type TodoNode,
  type TodoPatch,
  type TodoProject,
  type TodoProjectPatch,
  type TodoTagTemplate,
  type TodoTask
} from './model'
import {
  BUILTIN_TAG_TEMPLATE_ID,
  allTagTemplates as combineTagTemplates,
  createTagItemId,
  createTagTemplateId
} from './tag-templates'
import { loadTodos, saveTodos } from './repository'

export interface TodoState {
  projects: TodoProject[]
  items: TodoNode[]
  filter: TodoFilterState
  tagTemplates: TodoTagTemplate[]
  lastTagTemplateId: string
  activeProjectId: string | null
  showArchivedProjects: boolean
  loaded: boolean
  loading: boolean
  saving: boolean
  error: string | null
  lastSavedAt: string | null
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
  items: [],
  filter: defaultTodoFilterState(),
  tagTemplates: [],
  lastTagTemplateId: BUILTIN_TAG_TEMPLATE_ID,
  activeProjectId: null,
  showArchivedProjects: false,
  loaded: false,
  loading: false,
  saving: false,
  error: null,
  lastSavedAt: null
})

const collapsedIds = reactive(new Set<string>())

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
}

const projectById = computed(() => new Map(state.projects.map((project) => [project.id, project])))

const activeProjects = computed(() => state.projects.filter((project) => !project.archivedAt))

const archivedProjects = computed(() =>
  state.projects.filter((project) => Boolean(project.archivedAt))
)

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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown document error'
}

function scheduleSave(): void {
  if (!state.loaded) return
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
      state.items,
      state.filter,
      state.tagTemplates,
      state.lastTagTemplateId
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
    try {
      const document = await loadTodos()
      state.projects = document.projects
      state.items = document.items
      state.filter = document.filter
      state.tagTemplates = document.tagTemplates
      state.lastTagTemplateId = document.lastTagTemplateId
      const hasActiveProject = document.projects.some((project) => !project.archivedAt)
      const hasArchivedProject = document.projects.some((project) => Boolean(project.archivedAt))
      state.activeProjectId = hasActiveProject
        ? initialProjectId(document.projects)
        : (document.projects[0]?.id ?? null)
      // A workspace with only archived projects opens straight into that view.
      state.showArchivedProjects = !hasActiveProject && hasArchivedProject
      state.error = null
    } catch (error) {
      state.projects = []
      state.items = []
      state.filter = defaultTodoFilterState()
      state.tagTemplates = []
      state.lastTagTemplateId = BUILTIN_TAG_TEMPLATE_ID
      state.activeProjectId = null
      state.showArchivedProjects = false
      state.error = errorMessage(error)
    } finally {
      state.loading = false
      state.loaded = true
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
}

export async function reloadTodoStore(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  while (saving) {
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  hydrated = false
  hydration = null
  saveQueued = false
  collapsedIds.clear()
  state.projects = []
  state.items = []
  state.filter = defaultTodoFilterState()
  state.tagTemplates = []
  state.lastTagTemplateId = BUILTIN_TAG_TEMPLATE_ID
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
  state.filter = sanitizeTodoFilter({ ...state.filter, ...patch })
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
  const project: TodoProject = {
    id: createTodoId(),
    title: title.slice(0, 120),
    description: input.description?.trim().slice(0, 2000) ?? '',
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
  const project = activeProject.value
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
    node = {
      ...base,
      type: 'task',
      status: 'open',
      priority: isTodoPriority(input.priority) ? input.priority : 'normal',
      tagIds: project.tagSingle ? tagIds.slice(0, 1) : tagIds,
      dueStartDate: isValidDueDate(input.dueStartDate) ? input.dueStartDate : null,
      dueDate: isValidDueDate(input.dueDate) ? input.dueDate : null,
      createdDate: localDateISO(nowDate),
      completedDate: null,
      completedAt: null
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

export function toggleTask(id: string): boolean {
  const node = nodeById.value.get(id)
  if (!node || !isTodoTask(node) || isProjectArchived(node.projectId)) return false
  const nowDate = new Date()
  const now = nowDate.toISOString()
  node.status = node.status === 'open' ? 'done' : 'open'
  node.completedAt = node.status === 'done' ? now : null
  node.completedDate = node.status === 'done' ? localDateISO(nowDate) : null
  node.updatedAt = now
  touchProjectActivity(node.projectId, now)
  scheduleSave()
  return true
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

  state.items = state.items.filter((candidate) => !doomed.has(candidate.id))
  for (const removedId of doomed) collapsedIds.delete(removedId)
  touchProjectActivity(node.projectId)
  scheduleSave()
  return true
}

export function clearCompletedTasks(): number {
  const project = activeProject.value
  if (!project || project.archivedAt) return 0

  const isDoomed = (node: TodoNode): boolean =>
    node.projectId === project.id && isTodoTask(node) && node.status === 'done'
  const removed = state.items.filter(isDoomed).length
  if (removed === 0) return 0

  const doomedIds = new Set(state.items.filter(isDoomed).map((node) => node.id))
  state.items = state.items.filter((node) => !doomedIds.has(node.id))
  for (const removedId of doomedIds) collapsedIds.delete(removedId)
  touchProjectActivity(project.id)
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
  taskNodes: typeof taskNodes
  createNode: typeof createNode
  updateNode: typeof updateNode
  toggleTask: typeof toggleTask
  removeNode: typeof removeNode
  clearCompletedTasks: typeof clearCompletedTasks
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
  createTagTemplate: typeof createTagTemplate
  saveTagTemplate: typeof saveTagTemplate
  duplicateTagTemplate: typeof duplicateTagTemplate
  deleteTagTemplate: typeof deleteTagTemplate
  tagTemplateUsage: typeof tagTemplateUsage
  tagUsage: typeof tagUsage
  setTaskTags: typeof setTaskTags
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
    taskNodes,
    createNode,
    updateNode,
    toggleTask,
    removeNode,
    clearCompletedTasks,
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
    setActiveProject,
    setArchivedView,
    updateFilter,
    resetFilter
  }
}
