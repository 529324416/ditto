import { isAiProviderId, type AiProviderId } from '@shared/ai'
import { isValidDueDate, type TodoPriority } from '../model'

export const TODO_BRIEF_DOCUMENT_KEY = 'todo-brief'
export const TODO_BRIEF_SCHEMA_VERSION = 1
export const TODO_BRIEF_PROMPT_VERSION = 1
export const TODO_BRIEF_DEFAULT_INTERVAL_MINUTES = 60
export const TODO_BRIEF_INTERVAL_OPTIONS = [30, 60, 120, 240] as const
export const TODO_BRIEF_MAX_RECOMMENDATIONS = 5
export const TODO_BRIEF_MAX_REMINDERS = 5
export const TODO_BRIEF_MAX_TASK_REFS = 4

export type TodoBriefPriority = TodoPriority
export type TodoBriefSource = 'ai' | 'local'

export interface TodoBriefSettings {
  enabled: boolean
  intervalMinutes: number
  /** null means "follow the active provider in AI Console". */
  providerId: AiProviderId | null
  /** null means "use the provider's configured model". */
  model: string | null
}

export interface TodoBriefRecommendation {
  title: string
  reason: string
  taskIds: string[]
  priority: TodoBriefPriority
}

export interface TodoBriefReminder {
  title: string
  dueDate: string | null
  taskIds: string[]
}

export interface TodoBriefContent {
  headline: string
  summary: string
  recommendations: TodoBriefRecommendation[]
  reminders: TodoBriefReminder[]
  generatedAt: string
  briefDate: string
  providerId: string
  model: string
  source: TodoBriefSource
  promptVersion: number
  includedTaskCount: number
  omittedTaskCount: number
  parseFailed: boolean
}

export interface TodoBriefDocument {
  schemaVersion: number
  settings: TodoBriefSettings
  lastGeneratedAt: string | null
  lastFingerprint: string | null
  lastAttemptAt: string | null
  lastError: string | null
  brief: TodoBriefContent | null
}

export function defaultTodoBriefSettings(): TodoBriefSettings {
  return {
    enabled: true,
    intervalMinutes: TODO_BRIEF_DEFAULT_INTERVAL_MINUTES,
    providerId: null,
    model: null
  }
}

export function createEmptyTodoBriefDocument(): TodoBriefDocument {
  return {
    schemaVersion: TODO_BRIEF_SCHEMA_VERSION,
    settings: defaultTodoBriefSettings(),
    lastGeneratedAt: null,
    lastFingerprint: null,
    lastAttemptAt: null,
    lastError: null,
    brief: null
  }
}

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
}

function cleanString(input: unknown, maxLength: number): string {
  return typeof input === 'string' ? input.trim().slice(0, maxLength) : ''
}

function cleanNullableString(input: unknown, maxLength: number): string | null {
  const value = cleanString(input, maxLength)
  return value ? value : null
}

export function sanitizeTodoBriefSettings(input: unknown): TodoBriefSettings {
  const raw = asRecord(input)
  const defaults = defaultTodoBriefSettings()
  const interval =
    typeof raw.intervalMinutes === 'number' &&
    Number.isFinite(raw.intervalMinutes) &&
    (TODO_BRIEF_INTERVAL_OPTIONS as readonly number[]).includes(raw.intervalMinutes)
      ? raw.intervalMinutes
      : defaults.intervalMinutes

  return {
    enabled: raw.enabled !== false,
    intervalMinutes: interval,
    providerId: isAiProviderId(raw.providerId) ? raw.providerId : null,
    model: cleanNullableString(raw.model, 200)
  }
}

function cleanTaskIds(input: unknown, allowedTaskIds?: ReadonlySet<string>): string[] {
  if (!Array.isArray(input)) return []
  const result: string[] = []
  for (const entry of input) {
    if (typeof entry !== 'string') continue
    const id = entry.trim()
    if (!id || result.includes(id)) continue
    if (allowedTaskIds && !allowedTaskIds.has(id)) continue
    result.push(id)
    if (result.length >= TODO_BRIEF_MAX_TASK_REFS) break
  }
  return result
}

function cleanPriority(input: unknown): TodoBriefPriority {
  return input === 'high' || input === 'low' ? input : 'normal'
}

function cleanRecommendations(
  input: unknown,
  allowedTaskIds?: ReadonlySet<string>
): TodoBriefRecommendation[] {
  if (!Array.isArray(input)) return []
  const result: TodoBriefRecommendation[] = []
  for (const entry of input) {
    const raw = asRecord(entry)
    const title = cleanString(raw.title, 100)
    if (!title) continue
    result.push({
      title,
      reason: cleanString(raw.reason, 320),
      taskIds: cleanTaskIds(raw.taskIds, allowedTaskIds),
      priority: cleanPriority(raw.priority)
    })
    if (result.length >= TODO_BRIEF_MAX_RECOMMENDATIONS) break
  }
  return result
}

function cleanReminders(
  input: unknown,
  allowedTaskIds?: ReadonlySet<string>
): TodoBriefReminder[] {
  if (!Array.isArray(input)) return []
  const result: TodoBriefReminder[] = []
  for (const entry of input) {
    const raw = asRecord(entry)
    const title = cleanString(raw.title, 100)
    if (!title) continue
    result.push({
      title,
      dueDate: isValidDueDate(raw.dueDate) ? raw.dueDate : null,
      taskIds: cleanTaskIds(raw.taskIds, allowedTaskIds)
    })
    if (result.length >= TODO_BRIEF_MAX_REMINDERS) break
  }
  return result
}

export interface TodoBriefContentMeta {
  generatedAt: string
  briefDate: string
  providerId: string
  model: string
  source: TodoBriefSource
  includedTaskCount: number
  omittedTaskCount: number
}

