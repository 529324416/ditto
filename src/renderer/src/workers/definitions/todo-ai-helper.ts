import { aiBridge } from '@renderer/tools/ai'
import { readDocument, writeDocument } from '@renderer/tools/documents'
import { useTodoHealth } from '@renderer/features/todo/health/store'
import { localDateISO } from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import {
  TODO_BRIEF_PROMPT_VERSION,
  parseTodoBriefResponse,
  sanitizeTodoBriefContent,
  shouldGenerateTodoBrief,
  type TodoBriefContent,
  type TodoBriefContentMeta
} from '@renderer/features/todo/brief/model'
import { buildTodoBriefFingerprint } from '@renderer/features/todo/brief/fingerprint'
import { buildTodoBriefPrompt } from '@renderer/features/todo/brief/prompt'
import {
  buildTodoBriefSnapshot,
  defaultTodoBriefHeadline,
  headlineHasNumericClaim,
  type TodoBriefSnapshot
} from '@renderer/features/todo/brief/snapshot'
import type { WorkerRunner, WorkerRunContext, WorkerRunOutcome } from '../types'

const OUTPUT_KEY = 'todo-brief'
const OUTPUT_SCHEMA_VERSION = 2

interface HelperOutputDocument {
  schemaVersion: number
  content: TodoBriefContent | null
  lastGeneratedAt: string | null
  lastFingerprint: string | null
}

async function loadDocument(): Promise<HelperOutputDocument | null> {
  const document = await readDocument<HelperOutputDocument>(OUTPUT_KEY)
  if (!document) return null
  const data = document.data
  if (!data || data.schemaVersion !== OUTPUT_SCHEMA_VERSION) return null
  return data
}

async function loadOutput(): Promise<TodoBriefContent | null> {
  const data = await loadDocument()
  return sanitizeTodoBriefContent(data?.content)
}

async function saveOutput(
  content: TodoBriefContent,
  lastGeneratedAt: string,
  lastFingerprint: string
): Promise<void> {
  const data: HelperOutputDocument = {
    schemaVersion: OUTPUT_SCHEMA_VERSION,
    content,
    lastGeneratedAt,
    lastFingerprint
  }
  await writeDocument<HelperOutputDocument>(OUTPUT_KEY, JSON.parse(JSON.stringify(data)), {
    schemaVersion: OUTPUT_SCHEMA_VERSION
  })
}

function localBrief(snapshot: TodoBriefSnapshot, now: Date): TodoBriefContent {
  return {
    headline: '今天没有未完成任务',
    summary:
      snapshot.metrics.completedLast7 > 0
        ? `最近 7 天完成了 ${snapshot.metrics.completedLast7} 条任务。当前没有 open 任务，可以整理下一步，或者给自己留一点空档。`
        : '当前没有 open 任务。可以从项目里挑一件明天要推进的事，避免清单空转。',
    recommendations: [
      {
        title: '给下一步留一个明确的动作',
        reason: '当前没有 open 任务；补充一条具体的下一步，比保持空清单更有用。',
        taskIds: [],
        priority: 'normal'
      }
    ],
    reminders: [],
    generatedAt: now.toISOString(),
    briefDate: snapshot.today,
    providerId: 'local',
    model: 'local',
    source: 'local',
    promptVersion: TODO_BRIEF_PROMPT_VERSION,
    includedTaskCount: 0,
    omittedTaskCount: snapshot.omittedOpenTasks,
    parseFailed: false
  }
}

