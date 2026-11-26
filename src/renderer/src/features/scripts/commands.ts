import type { CommandDefinition } from '@renderer/tools/commands'
import {
  registerCommandProvider,
  syncGlobalCommands,
  unregisterCommandProvider
} from '@renderer/tools/commands'
import { scriptCommandId, type ScriptEntry } from '@shared/scripts'
import { onScriptsChanged, refreshScripts, useScripts } from './store'

const PROVIDER_ID = 'scripts'
let started = false

function toCommand(script: ScriptEntry): CommandDefinition {
  return {
    id: scriptCommandId(script.id),
    origin: 'user',
    runtime: 'main',
    title: script.name,
    description: script.description || 'User script',
    source: 'scripts',
    group: 'MODULES',
    meta: `${script.engine.toUpperCase()} · SCRIPT`,
    icon: 'terminal',
    keywords: ['script', '脚本', script.name, script.engine],
    defaultBinding: null,
    defaultScope: 'system',
    scopes: ['app', 'system'],
    reveal: 'silent'
  }
}

/**
 * Only trusted, deployed scripts are listed. An unknown script therefore has no
 * palette entry and its binding cannot be recorded — the hotkey table is built
 * from this same catalog.
 */
function definitions(): CommandDefinition[] {
  const scripts = useScripts()
  return scripts.entries
    .filter((entry) => entry.trust === 'trusted' && entry.script.deploy)
    .map((entry) => toCommand(entry.script))
}

export function refreshScriptCommandProvider(): void {
  unregisterCommandProvider(PROVIDER_ID)
  registerCommandProvider({ id: PROVIDER_ID, list: definitions })
}

/**
 * Loads the script catalog before the first `hydrateCommandSystem()` sync, so a
 * saved script shortcut is not dropped by the boot-time global table rebuild.
 */
export async function startScriptCommands(): Promise<void> {
  if (started) return
  started = true
  await refreshScripts()
  registerCommandProvider({ id: PROVIDER_ID, list: definitions })
  onScriptsChanged(() => {
    refreshScriptCommandProvider()
    void syncGlobalCommands()
  })
}
