import { computed, nextTick, reactive, ref, watch } from 'vue'
import {
  isTodoGroup,
  isTodoTask,
  isValidDueDate,
  todoPriorityLabel,
  type NewTodoInput,
  type TodoNode,
  type TodoPriority,
  type TodoPriorityFilter as TodoPriorityFilterValue,
  type TodoStatusFilter,
  type TodoTag,
  type TodoTask
} from './model'
import { findTag } from './tag-templates'
import { useTodoStore } from './store'

export type TodoFilter = TodoStatusFilter
export type TodoPriorityFilter = TodoPriorityFilterValue

export interface TodoRow {
  node: TodoNode
  depth: number
  hasChildren: boolean
  collapsed: boolean
  groupTotal: number
  groupComplete: boolean
  tags: TodoTag[]
}

export type TodoDropMode = 'before' | 'after' | 'inside' | 'root'

export interface TodoDropTarget {
  id: string | null
  mode: TodoDropMode
}

interface FilteredNode {
  node: TodoNode
  children: FilteredNode[]
}

function cssEscape(value: string): string {
  const escape = (globalThis as { CSS?: { escape?: (input: string) => string } }).CSS?.escape
  return escape ? escape(value) : value.replace(/["\\]/g, '\\$&')
}

export function useTodoView() {
  const store = useTodoStore()
  const { state } = store

  // The persisted document filter is the single source of truth, so a filter
  // change is written back to todos.json and restored after an app restart.
  const filter = computed<TodoStatusFilter>({
    get: () => state.filter.status,
    set: (value) => store.updateFilter({ status: value })
  })
  const priorityFilter = computed<TodoPriorityFilterValue>({
    get: () => state.filter.priority,
    set: (value) => store.updateFilter({ priority: value })
  })
  const query = computed<string>({
    get: () => state.filter.query,
    set: (value) => store.updateFilter({ query: value })
  })

  const selectedId = ref<string | null>(null)
  const listRef = ref<HTMLElement | null>(null)
  const formError = ref<string | null>(null)
  const draggingId = ref<string | null>(null)
  const dropTarget = ref<TodoDropTarget | null>(null)
  let draftNodeId: string | null = null

  const draft = reactive({
    title: '',
    notes: '',
    priority: 'normal' as TodoPriority,
    dueStartDate: '',
    dueDate: ''
  })

  const filtersActive = computed(
    () =>
      query.value.trim().length > 0 ||
      filter.value !== 'all' ||
      priorityFilter.value !== 'all'
  )

  const filterLabel = computed(() =>
    filter.value === 'all' ? 'ALL' : filter.value.toUpperCase()
  )
  const priorityFilterLabel = computed(() =>
    priorityFilter.value === 'all' ? 'ALL' : priorityFilter.value.toUpperCase()
  )
  const queryFilterLabel = computed(() => query.value.trim() || 'NONE')
  const activeFilterCount = computed(
    () =>
      (filter.value !== 'all' ? 1 : 0) +
      (priorityFilter.value !== 'all' ? 1 : 0) +
      (query.value.trim() ? 1 : 0)
  )

  function nodeMatchesText(node: TodoNode, ignoreQuery: boolean): boolean {
    if (ignoreQuery) return true
    const term = query.value.trim().toLowerCase()
    if (!term) return true
    return `${node.title} ${node.notes}`.toLowerCase().includes(term)
  }

  const visibleRows = computed<TodoRow[]>(() => {
    const children = store.childrenByParent.value
    const groupStats = store.groupStats.value
    const hasPriorityFilter = priorityFilter.value !== 'all'
    const hasTextFilter = query.value.trim().length > 0
    const noStatusOrPriorityFilter = filter.value === 'all' && !hasPriorityFilter

    const build = (node: TodoNode, ignoreQuery: boolean): FilteredNode | null => {
      const textMatch = nodeMatchesText(node, ignoreQuery)

      if (isTodoTask(node)) {
        if (!textMatch) return null
        if (filter.value === 'open' && node.status !== 'open') return null
        if (filter.value === 'done' && node.status !== 'done') return null
        if (hasPriorityFilter && node.priority !== priorityFilter.value) return null
        return { node, children: [] }
      }

      // Groups are structure, not tasks: the status filter (ALL / OPEN / DONE)
      // never hides them, so an empty group or a fully completed group stays in
      // the list. Only the task-level filters (priority, text search) can prune
      // a group, and only when neither it nor its descendants match.
      const ignoreQueryForChildren = ignoreQuery || (textMatch && noStatusOrPriorityFilter)
      const childResults = (children.get(node.id) ?? [])
        .map((child) => build(child, ignoreQueryForChildren))
        .filter((child): child is FilteredNode => Boolean(child))

      if (hasPriorityFilter && childResults.length === 0) return null
      if (hasTextFilter && !textMatch && childResults.length === 0) return null
      return { node, children: childResults }
    }

    const roots = (children.get(null) ?? [])
      .filter((node) => node.projectId === store.state.activeProjectId)
      .map((node) => build(node, false))
      .filter((node): node is FilteredNode => Boolean(node))

    const rows: TodoRow[] = []
    const flatten = (filtered: FilteredNode, depth: number): void => {
      const node = filtered.node
      const group =
        isTodoGroup(node) && groupStats.get(node.id) ? groupStats.get(node.id) : undefined
      // Collapsing is a user action and stays available while filters are active;
      // filters only expand groups when they change (see the watcher below).
      const collapsed = isTodoGroup(node) && store.isNodeCollapsed(node.id)
      rows.push({
        node,
        depth,
        hasChildren: filtered.children.length > 0,
        collapsed,
        groupTotal: group?.total ?? 0,
        groupComplete: Boolean(group && group.total > 0 && group.done === group.total),
        tags: isTodoTask(node)
          ? node.tagIds
              .map((id) => findTag(store.tagTemplates.value, id))
              .filter((tag): tag is TodoTag => Boolean(tag))
          : []
      })
      if (!collapsed) {
        for (const child of filtered.children) flatten(child, depth + 1)
      }
    }

    for (const root of roots) flatten(root, 0)
    return rows
  })

  const selected = computed(
    () => state.items.find((node) => node.id === selectedId.value) ?? null
  )
  const selectedIsGroup = computed(() => Boolean(selected.value && isTodoGroup(selected.value)))
  const selectedGroupTotal = computed(() =>
    selected.value && isTodoGroup(selected.value)
      ? (store.groupStats.value.get(selected.value.id)?.total ?? 0)
      : 0
  )

  const syncLabel = computed(() => {
    if (state.loading) return 'READING LOCAL'
    if (state.saving) return 'SAVING'
    if (state.error) return 'LOCAL / ERROR'
    if (state.lastSavedAt) return 'SAVED'
    return state.loaded ? 'LOCAL / READY' : 'WAITING'
  })

  watch(
    selected,
    (node) => {
      draftNodeId = node?.id ?? null
      formError.value = null
      if (!node) {
        draft.title = ''
        draft.notes = ''
        draft.priority = 'normal'
        draft.dueStartDate = ''
        draft.dueDate = ''
        return
      }
      draft.title = node.title
      draft.notes = node.notes
      draft.priority = isTodoTask(node) ? node.priority : 'normal'
      draft.dueStartDate = isTodoTask(node) ? (node.dueStartDate ?? '') : ''
      draft.dueDate = isTodoTask(node) ? (node.dueDate ?? '') : ''
    },
    { immediate: true }
  )

  watch(visibleRows, (rows) => {
    const id = selectedId.value
    if (!id) return
    if (rows.some((row) => row.node.id === id)) return
    // Completing a task while an OPEN filter is active removes the row from the
    // list. Keep the selection so the read-only completed card stays visible
    // until the user selects something else or the node is gone.
    const node = store.nodeById.value.get(id)
    if (node && isTodoTask(node) && node.status === 'done') return
    selectedId.value = null
  })

  watch(
    () => `${state.filter.status}|${state.filter.priority}|${state.filter.query}`,
    () => {
      // A filter change reveals matches once; after that the user can collapse a
      // group again even while the filter stays active.
      store.expandAllGroups()
    }
  )

  watch(
    () => store.state.activeProjectId,
    () => {
      selectedId.value = null
      formError.value = null
    }
  )

  function setFilter(next: TodoFilter): void {
    filter.value = next
  }

  function setPriorityFilter(next: TodoPriorityFilter): void {
    priorityFilter.value = next
  }

  function resetView(): void {
    store.resetFilter()
  }

  function selectNode(id: string): void {
    selectedId.value = id
  }

  function toggleGroup(id: string): void {
    store.toggleGroupCollapsed(id)
  }

  function endDrag(): void {
    draggingId.value = null
    dropTarget.value = null
  }

  function startDrag(event: DragEvent, id: string): void {
    if (store.activeProjectArchived.value) return
    if (!store.nodeById.value.get(id)) return
    draggingId.value = id
    dropTarget.value = null
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', id)
      event.dataTransfer.setData('application/x-ditto-todo', id)
    }
  }

  /**
   * Scrolls a long list while a row is dragged near its top or bottom edge.
   * Chromium only auto-scrolls when the pointer stays inside the scrollable
   * element, which is not the case once the drag hint covers the list bottom.
   */
  function onListDragOver(event: DragEvent): void {
    if (!draggingId.value) return
    const list = listRef.value
    if (!list) return
    const maxScroll = list.scrollHeight - list.clientHeight
    if (maxScroll <= 0) return

    const rect = list.getBoundingClientRect()
    const edge = 48
    let step = 0
    if (event.clientY < rect.top + edge) {
      step = -Math.ceil((rect.top + edge - event.clientY) / 5)
    } else if (event.clientY > rect.bottom - edge) {
      step = Math.ceil((event.clientY - (rect.bottom - edge)) / 5)
    }
    if (step === 0) return
    list.scrollTop = Math.min(maxScroll, Math.max(0, list.scrollTop + step))
  }

  const draggingIsNested = computed(() => {
    const id = draggingId.value
    if (!id) return false
    return Boolean(store.nodeById.value.get(id)?.parentId)
  })

  function dragOverRow(event: DragEvent, row: TodoRow): void {
    const id = draggingId.value
    if (!id) return
    if (id === row.node.id) {
      dropTarget.value = null
      return
    }
    const element = event.currentTarget as HTMLElement | null
    if (!element) return

    const rect = element.getBoundingClientRect()
    const ratio = (event.clientY - rect.top) / Math.max(rect.height, 1)
    const group = isTodoGroup(row.node)
    const mode: TodoDropMode =
      group && ratio > 0.28 && ratio < 0.72
        ? 'inside'
        : ratio < 0.5
          ? 'before'
          : 'after'
    const parentId = mode === 'inside' ? row.node.id : row.node.parentId

    if (!store.canMoveNode(id, parentId)) {
      dropTarget.value = null
      return
    }

    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    dropTarget.value = { id: row.node.id, mode }
  }

  function dropOnRow(event: DragEvent, row: TodoRow): void {
    const id = draggingId.value
    if (!id) return
    event.preventDefault()
    if (id === row.node.id) {
      endDrag()
      return
    }
    const mode = dropTarget.value?.id === row.node.id ? dropTarget.value.mode : 'before'

    if (mode === 'inside') {
      store.moveNode(id, row.node.id, null)
    } else {
      const parentId = row.node.parentId
      let beforeId: string | null = row.node.id
      if (mode === 'after') {
        const siblings = store.childrenByParent.value.get(parentId) ?? []
        const index = siblings.findIndex((sibling) => sibling.id === row.node.id)
        beforeId = siblings[index + 1]?.id ?? null
      }
      store.moveNode(id, parentId, beforeId)
    }
    endDrag()
  }

  function dragOverRoot(event: DragEvent): void {
    const id = draggingId.value
    if (!id) return
    if (!store.canMoveNode(id, null)) {
      dropTarget.value = null
      return
    }
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    dropTarget.value = { id: null, mode: 'root' }
  }

  function dropOnRoot(event: DragEvent): void {
    const id = draggingId.value
    if (!id) return
    event.preventDefault()
    store.moveNode(id, null, null)
    endDrag()
  }

  function createNode(input: NewTodoInput): boolean {
    formError.value = null
    if (!state.loaded) {
      formError.value = 'Local store is still loading.'
      return false
    }
    if (store.activeProjectArchived.value) {
      formError.value = 'This project is archived. Restore it before adding tasks.'
      return false
    }
    const node = store.createNode(input)
    if (!node) {
      formError.value = 'Task title cannot be empty.'
      return false
    }
    // The status filter never hides a group, so only a new Task can be invisible
    // here (priority / text filter). Groups keep the user's filter untouched; a
    // hidden Task clears the filter as a last resort.
    if (isTodoTask(node) && !visibleRows.value.some((row) => row.node.id === node.id)) {
      store.resetFilter()
    }
    selectedId.value = node.id
    void nextTick(() => {
      const row = listRef.value?.querySelector(`[data-node-id="${cssEscape(node.id)}"]`)
      row?.scrollIntoView({ block: 'nearest' })
    })
    return true
  }

  function draftNode(): TodoNode | null {
    return draftNodeId ? (store.nodeById.value.get(draftNodeId) ?? null) : null
  }

  function canEditDraft(node: TodoNode | null): node is TodoNode {
    if (!node) return false
    return !store.projectById.value.get(node.projectId)?.archivedAt
  }

  function clearFormError(): void {
    formError.value = null
  }

  function commitTitle(): boolean {
    const node = draftNode()
    if (!canEditDraft(node)) return false

    const title = draft.title.trim()
    if (!title) {
      draft.title = node.title
      formError.value = 'TITLE CANNOT BE EMPTY.'
      return false
    }
    if (title !== node.title && !store.updateNode(node.id, { title })) {
      draft.title = node.title
      return false
    }
    draft.title = title
    formError.value = null
    return true
  }

  function commitNotes(): boolean {
    const node = draftNode()
    if (!canEditDraft(node)) return false

    const notes = draft.notes.trim().length === 0 ? '' : draft.notes
    if (notes !== node.notes) store.updateNode(node.id, { notes })
    draft.notes = notes
    formError.value = null
    return true
  }

  function commitPriority(): boolean {
    const node = draftNode()
    if (!canEditDraft(node) || !isTodoTask(node)) return false
    if (draft.priority !== node.priority) {
      store.updateNode(node.id, { priority: draft.priority })
    }
    formError.value = null
    return true
  }

  function commitDueStartDate(): boolean {
    const node = draftNode()
    if (!canEditDraft(node) || !isTodoTask(node)) return false
    const dueStartDate = isValidDueDate(draft.dueStartDate)
      ? draft.dueStartDate
      : null
    if (dueStartDate !== node.dueStartDate) {
      store.updateNode(node.id, { dueStartDate })
    }
    draft.dueStartDate = dueStartDate ?? ''
    formError.value = null
    return true
  }

  function commitDueDate(): boolean {
    const node = draftNode()
    if (!canEditDraft(node) || !isTodoTask(node)) return false
    const dueDate = isValidDueDate(draft.dueDate) ? draft.dueDate : null
    if (dueDate !== node.dueDate) store.updateNode(node.id, { dueDate })
    draft.dueDate = dueDate ?? ''
    formError.value = null
    return true
  }

  function toggleTask(id: string): void {
    store.toggleTask(id)
  }

  function removeNode(id: string): void {
    store.removeNode(id)
  }

  function clearCompleted(): void {
    store.clearCompletedTasks()
  }

  function restoreActiveProject(): boolean {
    const project = store.activeProject.value
    return project ? store.restoreProject(project.id) : false
  }

  return {
    state,
    stats: store.activeProjectStats,
    activeProjectStats: store.activeProjectStats,
    activeProject: store.activeProject,
    activeProjectArchived: store.activeProjectArchived,
    filter,
    priorityFilter,
    query,
    filtersActive,
    filterLabel,
    priorityFilterLabel,
    queryFilterLabel,
    activeFilterCount,
    selectedId,
    selected,
    selectedIsGroup,
    selectedGroupTotal,
    visibleRows,
    draft,
    formError,
    syncLabel,
    setFilter,
    setPriorityFilter,
    resetView,
    selectNode,
    toggleGroup,
    draggingId,
    draggingIsNested,
    listRef,
    dropTarget,
    startDrag,
    dragOverRow,
    onListDragOver,
    dropOnRow,
    dragOverRoot,
    dropOnRoot,
    endDrag,
    createNode,
    clearFormError,
    commitTitle,
    commitNotes,
    commitPriority,
    commitDueStartDate,
    commitDueDate,
    toggleTask,
    removeNode,
    clearCompleted,
    restoreActiveProject,
    todoPriorityLabel,
    selectedTask: computed<TodoTask | null>(() =>
      selected.value && isTodoTask(selected.value) ? selected.value : null
    )
  }
}
