import type { Component } from 'vue'
import type { ModuleId } from '@shared/modules'
import type { ThemeId } from '@shared/theme'
import TodoBusinessView from '@renderer/views/todo/TodoBusinessView.vue'
import TodoSciFiView from '@renderer/views/todo/TodoSciFiView.vue'

/**
 * Module feature view contract.
 *
 * A module can provide a complete page for a theme. If no view exists for the
 * current theme, the normal module shell / shared placeholder is used instead.
 */
export interface ModuleFeature {
  views: Partial<Record<ThemeId, Component>>
}

const MODULE_FEATURES: Partial<Record<ModuleId, ModuleFeature>> = {
  tasks: {
    views: {
      business: TodoBusinessView,
      scifi: TodoSciFiView,
      // Hangar reuses the Business Tasks page under its own token contract
      // instead of maintaining a third copy of the task workflow.
      hangar: TodoBusinessView,
      // Ledger also runs the shared Business workflow under its own tokens.
      ledger: TodoBusinessView
    }
  }
}

export function moduleFeaturePage(moduleId: string, themeId: ThemeId): Component | undefined {
  const feature = MODULE_FEATURES[moduleId as ModuleId]
  return feature?.views[themeId]
}
