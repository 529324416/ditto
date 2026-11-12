import {
  isTodoTask,
  localDateISO,
  type TodoNode,
  type TodoProject,
  type TodoTask
} from '../model'

export const TODO_HEALTH_DOCUMENT_KEY = 'todo-health'
// Schema 2 adds the bounded per-Project overall-score history used by the 7-day
// trend indicator. Schema 1 documents load with an empty history.
export const TODO_HEALTH_SCHEMA_VERSION = 2
// Formula 3 adds the date-churn dimension (post-creation due-date edits).
export const TODO_HEALTH_FORMULA_VERSION = 3
/** Kept well beyond the 14-day trend window; bounded for document size. */
export const TODO_COMPLETION_RETENTION_DAYS = 400
/** One week of daily overall scores, today included. */
export const TODO_HEALTH_HISTORY_DAYS = 7

const DAY_MS = 24 * 60 * 60 * 1000

export type HealthDimensionId =
  | 'activity'
  | 'staleOpen'
  | 'overdue'
  | 'dueWeek'
  | 'scheduling'
  | 'completionTrend'
  | 'dateChurn'

export const HEALTH_DIMENSION_LABELS: Record<HealthDimensionId, string> = {
  activity: 'ACTIVITY',
  staleOpen: 'STALE OPEN',
  overdue: 'OVERDUE',
  dueWeek: 'DUE THIS WEEK',
  scheduling: 'SCHEDULING',
  completionTrend: 'COMPLETION TREND',
  dateChurn: 'DATE CHANGES'
}

export interface HealthWeights {
  activity: number
  staleOpen: number
  overdue: number
  dueWeek: number
  scheduling: number
  completionTrend: number
  dateChurn: number
}

export const DEFAULT_HEALTH_WEIGHTS: HealthWeights = {
  activity: 0.2,
  staleOpen: 0.16,
  overdue: 0.22,
  dueWeek: 0.12,
  scheduling: 0.09,
  completionTrend: 0.11,
  dateChurn: 0.1
}

export interface TodoCompletionDay {
  date: string
  byProject: Record<string, number>
}

/** One day of stored 0–100 overall scores, one entry per active Project. */
export interface TodoHealthDay {
  date: string
  byProject: Record<string, number>
}

export type HealthTrendLevel = 1 | 2 | 3 | 4 | 5

export interface ProjectHealthTrend {
  level: HealthTrendLevel
  /** Today's score minus the recency-weighted average of the week. */
  change: number
  /** Recorded days inside the trailing week (today included). */
  samples: number
}

export type HealthRawValue = number | string | null
export type HealthRaw = Record<string, HealthRawValue>

export interface ProjectHealthDimension {
  id: HealthDimensionId
  label: string
  /** 0–100, or null when the sample is unavailable. */
  score: number | null
  weight: number
  available: boolean
  raw: HealthRaw
}

export interface ProjectHealthSnapshot {
  formulaVersion: number
  projectId: string
  calculatedOn: string
  overall: number | null
  status: 'ok' | 'insufficient'
  coverage: number
  dimensions: ProjectHealthDimension[]
}

export interface TodoHealthDocument {
  seeded: boolean
  completionDays: TodoCompletionDay[]
  healthDays: TodoHealthDay[]
  weights: HealthWeights
  lastCalculatedOn: string | null
}

export function createEmptyTodoHealthDocument(): TodoHealthDocument {
  return {
    seeded: false,
    completionDays: [],
    healthDays: [],
    weights: { ...DEFAULT_HEALTH_WEIGHTS },
    lastCalculatedOn: null
  }
}

export function isDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  )
}

export function addHealthDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number)
  const value = new Date(year, month - 1, day)
  value.setDate(value.getDate() + days)
  return localDateISO(value)
}

/** Whole calendar days from `earlier` to `later`; DST-safe because it uses UTC. */
export function healthDayDiff(earlier: string, later: string): number {
  if (!isDateOnly(earlier) || !isDateOnly(later)) return 0
  const [ey, em, ed] = earlier.split('-').map(Number)
  const [ly, lm, ld] = later.split('-').map(Number)
  return Math.round((Date.UTC(ly, lm - 1, ld) - Date.UTC(ey, em - 1, ed)) / DAY_MS)
}

/** Local date for a stored timestamp; null when it cannot be parsed. */
export function timestampDate(value: string | null | undefined): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return localDateISO(date)
}

