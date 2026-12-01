import type { AiProviderId } from '../../../../shared/ai'
import type { AiService } from '../service'

/** First-round excerpt used to name a session; null when it is not eligible. */
export interface AiSessionTitleSeed {
  /** Current title; automatic naming only replaces the default one. */
  title: string
  providerId: AiProviderId
  model: string
  user: string
  assistant: string
}

export const DEFAULT_AI_SESSION_TITLE = 'New session'

const TITLE_MAX_LENGTH = 60

const TITLE_PROMPT = [
  'You name chat sessions.',
  'Read the first user message and the assistant reply, then answer with a short',
  'title of at most 8 words in the language of the user message.',
  'Reply with the title only: no quotes, no markdown, no trailing punctuation.'
].join(' ')

export function isDefaultSessionTitle(title: string): boolean {
  const value = title.trim()
  return !value || value.toLowerCase() === DEFAULT_AI_SESSION_TITLE.toLowerCase()
}

/** Normalizes whatever the model wrote into one short single-line title. */
export function sanitizeGeneratedTitle(raw: string): string {
  const firstLine = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  if (!firstLine) return ''
  let text = firstLine
    .replace(/^#{1,6}\s+/, '')
    .replace(/^[-*+]\s+/, '')
    .replace(/^(?:title|session title)\s*[:：]\s*/i, '')
    .replace(/^["'“”‘’「」『』]+/, '')
    .replace(/["'“”‘’「」『』]+$/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.。,，;；:：!！?？]+$/, '')
    .trim()
  if (text.length > TITLE_MAX_LENGTH) text = text.slice(0, TITLE_MAX_LENGTH).trim()
  return text
}

/**
 * Runs one stateless completion through the session's own provider / model and
 * returns a sanitized title, or `''` when the model call failed. Failures are
 * swallowed on purpose: naming a session must never surface a chat error.
 */
export async function generateSessionTitle(
  ai: AiService,
  seed: AiSessionTitleSeed
): Promise<string> {
  const result = await ai.chat(
    {
      requestId: `session-title-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      providerId: seed.providerId,
      messages: [
        { role: 'system', content: TITLE_PROMPT },
        {
          role: 'user',
          content: `User message:\n${seed.user}\n\nAssistant reply:\n${seed.assistant}`
        }
      ],
      options: { model: seed.model }
    },
    () => undefined
  )
  if (!result.ok) return ''
  return sanitizeGeneratedTitle(result.result.content)
}
