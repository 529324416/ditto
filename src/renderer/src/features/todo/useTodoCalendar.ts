import { computed, ref } from 'vue'
import { buildTodoCalendar } from './calendar'
import { localDateISO } from './model'
import { useTodoStore } from './store'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

const initialToday = localDateISO()
const month = ref(initialToday.slice(0, 7))
const selectedDate = ref(initialToday)

export function useTodoCalendar() {
  const store = useTodoStore()

  const data = computed(() =>
    buildTodoCalendar(store.state.projects, store.taskNodes(), {
      month: month.value,
      selectedDate: selectedDate.value,
      today: localDateISO()
    })
  )

  function goMonth(delta: number): void {
    const year = Number(month.value.slice(0, 4))
    const monthIndex = Number(month.value.slice(5, 7)) - 1
    const next = new Date(year, monthIndex + delta, 1)
    const nextMonth = monthKey(next)
    month.value = nextMonth
    const now = localDateISO()
    selectedDate.value = nextMonth === now.slice(0, 7) ? now : `${nextMonth}-01`
  }

  function goToday(): void {
    const now = localDateISO()
    month.value = now.slice(0, 7)
    selectedDate.value = now
  }

  function selectDate(date: string): void {
    if (date.startsWith(month.value)) selectedDate.value = date
  }

  return {
    month,
    selectedDate,
    data,
    goMonth,
    goToday,
    selectDate
  }
}