export function weekEndFor(today: string): string {
  if (!isDateOnly(today)) return today
  const [year, month, day] = today.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  const offset = (7 - date.getDay()) % 7
  return addHealthDays(today, offset)
}

export function sanitizeHealthWeights(value: unknown): HealthWeights {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const read = (key: HealthDimensionId): number => {
    const raw = source[key]
    return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
      ? raw
      : DEFAULT_HEALTH_WEIGHTS[key]
  }
  return {
    activity: read('activity'),
    staleOpen: read('staleOpen'),
    overdue: read('overdue'),
    dueWeek: read('dueWeek'),
    scheduling: read('scheduling'),
    completionTrend: read('completionTrend'),
    dateChurn: read('dateChurn')
  }
}

export function healthWeightTotal(weights: HealthWeights): number {
  return (
    weights.activity +
    weights.staleOpen +
    weights.overdue +
    weights.dueWeek +
    weights.scheduling +
    weights.completionTrend +
    weights.dateChurn
  )
}

function normalizeProjectCounts(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {}
  const result: Record<string, number> = {}
  for (const [projectId, raw] of Object.entries(value as Record<string, unknown>)) {
    if (projectId.length === 0 || projectId.length > 120) continue
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) continue
    result[projectId] = Math.min(raw, 1_000_000)
  }
  return result
}

