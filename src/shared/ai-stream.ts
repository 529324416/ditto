/**
 * Pure streaming parsers for the two supported wire formats.
 *
 * They intentionally carry no transport, timers or error classes so they can be
 * unit-tested without Electron or network access.
 */

import type { AiFinishReason, AiUsage } from './ai'

export interface AiStreamDelta {
  content?: string
  thinking?: string
  finishReason?: AiFinishReason
  usage?: AiUsage
  done?: boolean
  /** A provider-level error embedded in an otherwise successful stream. */
  error?: string
}

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
}

function mapFinishReason(value: unknown): AiFinishReason | undefined {
  if (value === 'stop' || value === 'end_turn') return 'stop'
  if (value === 'length' || value === 'max_tokens') return 'length'
  if (value === 'content_filter') return 'content_filter'
  if (value === 'tool_calls' || value === 'function_call') return 'tool_calls'
  return undefined
}

function mapUsage(input: unknown): AiUsage | undefined {
  const raw = asRecord(input)
  const prompt =
    typeof raw.prompt_tokens === 'number'
      ? raw.prompt_tokens
      : typeof raw.prompt_eval_count === 'number'
        ? raw.prompt_eval_count
        : undefined
  const completion =
    typeof raw.completion_tokens === 'number'
      ? raw.completion_tokens
      : typeof raw.eval_count === 'number'
        ? raw.eval_count
        : undefined
  if (prompt === undefined && completion === undefined) return undefined
  return { promptTokens: prompt ?? 0, completionTokens: completion ?? 0 }
}

/** Parse a `data:` SSE line. Returns null for comments, blank lines and events. */
export function parseOpenAiSseLine(line: string): AiStreamDelta | null {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith(':')) return null
  if (!trimmed.startsWith('data:')) return null
  const payload = trimmed.slice('data:'.length).trim()
  if (!payload) return null
  if (payload === '[DONE]') return { done: true }
  return parseOpenAiSseData(payload)
}

/** Parse one OpenAI-compatible streaming chunk payload. */
export function parseOpenAiSseData(payload: string): AiStreamDelta | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch {
    return null
  }
  const raw = asRecord(parsed)

  if (typeof raw.error === 'string') return { error: raw.error }
  const rawError = asRecord(raw.error)
  if (typeof rawError.message === 'string') return { error: rawError.message }

  const delta: AiStreamDelta = {}
  const usage = mapUsage(raw.usage)
  if (usage) delta.usage = usage

  const choices = Array.isArray(raw.choices) ? raw.choices : []
  const choice = asRecord(choices[0])
  const choiceDelta = asRecord(choice.delta)

  const content =
    typeof choiceDelta.content === 'string'
      ? choiceDelta.content
      : typeof choiceDelta.text === 'string'
        ? choiceDelta.text
        : undefined
  if (content) delta.content = content

  const thinking =
    typeof choiceDelta.reasoning_content === 'string'
      ? choiceDelta.reasoning_content
      : typeof choiceDelta.reasoning === 'string'
        ? choiceDelta.reasoning
        : typeof choiceDelta.thinking === 'string'
          ? choiceDelta.thinking
          : undefined
  if (thinking) delta.thinking = thinking

  const finishReason = mapFinishReason(choice.finish_reason)
  if (finishReason) delta.finishReason = finishReason

  if (!content && !thinking && !finishReason && !usage) return null
  return delta
}

/** Parse one Ollama `/api/chat` NDJSON line. */
export function parseOllamaStreamLine(line: string): AiStreamDelta | null {
  const trimmed = line.trim()
  if (!trimmed) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return null
  }
  const raw = asRecord(parsed)

  if (typeof raw.error === 'string') return { error: raw.error }

  const delta: AiStreamDelta = {}
  const message = asRecord(raw.message)
  if (typeof message.content === 'string' && message.content) delta.content = message.content
  if (typeof message.thinking === 'string' && message.thinking) delta.thinking = message.thinking

  const usage = mapUsage(raw)
  if (usage) delta.usage = usage

  if (raw.done === true) {
    delta.done = true
    delta.finishReason = mapFinishReason(raw.done_reason) ?? 'stop'
  }

  if (!delta.content && !delta.thinking && !delta.done && !delta.usage) return null
  return delta
}
