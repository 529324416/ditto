import {
  DITTO_CLI_COMMANDS,
  DITTO_CLI_PRIORITY_FILTERS,
  DITTO_CLI_PROJECT_STATE_FILTERS,
  DITTO_CLI_TAG_MATCH_MODES,
  DITTO_CLI_TASK_STATUS_FILTERS,
  DITTO_CLI_VERSION_STATE_FILTERS,
  type DittoCliGroupListParams,
  type DittoCliGroupCreateParams,
  type DittoCliGroupTasksParams,
  type DittoCliNoteDiffParams,
  type DittoCliNoteAppendParams,
  type DittoCliNoteCanvasAddParams,
  type DittoCliNoteCanvasNodeTextParams,
  type DittoCliNoteInsertParams,
  type DittoCliNotePathParams,
  type DittoCliNoteReplaceParams,
  type DittoCliNoteSectionParams,
  type DittoCliNoteTimelineMilestoneParams,
  type DittoCliNoteTimelineMilestoneUpdateParams,
  type DittoCliNoteTimelineRegionParams,
  type DittoCliNoteTimelineRegionUpdateParams,
  type DittoCliNoteTimelineRemoveParams,
  type DittoCliNoteTimelineTimepinParams,
  type DittoCliNoteTimelineTimepinUpdateParams,
  type DittoCliPriorityFilter,
  type DittoCliProjectCreateParams,
  type DittoCliProjectListParams,
  type DittoCliProjectStateFilter,
  type DittoCliStatusResult,
  type DittoCliTagMatch,
  type DittoCliTaskBatchCreateParams,
  type DittoCliTaskCreateInput,
  type DittoCliTaskCreateParams,
  type DittoCliTaskFilters,
  type DittoCliTaskStatusFilter,
  type DittoCliVersionCreateParams,
  type DittoCliVersionListParams,
  type DittoCliVersionUpdateParams,
  type DittoCliVersionStateFilter,
  type DittoCliVersionTasksParams
} from '../../../shared/cli'
import { sanitizeExternalUrl } from '../../../shared/links'
import { DittoCliError } from './errors'
import type { NotesCliService } from './notes-service'
import type { CliTasksBroker } from './tasks-broker'

export interface DittoCliServiceOptions {
  getAppVersion: () => string
  getWorkspace: () => { id: string; name: string } | null
  tasks: CliTasksBroker
  notes: NotesCliService
}

const TASK_FILTER_KEYS = [
  'status',
  'inProgress',
  'priority',
  'tagIds',
  'tagMatch',
  'query',
  'dueFrom',
  'dueTo',
  'milestone',
  'markCalendar',
  'aiPending'
] as const

const TASK_CREATE_KEYS = [
  'title',
  'notes',
  'groupId',
  'versionId',
  'priority',
  'tagIds',
  'dependsOn',
  'dueStartDate',
  'dueDate',
  'link',
  'isMilestone',
  'markCalendar'
] as const

function recordParams(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new DittoCliError('INVALID_PARAMS', 'Command params must be a JSON object.')
  }
  return { ...(value as Record<string, unknown>) }
}

function assertKnownKeys(
  raw: Record<string, unknown>,
  allowed: readonly string[],
  command: string
): void {
  for (const key of Object.keys(raw)) {
    if (!allowed.includes(key)) {
      throw new DittoCliError('INVALID_PARAMS', `Unknown ${command} parameter: ${key}`)
    }
  }
}

function requiredString(raw: Record<string, unknown>, key: string): string {
  const value = raw[key]
  if (typeof value !== 'string' || !value.trim()) {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be a non-empty string.`)
  }
  return value.trim()
}

function requiredText(raw: Record<string, unknown>, key: string): string {
  const value = raw[key]
  if (typeof value !== 'string') {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be a string.`)
  }
  return value
}

function optionalString(raw: Record<string, unknown>, key: string): string | undefined {
  const value = raw[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string') {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be a string.`)
  }
  return value
}

