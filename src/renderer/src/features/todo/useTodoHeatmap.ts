import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { buildTodoCompletionHeatmap } from './heatmap'
import { isTodoTask } from './model'
import { useTodoStore } from './store'

/**
 * Store adapter for the reusable completion heatmap. The pure builder lives in
 * `heatmap.ts`; this composable only selects tasks and keeps the 12-month
 * window current when the app stays open across midnight / a month boundary.
 */
export function useTodoCompletionHeatmap() {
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
    buildTodoCompletionHeatmap(store.state.items.filter(isTodoTask), {
      endDate: today.value
    })
  )
}
