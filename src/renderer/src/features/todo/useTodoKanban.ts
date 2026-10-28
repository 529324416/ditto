import { computed } from 'vue'
import { buildTodoKanban } from './kanban'
import { localDateISO } from './model'
import { useTodoStore } from './store'

export function useTodoKanban() {
  const store = useTodoStore()
  const data = computed(() =>
    buildTodoKanban(store.state.projects, store.taskNodes(), localDateISO())
  )
  return { data }
}
