/**
 * ditto CLI contract.
 *
 * The CLI talks to the LocalServer `cli` route (`POST /api/v1/cli`). The main
 * process routes Tasks commands to the renderer's Tasks store through a
 * separate IPC request; both wire shapes live here so main, preload and the
 * renderer validate against one contract.
 */

import type { NotesCanvasDocument } from './notes-canvas'
import type { NotesTimelineDocument } from './notes-timeline'

export const DITTO_CLI_PATH = '/api/v1/cli'

export const DITTO_CLI_COMMANDS = [
  'status',
  'project.list',
  'project.create',
  'group.list',
  'group.create',
  'version.list',
  'version.create',
  'version.update',
  'group.tasks',
  'version.tasks',
  'task.create',
  'task.createBatch',
  'task.complete',
  'task.remove',
  'group.remove',
  'version.remove',
  'note.md.read',
  'note.canvas.read',
  'note.timeline.read',
  'note.md.diff',
  'note.canvas.diff',
  'note.timeline.diff',
  'note.timeline.addMilestone',
  'note.timeline.addRegion',
  'note.timeline.addTimepin',
  'note.timeline.updateMilestone',
  'note.timeline.updateRegion',
  'note.timeline.updateTimepin',
  'note.timeline.removeMilestone',
  'note.timeline.removeRegion',
  'note.timeline.removeTimepin',
  'note.md.section',
  'note.md.replace',
  'note.md.append',
  'note.md.insert',
  'note.canvas.addNode',
  'note.canvas.replaceNodeText',
  'note.canvas.appendNodeText'
] as const

export const DITTO_CLI_PROJECT_STATE_FILTERS = [
  'active',
  'idle',
  'archived',
  'all'
] as const
export type DittoCliProjectStateFilter =
  (typeof DITTO_CLI_PROJECT_STATE_FILTERS)[number]

export interface DittoCliRequest {
  command: string
  params?: Record<string, unknown>
}

export interface DittoCliErrorPayload {
  code: string
  message: string
  details?: unknown
}

export type DittoCliResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: DittoCliErrorPayload }

/** Main → renderer Tasks command. The renderer owns the Todos document. */
export interface DittoCliTasksRequest {
  requestId: string
  workspaceId: string
  command: string
  params: Record<string, unknown>
}

export interface DittoCliTasksResult {
  requestId: string
  ok: boolean
  data?: unknown
  error?: DittoCliErrorPayload
}

export interface DittoCliStatusResult {
  app: 'ditto'
  appVersion: string
  workspace: { id: string; name: string } | null
  commands: string[]
}

export interface DittoCliProjectListParams {
  state?: DittoCliProjectStateFilter
  query?: string
}

export interface DittoCliProjectSummary {
  id: string
  title: string
  description: string
  state: 'active' | 'idle' | 'archived'
  archivedAt: string | null
  lastActivityAt: string | null
  createdAt: string
  updatedAt: string
  tagTemplateId: string | null
  tagSingle: boolean
  /** Tag items of this Project's tag template, for tag filters / Task creation. */
  tags: DittoCliEntityRef[]
  taskCount: number
  openTaskCount: number
  doneTaskCount: number
  groupCount: number
  versionCount: number
}

export interface DittoCliProjectListResult {
  projects: DittoCliProjectSummary[]
}

export const DITTO_CLI_TASK_STATUS_FILTERS = ['open', 'done', 'all'] as const
export type DittoCliTaskStatusFilter =
  (typeof DITTO_CLI_TASK_STATUS_FILTERS)[number]

export const DITTO_CLI_PRIORITY_FILTERS = ['low', 'normal', 'high', 'all'] as const
export type DittoCliPriorityFilter = (typeof DITTO_CLI_PRIORITY_FILTERS)[number]

export const DITTO_CLI_TAG_MATCH_MODES = ['any', 'all'] as const
export type DittoCliTagMatch = (typeof DITTO_CLI_TAG_MATCH_MODES)[number]

export const DITTO_CLI_VERSION_STATES = ['empty', 'in_progress', 'complete'] as const
export type DittoCliVersionState = (typeof DITTO_CLI_VERSION_STATES)[number]

export const DITTO_CLI_VERSION_STATE_FILTERS = [
  ...DITTO_CLI_VERSION_STATES,
  'all'
] as const
export type DittoCliVersionStateFilter =
  (typeof DITTO_CLI_VERSION_STATE_FILTERS)[number]

export interface DittoCliEntityRef {
  id: string
  title: string
}

/** Filters shared by Task lookups (`group.tasks` / `version.tasks`). */
export interface DittoCliTaskFilters {
  status?: DittoCliTaskStatusFilter
  /** `softDone` — open Tasks marked as being worked on. */
  inProgress?: boolean
  priority?: DittoCliPriorityFilter
  tagIds?: string[]
  tagMatch?: DittoCliTagMatch
  /** Case-insensitive match on title and notes. */
  query?: string
  /** Inclusive `YYYY-MM-DD` bounds on the Task due date. */
  dueFrom?: string
  dueTo?: string
  milestone?: boolean
  markCalendar?: boolean
  /** Tasks marked for an external AI work queue. */
  aiPending?: boolean
}

