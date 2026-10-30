import type { AiTool } from '@shared/ai'

/** Renderer-side access to the AI tool layer. */
export function aiBridge(): AiTool {
  const bridge = window.ditto?.ai
  if (!bridge) throw new Error('AI bridge is unavailable')
  return bridge
}
