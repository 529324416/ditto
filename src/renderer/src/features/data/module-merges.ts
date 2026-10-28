export interface ModuleMergeDefinition {
  id: string
  merge(current: unknown, incoming: unknown): unknown
}

const definitions = new Map<string, ModuleMergeDefinition>()

export function registerModuleMerge(definition: ModuleMergeDefinition): void {
  definitions.set(definition.id, definition)
}

export function mergeModuleData(moduleId: string, current: unknown, incoming: unknown): unknown {
  const definition = definitions.get(moduleId)
  if (!definition) throw new Error(`Merge is not supported for module: ${moduleId}`)
  return definition.merge(current, incoming)
}
