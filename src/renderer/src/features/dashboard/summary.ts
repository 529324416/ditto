import type { Component } from 'vue'
import DashboardTaskFocusWidget from '@renderer/views/dashboards/widgets/DashboardTaskFocusWidget.vue'
import DashboardTodoBriefWidget from '@renderer/views/dashboards/widgets/DashboardTodoBriefWidget.vue'

export type DashboardWidgetVariant = 'business' | 'scifi'

export interface DashboardSummaryWidgetProps {
  variant: DashboardWidgetVariant
}

/**
 * A module-owned Dashboard summary widget. The Dashboard only chooses the slot
 * and variant; module data, loading and empty states stay inside the widget.
 * Hot can register its own summary here later without changing the host.
 */
export interface DashboardSummaryWidgetDefinition {
  id: string
  moduleId: string
  label: string
  component: Component
}

export const DASHBOARD_SUMMARY_WIDGETS: DashboardSummaryWidgetDefinition[] = [
  {
    id: 'tasks-focus',
    moduleId: 'tasks',
    label: 'TASK FOCUS',
    component: DashboardTaskFocusWidget
  },
  {
    id: 'tasks-brief',
    moduleId: 'tasks',
    label: 'TODAY BRIEF',
    component: DashboardTodoBriefWidget
  }
]

export function dashboardSummaryWidget(
  id: string
): DashboardSummaryWidgetDefinition | null {
  return DASHBOARD_SUMMARY_WIDGETS.find((widget) => widget.id === id) ?? null
}
