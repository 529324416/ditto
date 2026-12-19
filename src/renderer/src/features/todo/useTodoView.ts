import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { normalizeExternalUrl } from '@shared/links'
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
  type TodoTagMatch,
  type TodoTask
} from './model'
import { findTag } from './tag-templates'
import { useTodoStore } from './store'
import { useTodoBrowseMode } from './browse-mode'
import {
  clearTodoRevealHandler,
  setTodoRevealHandler,
  type TodoRevealRequest
} from './reveal'
import { useTodoUndo } from './undo'
import { useTodoModeShortcuts } from './mode-shortcuts'
import { todoRangeSelection } from './batch'
import { todoGroupIsHidden } from './group-visibility'
import { openExternalUrl } from '@renderer/tools/external'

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
  const { setMode } = useTodoBrowseMode()
  // Registers the per-browse-mode stacks and the Ctrl/Cmd+Z binding. Called by
  // the Tasks page, so the shortcut disappears when another module is open.
  useTodoUndo()
  // ← / → cycle the browse views; also scoped to the Tasks page.
  useTodoModeShortcuts()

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
  const tagFilter = computed<string[]>({
    get: () => state.filter.tags,
    set: (value) => store.updateFilter({ tags: value })
  })
  const tagMatch = computed<TodoTagMatch>({
    get: () => state.filter.tagMatch,
    set: (value) => store.updateFilter({ tagMatch: value })
  })
  const aiPendingFilter = computed<'all' | 'marked' | 'unmarked'>({
    get: () =>
      state.filter.aiPending === null
        ? 'all'
        : state.filter.aiPending
          ? 'marked'
          : 'unmarked',
    set: (value) =>
      store.updateFilter({
        aiPending: value === 'all' ? null : value === 'marked'
      })
  })

  /** The first id is the primary selection; the rest form a batch. */
  const selectedIds = ref<string[]>([])
  const selectionAnchorId = ref<string | null>(null)
  const selectedId = computed(() => selectedIds.value[0] ?? null)
  const listRef = ref<HTMLElement | null>(null)
  const formError = ref<string | null>(null)
  const draggingId = ref<string | null>(null)
  const dropTarget = ref<TodoDropTarget | null>(null)
  /** Ephemeral completion-day filter set by the heatmap; never persisted. */
  const completedOn = ref<string | null>(null)
  /** Session-only visibility for empty / fully completed TaskGroups. */
  const showFinishedGroups = ref(false)
  let draftNodeId: string | null = null

  const draft = reactive({
    title: '',
    notes: '',
    priority: 'normal' as TodoPriority,
    link: '',
    dueStartDate: '',
    dueDate: ''
  })

  const draftLinkValid = computed(() => Boolean(normalizeExternalUrl(draft.link)))

  const filtersActive = computed(
    () =>
      query.value.trim().length > 0 ||
      filter.value !== 'all' ||
      priorityFilter.value !== 'all' ||
      state.filter.aiPending !== null ||
      tagFilter.value.length > 0 ||
      completedOn.value !== null
  )
  const dateFocusActive = computed(() => completedOn.value !== null)
  const tagFilterLabel = computed(() =>
    tagFilter.value.length > 0
      ? `${tagFilter.value.length} ${tagFilter.value.length === 1 ? 'TAG' : 'TAGS'} / ${tagMatch.value.toUpperCase()}`
      : 'ALL'
  )

  const filterLabel = computed(() =>
    filter.value === 'all' ? 'ALL' : filter.value.toUpperCase()
  )
  const priorityFilterLabel = computed(() =>
    priorityFilter.value === 'all' ? 'ALL' : priorityFilter.value.toUpperCase()
  )
  const aiPendingFilterLabel = computed(() =>
    aiPendingFilter.value === 'all' ? 'ALL' : aiPendingFilter.value.toUpperCase()
  )
  const queryFilterLabel = computed(() => query.value.trim() || 'NONE')
  const activeFilterCount = computed(
    () =>
      (filter.value !== 'all' ? 1 : 0) +
      (priorityFilter.value !== 'all' ? 1 : 0) +
      (state.filter.aiPending !== null ? 1 : 0) +
      (query.value.trim() ? 1 : 0) +
      (tagFilter.value.length > 0 ? 1 : 0) +
      (completedOn.value ? 1 : 0)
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
    const hasAiPendingFilter = aiPendingFilter.value !== 'all'
    const hasTextFilter = query.value.trim().length > 0
    const selectedTagIds = tagFilter.value
    const hasTagFilter = selectedTagIds.length > 0
    const tagMatchAll = tagMatch.value === 'all'
    const noTaskFlagFilter =
      filter.value === 'all' && !hasPriorityFilter && !hasAiPendingFilter

    const build = (node: TodoNode, ignoreQuery: boolean): FilteredNode | null => {
      const textMatch = nodeMatchesText(node, ignoreQuery)

      if (isTodoTask(node)) {
        if (!textMatch) return null
        if (filter.value === 'open' && node.status !== 'open') return null
        if (filter.value === 'done' && node.status !== 'done') return null
        if (hasPriorityFilter && node.priority !== priorityFilter.value) return null
        if (hasAiPendingFilter && node.aiPending !== (aiPendingFilter.value === 'marked')) {
          return null
        }
        if (hasTagFilter) {
          const matches = tagMatchAll
            ? selectedTagIds.every((id) => node.tagIds.includes(id))
            : selectedTagIds.some((id) => node.tagIds.includes(id))
          if (!matches) return null
        }
        // The heatmap day view is a completed-date filter. It is workspace-wide
        // at the click point, then applied inside the selected Project.
        if (completedOn.value && (node.status !== 'done' || node.completedDate !== completedOn.value)) {
          return null
        }
        return { node, children: [] }
      }

      // Groups are structure, not tasks: the status filter (ALL / OPEN / DONE)
      // never hides them, so an empty group or a fully completed group stays in
      // the list. Only the task-level filters (priority, text search) can prune
      // a group, and only when neither it nor its descendants match. The AI
      // pending filter is task-level too and prunes groups the same way.
      const ignoreQueryForChildren = ignoreQuery || (textMatch && noTaskFlagFilter)
      const childResults = (children.get(node.id) ?? [])
        .map((child) => build(child, ignoreQueryForChildren))
        .filter((child): child is FilteredNode => Boolean(child))

      // Finished and empty groups are structural noise by default. The DONE
      // filter and the completed-day view are explicit requests to inspect
      // completed work, so their groups stay visible even when all tasks are
      // done; empty groups need the toggle in every view.
      if (
        todoGroupIsHidden(groupStats.get(node.id), {
          status: filter.value,
          showFinished: showFinishedGroups.value,
          completedDay: completedOn.value
        })
      ) {
        return null
      }

      if (hasPriorityFilter && childResults.length === 0) return null
      if (hasAiPendingFilter && childResults.length === 0) return null
      if (hasTagFilter && childResults.length === 0) return null
      if (hasTextFilter && !textMatch && childResults.length === 0) return null
      // A completed-day filter is task-level: keep only groups that contain a
      // matching completed Task, not the structural empty groups.
      if (completedOn.value && childResults.length === 0) return null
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
  const dateFocusCount = computed(() =>
    completedOn.value
      ? visibleRows.value.filter((row) => isTodoTask(row.node)).length
      : 0
  )
  const selectedIsGroup = computed(() => Boolean(selected.value && isTodoGroup(selected.value)))
  const selectedGroupTotal = computed(() =>
    selected.value && isTodoGroup(selected.value)
      ? (store.groupStats.value.get(selected.value.id)?.total ?? 0)
      : 0
  )
  const batchTasks = computed<TodoTask[]>(() =>
    selectedIds.value.flatMap((id) => {
      const node = store.nodeById.value.get(id)
      return node && isTodoTask(node) ? [node] : []
    })
  )
  const batchMode = computed(() => batchTasks.value.length > 1)

  const syncLabel = computed(() => {
    if (state.loading) return 'READING LOCAL'
    if (state.saving) return 'SAVING'
    if (state.error) return 'LOCAL / ERROR'
    if (state.lastSavedAt) return 'SAVED'
    return state.loaded ? 'LOCAL / READY' : 'WAITING'
  })

  function syncDraft(node: TodoNode | null): void {
    draftNodeId = node?.id ?? null
    formError.value = null
    if (!node) {
      draft.title = ''
      draft.notes = ''
      draft.priority = 'normal'
      draft.link = ''
      draft.dueStartDate = ''
      draft.dueDate = ''
      return
    }
    draft.title = node.title
    draft.notes = node.notes
    draft.priority = isTodoTask(node) ? node.priority : 'normal'
    draft.link = isTodoTask(node) ? (node.link ?? '') : ''
    draft.dueStartDate = isTodoTask(node) ? (node.dueStartDate ?? '') : ''
    draft.dueDate = isTodoTask(node) ? (node.dueDate ?? '') : ''
  }

  watch(selected, syncDraft, { immediate: true })

  /**
   * Re-reads the selected node after another surface (the task settings modal)
   * edited it, so the compact property panel never shows stale title / date /
   * priority values.
   */
  function reloadDraft(): void {
    syncDraft(selected.value)
  }

  watch(selectedIds, () => {
    // Batch edits do not touch the draft; refresh it once the selection shrinks
    // back to a single Task so the compact panel never shows stale values.
    if (selectedIds.value.length <= 1) syncDraft(selected.value)
  })

  watch(visibleRows, (rows) => {
    if (selectedIds.value.length === 0) return
    const visible = new Set(rows.map((row) => row.node.id))
    const next = selectedIds.value.filter((id) => visible.has(id))
    if (next.length === selectedIds.value.length) return
    // Completing the only selected task while an OPEN filter is active removes
    // the row from the list. Keep the single selection so the read-only card
    // stays visible; a batch must only contain visible rows.
    if (next.length === 0 && selectedIds.value.length === 1) {
      const node = store.nodeById.value.get(selectedIds.value[0])
      if (node && isTodoTask(node) && node.status === 'done') return
    }
    selectedIds.value = next
    if (next.length === 0) selectionAnchorId.value = null
    else if (!selectionAnchorId.value || !next.includes(selectionAnchorId.value)) {
      selectionAnchorId.value = next[0]
    }
  })

  watch(
    () =>
      `${state.filter.status}|${state.filter.priority}|${state.filter.aiPending}|${state.filter.query}`,
    () => {
      // A filter change reveals matches once; after that the user can collapse a
      // group again even while the filter stays active.
      store.expandAllGroups()
    }
  )

  watch(
    () => store.state.activeProjectId,
    () => {
      clearSelection()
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
    completedOn.value = null
    store.resetFilter()
  }

  function toggleShowFinishedGroups(): void {
    showFinishedGroups.value = !showFinishedGroups.value
  }

  function clearCompletedDay(): void {
    completedOn.value = null
  }

  /**
   * Focuses a Project for a cross-mode jump. Archived Projects switch the rail
   * into the archived view so their read-only banner and tasks are visible.
   */
  function focusProject(id: string): boolean {
    const project = store.projectById.value.get(id)
    if (!project) return false
    if (project.archivedAt) store.setArchivedView(true)
    else store.setArchivedView(false)
    if (!store.setActiveProject(id)) return false
    clearSelection()
    return true
  }

  /**
   * Selects a Task from Kanban / Gantt / Calendar. Filters are preserved unless
   * they would hide the target, in which case the view resets so the click always
   * lands on a visible Task.
   */
  async function focusTask(id: string): Promise<boolean> {
    const node = store.nodeById.value.get(id)
    if (!node) return false
    if (!focusProject(node.projectId)) return false
    // A jump must reveal the target even when its TaskGroup is collapsed.
    store.expandAllGroups()
    await nextTick()
    selectNode(id)
    if (!visibleRows.value.some((row) => row.node.id === id)) resetView()
    return true
  }

  /**
   * Shows the Task page filtered to Tasks completed on `date`. The heatmap is
   * workspace-wide; this prefers the active Project when it has completions and
   * otherwise jumps to the first Project that does.
   */
  function focusCompletedDay(date: string): boolean {
    const completed = store.state.items.filter(
      (node): node is TodoTask =>
        isTodoTask(node) && node.status === 'done' && node.completedDate === date
    )
    if (completed.length === 0) return false

    const projectIds = new Set(completed.map((task) => task.projectId))
    const activeId = store.state.activeProjectId
    const targetId =
      activeId && projectIds.has(activeId)
        ? activeId
        : store.state.projects.find((project) => projectIds.has(project.id))?.id
    if (!targetId) return false

    focusProject(targetId)
    completedOn.value = date
    store.updateFilter({
      status: 'all',
      priority: 'all',
      query: '',
      tags: [],
      tagMatch: 'any',
      aiPending: null
    })
    clearSelection()
    return true
  }

  function selectNode(id: string): void {
    selectedIds.value = [id]
    selectionAnchorId.value = id
  }

  function clearSelection(): void {
    selectedIds.value = []
    selectionAnchorId.value = null
  }

  /**
   * Row click rules: plain = one Task, Shift = contiguous visible Task range from
   * the anchor (direction independent), Ctrl / Cmd = add or remove. Groups stay
   * single-selection because they are structure, not batchable work.
   */
  function selectRow(row: TodoRow, event: MouseEvent): void {
    if (isTodoGroup(row.node)) {
      selectNode(row.node.id)
      toggleGroup(row.node.id)
      return
    }

    const id = row.node.id
    if (event.shiftKey) {
      const taskIds = visibleRows.value
        .filter((candidate) => isTodoTask(candidate.node))
        .map((candidate) => candidate.node.id)
      const anchor = selectionAnchorId.value
      if (anchor && taskIds.includes(anchor)) {
        selectedIds.value = todoRangeSelection(taskIds, anchor, id)
        return
      }
    }

    if (event.ctrlKey || event.metaKey) {
      if (selectedIds.value.includes(id)) {
        const next = selectedIds.value.filter((selected) => selected !== id)
        selectedIds.value = next
        if (next.length === 0) selectionAnchorId.value = null
        else if (selectionAnchorId.value === id) selectionAnchorId.value = next[0]
        return
      }
      const onlySelection = selectedIds.value[0]
      const onlyNode = onlySelection ? store.nodeById.value.get(onlySelection) : null
      selectedIds.value =
        selectedIds.value.length === 1 && onlyNode && isTodoGroup(onlyNode)
          ? [id]
          : [...selectedIds.value, id]
      selectionAnchorId.value = id
      return
    }

    selectNode(id)
  }

  /** Batch delete keeps the existing recycle-bin / Undo contract. */
  function deleteSelectedTasks(): number {
    if (batchTasks.value.length === 0) return 0
    const removed = store.removeTasks(batchTasks.value.map((task) => task.id))
    if (removed > 0) clearSelection()
    return removed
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
    if (store.activeProjectArchived.value && !input.projectId) {
      formError.value = 'This project is archived. Restore it before adding tasks.'
      return false
    }
    const targetProject = input.projectId
      ? store.projectById.value.get(input.projectId)
      : store.activeProject.value
    if (!targetProject || targetProject.archivedAt) {
      formError.value = 'This project is archived. Restore it before adding tasks.'
      return false
    }
    const node = store.createNode(input)
    if (!node) {
      formError.value = 'Task title cannot be empty.'
      return false
    }
    // A Kanban create may target another Project. Keep the active EDIT view
    // untouched in that case; the shared board recomputes from the store.
    if (node.projectId !== store.activeProject.value?.id) return true
    // A brand-new TaskGroup is empty, so it would be hidden by default. Turn
    // the visibility switch on so the new group is immediately visible.
    if (isTodoGroup(node)) showFinishedGroups.value = true
    // The status filter never hides a group, so only a new Task can be invisible
    // here (priority / text filter). Groups keep the user's filter untouched; a
    // hidden Task clears the filter as a last resort.
    if (isTodoTask(node) && !visibleRows.value.some((row) => row.node.id === node.id)) {
      store.resetFilter()
    }
    selectNode(node.id)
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

  function commitLink(): boolean {
    const node = draftNode()
    if (!canEditDraft(node) || !isTodoTask(node)) return false

    const raw = draft.link.trim()
    if (!raw) {
      if (node.link !== null) store.updateNode(node.id, { link: null })
      draft.link = ''
      formError.value = null
      return true
    }

    const link = normalizeExternalUrl(raw)
    if (!link) {
      draft.link = node.link ?? ''
      formError.value = 'LINK MUST BE A VALID HTTP(S) URL.'
      return false
    }
    if (link !== node.link) store.updateNode(node.id, { link })
    draft.link = link
    formError.value = null
    return true
  }

  function clearLink(): void {
    draft.link = ''
    commitLink()
  }

  function openDraftLink(): void {
    const link = normalizeExternalUrl(draft.link)
    if (link) void openExternalUrl(link)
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

  function toggleSoftDone(id: string): void {
    store.toggleSoftDone(id)
  }

  function toggleAiPending(id: string): void {
    store.toggleAiPending(id)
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

  /**
   * Cross-module jump target. A Ditto Link provider cannot call `focusTask` /
   * `focusProject` itself, because those only exist inside the mounted view, so
   * the request arrives through the reveal queue and always lands in the EDIT
   * view where the Task row is visible.
   */
  const handleTodoReveal = async (request: TodoRevealRequest): Promise<boolean> => {
    const ok = request.kind === 'project' ? focusProject(request.id) : await focusTask(request.id)
    if (ok) setMode(request.mode ?? 'edit')
    return ok
  }
  onMounted(() => setTodoRevealHandler(handleTodoReveal))
  onBeforeUnmount(() => clearTodoRevealHandler(handleTodoReveal))

  return {
    state,
    stats: store.activeProjectStats,
    activeProjectStats: store.activeProjectStats,
    activeProject: store.activeProject,
    activeProjectArchived: store.activeProjectArchived,
    filter,
    priorityFilter,
    query,
    tagFilter,
    tagMatch,
    aiPendingFilter,
    tagFilterLabel,
    aiPendingFilterLabel,
    tagTemplates: store.tagTemplates,
    filtersActive,
    showFinishedGroups,
    toggleShowFinishedGroups,
    completedOn,
    dateFocusActive,
    dateFocusCount,
    filterLabel,
    priorityFilterLabel,
    queryFilterLabel,
    activeFilterCount,
    selectedId,
    selectedIds,
    selected,
    selectedIsGroup,
    selectedGroupTotal,
    batchMode,
    batchTasks,
    clearSelection,
    selectRow,
    deleteSelectedTasks,
    visibleRows,
    draft,
    formError,
    syncLabel,
    reloadDraft,
    setFilter,
    setPriorityFilter,
    resetView,
    clearCompletedDay,
    focusProject,
    focusTask,
    focusCompletedDay,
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
    commitLink,
    clearLink,
    openDraftLink,
    draftLinkValid,
    commitPriority,
    commitDueStartDate,
    commitDueDate,
    toggleTask,
    toggleSoftDone,
    toggleAiPending,
    removeNode,
    clearCompleted,
    restoreActiveProject,
    trashCount: store.trashCount,
    todoPriorityLabel,
    selectedTask: computed<TodoTask | null>(() =>
      selected.value && isTodoTask(selected.value) ? selected.value : null
    )
  }
}