export function sanitizeCompletionDays(value: unknown): TodoCompletionDay[] {
  if (!Array.isArray(value)) return []
  const merged = new Map<string, Record<string, number>>()

  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const candidate = entry as { date?: unknown; byProject?: unknown }
    if (!isDateOnly(candidate.date)) continue
    const counts = normalizeProjectCounts(candidate.byProject)
    if (Object.keys(counts).length === 0) continue
    const bucket = merged.get(candidate.date) ?? {}
    for (const [projectId, count] of Object.entries(counts)) {
      bucket[projectId] = (bucket[projectId] ?? 0) + count
    }
    merged.set(candidate.date, bucket)
  }

  return [...merged.entries()]
    .map(([date, byProject]) => ({ date, byProject }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

export function pruneCompletionDays(
  days: readonly TodoCompletionDay[],
  today: string
): TodoCompletionDay[] {
  if (!isDateOnly(today)) return sanitizeCompletionDays(days)
  const cutoff = addHealthDays(today, -TODO_COMPLETION_RETENTION_DAYS)
  return sanitizeCompletionDays(days).filter((day) => day.date >= cutoff)
}

function normalizeHealthScores(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {}
  const result: Record<string, number> = {}
  for (const [projectId, raw] of Object.entries(value as Record<string, unknown>)) {
    if (projectId.length === 0 || projectId.length > 120) continue
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue
    result[projectId] = Math.max(0, Math.min(100, Math.round(raw)))
  }
  return result
}

export function sanitizeHealthDays(value: unknown): TodoHealthDay[] {
  if (!Array.isArray(value)) return []
  const merged = new Map<string, Record<string, number>>()

  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const candidate = entry as { date?: unknown; byProject?: unknown }
    if (!isDateOnly(candidate.date)) continue
    const scores = normalizeHealthScores(candidate.byProject)
    if (Object.keys(scores).length === 0) continue
    const bucket = merged.get(candidate.date) ?? {}
    Object.assign(bucket, scores)
    merged.set(candidate.date, bucket)
  }

  return [...merged.entries()]
    .map(([date, byProject]) => ({ date, byProject }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** Keeps the trailing week only, today included. */
export function pruneHealthDays(
  days: readonly TodoHealthDay[],
  today: string
): TodoHealthDay[] {
  if (!isDateOnly(today)) return sanitizeHealthDays(days)
  const cutoff = addHealthDays(today, -(TODO_HEALTH_HISTORY_DAYS - 1))
  return sanitizeHealthDays(days).filter((day) => day.date >= cutoff && day.date <= today)
}

/** Replaces the scores of one recorded day; an empty score set drops the day. */
export function upsertHealthDay(
  days: readonly TodoHealthDay[],
  date: string,
  scores: Record<string, number>
): TodoHealthDay[] {
  if (!isDateOnly(date)) return sanitizeHealthDays(days)
  const clean = normalizeHealthScores(scores)
  const next = sanitizeHealthDays(days).filter((day) => day.date !== date)
  if (Object.keys(clean).length > 0) next.push({ date, byProject: clean })
  return next.sort((a, b) => a.date.localeCompare(b.date))
}

/** Five display levels from the recency-weighted average daily change. */
export function healthTrendLevel(averageChange: number): HealthTrendLevel {
  if (!Number.isFinite(averageChange)) return 3
  if (averageChange > 10) return 5
  if (averageChange > 5) return 4
  if (averageChange > -5) return 3
  if (averageChange > -10) return 2
  return 1
}

/**
 * Trend = today's overall score minus a recency-weighted average of the
 * recorded week. Yesterday weighs most (6), six days ago least (1); missing
 * days simply drop out of the average. Both today's score and at least one
 * earlier sample are required.
 */
export function calculateProjectHealthTrend(
  days: readonly TodoHealthDay[],
  projectId: string,
  today = localDateISO()
): ProjectHealthTrend | null {
  if (!projectId || !isDateOnly(today)) return null
  const cutoff = addHealthDays(today, -(TODO_HEALTH_HISTORY_DAYS - 1))
  const scores = new Map<string, number>()
  for (const day of sanitizeHealthDays(days)) {
    if (day.date < cutoff || day.date > today) continue
    const score = day.byProject[projectId]
    if (typeof score === 'number') scores.set(day.date, score)
  }

  const todayScore = scores.get(today)
  if (todayScore === undefined) return null

  let weighted = 0
  let weightTotal = 0
  for (let age = 1; age < TODO_HEALTH_HISTORY_DAYS; age += 1) {
    const score = scores.get(addHealthDays(today, -age))
    if (score === undefined) continue
    const weight = TODO_HEALTH_HISTORY_DAYS - age
    weighted += score * weight
    weightTotal += weight
  }
  if (weightTotal === 0) return null

  const change = todayScore - weighted / weightTotal
  return {
    level: healthTrendLevel(change),
    change: Math.round(change * 10) / 10,
    samples: scores.size
  }
}

/** Add +1 for a completion or -1 for a reopen; zero counts are removed. */
export function applyCompletionDelta(
  days: readonly TodoCompletionDay[],
  projectId: string,
  date: string,
  delta: 1 | -1
): TodoCompletionDay[] {
  if (!projectId || !isDateOnly(date)) return sanitizeCompletionDays(days)
  const next = sanitizeCompletionDays(days)
  const index = next.findIndex((day) => day.date === date)
  if (index === -1) {
    if (delta < 0) return next
    next.push({ date, byProject: { [projectId]: 1 } })
    return next.sort((a, b) => a.date.localeCompare(b.date))
  }

  const day = next[index]
  if (!day) return next
  const count = (day.byProject[projectId] ?? 0) + delta
  if (count > 0) day.byProject[projectId] = Math.min(count, 1_000_000)
  else delete day.byProject[projectId]
  if (Object.keys(day.byProject).length === 0) next.splice(index, 1)
  return next
}

/**
 * Seed history from the currently retained completed tasks. This is only used
 * when the separate health document does not exist yet; later clear-completed
 * actions intentionally do not erase the resulting history.
 */
export function seedCompletionDays(nodes: readonly TodoNode[]): TodoCompletionDay[] {
  let days: TodoCompletionDay[] = []
  for (const node of nodes) {
    if (!isTodoTask(node) || node.status !== 'done') continue
    const date = isDateOnly(node.completedDate)
      ? node.completedDate
      : timestampDate(node.completedAt)
    if (!date) continue
    days = applyCompletionDelta(days, node.projectId, date, 1)
  }
  return days
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function score(value: number): number {
  return Math.round(clamp01(value) * 100)
}

/** 14 days = 1, 30 days = .5, 60 days = 0, piecewise linear between. */
export function ageHealth(days: number): number {
  if (!Number.isFinite(days) || days <= 14) return 1
  if (days <= 30) return 1 - 0.5 * ((days - 14) / 16)
  if (days <= 60) return 0.5 - 0.5 * ((days - 30) / 30)
  return 0
}

function projectTaskNodes(nodes: readonly TodoNode[], projectId: string): TodoNode[] {
  return nodes.filter((node) => node.projectId === projectId)
}

function projectTasks(nodes: readonly TodoNode[], projectId: string): TodoTask[] {
  return projectTaskNodes(nodes, projectId).filter(isTodoTask)
}

function completionCount(day: TodoCompletionDay | undefined, projectId: string): number {
  return day?.byProject[projectId] ?? 0
}

function completionTotal(days: readonly TodoCompletionDay[], projectId: string): number {
  return days.reduce((sum, day) => sum + completionCount(day, projectId), 0)
}

function completionInRange(
  days: readonly TodoCompletionDay[],
  projectId: string,
  from: string,
  to: string
): number {
  let result = 0
  for (const day of days) {
    if (day.date < from || day.date > to) continue
    result += completionCount(day, projectId)
  }
  return result
}

function latestActivityDate(
  project: TodoProject,
  nodes: readonly TodoNode[]
): string {
  const dates: string[] = []
  const add = (value: string | null | undefined): void => {
    const date = timestampDate(value)
    if (date) dates.push(date)
  }
  add(project.lastActivityAt)
  add(project.createdAt)
  add(project.updatedAt)
  for (const node of nodes) {
    add(node.createdAt)
    add(node.updatedAt)
    if (node.type === 'task') add(node.completedAt)
  }
  dates.sort()
  return dates[dates.length - 1] ?? localDateISO()
}

export function calculateProjectHealth(
  project: TodoProject,
  nodes: readonly TodoNode[],
  completionDays: readonly TodoCompletionDay[],
  today: string,
  weights: HealthWeights = DEFAULT_HEALTH_WEIGHTS
): ProjectHealthSnapshot {
  const normalizedToday = isDateOnly(today) ? today : localDateISO()
  const normalizedWeights = sanitizeHealthWeights(weights)
  const tasks = projectTasks(nodes, project.id)
  const openTasks = tasks.filter((task) => task.status === 'open')
  const projectNodes = projectTaskNodes(nodes, project.id)
  const historyTotal = completionTotal(completionDays, project.id)
  const hasData = tasks.length > 0 || historyTotal > 0

  const lastActivity = latestActivityDate(project, projectNodes)
  const activityDays = Math.max(0, healthDayDiff(lastActivity, normalizedToday))
  const activityRatio = ageHealth(activityDays)

  const openAges = openTasks.map((task) => {
    const created = timestampDate(task.createdAt) ?? normalizedToday
    return Math.max(0, healthDayDiff(created, normalizedToday))
  })
  const oldestOpenDays = openAges.length ? Math.max(...openAges) : 0
  const staleOpenCount = openAges.filter((age) => age > 30).length
  const staleRatio = openAges.length
    ? openAges.reduce((sum, age) => sum + ageHealth(age), 0) / openAges.length
    : 1

  const overdueCount = openTasks.filter(
    (task) => task.dueDate !== null && task.dueDate < normalizedToday
  ).length
  const overdueRatio = openTasks.length ? 1 - overdueCount / openTasks.length : 1

  const weekEnd = weekEndFor(normalizedToday)
  const dueThisWeek = openTasks.filter(
    (task) =>
      task.dueDate !== null &&
      task.dueDate >= normalizedToday &&
      task.dueDate <= weekEnd
  ).length
  const dueWeekRatio = openTasks.length ? 1 - dueThisWeek / openTasks.length : 1

  const scheduledOpen = openTasks.filter((task) => task.dueDate !== null).length
  const schedulingRatio = openTasks.length ? scheduledOpen / openTasks.length : 1

  // Date churn is the average number of post-creation due-date edits per Task.
  // 0 edits = 1, and 3+ edits per Task on average floors the dimension at 0.
  const dateChangeTotal = tasks.reduce(
    (sum, task) => sum + Math.max(0, task.dateChangeCount ?? 0),
    0
  )
  const averageDateChanges = tasks.length ? dateChangeTotal / tasks.length : 0
  const dateChurnRatio = clamp01(1 - averageDateChanges / 3)

  const recentFrom = addHealthDays(normalizedToday, -6)
  const previousTo = addHealthDays(normalizedToday, -7)
  const previousFrom = addHealthDays(normalizedToday, -13)
  const recentCompletions = completionInRange(
    completionDays,
    project.id,
    recentFrom,
    normalizedToday
  )
  const previousCompletions = completionInRange(
    completionDays,
    project.id,
    previousFrom,
    previousTo
  )
  const hasCompletionHistory = completionTotal(completionDays, project.id) > 0
  const trendRatio = hasCompletionHistory
    ? (recentCompletions + 1) / (recentCompletions + previousCompletions + 2)
    : null

  const dimensions: ProjectHealthDimension[] = [
    {
      id: 'activity',
      label: HEALTH_DIMENSION_LABELS.activity,
      score: score(activityRatio),
      weight: normalizedWeights.activity,
      available: true,
      raw: { days: activityDays, lastActivity }
    },
    {
      id: 'staleOpen',
      label: HEALTH_DIMENSION_LABELS.staleOpen,
      score: score(staleRatio),
      weight: normalizedWeights.staleOpen,
      available: true,
      raw: {
        open: openTasks.length,
        oldestDays: oldestOpenDays,
        stale: staleOpenCount
      }
    },
    {
      id: 'overdue',
      label: HEALTH_DIMENSION_LABELS.overdue,
      score: score(overdueRatio),
      weight: normalizedWeights.overdue,
      available: true,
      raw: { overdue: overdueCount, open: openTasks.length }
    },
    {
      id: 'dueWeek',
      label: HEALTH_DIMENSION_LABELS.dueWeek,
      score: score(dueWeekRatio),
      weight: normalizedWeights.dueWeek,
      available: true,
      raw: { due: dueThisWeek, open: openTasks.length, weekEnd }
    },
    {
      id: 'scheduling',
      label: HEALTH_DIMENSION_LABELS.scheduling,
      score: score(schedulingRatio),
      weight: normalizedWeights.scheduling,
      available: true,
      raw: { scheduled: scheduledOpen, open: openTasks.length }
    },
    {
      id: 'completionTrend',
      label: HEALTH_DIMENSION_LABELS.completionTrend,
      score: trendRatio === null ? null : score(trendRatio),
      weight: normalizedWeights.completionTrend,
      available: trendRatio !== null,
      raw: { recent: recentCompletions, previous: previousCompletions }
    },
    {
      id: 'dateChurn',
      label: HEALTH_DIMENSION_LABELS.dateChurn,
      score: score(dateChurnRatio),
      weight: normalizedWeights.dateChurn,
      available: true,
      raw: {
        changes: dateChangeTotal,
        tasks: tasks.length,
        average: Math.round(averageDateChanges * 100) / 100
      }
    }
  ]

  const totalWeight = dimensions.reduce((sum, dimension) => sum + dimension.weight, 0)
  const availableWeight = dimensions.reduce(
    (sum, dimension) =>
      dimension.available && dimension.score !== null ? sum + dimension.weight : sum,
    0
  )
  const weighted = dimensions.reduce((sum, dimension) => {
    if (!dimension.available || dimension.score === null || dimension.weight <= 0) return sum
    return sum + (dimension.score / 100) * dimension.weight
  }, 0)

  const overall =
    hasData && availableWeight > 0 && totalWeight > 0
      ? Math.round((weighted / availableWeight) * 100)
      : null

  return {
    formulaVersion: TODO_HEALTH_FORMULA_VERSION,
    projectId: project.id,
    calculatedOn: normalizedToday,
    overall,
    status: overall === null ? 'insufficient' : 'ok',
    coverage:
      totalWeight > 0 ? Math.round((availableWeight / totalWeight) * 1000) / 1000 : 0,
    dimensions
  }
}

export function calculateWorkspaceHealth(
  projects: readonly TodoProject[],
  nodes: readonly TodoNode[],
  completionDays: readonly TodoCompletionDay[],
  today: string,
  weights: HealthWeights = DEFAULT_HEALTH_WEIGHTS
): Record<string, ProjectHealthSnapshot> {
  const normalized = sanitizeHealthWeights(weights)
  const result: Record<string, ProjectHealthSnapshot> = {}
  for (const project of projects) {
    if (project.archivedAt) continue
    result[project.id] = calculateProjectHealth(
      project,
      nodes,
      completionDays,
      today,
      normalized
    )
  }
  return result
}

export function sanitizeTodoHealthDocument(value: unknown): TodoHealthDocument {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const rawWeights =
    source.weights && typeof source.weights === 'object'
      ? (source.weights as Record<string, unknown>)
      : null
  // v1 health documents predate the scheduling dimension and v2 predates date
  // churn; both used a different default weight set. Their weights must not be
  // silently extended with a new key while keeping the old ones, so reset them.
  const hasSchedulingWeight = typeof rawWeights?.scheduling === 'number'
  const hasDateChurnWeight = typeof rawWeights?.dateChurn === 'number'
  const lastCalculatedOn = isDateOnly(source.lastCalculatedOn)
    ? source.lastCalculatedOn
    : null
  return {
    seeded: source.seeded === true,
    completionDays: sanitizeCompletionDays(source.completionDays),
    healthDays: sanitizeHealthDays(source.healthDays),
    weights: hasSchedulingWeight && hasDateChurnWeight
      ? sanitizeHealthWeights(rawWeights)
      : { ...DEFAULT_HEALTH_WEIGHTS },
    lastCalculatedOn
  }
}
