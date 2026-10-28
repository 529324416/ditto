import { useTodoStore } from './store'
import { findModule } from '@renderer/data/modules'

export interface ModuleMetric {
  value: string
  unit?: string
  label: string
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * Resolves a module card metric. TODO metrics are real; the remaining module
 * metrics are still presentation fixtures until those features exist.
 */
export function useModuleMetrics(): (moduleId: string) => ModuleMetric {
  const { stats } = useTodoStore()

  return (moduleId: string): ModuleMetric => {
    if (moduleId === 'tasks') {
      return {
        value: pad(stats.value.open),
        unit: `/ ${pad(stats.value.total)}`,
        label: 'OPEN TASKS'
      }
    }

    const module = findModule(moduleId)
    return {
      value: module?.metric ?? '—',
      unit: module?.unit,
      label: module?.metricLabel ?? ''
    }
  }
}