function optionalNullableString(
  raw: Record<string, unknown>,
  key: string
): string | null | undefined {
  const value = raw[key]
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'string' || !value.trim()) {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be a string or null.`)
  }
  return value.trim()
}

function requiredNullableString(raw: Record<string, unknown>, key: string): string | null {
  if (!Object.prototype.hasOwnProperty.call(raw, key)) {
    throw new DittoCliError(
      'INVALID_PARAMS',
      `${key} is required; use null for the Project root.`
    )
  }
  const value = raw[key]
  if (value === null) return null
  if (typeof value !== 'string' || !value.trim()) {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be a string or null.`)
  }
  return value.trim()
}

function optionalBoolean(raw: Record<string, unknown>, key: string): boolean | undefined {
  const value = raw[key]
  if (value === undefined) return undefined
  if (typeof value !== 'boolean') {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be a boolean.`)
  }
  return value
}

function optionalFiniteNumber(
  raw: Record<string, unknown>,
  key: string
): number | undefined {
  const value = raw[key]
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be a finite number.`)
  }
  return value
}

function optionalEnum<T extends string>(
  raw: Record<string, unknown>,
  key: string,
  values: readonly T[],
  message: string
): T | undefined {
  const value = raw[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !(values as readonly string[]).includes(value)) {
    throw new DittoCliError('INVALID_PARAMS', message)
  }
  return value as T
}

function isValidDateString(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  )
}