export interface DittoCliTaskSummary {
  id: string
  projectId: string
  title: string
  notes: string
  groupId: string | null
  groupPath: string | null
  versionId: string | null
  versionTitle: string | null
  status: 'open' | 'done'
  inProgress: boolean
  priority: 'low' | 'normal' | 'high'
  tagIds: string[]
  tags: DittoCliEntityRef[]
  link: string | null
  dueStartDate: string | null
  dueDate: string | null
  createdDate: string
  completedDate: string | null
  completedAt: string | null
  isMilestone: boolean
  markCalendar: boolean
  aiPending: boolean
  dateChangeCount: number
  dependsOn: string[]
  /** Direct prerequisites that are still open. */
  blockedBy: DittoCliEntityRef[]
  loopTemplateId: string | null
  createdAt: string
  updatedAt: string
}

export interface DittoCliTaskListResult {
  tasks: DittoCliTaskSummary[]
}

export interface DittoCliGroupListParams {
  projectId: string
  query?: string
  /** Only direct child Groups of this Group id; `null` means root-level Groups. */
  parentId?: string | null
  complete?: boolean
}

export interface DittoCliTaskGroupSummary {
  id: string
  projectId: string
  title: string
  notes: string
  parentId: string | null
  path: string
  depth: number
  taskCount: number
  doneTaskCount: number
  openTaskCount: number
  complete: boolean
  createdAt: string
  updatedAt: string
}

export interface DittoCliGroupListResult {
  groups: DittoCliTaskGroupSummary[]
}

export interface DittoCliGroupTasksParams extends DittoCliTaskFilters {
  projectId: string
  /** `null` reads the Project root's ungrouped Tasks instead of a Group. */
  groupId: string | null
  versionId?: string
}

export interface DittoCliVersionListParams {
  projectId: string
  query?: string
  state?: DittoCliVersionStateFilter
  dueFrom?: string
  dueTo?: string
}

export interface DittoCliVersionSummary {
  id: string
  projectId: string
  title: string
  description: string
  dueDate: string | null
  state: DittoCliVersionState
  taskCount: number
  doneTaskCount: number
  openTaskCount: number
  /** Set only when every Task in the Version is done. */
  completeDate: string | null
  createdAt: string
  updatedAt: string
}

export interface DittoCliVersionListResult {
  versions: DittoCliVersionSummary[]
}

export interface DittoCliVersionTasksParams extends DittoCliTaskFilters {
  projectId: string
  versionId: string
  /** Optional Group narrowing; `null` selects root-level Tasks. */
  groupId?: string | null
}

export interface DittoCliProjectCreateParams {
  title: string
  description?: string
}

export interface DittoCliProjectCreateResult {
  project: DittoCliProjectSummary
}

export interface DittoCliGroupCreateParams {
  projectId: string
  title: string
  /** Parent TaskGroup; omitted or `null` creates a root-level Group. */
  parentId?: string | null
  notes?: string
}

export interface DittoCliGroupCreateResult {
  group: DittoCliTaskGroupSummary
}

export interface DittoCliVersionCreateParams {
  projectId: string
  /** User-facing version code; unique inside the Project. */
  title: string
  description?: string
  dueDate?: string | null
}

export interface DittoCliVersionCreateResult {
  version: DittoCliVersionSummary
}

export interface DittoCliVersionUpdateParams {
  versionId: string
  description: string
}

export interface DittoCliVersionUpdateResult {
  version: DittoCliVersionSummary
}

export interface DittoCliTaskCreateInput {
  title: string
  notes?: string
  /** TaskGroup parent; omitted or `null` creates at the Project root. */
  groupId?: string | null
  versionId?: string | null
  priority?: 'low' | 'normal' | 'high'
  tagIds?: string[]
  /** Existing same-Project Task ids used as prerequisites. */
  dependsOn?: string[]
  dueStartDate?: string | null
  dueDate?: string | null
  link?: string | null
  isMilestone?: boolean
  markCalendar?: boolean
}

export interface DittoCliTaskCreateParams extends DittoCliTaskCreateInput {
  projectId: string
}

export interface DittoCliTaskCreateResult {
  task: DittoCliTaskSummary
}

export interface DittoCliTaskBatchCreateParams {
  projectId: string
  tasks: DittoCliTaskCreateInput[]
}

export interface DittoCliTaskBatchCreateResult {
  tasks: DittoCliTaskSummary[]
}

export interface DittoCliTaskCompleteParams {
  taskId: string
}

export interface DittoCliTaskCompleteResult {
  taskId: string
  /** Null when the Task was a LOOP instance and got retired from the live list. */
  task: DittoCliTaskSummary | null
  /** False when the Task was already done before this call. */
  changed: boolean
  /** True when the Task was removed from the live list as a completed LOOP instance. */
  retired: boolean
}

export interface DittoCliTaskRemoveParams {
  taskId: string
}

