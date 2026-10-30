import { TODO_BRIEF_PROMPT_VERSION } from './model'
import type { TodoBriefSnapshot } from './snapshot'

export interface TodoBriefFingerprintInput {
  snapshot: TodoBriefSnapshot
  providerId: string
  model: string
  promptVersion?: number
}

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Fingerprints exactly what the model is about to see. UI-only state (filters,
 * active project, collapsed groups) never enters this value, so switching views
 * cannot trigger a regeneration.
 */
export async function buildTodoBriefFingerprint(
  input: TodoBriefFingerprintInput
): Promise<string> {
  const canonical = JSON.stringify({
    promptVersion: input.promptVersion ?? TODO_BRIEF_PROMPT_VERSION,
    providerId: input.providerId,
    model: input.model,
    snapshot: input.snapshot
  })
  return sha256Hex(canonical)
}

/** Exposed for unit tests and diagnostics. */
export const todoBriefSha256Hex = sha256Hex
