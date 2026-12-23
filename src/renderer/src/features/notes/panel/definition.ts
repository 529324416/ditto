import { defineAsyncComponent } from 'vue'
import { PANEL_IDS } from '@shared/panels'
import type { PanelDefinition } from '@renderer/tools/panels/registry'

/**
 * Detached Notes browser. Lazy-loaded so the draft / AI panel windows do not
 * pull the full Notes store, Canvas / Timeline and PDF renderers into their
 * entry bundles.
 */
export const notesPanel: PanelDefinition = {
  id: PANEL_IDS.notesPanel,
  title: 'NOTES',
  component: defineAsyncComponent(() => import('./NotesBrowserPanel.vue')),
  preferredWidth: 1040,
  preferredHeight: 820,
  minWidth: 560,
  minHeight: 420
}
