import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { isTodoTask } from './model'
import { buildTodoStats } from './stats'
import { useTodoStore } from './store'

/**
 * Store adapter for the global stats browser. Pure aggregation lives in
 * `stats.ts`; this only selects workspace data and keeps the date window fresh.
 */
export function useTodoStats() {
  const store = useTodoStore()
  const today = ref(new Date())
  let timer: ReturnType<typeof setInterval> | null = null

  onMounted(() => {
    timer = setInterval(() => {
      today.value = new Date()
    }, 60_000)
  })

  onBeforeUnmount(() => {
    if (timer) clearInterval(timer)
    timer = null
  })

  return computed(() =>
    buildTodoStats(store.state.projects, store.state.items.filter(isTodoTask), {
      endDate: today.value
    })
  )
}
