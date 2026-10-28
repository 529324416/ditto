import {
  isModuleBundle,
  isWorkspaceBundle,
  type ModuleBundle,
  type WorkspaceBundle
} from '@shared/workspace'

export interface ModuleMigrationStep {
  from: number
  to: number
  migrate(data: unknown): unknown
}

export interface ModuleMigrationDefinition {
  id: string
  currentVersion: number
  steps: readonly ModuleMigrationStep[]
  normalize(data: unknown): unknown
}

const definitions = new Map<string, ModuleMigrationDefinition>()

export function registerModuleMigration(definition: ModuleMigrationDefinition): void {
  definitions.set(definition.id, definition)
}

export function getModuleMigration(id: string): ModuleMigrationDefinition | null {
  return definitions.get(id) ?? null
}

export function migrateModuleDocument(
  moduleId: string,
  schemaVersion: number,
  data: unknown
): { schemaVersion: number; data: unknown } {
  const definition = definitions.get(moduleId)
  if (!definition) throw new Error(`Unsupported module: ${moduleId}`)
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1) {
    throw new Error(`Invalid schema version for module ${moduleId}`)
  }
  if (schemaVersion > definition.currentVersion) {
    throw new Error(
      `${moduleId} was created by a newer version of Ditto (schema ${schemaVersion})`
    )
  }

  let version = schemaVersion
  let payload = data
  while (version < definition.currentVersion) {
    const step = definition.steps.find((candidate) => candidate.from === version)
    if (!step) throw new Error(`No migration path for ${moduleId} schema ${version}`)
    payload = step.migrate(payload)
    version = step.to
  }

  return {
    schemaVersion: definition.currentVersion,
    data: definition.normalize(payload)
  }
}

export function migrateWorkspaceBundle(value: unknown): WorkspaceBundle {
  if (!isWorkspaceBundle(value)) throw new Error('Unsupported workspace file')

  const modules = value.modules.map((module) => {
    const migrated = migrateModuleDocument(module.id, module.schemaVersion, module.data)
    return {
      ...module,
      schemaVersion: migrated.schemaVersion,
      data: migrated.data
    }
  })

  return { ...value, modules }
}

export function migrateModuleBundle(value: unknown): ModuleBundle {
  if (!isModuleBundle(value)) throw new Error('Unsupported module file')
  const migrated = migrateModuleDocument(
    value.module.id,
    value.module.schemaVersion,
    value.module.data
  )
  return {
    ...value,
    module: {
      ...value.module,
      schemaVersion: migrated.schemaVersion,
      data: migrated.data
    }
  }
}
