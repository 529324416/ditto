import { migrateModuleBundle } from '@renderer/features/data/module-migrations'
import { mergeModuleData } from '@renderer/features/data/module-merges'
import { readDocument } from '@renderer/tools/documents'
import type { ModuleBackupEntry, ModuleBundle } from '@shared/workspace'
import '@renderer/features/todo/merge'
import '@renderer/features/todo/migration'

interface ModuleDataLifecycle {
  reloadModule?: (moduleId: string) => Promise<void>
}

let lifecycle: ModuleDataLifecycle = {}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Module data operation failed'
}

export function setModuleDataLifecycle(next: ModuleDataLifecycle): void {
  lifecycle = next
}

export async function exportModuleData(moduleId: string): Promise<boolean> {
  if (!window.ditto?.moduleData) throw new Error('Module data bridge is unavailable')
  const result = await window.ditto.moduleData.export(moduleId)
  if (result.canceled) return false
  if (result.error) throw new Error(result.error)
  return true
}

export async function importModuleData(moduleId: string): Promise<boolean> {
  if (!window.ditto?.moduleData) throw new Error('Module data bridge is unavailable')
  const picked = await window.ditto.moduleData.pickImport()
  if (picked.canceled) return false
  if (picked.error) throw new Error(picked.error)

  const bundle = migrateModuleBundle(picked.bundle)
  if (bundle.module.id !== moduleId) {
    throw new Error(`This file contains "${bundle.module.id}", not "${moduleId}"`)
  }

  const mode = await window.ditto.moduleData.chooseImportMode(moduleId)
  if (!mode) return false

  let finalBundle: ModuleBundle = bundle
  if (mode === 'merge') {
    const current = await readDocument(moduleId)
    const mergedData = mergeModuleData(moduleId, current?.data, bundle.module.data)
    finalBundle = {
      ...bundle,
      module: {
        ...bundle.module,
        updatedAt: new Date().toISOString(),
        data: mergedData
      }
    }
  }

  const result = await window.ditto.moduleData.importBundle(finalBundle)
  if (result.canceled) return false
  if (result.error) throw new Error(result.error)

  await lifecycle.reloadModule?.(moduleId)
  return true
}

export async function listModuleBackups(): Promise<ModuleBackupEntry[]> {
  if (!window.ditto?.moduleData) throw new Error('Module data bridge is unavailable')
  return window.ditto.moduleData.listBackups()
}

export async function restoreModuleBackup(fileName: string): Promise<boolean> {
  if (!window.ditto?.moduleData) throw new Error('Module data bridge is unavailable')
  const result = await window.ditto.moduleData.restoreBackup(fileName)
  if (result.canceled) return false
  if (result.error) throw new Error(result.error)
  if (!result.moduleId) throw new Error('Restored module id is missing')
  await lifecycle.reloadModule?.(result.moduleId)
  return true
}

export function moduleDataErrorMessage(error: unknown): string {
  return messageOf(error)
}
