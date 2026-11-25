import { registerCommandProvider } from '@renderer/tools/commands'
import { notesCommands } from '@renderer/features/notes/commands'
import { filesCommands } from '@renderer/features/files/commands'
import { aiCommands } from '@renderer/features/ai/commands'
import { shellCommands } from './shell-commands'

/**
 * Composition root for builtin commands. It is the only file that imports both
 * the command tool and module manifests; the tool itself stays module-agnostic
 * and a future Scripts module plugs in through the same provider contract.
 */
export function registerBuiltinCommands(): void {
  registerCommandProvider({ id: 'shell', list: () => [...shellCommands] })
  registerCommandProvider({ id: 'notes', list: () => [...notesCommands] })
  registerCommandProvider({ id: 'files', list: () => [...filesCommands] })
  registerCommandProvider({ id: 'ai', list: () => [...aiCommands] })
}
