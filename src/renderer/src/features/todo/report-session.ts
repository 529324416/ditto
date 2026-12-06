import { ref } from 'vue'
import { localDateISO } from './model'

/**
 * The day REPORT is reviewing. It is created lazily on the first REPORT mount
 * in this app session and deliberately does not advance at midnight: a
 * late-night review keeps the previous day's paper, heatmap and timeline until
 * the user presses TODAY. App restart (and a fresh renderer) starts on the
 * current day.
 */
export const todoReportDate = ref<string | null>(null)

export function ensureTodoReportDate(): void {
  if (todoReportDate.value === null) todoReportDate.value = localDateISO()
}

export function resetTodoReportDateToToday(): void {
  todoReportDate.value = localDateISO()
}
