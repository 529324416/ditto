import {
  aiChatPanel,
  aiChatSettingsPanel
} from '@renderer/features/ai/chat/definition'
import { notesDraftPanel } from '@renderer/features/notes/draft-panel/definition'
import { notesPanel } from '@renderer/features/notes/panel/definition'
import { registerPanel } from '@renderer/tools/panels/registry'

/** Composition root for the panel entry: modules register their panels here. */
export function registerPanels(): void {
  registerPanel(notesDraftPanel)
  registerPanel(notesPanel)
  registerPanel(aiChatPanel)
  registerPanel(aiChatSettingsPanel)
}
