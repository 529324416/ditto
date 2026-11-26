import type { Component } from 'vue'
import {
  Activity,
  Bell,
  FileText,
  FolderOpen,
  ListChecks,
  Terminal,
  Timer
} from '@lucide/vue'
import {
  MODULE_DEFINITIONS,
  modulePath,
  type ModuleDefinition,
  type ModuleId
} from '@shared/modules'

/**
 * Presentation metadata is deliberately separate from the domain registry.
 * Metrics below are demo fixtures for the current shell, not domain truth.
 */
export interface ModulePresentation {
  index: string
  icon: Component
  metric: string
  unit?: string
  metricLabel: string
}

export interface DittoModule extends Omit<ModuleDefinition, 'id'> {
  id: string
  index: string
  icon: Component
  metric: string
  unit?: string
  metricLabel: string
}

const MODULE_PRESENTATION: Record<ModuleId, ModulePresentation> = {
  tasks: {
    index: '01',
    icon: ListChecks,
    metric: '02',
    unit: '/ 05',
    metricLabel: "TODAY'S FOCUS"
  },
  reminders: {
    index: '02',
    icon: Bell,
    metric: '03',
    metricLabel: 'UPCOMING'
  },
  notes: {
    index: '03',
    icon: FileText,
    metric: '12',
    metricLabel: 'ENTRIES'
  },
  focus: {
    index: '04',
    icon: Timer,
    metric: '06.9',
    unit: '/ 08H',
    metricLabel: 'FOCUS TODAY'
  },
  files: {
    index: '05',
    icon: FolderOpen,
    metric: '—',
    metricLabel: 'ASSETS'
  },
  system: {
    index: '06',
    icon: Activity,
    metric: '47.8',
    unit: '%',
    metricLabel: 'SYSTEM LOAD'
  },
  scripts: {
    index: '07',
    icon: Terminal,
    metric: '—',
    metricLabel: 'SCRIPTS'
  }
}

export const MODULES: readonly DittoModule[] = MODULE_DEFINITIONS.map((module) => ({
  ...module,
  ...MODULE_PRESENTATION[module.id]
}))

export function findModule(id: string): DittoModule | undefined {
  return MODULES.find((module) => module.id === id)
}

export { modulePath }
export type { ModuleDefinition, ModuleId }
