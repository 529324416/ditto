import { computed, ref } from 'vue'
import {
  buildTodoGantt,
  ganttAddDays,
  ganttToday,
  type GanttLengthMode
} from './gantt'
import { localDateISO, type TodoProject } from './model'
import { useTodoStore } from './store'

export type GanttPreset = 'this-month' | 'last-3' | 'this-year' | 'all'
export type GanttScope = 'all' | string

const lengthMode = ref<GanttLengthMode>('planned')
const scope = ref<GanttScope>('all')
const today = ganttToday()
const thisMonthStart = `${today.slice(0, 7)}-01`
const thisMonthEnd = monthEnd(thisMonthStart)
const startDate = ref(thisMonthStart)
const endDate = ref(thisMonthEnd)

function monthEnd(value: string): string {
  return ganttAddDays(monthOffset(value, 1), -1)
}

function monthOffset(value: string, offset: number): string {
  const year = Number(value.slice(0, 4))
  const month = Number(value.slice(5, 7))
  const date = new Date(year, month - 1 + offset, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
}

function projectOptions(projects: readonly TodoProject[]): TodoProject[] {
  return [...projects].sort(
    (a, b) =>
      Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)) ||
      a.title.localeCompare(b.title)
  )
}

function setRange(start: string, end: string): void {
  if (!start || !end) return
  if (start > end) {
    startDate.value = end
    endDate.value = start
    return
  }
  startDate.value = start
  endDate.value = end
}

export function useTodoGantt() {
  const store = useTodoStore()

  const data = computed(() =>
    buildTodoGantt(
      store.state.projects,
      store.taskNodes(),
      {
        mode: lengthMode.value,
        startDate: startDate.value,
        endDate: endDate.value,
        projectId: scope.value === 'all' ? null : scope.value
      }
    )
  )

  const options = computed(() => projectOptions(store.state.projects))
  const activeScope = computed(() =>
    options.value.find((project) => project.id === scope.value)
  )
  const dayWidth = computed(() => {
    const total = data.value.timeline.totalDays
    if (total <= 31) return 36
    if (total <= 62) return 16
    if (total <= 92) return 12
    if (total <= 183) return 7
    if (total <= 366) return 4
    return 2.5
  })
  const timelineWidth = computed(() => data.value.timeline.totalDays * dayWidth.value)
  const showDayNumbers = computed(() => dayWidth.value >= 18)
  const rangeLabel = computed(() => `${startDate.value} → ${endDate.value}`)

  function setLengthMode(next: GanttLengthMode): void {
    lengthMode.value = next
  }

  function setScope(next: string): void {
    if (next === 'all' || options.value.some((project) => project.id === next)) {
      scope.value = next
    }
  }

  function applyPreset(preset: GanttPreset): void {
    const current = ganttToday()
    if (preset === 'this-month') {
      const start = `${current.slice(0, 7)}-01`
      setRange(start, monthEnd(start))
      return
    }
    if (preset === 'last-3') {
      const start = monthOffset(current, -2)
      setRange(start, monthEnd(current))
      return
    }
    if (preset === 'this-year') {
      setRange(`${current.slice(0, 4)}-01-01`, `${current.slice(0, 4)}-12-31`)
      return
    }
    if (data.value.bounds) {
      setRange(data.value.bounds.startDate, data.value.bounds.endDate)
    } else {
      const start = `${current.slice(0, 7)}-01`
      setRange(start, monthEnd(start))
    }
  }

  function updateRange(nextStart: string, nextEnd: string): void {
    if (!nextStart || !nextEnd) return
    setRange(nextStart, nextEnd)
  }

  return {
    lengthMode,
    scope,
    startDate,
    endDate,
    data,
    options,
    activeScope,
    dayWidth,
    timelineWidth,
    showDayNumbers,
    rangeLabel,
    setLengthMode,
    setScope,
    applyPreset,
    updateRange,
    today: localDateISO()
  }
}
