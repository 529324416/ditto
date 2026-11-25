import { PANEL_IDS } from '@shared/panels'
import type { PanelDefinition } from '@renderer/tools/panels/registry'
import AiChatPanel from './AiChatPanel.vue'

/** Floating AI chat surface: Header / message body / input area. */
export const aiChatPanel: PanelDefinition = {
  id: PANEL_IDS.aiChat,
  title: 'AI CHAT',
  component: AiChatPanel,
  preferredWidth: 620,
  preferredHeight: 820,
  minWidth: 420,
  minHeight: 520
}
