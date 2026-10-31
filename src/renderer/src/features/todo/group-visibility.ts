import type { TodoStatusFilter } from './model'

export interface TodoGroupProgress {
  total: number
  done: number
}

/**
 * Empty and fully completed TaskGroups are hidden by default. The DONE status
 * filter and the completed-day view explicitly ask for completed work, so their
 * finished groups stay visible; empty groups need the visibility toggle in every
 * view. Turning the toggle on overrides the structural hiding entirely.
 */
export function todoGroupIsHidden(
  progress: TodoGroupProgress | undefined,
  options: {
    status: TodoStatusFilter
    showFinished: boolean
    completedDay: string | null
  }
): boolean {
  if (options.showFinished) return false
  const total = progress?.total ?? 0
  const done = progress?.done ?? 0
  if (total === 0) return true
  if (done < total) return false
  return options.status !== 'done' && options.completedDay === null
}