function cleanContent(
  input: unknown,
  meta: TodoBriefContentMeta,
  allowedTaskIds?: ReadonlySet<string>
): TodoBriefContent | null {
  const raw = asRecord(input)
  const headline = cleanString(raw.headline, 120)
  const summary = cleanString(raw.summary, 2400)
  const recommendations = cleanRecommendations(raw.recommendations, allowedTaskIds)
  const reminders = cleanReminders(raw.reminders, allowedTaskIds)

  if (!headline && !summary && recommendations.length === 0 && reminders.length === 0) {
    return null
  }

  return {
    headline,
    summary,
    recommendations,
    reminders,
    generatedAt: meta.generatedAt,
    briefDate: meta.briefDate,
    providerId: meta.providerId,
    model: meta.model,
    source: meta.source,
    promptVersion: TODO_BRIEF_PROMPT_VERSION,
    includedTaskCount: meta.includedTaskCount,
    omittedTaskCount: meta.omittedTaskCount,
    parseFailed: raw.parseFailed === true
  }
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  let value = raw.trim()
  if (!value) return null
  value = value.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
  const start = value.indexOf('{')
  const end = value.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    const parsed = JSON.parse(value.slice(start, end + 1)) as unknown
    return asRecord(parsed)
  } catch {
    return null
  }
}

function fallbackContent(raw: string, meta: TodoBriefContentMeta): TodoBriefContent {
  const cleaned = raw
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const looksLikeJson = cleaned.startsWith('{') || cleaned.startsWith('[') || /"headline"\s*:/.test(cleaned)
  const summary = looksLikeJson
    ? 'AI 返回的 JSON 不完整或不可解析，可以重试或换一个模型。'
    : cleaned.slice(0, 1200)
  return {
    headline: '今日工作建议',
    summary: summary || 'AI 未返回可读内容，可以稍后重试。',
    recommendations: [],
    reminders: [],
    generatedAt: meta.generatedAt,
    briefDate: meta.briefDate,
    providerId: meta.providerId,
    model: meta.model,
    source: meta.source,
    promptVersion: TODO_BRIEF_PROMPT_VERSION,
    includedTaskCount: meta.includedTaskCount,
    omittedTaskCount: meta.omittedTaskCount,
    parseFailed: true
  }
}

export function parseTodoBriefResponse(
  raw: string,
  allowedTaskIds: ReadonlySet<string>,
  meta: TodoBriefContentMeta
): TodoBriefContent {
  const parsed = parseJsonObject(raw)
  if (!parsed) return fallbackContent(raw, meta)
  const content = cleanContent(parsed, meta, allowedTaskIds)
  return content ?? fallbackContent(raw, meta)
}

export function sanitizeTodoBriefContent(input: unknown): TodoBriefContent | null {
  const raw = asRecord(input)
  const generatedAt = cleanString(raw.generatedAt, 40)
  const briefDate = cleanString(raw.briefDate, 10)
  if (!generatedAt || !isValidDueDate(briefDate)) return null

  const meta: TodoBriefContentMeta = {
    generatedAt,
    briefDate,
    providerId: cleanString(raw.providerId, 40) || 'unknown',
    model: cleanString(raw.model, 200),
    source: raw.source === 'local' ? 'local' : 'ai',
    includedTaskCount:
      typeof raw.includedTaskCount === 'number' && Number.isFinite(raw.includedTaskCount)
        ? Math.max(0, Math.round(raw.includedTaskCount))
        : 0,
    omittedTaskCount:
      typeof raw.omittedTaskCount === 'number' && Number.isFinite(raw.omittedTaskCount)
        ? Math.max(0, Math.round(raw.omittedTaskCount))
        : 0
  }
  const content = cleanContent(raw, meta)
  if (content && typeof raw.promptVersion === 'number' && Number.isFinite(raw.promptVersion)) {
    content.promptVersion = Math.max(1, Math.round(raw.promptVersion))
  }
  if (content) content.parseFailed = raw.parseFailed === true
  return content
}

export function sanitizeTodoBriefDocument(input: unknown): TodoBriefDocument {
  const raw = asRecord(input)
  const empty = createEmptyTodoBriefDocument()
  return {
    schemaVersion: TODO_BRIEF_SCHEMA_VERSION,
    settings: sanitizeTodoBriefSettings(raw.settings),
    lastGeneratedAt: cleanNullableString(raw.lastGeneratedAt, 40),
    lastFingerprint: cleanNullableString(raw.lastFingerprint, 100),
    lastAttemptAt: cleanNullableString(raw.lastAttemptAt, 40),
    lastError: cleanNullableString(raw.lastError, 600),
    brief: sanitizeTodoBriefContent(raw.brief) ?? empty.brief
  }
}

export interface TodoBriefScheduleInput {
  now: Date
  intervalMinutes: number
  lastGeneratedAt: string | null
  lastFingerprint: string | null
  currentFingerprint: string
  briefDate: string | null
  today: string
  hasBrief: boolean
  force?: boolean
}

/**
 * Pure refresh rule: an interval only matters when the snapshot also changed.
 * A day rollover always wins because "today" is part of the brief.
 */
export function shouldGenerateTodoBrief(input: TodoBriefScheduleInput): boolean {
  if (input.force) return true
  if (!input.hasBrief || !input.lastGeneratedAt) return true
  const generated = Date.parse(input.lastGeneratedAt)
  if (Number.isNaN(generated)) return true
  if (input.briefDate && input.briefDate !== input.today) return true
  const due = input.now.getTime() - generated >= input.intervalMinutes * 60_000
  return due && input.currentFingerprint !== input.lastFingerprint
}
