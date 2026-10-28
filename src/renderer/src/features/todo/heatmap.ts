import { localDateISO, type TodoTask } from './model'

const MONTH_LABELS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC'
] as const

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4

export interface HeatmapDay {
  date: string
  day: number
  count: number
  level: HeatmapLevel
  future: boolean
}

export interface HeatmapMonth {
  key: string
  label: string
  year: number
  month: number
  total: number
  weekCount: number
  days: HeatmapDay[]
}

export interface CompletionHeatmapData {
  months: HeatmapMonth[]
  total: number
  maxDaily: number
  startDate: string
  endDate: string
}

export interface CompletionHeatmapOptions {
  months?: number
  endDate?: Date
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function dateKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad(monthIndex + 1)}-${pad(day)}`
}

function heatLevel(count: number, maxDaily: number): HeatmapLevel {
  if (count <= 0) return 0
  const ratio = count / maxDaily
  return Math.max(1, Math.min(4, Math.ceil(Math.sqrt(ratio) * 4))) as HeatmapLevel
}

/**
 * Builds the reusable completion heatmap data for a set of tasks.
 *
 * The window ends at the current local date and spans the trailing N calendar
 * months (12 by default). Each month starts at day 1 and fills consecutive
 * 7-day columns; months are not weekday-aligned. Tasks are counted by
 * `completedDate`, so with the current model a reopened task disappears from
 * the heatmap again.
 */
export function buildTodoCompletionHeatmap(
  tasks: readonly TodoTask[],
  options: CompletionHeatmapOptions = {}
): CompletionHeatmapData {
  const monthCount = Math.max(1, Math.floor(options.months ?? 12))
  const rawEndDate = options.endDate ?? new Date()
  const endDate = new Date(
    rawEndDate.getFullYear(),
    rawEndDate.getMonth(),
    rawEndDate.getDate()
  )
  const endDateKey = localDateISO(endDate)
  const endYear = endDate.getFullYear()
  const endMonth = endDate.getMonth()
  const startMonthDate = new Date(endYear, endMonth - (monthCount - 1), 1)
  const startDateKey = localDateISO(startMonthDate)
  const counts = new Map<string, number>()

  for (const task of tasks) {
    const date = task.completedDate
    if (!date || date < startDateKey || date > endDateKey) continue
    counts.set(date, (counts.get(date) ?? 0) + 1)
  }

  let maxDaily = 1
  for (const count of counts.values()) {
    if (count > maxDaily) maxDaily = count
  }

  const months: HeatmapMonth[] = []
  let total = 0

  for (let offset = 0; offset < monthCount; offset++) {
    const monthDate = new Date(startMonthDate.getFullYear(), startMonthDate.getMonth() + offset, 1)
    const year = monthDate.getFullYear()
    const month = monthDate.getMonth()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const weekCount = Math.ceil(daysInMonth / 7)
    const days: HeatmapDay[] = []
    let monthTotal = 0

    for (let day = 1; day <= daysInMonth; day++) {
      const date = dateKey(year, month, day)
      const count = counts.get(date) ?? 0
      monthTotal += count
      days.push({
        date,
        day,
        count,
        level: heatLevel(count, maxDaily),
        future: date > endDateKey
      })
    }

    total += monthTotal
    months.push({
      key: `${year}-${pad(month + 1)}`,
      label: `${MONTH_LABELS[month]} '${String(year).slice(-2)}`,
      year,
      month,
      total: monthTotal,
      weekCount,
      days
    })
  }

  return {
    months,
    total,
    maxDaily,
    startDate: startDateKey,
    endDate: endDateKey
  }
}