export interface DittoCliTaskRemoveResult {
  taskId: string
  title: string
  trashed: true
}

export interface DittoCliGroupRemoveParams {
  groupId: string
}

export interface DittoCliGroupRemoveResult {
  groupId: string
  title: string
  /** Tasks removed with the Group (including descendant Groups). */
  taskCount: number
  /** Groups in the removed subtree, including the target Group. */
  groupCount: number
  trashed: true
}

export interface DittoCliVersionRemoveParams {
  versionId: string
}

export interface DittoCliVersionRemoveResult {
  versionId: string
  title: string
  /** Tasks that lost their Version reference; they themselves are kept. */
  clearedTaskCount: number
}

export type DittoCliNoteSource = 'open' | 'disk'

export interface DittoCliNotePathParams {
  path: string
}

export interface DittoCliNoteReadResult {
  path: string
  kind: 'markdown' | 'canvas' | 'timeline'
  /** Markdown text, parsed JSON Canvas or parsed Timeline document. */
  content: string | NotesCanvasDocument | NotesTimelineDocument
  revisionId: string
  source: DittoCliNoteSource
}

export interface DittoCliNoteDiffParams {
  path: string
  revisionId: string
  context?: boolean
  contextLength?: number
}

export interface DittoCliNoteDiffResult {
  path: string
  changes: unknown[]
  structural?: unknown[]
  from: string
  to: string
}

export interface DittoCliNoteTimelineMilestoneParams {
  path: string
  date: string
  title: string
  description?: string
  importance?: 'important' | 'secondary'
}

export interface DittoCliNoteTimelineRegionParams {
  path: string
  start: string
  end: string
  title: string
  description?: string
}

export interface DittoCliNoteTimelineTimepinParams {
  path: string
  date: string
  title: string
}

export interface DittoCliNoteTimelineAddResult {
  path: string
  id: string
  revisionId: string
}

export interface DittoCliNoteTimelineMilestoneUpdateParams {
  path: string
  id: string
  date?: string
  title?: string
  description?: string
  importance?: 'important' | 'secondary' | 'none'
}

export interface DittoCliNoteTimelineRegionUpdateParams {
  path: string
  id: string
  start?: string
  end?: string
  title?: string
  description?: string
}

export interface DittoCliNoteTimelineTimepinUpdateParams {
  path: string
  id: string
  date?: string
  title?: string
}

export interface DittoCliNoteTimelineRemoveParams {
  path: string
  id: string
}

export interface DittoCliNoteSectionParams {
  path: string
  heading: string
  level?: 1 | 2 | 3 | 4 | 5 | 6
}

export interface DittoCliNoteSectionHeading {
  line: number
  level: 1 | 2 | 3 | 4 | 5 | 6
  text: string
}

export interface DittoCliNoteSectionResult {
  path: string
  heading: DittoCliNoteSectionHeading
  startLine: number
  endLine: number
  content: string
  revisionId: string
  source: DittoCliNoteSource
}

export interface DittoCliNoteReplaceParams {
  path: string
  old: string
  new: string
  /** 0 = replace all; 1 = first match (default). */
  maxReplacements?: number
}

export interface DittoCliNoteReplaceResult {
  path: string
  changed: boolean
  replacedCount: number
  revisionId: string
}

export interface DittoCliNoteAppendParams {
  path: string
  text: string
}

export interface DittoCliNoteInsertParams {
  path: string
  heading: string
  level?: 1 | 2 | 3 | 4 | 5 | 6
  text: string
}

export interface DittoCliNoteTextEditResult {
  path: string
  changed: boolean
  revisionId: string
}

export interface DittoCliNoteCanvasAddParams {
  path: string
  text: string
  type?: 'text' | 'list'
  id?: string
  x?: number
  y?: number
  width?: number
  height?: number
  color?: string
}

export interface DittoCliNoteCanvasNodeTextParams {
  path: string
  nodeId: string
  text: string
}

export interface DittoCliNoteCanvasNodeResult {
  path: string
  nodeId: string
  nodeType: string
  changed: boolean
  /** Resulting rows for add/replace, or the appended rows for append. */
  rowIds?: string[]
  revisionId: string
}

/** Main → renderer Notes document query / apply for the CLI. */
export interface DittoCliNotesReadRequest {
  requestId: string
  workspaceId: string
  operation: 'read-open'
  path: string
}

export interface DittoCliNotesApplyRequest {
  requestId: string
  workspaceId: string
  operation: 'apply-open'
  path: string
  expected: string
  content: string
}

export type DittoCliNotesBridgeRequest =
  | DittoCliNotesReadRequest
  | DittoCliNotesApplyRequest

export interface DittoCliNotesBridgeResult {
  requestId: string
  ok: boolean
  open?: boolean
  content?: string
  conflict?: boolean
  missing?: boolean
  /** Why an open-document apply did not happen. */
  reason?: 'not-open' | 'conflict' | 'missing' | 'changed' | 'save-failed'
  error?: DittoCliErrorPayload
}