export const todoAiHelperRunner: WorkerRunner = {
  loadOutput,

  async run(context: WorkerRunContext): Promise<WorkerRunOutcome> {
    const todo = useTodoStore()
    if (!todo.state.loaded) {
      return {
        status: 'skipped',
        aiCalls: 0,
        providerId: null,
        model: null,
        promptTokens: 0,
        completionTokens: 0,
        message: 'TODO store is not loaded'
      }
    }

    const health = useTodoHealth()
    const now = new Date()
    const today = localDateISO(now)
    const snapshot = buildTodoBriefSnapshot({
      projects: todo.projects.value,
      nodes: todo.state.items,
      collections: todo.collections.value,
      tagTemplates: todo.tagTemplates.value,
      health: health.snapshots,
      today
    })
    const providerId = context.config.ai.providerId
    const model = context.config.ai.model?.trim() ?? ''
    const stored = await loadDocument()
    const previous = sanitizeTodoBriefContent(stored?.content)
    const fingerprint = await buildTodoBriefFingerprint({
      snapshot,
      providerId: providerId ?? 'unconfigured',
      model
    })
    const shouldGenerate = shouldGenerateTodoBrief({
      now,
      intervalMinutes: context.config.intervalMinutes,
      lastGeneratedAt: stored?.lastGeneratedAt ?? null,
      lastFingerprint: stored?.lastFingerprint ?? null,
      currentFingerprint: fingerprint,
      briefDate: previous?.briefDate ?? null,
      today,
      hasBrief: Boolean(previous),
      force: context.trigger === 'manual'
    })
    if (!shouldGenerate) {
      return {
        status: 'skipped',
        aiCalls: 0,
        providerId,
        model: model || null,
        promptTokens: 0,
        completionTokens: 0,
        message: 'No refresh needed'
      }
    }

    if (snapshot.metrics.openTasks === 0) {
      const content = localBrief(snapshot, now)
      const generatedAt = now.toISOString()
      await saveOutput(content, generatedAt, fingerprint)
      return {
        status: 'success',
        aiCalls: 0,
        providerId: 'local',
        model: 'local',
        promptTokens: 0,
        completionTokens: 0,
        message: 'No open tasks; local brief',
        output: content
      }
    }

    if (!providerId || !model) {
      return {
        status: 'error',
        aiCalls: 0,
        providerId: null,
        model: null,
        promptTokens: 0,
        completionTokens: 0,
        error: 'AI binding is not configured for this Worker.'
      }
    }

    const prompt = buildTodoBriefPrompt(snapshot)
    const response = await aiBridge().chat({
      requestId: context.requestId,
      providerId,
      consumerId: context.workerId,
      messages: prompt.messages,
      options: {
        model,
        temperature: 0.3,
        maxTokens: 4096,
        json: true,
        think: false
      }
    })

    if (!response.ok) {
      return {
        status:
          response.error.kind === 'aborted'
            ? 'aborted'
            : response.error.kind === 'quota'
              ? 'quota-exceeded'
              : 'error',
        aiCalls: response.error.kind === 'quota' || response.error.kind === 'aborted' ? 0 : 1,
        providerId,
        model,
        promptTokens: 0,
        completionTokens: 0,
        httpStatus: response.error.status,
        error: `${response.error.kind.toUpperCase()}: ${response.error.message}`
      }
    }

    if (!response.result.content.trim()) {
      return {
        status: 'error',
        aiCalls: 1,
        providerId,
        model,
        promptTokens: response.result.usage?.promptTokens ?? 0,
        completionTokens: response.result.usage?.completionTokens ?? 0,
        error:
          response.result.finishReason === 'length'
            ? 'AI output reached the length limit.'
            : 'AI returned no message content.'
      }
    }

    const generatedAt = new Date().toISOString()
    const meta: TodoBriefContentMeta = {
      generatedAt,
      briefDate: today,
      providerId,
      model,
      source: 'ai',
      includedTaskCount: prompt.includedTaskIds.size,
      omittedTaskCount: snapshot.omittedOpenTasks
    }
    const content = parseTodoBriefResponse(
      response.result.content,
      prompt.includedTaskIds,
      meta
    )
    if (!content.headline.trim() || headlineHasNumericClaim(content.headline)) {
      content.headline = defaultTodoBriefHeadline(snapshot)
    }
    await saveOutput(content, generatedAt, fingerprint)

    return {
      status: 'success',
      aiCalls: 1,
      providerId,
      model,
      promptTokens: response.result.usage?.promptTokens ?? 0,
      completionTokens: response.result.usage?.completionTokens ?? 0,
      message: content.parseFailed ? 'parse-failed; saved text fallback' : 'brief generated',
      output: content
    }
  }
}

export const todoAiHelperOutputKey = OUTPUT_KEY
