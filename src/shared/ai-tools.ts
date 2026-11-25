/**
 * Tool scope for one AI Configure / Session.
 *
 * Names are wireclaw's model-facing names (`<provider>__<tool>`). Patterns may
 * end with `*` to allow a prefix. Omitted fields mean "no restriction"; an empty
 * array means "nothing allowed".
 */
export interface AiToolScope {
  providers?: readonly string[]
  tools?: readonly string[]
  deny?: readonly string[]
}

function matchesPattern(name: string, pattern: string): boolean {
  if (pattern.endsWith('*')) return name.startsWith(pattern.slice(0, -1))
  return name === pattern
}

function matchesAny(name: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => matchesPattern(name, pattern))
}

export function toolProviderOf(name: string): string {
  const index = name.indexOf('__')
  return index < 0 ? '' : name.slice(0, index)
}

export function isAiToolAllowed(name: string, scope: AiToolScope | null | undefined): boolean {
  if (!scope) return true
  if (scope.deny && matchesAny(name, scope.deny)) return false

  if (scope.providers !== undefined) {
    const provider = toolProviderOf(name)
    if (!scope.providers.some((entry) => entry === provider || entry === '*')) return false
  }

  if (scope.tools !== undefined && !matchesAny(name, scope.tools)) return false
  return true
}
