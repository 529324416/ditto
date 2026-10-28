import { computed } from 'vue'
import { localDateISO } from './model'
import { buildTodoFocus } from './focus'
import { useTodoStore } from './store'

export function useTodoFocus() {
  const store = useTodoStore()
  const data = computed(() =>
    buildTodoFocus(store.state.projects, store.taskNodes(), localDateISO())
  )
  return { data }
}