function optionalDate(raw: Record<string, unknown>, key: string): string | undefined {
  const value = raw[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !isValidDateString(value)) {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be a YYYY-MM-DD date.`)
  }
  return value
}

function optionalNullableDate(
  raw: Record<string, unknown>,
  key: string
): string | null | undefined {
  if (raw[key] === null) return null
  return optionalDate(raw, key)
}

function optionalLink(raw: Record<string, unknown>, key: string): string | null | undefined {
  const value = raw[key]
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  if (typeof value !== 'string') {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be an http(s) URL or null.`)
  }
  const normalized = sanitizeExternalUrl(value)
  if (!normalized) {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be an absolute http(s) URL.`)
  }
  return normalized
}

function optionalStringArray(
  raw: Record<string, unknown>,
  key: string
): string[] | undefined {
  const value = raw[key]
  if (value === undefined) return undefined
  if (!Array.isArray(value)) {
    throw new DittoCliError('INVALID_PARAMS', `${key} must be an array of strings.`)
  }
  const result: string[] = []
  for (const entry of value) {
    if (typeof entry !== 'string' || !entry.trim()) {
      throw new DittoCliError('INVALID_PARAMS', `${key} must contain non-empty strings.`)
    }
    result.push(entry.trim())
  }
  return result
}

function taskFilterParams(raw: Record<string, unknown>): DittoCliTaskFilters {
  const result: DittoCliTaskFilters = {}
  const status = optionalEnum<DittoCliTaskStatusFilter>(
    raw,
    'status',
    DITTO_CLI_TASK_STATUS_FILTERS,
    'status must be one of open, done, all.'
  )
  if (status !== undefined) result.status = status
  const inProgress = optionalBoolean(raw, 'inProgress')
  if (inProgress !== undefined) result.inProgress = inProgress
  const priority = optionalEnum<DittoCliPriorityFilter>(
    raw,
    'priority',
    DITTO_CLI_PRIORITY_FILTERS,
    'priority must be one of low, normal, high, all.'
  )
  if (priority !== undefined) result.priority = priority
  const tagIds = optionalStringArray(raw, 'tagIds')
  if (tagIds !== undefined && tagIds.length > 0) result.tagIds = tagIds
  const tagMatch = optionalEnum<DittoCliTagMatch>(
    raw,
    'tagMatch',
    DITTO_CLI_TAG_MATCH_MODES,
    'tagMatch must be any or all.'
  )
  if (tagMatch !== undefined) result.tagMatch = tagMatch
  const query = optionalString(raw, 'query')
  if (query !== undefined) result.query = query
  const dueFrom = optionalDate(raw, 'dueFrom')
  if (dueFrom !== undefined) result.dueFrom = dueFrom
  const dueTo = optionalDate(raw, 'dueTo')
  if (dueTo !== undefined) result.dueTo = dueTo
  if (dueFrom && dueTo && dueFrom > dueTo) {
    throw new DittoCliError('INVALID_PARAMS', 'dueFrom must not be after dueTo.')
  }
  const milestone = optionalBoolean(raw, 'milestone')
  if (milestone !== undefined) result.milestone = milestone
  const markCalendar = optionalBoolean(raw, 'markCalendar')
  if (markCalendar !== undefined) result.markCalendar = markCalendar
  const aiPending = optionalBoolean(raw, 'aiPending')
  if (aiPending !== undefined) result.aiPending = aiPending
  return result
}

function projectListParams(raw: Record<string, unknown>): DittoCliProjectListParams {
  assertKnownKeys(raw, ['state', 'query'], 'project.list')
  const state = optionalEnum<DittoCliProjectStateFilter>(
    raw,
    'state',
    DITTO_CLI_PROJECT_STATE_FILTERS,
    'project.list state must be one of active, idle, archived, all.'
  )
  const query = optionalString(raw, 'query')
  return {
    ...(state ? { state } : {}),
    ...(query !== undefined ? { query } : {})
  }
}

function groupListParams(raw: Record<string, unknown>): DittoCliGroupListParams {
  assertKnownKeys(raw, ['projectId', 'query', 'parentId', 'complete'], 'group.list')
  const projectId = requiredString(raw, 'projectId')
  const query = optionalString(raw, 'query')
  const parentId = optionalNullableString(raw, 'parentId')
  const complete = optionalBoolean(raw, 'complete')
  return {
    projectId,
    ...(query !== undefined ? { query } : {}),
    ...(parentId !== undefined ? { parentId } : {}),
    ...(complete !== undefined ? { complete } : {})
  }
}

function versionListParams(raw: Record<string, unknown>): DittoCliVersionListParams {
  assertKnownKeys(raw, ['projectId', 'query', 'state', 'dueFrom', 'dueTo'], 'version.list')
  const projectId = requiredString(raw, 'projectId')
  const query = optionalString(raw, 'query')
  const state = optionalEnum<DittoCliVersionStateFilter>(
    raw,
    'state',
    DITTO_CLI_VERSION_STATE_FILTERS,
    'version.list state must be one of empty, in_progress, complete, all.'
  )
  const dueFrom = optionalDate(raw, 'dueFrom')
  const dueTo = optionalDate(raw, 'dueTo')
  if (dueFrom && dueTo && dueFrom > dueTo) {
    throw new DittoCliError('INVALID_PARAMS', 'dueFrom must not be after dueTo.')
  }
  return {
    projectId,
    ...(query !== undefined ? { query } : {}),
    ...(state !== undefined ? { state } : {}),
    ...(dueFrom !== undefined ? { dueFrom } : {}),
    ...(dueTo !== undefined ? { dueTo } : {})
  }
}

function groupTasksParams(raw: Record<string, unknown>): DittoCliGroupTasksParams {
  assertKnownKeys(
    raw,
    ['projectId', 'groupId', 'versionId', ...TASK_FILTER_KEYS],
    'group.tasks'
  )
  const projectId = requiredString(raw, 'projectId')
  const groupId = requiredNullableString(raw, 'groupId')
  const versionId = optionalString(raw, 'versionId')
  return {
    projectId,
    groupId,
    ...(versionId !== undefined ? { versionId } : {}),
    ...taskFilterParams(raw)
  }
}

function versionTasksParams(raw: Record<string, unknown>): DittoCliVersionTasksParams {
  assertKnownKeys(
    raw,
    ['projectId', 'versionId', 'groupId', ...TASK_FILTER_KEYS],
    'version.tasks'
  )
  const projectId = requiredString(raw, 'projectId')
  const versionId = requiredString(raw, 'versionId')
  const groupId = optionalNullableString(raw, 'groupId')
  return {
    projectId,
    versionId,
    ...(groupId !== undefined ? { groupId } : {}),
    ...taskFilterParams(raw)
  }
}

function projectCreateParams(raw: Record<string, unknown>): DittoCliProjectCreateParams {
  assertKnownKeys(raw, ['title', 'description'], 'project.create')
  const title = requiredString(raw, 'title')
  const description = optionalString(raw, 'description')
  return {
    title,
    ...(description !== undefined ? { description } : {})
  }
}

function groupCreateParams(raw: Record<string, unknown>): DittoCliGroupCreateParams {
  assertKnownKeys(raw, ['projectId', 'title', 'parentId', 'notes'], 'group.create')
  const projectId = requiredString(raw, 'projectId')
  const title = requiredString(raw, 'title')
  const parentId = optionalNullableString(raw, 'parentId')
  const notes = optionalString(raw, 'notes')
  return {
    projectId,
    title,
    ...(parentId !== undefined ? { parentId } : {}),
    ...(notes !== undefined ? { notes } : {})
  }
}

function versionCreateParams(raw: Record<string, unknown>): DittoCliVersionCreateParams {
  assertKnownKeys(raw, ['projectId', 'title', 'description', 'dueDate'], 'version.create')
  const projectId = requiredString(raw, 'projectId')
  const title = requiredString(raw, 'title')
  const description = optionalString(raw, 'description')
  const dueDate = optionalNullableDate(raw, 'dueDate')
  return {
    projectId,
    title,
    ...(description !== undefined ? { description } : {}),
    ...(dueDate !== undefined ? { dueDate } : {})
  }
}

function taskCreateInputParams(
  raw: Record<string, unknown>,
  label: string
): DittoCliTaskCreateInput {
  assertKnownKeys(raw, TASK_CREATE_KEYS, label)
  const title = requiredString(raw, 'title')
  const notes = optionalString(raw, 'notes')
  const groupId = optionalNullableString(raw, 'groupId')
  const versionId = optionalNullableString(raw, 'versionId')
  const priority = optionalEnum(
    raw,
    'priority',
    ['low', 'normal', 'high'] as const,
    'priority must be one of low, normal, high.'
  )
  const tagIds = optionalStringArray(raw, 'tagIds')
  const dependsOn = optionalStringArray(raw, 'dependsOn')
  const dueStartDate = optionalNullableDate(raw, 'dueStartDate')
  const dueDate = optionalNullableDate(raw, 'dueDate')
  const link = optionalLink(raw, 'link')
  const isMilestone = optionalBoolean(raw, 'isMilestone')
  const markCalendar = optionalBoolean(raw, 'markCalendar')
  return {
    title,
    ...(notes !== undefined ? { notes } : {}),
    ...(groupId !== undefined ? { groupId } : {}),
    ...(versionId !== undefined ? { versionId } : {}),
    ...(priority !== undefined ? { priority } : {}),
    ...(tagIds !== undefined ? { tagIds } : {}),
    ...(dependsOn !== undefined ? { dependsOn } : {}),
    ...(dueStartDate !== undefined ? { dueStartDate } : {}),
    ...(dueDate !== undefined ? { dueDate } : {}),
    ...(link !== undefined ? { link } : {}),
    ...(isMilestone !== undefined ? { isMilestone } : {}),
    ...(markCalendar !== undefined ? { markCalendar } : {})
  }
}

function taskCreateParams(raw: Record<string, unknown>): DittoCliTaskCreateParams {
  assertKnownKeys(raw, ['projectId', ...TASK_CREATE_KEYS], 'task.create')
  const projectId = requiredString(raw, 'projectId')
  const inputRaw = { ...raw }
  delete inputRaw.projectId
  const input = taskCreateInputParams(inputRaw, 'task.create')
  return { projectId, ...input }
}

function taskBatchCreateParams(
  raw: Record<string, unknown>
): DittoCliTaskBatchCreateParams {
  assertKnownKeys(raw, ['projectId', 'tasks'], 'task.createBatch')
  const projectId = requiredString(raw, 'projectId')
  const tasks = raw.tasks
  if (!Array.isArray(tasks) || tasks.length === 0) {
    throw new DittoCliError('INVALID_PARAMS', 'tasks must be a non-empty array.')
  }
  const inputs: DittoCliTaskCreateInput[] = []
  for (let index = 0; index < tasks.length; index += 1) {
    const entry = tasks[index]
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new DittoCliError(
        'INVALID_PARAMS',
        `tasks[${index}] must be a JSON object.`
      )
    }
    inputs.push(taskCreateInputParams(entry as Record<string, unknown>, `tasks[${index}]`))
  }
  return { projectId, tasks: inputs }
}

function versionUpdateParams(raw: Record<string, unknown>): DittoCliVersionUpdateParams {
  assertKnownKeys(raw, ['versionId', 'description'], 'version.update')
  return {
    versionId: requiredString(raw, 'versionId'),
    description: requiredText(raw, 'description')
  }
}

function noteReadParams(
  raw: Record<string, unknown>,
  command: string
): DittoCliNotePathParams {
  assertKnownKeys(raw, ['path'], command)
  return { path: requiredString(raw, 'path') }
}

function noteDiffParams(
  raw: Record<string, unknown>,
  command: string
): DittoCliNoteDiffParams {
  assertKnownKeys(raw, ['path', 'revisionId', 'context', 'contextLength'], command)
  const context = optionalBoolean(raw, 'context')
  const contextLength = raw.contextLength
  if (contextLength !== undefined) {
    if (typeof contextLength !== 'number' || !Number.isFinite(contextLength)) {
      throw new DittoCliError('INVALID_PARAMS', 'contextLength must be a number.')
    }
  }
  return {
    path: requiredString(raw, 'path'),
    revisionId: requiredString(raw, 'revisionId'),
    ...(context !== undefined ? { context } : {}),
    ...(typeof contextLength === 'number' ? { contextLength } : {})
  }
}

function noteTimelineMilestoneParams(
  raw: Record<string, unknown>
): DittoCliNoteTimelineMilestoneParams {
  assertKnownKeys(
    raw,
    ['path', 'date', 'title', 'description', 'importance'],
    'note.timeline.addMilestone'
  )
  const description = optionalString(raw, 'description')
  const importance = optionalEnum(
    raw,
    'importance',
    ['important', 'secondary'] as const,
    'importance must be "important" or "secondary".'
  )
  return {
    path: requiredString(raw, 'path'),
    date: requiredString(raw, 'date'),
    title: requiredString(raw, 'title'),
    ...(description !== undefined ? { description } : {}),
    ...(importance !== undefined ? { importance } : {})
  }
}

function noteTimelineRegionParams(
  raw: Record<string, unknown>
): DittoCliNoteTimelineRegionParams {
  assertKnownKeys(
    raw,
    ['path', 'start', 'end', 'title', 'description'],
    'note.timeline.addRegion'
  )
  const description = optionalString(raw, 'description')
  return {
    path: requiredString(raw, 'path'),
    start: requiredString(raw, 'start'),
    end: requiredString(raw, 'end'),
    title: requiredString(raw, 'title'),
    ...(description !== undefined ? { description } : {})
  }
}

function noteTimelineTimepinParams(
  raw: Record<string, unknown>
): DittoCliNoteTimelineTimepinParams {
  assertKnownKeys(raw, ['path', 'date', 'title'], 'note.timeline.addTimepin')
  return {
    path: requiredString(raw, 'path'),
    date: requiredString(raw, 'date'),
    title: requiredString(raw, 'title')
  }
}

function noteTimelineMilestoneUpdateParams(
  raw: Record<string, unknown>
): DittoCliNoteTimelineMilestoneUpdateParams {
  assertKnownKeys(
    raw,
    ['path', 'id', 'date', 'title', 'description', 'importance'],
    'note.timeline.updateMilestone'
  )
  const date = optionalDate(raw, 'date')
  const title = optionalString(raw, 'title')
  const description = optionalString(raw, 'description')
  const importance = optionalEnum(
    raw,
    'importance',
    ['important', 'secondary', 'none'] as const,
    'importance must be "important", "secondary" or "none".'
  )
  return {
    path: requiredString(raw, 'path'),
    id: requiredString(raw, 'id'),
    ...(date !== undefined ? { date } : {}),
    ...(title !== undefined ? { title } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(importance !== undefined ? { importance } : {})
  }
}

function noteTimelineRegionUpdateParams(
  raw: Record<string, unknown>
): DittoCliNoteTimelineRegionUpdateParams {
  assertKnownKeys(
    raw,
    ['path', 'id', 'start', 'end', 'title', 'description'],
    'note.timeline.updateRegion'
  )
  const start = optionalDate(raw, 'start')
  const end = optionalDate(raw, 'end')
  const title = optionalString(raw, 'title')
  const description = optionalString(raw, 'description')
  return {
    path: requiredString(raw, 'path'),
    id: requiredString(raw, 'id'),
    ...(start !== undefined ? { start } : {}),
    ...(end !== undefined ? { end } : {}),
    ...(title !== undefined ? { title } : {}),
    ...(description !== undefined ? { description } : {})
  }
}

function noteTimelineTimepinUpdateParams(
  raw: Record<string, unknown>
): DittoCliNoteTimelineTimepinUpdateParams {
  assertKnownKeys(
    raw,
    ['path', 'id', 'date', 'title'],
    'note.timeline.updateTimepin'
  )
  const date = optionalDate(raw, 'date')
  const title = optionalString(raw, 'title')
  return {
    path: requiredString(raw, 'path'),
    id: requiredString(raw, 'id'),
    ...(date !== undefined ? { date } : {}),
    ...(title !== undefined ? { title } : {})
  }
}

function noteTimelineRemoveParams(
  raw: Record<string, unknown>,
  command: string
): DittoCliNoteTimelineRemoveParams {
  assertKnownKeys(raw, ['path', 'id'], command)
  return {
    path: requiredString(raw, 'path'),
    id: requiredString(raw, 'id')
  }
}

function noteSectionParams(raw: Record<string, unknown>): DittoCliNoteSectionParams {
  assertKnownKeys(raw, ['path', 'heading', 'level'], 'note.md.section')
  const level = raw.level
  if (
    level !== undefined &&
    (typeof level !== 'number' ||
      !Number.isInteger(level) ||
      level < 1 ||
      level > 6)
  ) {
    throw new DittoCliError('INVALID_PARAMS', 'level must be an integer from 1 to 6.')
  }
  return {
    path: requiredString(raw, 'path'),
    heading: requiredString(raw, 'heading'),
    ...(typeof level === 'number' ? { level: level as 1 | 2 | 3 | 4 | 5 | 6 } : {})
  }
}

function noteReplaceParams(raw: Record<string, unknown>): DittoCliNoteReplaceParams {
  assertKnownKeys(raw, ['path', 'old', 'new', 'maxReplacements'], 'note.md.replace')
  const maxReplacements = raw.maxReplacements
  if (
    maxReplacements !== undefined &&
    (typeof maxReplacements !== 'number' ||
      !Number.isInteger(maxReplacements) ||
      maxReplacements < 0)
  ) {
    throw new DittoCliError(
      'INVALID_PARAMS',
      'maxReplacements must be a non-negative integer.'
    )
  }
  return {
    path: requiredString(raw, 'path'),
    old: requiredText(raw, 'old'),
    new: requiredText(raw, 'new'),
    ...(typeof maxReplacements === 'number' ? { maxReplacements } : {})
  }
}

function noteAppendParams(raw: Record<string, unknown>): DittoCliNoteAppendParams {
  assertKnownKeys(raw, ['path', 'text'], 'note.md.append')
  return {
    path: requiredString(raw, 'path'),
    text: requiredText(raw, 'text')
  }
}

function noteInsertParams(raw: Record<string, unknown>): DittoCliNoteInsertParams {
  assertKnownKeys(raw, ['path', 'heading', 'level', 'text'], 'note.md.insert')
  const level = raw.level
  if (
    level !== undefined &&
    (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 6)
  ) {
    throw new DittoCliError('INVALID_PARAMS', 'level must be an integer from 1 to 6.')
  }
  return {
    path: requiredString(raw, 'path'),
    heading: requiredString(raw, 'heading'),
    text: requiredText(raw, 'text'),
    ...(typeof level === 'number' ? { level: level as 1 | 2 | 3 | 4 | 5 | 6 } : {})
  }
}

function noteCanvasAddParams(
  raw: Record<string, unknown>
): DittoCliNoteCanvasAddParams {
  assertKnownKeys(
    raw,
    ['path', 'text', 'type', 'id', 'x', 'y', 'width', 'height', 'color'],
    'note.canvas.addNode'
  )
  const type = raw.type
  if (type !== undefined && type !== 'text' && type !== 'list') {
    throw new DittoCliError('INVALID_PARAMS', 'type must be text or list.')
  }
  const id = optionalString(raw, 'id')
  const color = optionalString(raw, 'color')
  const x = optionalFiniteNumber(raw, 'x')
  const y = optionalFiniteNumber(raw, 'y')
  const width = optionalFiniteNumber(raw, 'width')
  const height = optionalFiniteNumber(raw, 'height')
  return {
    path: requiredString(raw, 'path'),
    text: requiredText(raw, 'text'),
    ...(type === 'text' || type === 'list' ? { type } : {}),
    ...(id !== undefined ? { id } : {}),
    ...(x !== undefined ? { x } : {}),
    ...(y !== undefined ? { y } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(color !== undefined ? { color } : {})
  }
}

function noteCanvasNodeTextParams(
  raw: Record<string, unknown>,
  command: string
): DittoCliNoteCanvasNodeTextParams {
  assertKnownKeys(raw, ['path', 'nodeId', 'text'], command)
  return {
    path: requiredString(raw, 'path'),
    nodeId: requiredString(raw, 'nodeId'),
    text: requiredText(raw, 'text')
  }
}

function oneIdParams(
  raw: Record<string, unknown>,
  key: string,
  command: string
): Record<string, unknown> {
  assertKnownKeys(raw, [key], command)
  return { [key]: requiredString(raw, key) }
}

/**
 * Command dispatch for the `cli` LocalServer route.
 *
 * Tasks commands are forwarded to the renderer; status is served directly from
 * the open workspace metadata. Command validation lives here so bad requests
 * never reach the renderer.
 */
export class DittoCliService {
  constructor(private readonly options: DittoCliServiceOptions) {}

  async execute(command: string, params: unknown): Promise<unknown> {
    const normalized = recordParams(params)
    switch (command) {
      case 'status': {
        const workspace = this.options.getWorkspace()
        const result: DittoCliStatusResult = {
          app: 'ditto',
          appVersion: this.options.getAppVersion(),
          workspace,
          commands: [...DITTO_CLI_COMMANDS]
        }
        return result
      }
      case 'project.list':
        return await this.options.tasks.execute(command, {
          ...projectListParams(normalized)
        })
      case 'group.list':
        return await this.options.tasks.execute(command, {
          ...groupListParams(normalized)
        })
      case 'version.list':
        return await this.options.tasks.execute(command, {
          ...versionListParams(normalized)
        })
      case 'group.tasks':
        return await this.options.tasks.execute(command, {
          ...groupTasksParams(normalized)
        })
      case 'version.tasks':
        return await this.options.tasks.execute(command, {
          ...versionTasksParams(normalized)
        })
      case 'project.create':
        return await this.options.tasks.execute(command, {
          ...projectCreateParams(normalized)
        })
      case 'group.create':
        return await this.options.tasks.execute(command, {
          ...groupCreateParams(normalized)
        })
      case 'version.create':
        return await this.options.tasks.execute(command, {
          ...versionCreateParams(normalized)
        })
      case 'version.update':
        return await this.options.tasks.execute(command, {
          ...versionUpdateParams(normalized)
        })
      case 'task.create':
        return await this.options.tasks.execute(command, {
          ...taskCreateParams(normalized)
        })
      case 'task.createBatch':
        return await this.options.tasks.execute(command, {
          ...taskBatchCreateParams(normalized)
        })
      case 'task.complete':
        return await this.options.tasks.execute(
          command,
          oneIdParams(normalized, 'taskId', 'task.complete')
        )
      case 'task.remove':
        return await this.options.tasks.execute(
          command,
          oneIdParams(normalized, 'taskId', 'task.remove')
        )
      case 'group.remove':
        return await this.options.tasks.execute(
          command,
          oneIdParams(normalized, 'groupId', 'group.remove')
        )
      case 'version.remove':
        return await this.options.tasks.execute(
          command,
          oneIdParams(normalized, 'versionId', 'version.remove')
        )
      case 'note.md.read':
      case 'note.canvas.read':
      case 'note.timeline.read':
        return await this.options.notes.execute(command, {
          ...noteReadParams(normalized, command)
        })
      case 'note.md.diff':
      case 'note.canvas.diff':
      case 'note.timeline.diff':
        return await this.options.notes.execute(command, {
          ...noteDiffParams(normalized, command)
        })
      case 'note.timeline.addMilestone':
        return await this.options.notes.execute(command, {
          ...noteTimelineMilestoneParams(normalized)
        })
      case 'note.timeline.addRegion':
        return await this.options.notes.execute(command, {
          ...noteTimelineRegionParams(normalized)
        })
      case 'note.timeline.addTimepin':
        return await this.options.notes.execute(command, {
          ...noteTimelineTimepinParams(normalized)
        })
      case 'note.timeline.updateMilestone':
        return await this.options.notes.execute(command, {
          ...noteTimelineMilestoneUpdateParams(normalized)
        })
      case 'note.timeline.updateRegion':
        return await this.options.notes.execute(command, {
          ...noteTimelineRegionUpdateParams(normalized)
        })
      case 'note.timeline.updateTimepin':
        return await this.options.notes.execute(command, {
          ...noteTimelineTimepinUpdateParams(normalized)
        })
      case 'note.timeline.removeMilestone':
      case 'note.timeline.removeRegion':
      case 'note.timeline.removeTimepin':
        return await this.options.notes.execute(command, {
          ...noteTimelineRemoveParams(normalized, command)
        })
      case 'note.md.section':
        return await this.options.notes.execute(command, {
          ...noteSectionParams(normalized)
        })
      case 'note.md.replace':
        return await this.options.notes.execute(command, {
          ...noteReplaceParams(normalized)
        })
      case 'note.md.append':
        return await this.options.notes.execute(command, {
          ...noteAppendParams(normalized)
        })
      case 'note.md.insert':
        return await this.options.notes.execute(command, {
          ...noteInsertParams(normalized)
        })
      case 'note.canvas.addNode':
        return await this.options.notes.execute(command, {
          ...noteCanvasAddParams(normalized)
        })
      case 'note.canvas.replaceNodeText':
      case 'note.canvas.appendNodeText':
        return await this.options.notes.execute(command, {
          ...noteCanvasNodeTextParams(normalized, command)
        })
      default:
        throw new DittoCliError('UNKNOWN_COMMAND', `Unknown CLI command: ${command}`, 404)
    }
  }

  dispose(): void {
    this.options.tasks.dispose()
    this.options.notes.dispose()
  }
}
