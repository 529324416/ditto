import { PANEL_IDS } from '@shared/panels'
import type { PanelDefinition } from '@renderer/tools/panels/registry'
import DraftPanel from './DraftPanel.vue'

/** First external panel: the Notes quick-capture draft window. */
export const notesDraftPanel: PanelDefinition = {
  id: PANEL_IDS.notesDraft,
  title: 'DRAFT',
  component: DraftPanel,
  preferredWidth: 480,
  preferredHeight: 460,
  minWidth: 360,
  minHeight: 280
}
