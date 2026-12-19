<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X
} from '@lucide/vue'
import {
  formatTodoDue,
  isTodoGroup,
  isTodoOverdue,
  todoNotesPreview,
  todoPriorityLabel,
  type NewTodoInput
} from '@renderer/features/todo/model'
import type { TodoFocusBucket } from '@renderer/features/todo/focus'
import { todoKanbanAddDueDate } from '@renderer/features/todo/kanban'
import { useTodoView, type TodoRow } from '@renderer/features/todo/useTodoView'
import { useTodoCompletionHeatmap } from '@renderer/features/todo/useTodoHeatmap'
import { useTodoBrowseMode } from '@renderer/features/todo/browse-mode'
import { useTodoHealth } from '@renderer/features/todo/health/store'
import CompletionHeatmap from '@renderer/components/CompletionHeatmap.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import UiTextarea from '@renderer/ui/UiTextarea.vue'
import TodoBatchPanel from './TodoBatchPanel.vue'
import TodoDateFocusBanner from './TodoDateFocusBanner.vue'
import TodoFilterSelect from './TodoFilterSelect.vue'
import TodoFlowView from './TodoFlowView.vue'
import TodoGlobalSearch from './TodoGlobalSearch.vue'
import TodoGanttView from './TodoGanttView.vue'
import TodoCalendarView from './TodoCalendarView.vue'
import TodoCompletedTaskCard from './TodoCompletedTaskCard.vue'
import TodoDependencyModal from './TodoDependencyModal.vue'
import TodoDependencySummary from './TodoDependencySummary.vue'
import TodoTagEditor from './TodoTagEditor.vue'
import TodoTagStrip from './TodoTagStrip.vue'
import TodoDatePicker from './TodoDatePicker.vue'
import TodoKanbanView from './TodoKanbanView.vue'
import TodoLinkChip from './TodoLinkChip.vue'
import TodoLoopView from './TodoLoopView.vue'
import TodoMilestoneBadge from './TodoMilestoneBadge.vue'
import TodoModeSwitch from './TodoModeSwitch.vue'
import TodoProjectRail from './TodoProjectRail.vue'
import TodoProjectHealthPanel from './TodoProjectHealthPanel.vue'
import TodoReportView from './TodoReportView.vue'
import TodoStatsView from './TodoStatsView.vue'
import TodoTagFilter from './TodoTagFilter.vue'
import TodoTaskModal from './TodoTaskModal.vue'
import TodoTaskSettingsModal from './TodoTaskSettingsModal.vue'
import TodoVersionView from './TodoVersionView.vue'
import TodoTrashModal from './TodoTrashModal.vue'
import TodoUndoToast from './TodoUndoToast.vue'

const {
  state,
  stats,
  activeProject,
  activeProjectArchived,
  filter,
  priorityFilter,
  aiPendingFilter,
  query,
  tagFilter,
  tagMatch,
  tagFilterLabel,
  aiPendingFilterLabel,
  tagTemplates,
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
  selectedIds,
  batchMode,
  batchTasks,
  clearSelection,
  selectRow,
  deleteSelectedTasks,
  selected,
  selectedIsGroup,
  selectedGroupTotal,
  selectedTask,
  visibleRows,
  draft,
  formError,
  syncLabel,
  reloadDraft,
  setFilter,
  resetView,
  clearCompletedDay,
  focusProject,
  focusTask,
  focusCompletedDay,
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
  commitDueDate,
  toggleTask,
  toggleSoftDone,
  toggleAiPending,
  removeNode,
  clearCompleted,
  restoreActiveProject,
  trashCount
} = useTodoView()

function onDraftPriorityChange(event: Event): void {
  const target = event.target as HTMLSelectElement | null
  if (!target) return
  draft.priority = target.value as 'low' | 'normal' | 'high'
  commitPriority()
}

const priorityOptions = [
  { value: 'all', label: 'ALL' },
  { value: 'high', label: 'HIGH' },
  { value: 'normal', label: 'NORMAL' },
  { value: 'low', label: 'LOW' }
] as const
const aiPendingOptions = [
  { value: 'all', label: 'ALL' },
  { value: 'marked', label: 'MARKED' },
  { value: 'unmarked', label: 'UNMARKED' }
] as const

const completionHeatmap = useTodoCompletionHeatmap()
const { mode, setMode } = useTodoBrowseMode()
const todoHealth = useTodoHealth()
const activeHealth = computed(() =>
  activeProject.value ? (todoHealth.snapshots[activeProject.value.id] ?? null) : null
)
const pageRef = ref<HTMLElement | null>(null)

watch(mode, async () => {
  await nextTick()
  pageRef.value?.scrollTo({ top: 0 })
})

const modalOpen = ref(false)
const modalParentId = ref<string | null>(null)
const modalParentTitle = ref<string | null>(null)
const modalInitialProjectId = ref<string | null>(null)
const modalInitialGroupId = ref<string | null>(null)
const modalInitialDueDate = ref<string | null>(null)
const modalInitialVersionId = ref<string | null>(null)
const modalLockProject = ref(false)
const modalLockGroup = ref(false)
const modalTaskOnly = ref(false)
const modalMarkCalendar = ref(false)
const trashOpen = ref(false)
const dependencyOpen = ref(false)
const dependencyTaskId = ref<string | null>(null)
const settingsOpen = ref(false)
const settingsTaskId = ref<string | null>(null)

function openRootModal(): void {
  if (!activeProject.value || activeProjectArchived.value) return
  modalParentId.value = null
  modalParentTitle.value = null
  modalInitialProjectId.value = activeProject.value.id
  modalInitialGroupId.value = null
  modalInitialDueDate.value = null
  modalInitialVersionId.value = null
  modalLockProject.value = true
  modalLockGroup.value = false
  modalTaskOnly.value = false
  modalMarkCalendar.value = false
  modalOpen.value = true
}

function openSubtaskModal(): void {
  if (activeProjectArchived.value) return
  const node = selected.value
  if (!node || !isTodoGroup(node)) return
  modalParentId.value = node.id
  modalParentTitle.value = node.title
  modalInitialProjectId.value = activeProject.value?.id ?? null
  modalInitialGroupId.value = node.id
  modalInitialDueDate.value = null
  modalInitialVersionId.value = null
  modalLockProject.value = true
  modalLockGroup.value = true
  modalTaskOnly.value = false
  modalMarkCalendar.value = false
  modalOpen.value = true
}

function openKanbanAdd(columnId: TodoFocusBucket): void {
  const dueDate = todoKanbanAddDueDate(columnId)
  if (!dueDate) return
  modalParentId.value = null
  modalParentTitle.value = null
  modalInitialProjectId.value = activeProject.value?.id ?? null
  modalInitialGroupId.value = null
  modalInitialDueDate.value = dueDate
  modalInitialVersionId.value = null
  modalLockProject.value = false
  modalLockGroup.value = false
  modalTaskOnly.value = true
  modalMarkCalendar.value = false
  modalOpen.value = true
}

/**
 * Calendar add: the selected day becomes the due date and the new Task is marked
 * as a calendar reminder. Same modal configuration as the KANBAN `+` tile.
 */
function openCalendarAdd(date: string): void {
  if (!date) return
  modalParentId.value = null
  modalParentTitle.value = null
  modalInitialProjectId.value = activeProject.value?.id ?? null
  modalInitialGroupId.value = null
  modalInitialDueDate.value = date
  modalInitialVersionId.value = null
  modalLockProject.value = false
  modalLockGroup.value = false
  modalTaskOnly.value = true
  modalMarkCalendar.value = true
  modalOpen.value = true
}

/** VERSION "NEW TASK": reuse the shared task modal, locked to the roadmap's Project. */
function openVersionTask(
  projectId: string,
  versionId: string | null,
  groupId: string | null = null
): void {
  if (!projectId) return
  modalParentId.value = null
  modalParentTitle.value = null
  modalInitialProjectId.value = projectId
  modalInitialGroupId.value = groupId
  modalInitialDueDate.value = null
  modalInitialVersionId.value = versionId
  modalLockProject.value = true
  modalLockGroup.value = false
  modalTaskOnly.value = true
  modalMarkCalendar.value = false
  modalOpen.value = true
}

function createFromModal(input: NewTodoInput): void {
  if (modalMarkCalendar.value) input.markCalendar = true
  if (createNode(input)) modalOpen.value = false
}
function taskDone(row: TodoRow): boolean {
  return row.node.type === 'task' && row.node.status === 'done'
}

function taskSoftDone(row: TodoRow): boolean {
  return row.node.type === 'task' && row.node.status === 'open' && row.node.softDone
}

function taskAiPending(row: TodoRow): boolean {
  return row.node.type === 'task' && row.node.status === 'open' && row.node.aiPending
}

function taskPriority(row: TodoRow): 'low' | 'normal' | 'high' {
  return row.node.type === 'task' ? row.node.priority : 'normal'
}

function taskDueLabel(row: TodoRow): string {
  return row.node.type === 'task' && row.node.dueDate ? formatTodoDue(row.node.dueDate) : ''
}

function taskLink(row: TodoRow): string {
  return row.node.type === 'task' && row.node.link ? row.node.link : ''
}

function taskOverdue(row: TodoRow): boolean {
  return row.node.type === 'task' && isTodoOverdue(row.node)
}

function onDueDateChange(value: string): void {
  draft.dueDate = value
  commitDueDate()
}

const completedTask = computed(() =>
  selectedTask.value?.status === 'done' ? selectedTask.value : null
)

function reopenCompletedTask(): void {
  if (selectedTask.value) toggleTask(selectedTask.value.id)
}

function openTaskSettings(): void {
  const task = selectedTask.value
  if (!task || activeProjectArchived.value) return
  settingsTaskId.value = task.id
  settingsOpen.value = true
}

/**
 * Double-clicking a Task row opens the full TASK SETTINGS detail modal, the
 * same destination as the DETAILS button. Groups, archived Projects and
 * completed Tasks keep their existing single-click / read-only behaviour, and
 * the row's own buttons keep their own double-click semantics.
 */
function openTaskDetailsFromRow(event: MouseEvent, row: TodoRow): void {
  const target = event.target as HTMLElement | null
  if (target?.closest('button, a, input, textarea, select')) return
  if (isTodoGroup(row.node) || activeProjectArchived.value) return
  if (row.node.type !== 'task' || row.node.status !== 'open') return
  settingsTaskId.value = row.node.id
  settingsOpen.value = true
}

function closeTaskSettings(): void {
  settingsOpen.value = false
  reloadDraft()
}

function openDependencies(): void {
  const task = selectedTask.value
  if (!task) return
  dependencyTaskId.value = task.id
  dependencyOpen.value = true
}

async function openTaskFromMode(id: string): Promise<void> {
  if (await focusTask(id)) setMode('edit')
}

function openProjectFromStats(id: string): void {
  clearCompletedDay()
  if (!focusProject(id)) return
  setMode('edit')
}

function openCompletedDay(date: string): void {
  if (!focusCompletedDay(date)) return
  setMode('edit')
}
</script>

<template>
  <section
    ref="pageRef"
    class="todo-biz"
    :class="{ 'is-flow': mode === 'flow' }"
  >
    <TodoFlowView
      v-if="mode === 'flow'"
      variant="business"
      @back="setMode('edit')"
    />
    <template v-else>
    <div class="todo-biz__top">
      <RouterLink class="todo-back" to="/modules">
        <ChevronLeft :size="13" :stroke-width="1.6" />
        MODULE LIBRARY / TASKS
      </RouterLink>
      <span class="todo-biz__module">MODULE 01 / CHECKLIST</span>
      <TodoModeSwitch variant="business" />
      <TodoGlobalSearch variant="business" @focus="openTaskFromMode" />
      <span class="todo-sync" :class="{ 'is-error': state.error }">
        <i />
        {{ syncLabel }}
      </span>
    </div>

    <template v-if="mode === 'edit'">
      <header class="todo-biz__head">
      <div class="todo-biz__identity">
        <div class="todo-kicker">
          <span>01</span>
          <span>PROJECT</span>
          <span>/</span>
          <span>{{ activeProjectArchived ? 'ARCHIVED' : 'ACTIVE WORKSPACE' }}</span>
        </div>
        <h1>Tasks <em>{{ activeProject?.title ?? 'No project' }}</em></h1>
        <p>{{ activeProject?.description || '把今天真正重要的事放在一个清单里。' }}</p>
      </div>

      <CompletionHeatmap
        :months="completionHeatmap.months"
        :total="completionHeatmap.total"
        variant="business"
        bare
        title="COMPLETION ACTIVITY / ALL PROJECTS / LAST 12 MONTHS"
        @select-day="openCompletedDay"
      />

      <div class="todo-biz__stats">
        <div><span>OPEN</span><strong>{{ stats.open }}</strong></div>
        <div><span>DONE</span><strong>{{ stats.done }}</strong></div>
        <div><span>TOTAL</span><strong>{{ stats.total }}</strong></div>
      </div>
    </header>

    <div class="todo-biz__layout">
      <TodoProjectRail variant="business" />

      <main class="todo-main" @dragover="onListDragOver">
        <div v-if="!state.loaded" class="todo-state">
          <span>READING LOCAL DOCUMENT</span>
          <strong>LOADING TASKS …</strong>
        </div>

        <div v-else-if="!activeProject" class="todo-state todo-state--empty">
          <span>NO PROJECT / 00</span>
          <strong>Create a project first.</strong>
          <p>用左侧的 NEW PROJECT 建一个项目；任务和分组都归属于项目。</p>
        </div>

        <template v-else>
        <div v-if="activeProjectArchived" class="todo-archive-banner">
          <div>
            <span>ARCHIVED PROJECT / VIEW ONLY</span>
            <p>This project is archived. Restore it to add or edit tasks.</p>
          </div>
          <button type="button" @click="restoreActiveProject">RESTORE PROJECT</button>
        </div>

        <div class="todo-toolbar">
          <div class="todo-filters" role="group" aria-label="Task filters">
            <button
              type="button"
              :class="{ 'is-active': filter === 'all' }"
              @click="setFilter('all')"
            >
              ALL <span>{{ stats.total }}</span>
            </button>
            <button
              type="button"
              :class="{ 'is-active': filter === 'open' }"
              @click="setFilter('open')"
            >
              OPEN <span>{{ stats.open }}</span>
            </button>
            <button
              type="button"
              :class="{ 'is-active': filter === 'done' }"
              @click="setFilter('done')"
            >
              DONE <span>{{ stats.done }}</span>
            </button>
          </div>

          <button
            type="button"
            class="todo-filter-reset todo-groups-toggle"
            :class="{ 'is-active': showFinishedGroups }"
            :aria-pressed="showFinishedGroups"
            :title="
              showFinishedGroups
                ? 'Hide empty and fully completed TaskGroups'
                : 'Show empty and fully completed TaskGroups'
            "
            @click="toggleShowFinishedGroups"
          >
            {{ showFinishedGroups ? 'HIDE FINISHED' : 'SHOW FINISHED' }}
          </button>

          <TodoFilterSelect
            v-model="priorityFilter"
            label="PRIORITY"
            variant="business"
            :options="priorityOptions"
          />

          <TodoFilterSelect
            v-model="aiPendingFilter"
            label="AI PENDING"
            variant="business"
            :options="aiPendingOptions"
          />

          <TodoTagFilter
            v-model="tagFilter"
            v-model:match="tagMatch"
            :templates="tagTemplates"
            variant="business"
          />

          <label class="todo-search">
            <Search :size="13" :stroke-width="1.5" />
            <input v-model="query" type="search" placeholder="FILTER TASKS" aria-label="Filter tasks by text" />
            <button v-if="query" type="button" aria-label="Clear search" @click="query = ''">
              <X :size="12" :stroke-width="1.6" />
            </button>
          </label>

          <button
            v-if="filtersActive"
            type="button"
            class="todo-filter-reset"
            @click="resetView"
          >
            CLEAR
          </button>

          <button
            v-if="!activeProjectArchived"
            type="button"
            class="todo-trash-open"
            :aria-label="`Open recycle bin, ${trashCount} entries`"
            @click="trashOpen = true"
          >
            <Trash2 :size="13" :stroke-width="1.5" />
            TRASH <span>{{ trashCount }}</span>
          </button>

          <button v-if="!activeProjectArchived" type="button" class="todo-new" @click="openRootModal">
            <Plus :size="13" :stroke-width="1.8" />
            NEW TASK
          </button>
        </div>

        <TodoDateFocusBanner
          v-if="dateFocusActive"
          :date="completedOn ?? ''"
          :count="dateFocusCount"
          :project-title="activeProject?.title ?? ''"
          variant="business"
          @clear="clearCompletedDay"
        />

        <p v-if="state.error" class="todo-error">LOCAL STORE / {{ state.error }}</p>

        <template v-if="visibleRows.length">
          <ul ref="listRef" class="todo-list">
            <li
              v-for="(row, index) in visibleRows"
              :key="row.node.id"
              :data-node-id="row.node.id"
              class="todo-row"
              :class="{
                'is-group': isTodoGroup(row.node),
                'is-done': taskDone(row),
                'is-soft-done': taskSoftDone(row),
                'is-nested': row.depth > 0,
                'is-selected': selectedIds.includes(row.node.id),
                'is-dragging': draggingId === row.node.id,
                'is-drop-before': dropTarget?.id === row.node.id && dropTarget.mode === 'before',
                'is-drop-after': dropTarget?.id === row.node.id && dropTarget.mode === 'after',
                'is-drop-inside': dropTarget?.id === row.node.id && dropTarget.mode === 'inside'
              }"
              :style="{ '--depth': row.depth }"
              :draggable="!activeProjectArchived"
              @click="selectRow(row, $event)"
              @dblclick="openTaskDetailsFromRow($event, row)"
              @dragstart="startDrag($event, row.node.id)"
              @dragend="endDrag"
              @dragover="dragOverRow($event, row)"
              @drop="dropOnRow($event, row)"
            >
              <template v-if="isTodoGroup(row.node)">
                <button
                  type="button"
                  class="todo-expand"
                  :aria-label="row.collapsed ? 'Expand group' : 'Collapse group'"
                  :aria-expanded="!row.collapsed"
                  @click.stop="toggleGroup(row.node.id)"
                >
                  <ChevronRight v-if="row.collapsed" :size="14" :stroke-width="1.6" />
                  <ChevronDown v-else :size="14" :stroke-width="1.6" />
                </button>

                <div class="todo-copy">
                  <div class="todo-line">
                    <span class="todo-title">{{ row.node.title }}</span>
                    <span class="todo-group-badge">GROUP</span>
                    <span class="todo-meta">
                      <span
                        v-if="row.groupComplete"
                        class="todo-group-done"
                        role="img"
                        aria-label="All tasks completed"
                        title="All tasks completed"
                      >
                        <Check :size="8" :stroke-width="3" />
                      </span>
                      <span>{{ row.groupTotal }} TASKS</span>
                      <span v-if="row.collapsed">COLLAPSED</span>
                    </span>
                  </div>
                  <span v-if="row.node.notes.trim().length" class="todo-note-preview">
                    {{ todoNotesPreview(row.node.notes) }}
                  </span>
                </div>
              </template>

              <template v-else>
                <button
                  type="button"
                  class="todo-check"
                  :class="{ 'is-checked': taskDone(row) }"
                  :aria-label="taskDone(row) ? 'Reopen task' : 'Complete task'"
                  :aria-pressed="taskDone(row)"
                  :disabled="activeProjectArchived"
                  @click.stop="toggleTask(row.node.id)"
                >
                  <Check v-if="taskDone(row)" :size="12" :stroke-width="2" />
                </button>

                <div class="todo-copy">
                  <div class="todo-line">
                    <button
                      v-if="!taskDone(row)"
                      type="button"
                      class="todo-icon-button todo-ai-toggle"
                      :class="{ 'is-active': taskAiPending(row) }"
                      :aria-label="
                        taskAiPending(row)
                          ? 'Clear AI pending mark'
                          : 'Mark task for AI completion'
                      "
                      :aria-pressed="taskAiPending(row)"
                      :title="
                        taskAiPending(row)
                          ? 'AI PENDING — click to clear'
                          : 'Mark task for AI completion'
                      "
                      :disabled="activeProjectArchived"
                      @click.stop="toggleAiPending(row.node.id)"
                    >
                      <Sparkles :size="12" :stroke-width="1.7" />
                    </button>
                    <TodoTagStrip v-if="row.tags.length" :tags="row.tags" />
                    <span class="todo-title">{{ row.node.title }}</span>
                    <span v-if="taskAiPending(row)" class="todo-ai-badge">
                      AI PENDING
                    </span>
                    <span v-if="taskSoftDone(row)" class="todo-soft-badge">IN PROGRESS</span>
                    <TodoLinkChip
                      v-if="taskLink(row)"
                      :url="taskLink(row)"
                      variant="business"
                    />
                    <span class="todo-priority" :class="`is-${taskPriority(row)}`">
                      {{ todoPriorityLabel(taskPriority(row)) }}
                    </span>
                    <span
                      v-if="taskDueLabel(row)"
                      class="todo-due"
                      :class="{ 'is-overdue': taskOverdue(row) }"
                    >
                      {{ taskDueLabel(row) }}
                    </span>
                  </div>
                  <span v-if="row.node.notes.trim().length" class="todo-note-preview">
                    {{ todoNotesPreview(row.node.notes) }}
                  </span>
                </div>
              </template>

              <span class="todo-index">{{ String(index + 1).padStart(2, '0') }}</span>
              <button
                v-if="
                  !activeProjectArchived &&
                  row.node.type === 'task' &&
                  row.node.status === 'open'
                "
                type="button"
                class="todo-icon-button todo-soft-button"
                :class="{ 'is-active': taskSoftDone(row) }"
                :aria-label="
                  taskSoftDone(row) ? 'Remove in-progress mark' : 'Mark as in progress'
                "
                :aria-pressed="taskSoftDone(row)"
                :title="
                  taskSoftDone(row)
                    ? 'Remove in-progress mark'
                    : 'Mark as in progress (hidden from AI Helper)'
                "
                @click.stop="toggleSoftDone(row.node.id)"
              >
                <Pause v-if="taskSoftDone(row)" :size="13" :stroke-width="1.6" />
                <Play v-else :size="13" :stroke-width="1.6" />
              </button>
              <button
                v-if="!activeProjectArchived"
                type="button"
                class="todo-icon-button"
                :aria-label="isTodoGroup(row.node) ? 'Delete group and children' : 'Delete task'"
                :title="isTodoGroup(row.node) ? 'Delete group and children' : 'Delete task'"
                @click.stop="removeNode(row.node.id)"
              >
                <Trash2 :size="13" :stroke-width="1.5" />
              </button>
            </li>
          </ul>

          <div class="todo-list-foot">
            <span>{{ visibleRows.length }} VISIBLE / {{ stats.total }} TASKS TOTAL · DRAG TO REORDER / MOVE</span>
            <button
              v-if="!activeProjectArchived"
              type="button"
              class="todo-clear"
              :disabled="stats.done === 0"
              @click="clearCompleted"
            >
              CLEAR COMPLETED
            </button>
          </div>

          <div
            v-if="draggingId && draggingIsNested"
            class="todo-root-drop"
            :class="{ 'is-over': dropTarget?.mode === 'root' }"
            @dragover.prevent="dragOverRoot"
            @drop.prevent="dropOnRoot"
          >
            <span>DROP AT ROOT</span>
            <small>Move here to remove the node from its group</small>
          </div>
        </template>

        <div v-else class="todo-state todo-state--empty">
          <span>{{
            filtersActive ? 'NO MATCH / 00' : activeProjectArchived ? 'ARCHIVED / 00' : 'EMPTY / 00'
          }}</span>
          <strong>{{
            filtersActive
              ? 'Nothing matches these filters.'
              : activeProjectArchived
                ? 'This project is archived.'
                : 'Start with one real task.'
          }}</strong>
          <p v-if="filtersActive">换一个组合，或者清空筛选回到全部任务。</p>
          <p v-else-if="activeProjectArchived">Restore the project to add tasks again.</p>
          <p v-else>写下今天真正要完成的一件事，剩下的会慢慢有秩序。</p>
          <button
            type="button"
            @click="
              activeProjectArchived
                ? restoreActiveProject()
                : filtersActive
                  ? resetView()
                  : openRootModal()
            "
          >
            {{
              activeProjectArchived
                ? 'RESTORE PROJECT'
                : filtersActive
                  ? 'RESET FILTERS'
                  : 'NEW TASK'
            }}
            <ArrowUpRight :size="12" :stroke-width="1.5" />
          </button>
        </div>
        </template>
      </main>

      <aside class="todo-side">
        <TodoBatchPanel
          v-if="batchMode"
          :tasks="batchTasks"
          variant="business"
          :archived="activeProjectArchived"
          @clear="clearSelection"
          @delete="deleteSelectedTasks"
        />

        <section v-else-if="selected" class="todo-editor">
          <header class="todo-panel-head">
            <span>{{ selectedIsGroup ? 'TASK GROUP' : 'TASK DETAIL' }}</span>
            <span class="todo-panel-head__actions">
              <button
                v-if="selectedTask && !completedTask"
                type="button"
                class="todo-panel-head__details"
                :disabled="activeProjectArchived"
                @click="openTaskSettings"
              >
                <SlidersHorizontal :size="11" :stroke-width="1.6" />
                DETAILS
              </button>
              <span>{{ selectedIsGroup ? 'GROUP' : selectedTask?.status.toUpperCase() }}</span>
            </span>
          </header>

          <div class="todo-editor__body">
            <div v-if="activeProjectArchived" class="todo-readonly-note">
              <span>ARCHIVED / READ ONLY</span>
              <button type="button" @click="restoreActiveProject">RESTORE</button>
            </div>

            <TodoCompletedTaskCard
              v-if="completedTask"
              :task="completedTask"
              variant="business"
              :project-title="activeProject?.title ?? ''"
              :archived="activeProjectArchived"
              @reopen="reopenCompletedTask"
            />

            <template v-else>
              <label class="todo-field todo-field--stacked">
              <span>{{ selectedIsGroup ? 'GROUP TITLE' : 'TITLE' }}</span>
              <UiInput
                v-model="draft.title"
                type="text"
                maxlength="200"
                spellcheck="false"
                :disabled="activeProjectArchived"
                :focus-ring="false"
                @input="clearFormError"
                @keydown.enter.prevent="commitTitle"
                @blur="commitTitle"
              />
            </label>

            <TodoMilestoneBadge
              v-if="selectedTask?.isMilestone"
              variant="business"
            />

            <button
              v-if="selectedTask"
              type="button"
              class="todo-ai-pending"
              :class="{ 'is-active': selectedTask.aiPending }"
              :aria-pressed="selectedTask.aiPending"
              :disabled="activeProjectArchived"
              :title="
                selectedTask.aiPending
                  ? 'Clear AI pending mark'
                  : 'Mark task for AI completion'
              "
              @click="toggleAiPending(selectedTask.id)"
            >
              <Sparkles :size="11" :stroke-width="1.7" />
              <span>AI PENDING</span>
              <em>{{ selectedTask.aiPending ? 'ON' : 'OFF' }}</em>
            </button>

            <label v-if="selectedIsGroup" class="todo-field todo-field--stacked">
              <span>NOTES <em>CTRL + ENTER TO SAVE</em></span>
              <UiTextarea
                v-model="draft.notes"
                :rows="4"
                maxlength="4000"
                placeholder="Optional detail…"
                :disabled="activeProjectArchived"
                :focus-ring="false"
                @input="clearFormError"
                @keydown.ctrl.enter.prevent="commitNotes"
                @keydown.meta.enter.prevent="commitNotes"
                @blur="commitNotes"
              />
            </label>

            <div
              v-else-if="selectedTask && (selectedTask.notes.trim() || selectedTask.link)"
              class="todo-task-summary"
            >
              <p v-if="selectedTask.notes.trim()" class="todo-task-summary__notes">
                {{ selectedTask.notes }}
              </p>
              <div v-if="selectedTask.link" class="todo-task-summary__link">
                <TodoLinkChip :url="selectedTask.link" variant="business" />
              </div>
            </div>

            <div v-if="selectedIsGroup" class="todo-group-summary">
              <div><span>CHILDREN</span><strong>{{ selectedGroupTotal }}</strong></div>
              <button
                v-if="!activeProjectArchived"
                type="button"
                class="todo-add-sub"
                @click="openSubtaskModal"
              >
                <Plus :size="12" :stroke-width="1.8" />
                ADD SUBTASK
              </button>
            </div>

            <div v-else class="todo-editor__pair">
              <label class="todo-field">
                <span>PRIORITY</span>
                <UiSelect
                  :value="draft.priority"
                  :disabled="activeProjectArchived"
                  @change="onDraftPriorityChange"
                >
                  <option value="low">LOW</option>
                  <option value="normal">NORMAL</option>
                  <option value="high">HIGH</option>
                </UiSelect>
              </label>
              <div class="todo-field">
                <span>DUE</span>
                <TodoDatePicker
                  :model-value="draft.dueDate"
                  variant="business"
                  label="Task due date"
                  clearable
                  wide
                  align="right"
                  :disabled="activeProjectArchived"
                  @update:model-value="onDueDateChange"
                />
              </div>
            </div>

            <div v-if="!selectedIsGroup" class="todo-tag-section">
              <TodoTagEditor :task-id="selected.id" variant="business" />
            </div>

            <TodoDependencySummary
              v-if="selectedTask && !selectedIsGroup"
              :task="selectedTask"
              variant="business"
              :disabled="activeProjectArchived"
              @manage="openDependencies"
            />

            <p v-if="formError" class="todo-error todo-error--compact">{{ formError }}</p>
            </template>
          </div>
        </section>

        <section v-if="!selected" class="todo-filter-state">
          <header class="todo-panel-head">
            <span>FILTER STATE</span>
            <span class="todo-filter-state__head">
              <span>{{ activeFilterCount ? `${activeFilterCount} ACTIVE` : 'DEFAULT' }}</span>
              <button
                type="button"
                class="todo-filter-state__refresh"
                :disabled="!filtersActive"
                @click="resetView"
              >
                REFRESH
              </button>
            </span>
          </header>
          <div class="todo-filter-state__body">
            <dl>
              <div><dt>STATUS</dt><dd>{{ filterLabel }}</dd></div>
              <div><dt>PRIORITY</dt><dd>{{ priorityFilterLabel }}</dd></div>
              <div><dt>AI PENDING</dt><dd>{{ aiPendingFilterLabel }}</dd></div>
              <div><dt>TAGS</dt><dd>{{ tagFilterLabel }}</dd></div>
              <div><dt>SEARCH</dt><dd>{{ queryFilterLabel }}</dd></div>
              <div><dt>DATE</dt><dd>{{ completedOn ?? 'ALL' }}</dd></div>
            </dl>
          </div>
        </section>

        <section v-if="!selected" class="todo-progress">
          <header class="todo-panel-head">
            <span>LOCAL PROGRESS</span>
            <span>{{ syncLabel }}</span>
          </header>
          <div class="todo-progress__body">
            <div class="todo-progress__number">
              {{ stats.completion }}<span>%</span>
            </div>
            <div class="todo-progress__bar"><span :style="{ width: `${stats.completion}%` }" /></div>
            <dl>
              <div><dt>DUE TODAY</dt><dd>{{ stats.dueToday }}</dd></div>
              <div><dt>OVERDUE</dt><dd>{{ stats.overdue }}</dd></div>
            </dl>
            <p>
              {{ state.lastSavedAt ? `LAST SAVED ${state.lastSavedAt.slice(11, 19)}` : 'LOCAL DOCUMENT / READY' }}
            </p>
          </div>
        </section>

        <TodoProjectHealthPanel
          v-if="!selected"
          :health="activeHealth"
          variant="business"
        />
      </aside>
    </div>
    </template>

    <TodoStatsView
      v-else-if="mode === 'stats'"
      variant="business"
      @select-day="openCompletedDay"
      @open-project="openProjectFromStats"
    />
    <TodoGanttView
      v-else-if="mode === 'gantt'"
      variant="business"
      @open-task="openTaskFromMode"
    />
    <TodoCalendarView
      v-else-if="mode === 'calendar'"
      variant="business"
      @open-task="openTaskFromMode"
      @create-task="openCalendarAdd"
    />
    <TodoKanbanView
      v-else-if="mode === 'kanban'"
      variant="business"
      @open-task="openTaskFromMode"
      @add-task="openKanbanAdd"
    />
    <TodoVersionView
      v-else-if="mode === 'version'"
      variant="business"
      @add-task="openVersionTask"
    />
    <TodoReportView v-else-if="mode === 'report'" variant="business" />
    <TodoLoopView v-else-if="mode === 'loop'" variant="business" />

    <TodoTaskModal
      :open="modalOpen"
      variant="business"
      :parent-id="modalParentId"
      :parent-title="modalParentTitle"
      :initial-project-id="modalInitialProjectId"
      :initial-group-id="modalInitialGroupId"
      :initial-due-date="modalInitialDueDate"
      :initial-version-id="modalInitialVersionId"
      :lock-project="modalLockProject"
      :lock-group="modalLockGroup"
      :task-only="modalTaskOnly"
      @close="modalOpen = false"
      @create="createFromModal"
    />

    <TodoTaskSettingsModal
      :open="settingsOpen"
      variant="business"
      :task-id="settingsTaskId"
      @close="closeTaskSettings"
    />

    <TodoDependencyModal
      :open="dependencyOpen"
      variant="business"
      :task-id="dependencyTaskId"
      @close="dependencyOpen = false"
    />

    <TodoTrashModal
      :open="trashOpen"
      variant="business"
      @close="trashOpen = false"
    />
    <TodoUndoToast variant="business" />
    </template>
  </section>
</template>

<style scoped>
.todo-biz {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
  min-height: 0;
  padding: 16px var(--page-pad) 20px;
  overflow: auto;
  /* Views have different heights: keep the scrollbar gutter so the top bar
     never shifts left / right when ← / → switches the mode. */
  scrollbar-gutter: stable;
  color: var(--text);
}

.todo-biz.is-flow {
  gap: 0;
  padding: 0;
  overflow: hidden;
  scrollbar-gutter: auto;
}

.todo-biz__top {
  display: flex;
  gap: 14px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.todo-back {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-muted);
  transition: color 140ms var(--ease-out);
}

.todo-back:hover {
  color: var(--text);
}

.todo-biz__module {
  margin-left: auto;
}

.todo-sync {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-faint);
}

.todo-sync i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--success);
}

.todo-sync.is-error {
  color: var(--danger);
}

.todo-sync.is-error i {
  background: var(--danger);
}

.todo-biz__head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 18px;
  align-items: start;
  padding-bottom: 13px;
  border-bottom: 1px solid var(--line);
}

.todo-biz__identity {
  min-width: 0;
  max-width: 320px;
}

.todo-kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.todo-kicker span:first-child {
  color: var(--accent);
}

.todo-biz h1 {
  display: flex;
  gap: 13px;
  align-items: baseline;
  margin: 10px 0 7px;
  font-family: var(--font-display);
  font-size: clamp(34px, 4.3vw, 56px);
  font-weight: 500;
  letter-spacing: -0.05em;
  line-height: 0.92;
}

.todo-biz h1 em {
  max-width: min(420px, 42vw);
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 11px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.04em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-biz__identity p {
  display: -webkit-box;
  max-width: 510px;
  margin: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.7;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.todo-biz__stats {
  display: flex;
  flex: 0 0 auto;
  align-self: end;
  padding-bottom: 2px;
}

.todo-biz__stats div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 64px;
  padding: 0 13px;
  border-left: 1px solid var(--line);
}

.todo-biz__stats div:first-child {
  border-left: 0;
}

.todo-biz__stats span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.todo-biz__stats strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 400;
  line-height: 1;
}

.todo-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.todo-field > span {
  display: flex;
  gap: 7px;
  align-items: baseline;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.09em;
}

.todo-field em {
  color: var(--text-faint);
  font-size: 5px;
  font-style: normal;
  letter-spacing: 0.03em;
  opacity: 0.72;
}

.todo-field input,
.todo-field select,
.todo-field textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 11px;
}

.todo-field input,
.todo-field select {
  height: 31px;
  padding: 0 8px;
}

.todo-field select {
  color-scheme: inherit;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.todo-field textarea {
  min-height: 92px;
  padding: 8px;
  resize: vertical;
  font-size: 10px;
  line-height: 1.6;
}

.todo-field input:focus,
.todo-field select:focus,
.todo-field textarea:focus {
  border-color: var(--line-strong);
}

.todo-field input:disabled,
.todo-field select:disabled,
.todo-field textarea:disabled {
  cursor: not-allowed;
  opacity: 0.62;
}

.todo-link-field {
  display: flex;
  gap: 4px;
  align-items: center;
  height: 31px;
  padding: 0 5px 0 8px;
  border: 1px solid var(--line);
  background: var(--bg);
}

.todo-link-field:focus-within {
  border-color: var(--line-strong);
}

.todo-link-field.is-invalid {
  border-color: color-mix(in srgb, var(--danger) 55%, var(--line));
}

.todo-link-field input {
  flex: 1;
  min-width: 0;
  height: auto;
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 10px;
}

.todo-link-field input:focus {
  border: 0;
}

.todo-link-field__open,
.todo-link-field__clear {
  display: grid;
  flex: none;
  width: 21px;
  height: 21px;
  color: var(--text-faint);
  place-items: center;
}

.todo-link-field__open:hover:not(:disabled),
.todo-link-field__clear:hover {
  color: var(--accent);
}

.todo-link-field__open:disabled {
  cursor: not-allowed;
  opacity: 0.35;
}

.todo-link-field__hint {
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.03em;
}

.todo-check:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.todo-error {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.todo-error--compact {
  margin-top: 2px;
}

.todo-biz__layout {
  display: grid;
  flex: 1;
  grid-template-columns: 190px minmax(0, 1fr) 330px;
  gap: var(--gap);
  align-items: stretch;
  min-height: 0;
}

.todo-archive-banner {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 9px 11px;
  border: 1px solid color-mix(in srgb, var(--accent) 36%, var(--line));
  background: color-mix(in srgb, var(--accent) 5%, var(--surface));
}

.todo-archive-banner span {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.07em;
}

.todo-archive-banner p {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.5;
}

.todo-archive-banner button,
.todo-readonly-note button {
  flex: 0 0 auto;
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.todo-archive-banner button:hover,
.todo-readonly-note button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.todo-readonly-note {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 9px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--line));
  background: color-mix(in srgb, var(--accent) 4%, transparent);
}

.todo-readonly-note span {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.todo-main {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
}

.todo-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  align-items: center;
}

.todo-filters {
  display: flex;
  gap: 2px;
}

.todo-filters button {
  display: flex;
  gap: 5px;
  align-items: center;
  height: 28px;
  padding: 0 9px;
  border: 1px solid transparent;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
  transition:
    border-color 130ms var(--ease-out),
    color 130ms var(--ease-out);
}

.todo-filters button span {
  color: var(--text-faint);
  font-size: 6px;
}

.todo-filters button.is-active {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-filters button.is-active span {
  color: var(--accent);
}

.todo-filter {
  display: flex;
  gap: 5px;
  align-items: center;
  height: 28px;
  padding: 0 7px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.todo-filter > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.todo-filter select {
  max-width: 140px;
  height: 24px;
  padding: 0 3px;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text-soft);
  color-scheme: inherit;
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.03em;
}

.todo-filter-reset {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.todo-filter-reset:hover {
  color: var(--text);
}

.todo-groups-toggle.is-active {
  color: var(--accent);
}

.todo-trash-open {
  display: flex;
  gap: 5px;
  align-items: center;
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
  transition:
    border-color 130ms var(--ease-out),
    color 130ms var(--ease-out);
}

.todo-trash-open span {
  color: var(--accent);
}

.todo-trash-open:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-new {
  display: flex;
  gap: 5px;
  align-items: center;
  height: 28px;
  margin-left: auto;
  padding: 0 10px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
  transition:
    background-color 130ms var(--ease-out),
    color 130ms var(--ease-out);
}

.todo-new:hover {
  border-color: var(--text);
  background: var(--text);
  color: var(--bg);
}

.todo-search {
  display: flex;
  gap: 7px;
  align-items: center;
  width: 210px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text-faint);
}

.todo-search:focus-within {
  border-color: var(--line-strong);
}

.todo-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
}

.todo-search input::placeholder {
  color: var(--text-faint);
}

.todo-search button {
  display: grid;
  width: 16px;
  height: 16px;
  color: var(--text-faint);
  place-items: center;
}

.todo-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 0;
  border: 1px solid var(--line);
  background: var(--surface);
  overflow: auto;
  list-style: none;
}

.todo-row {
  display: flex;
  gap: 10px;
  align-items: center;
  min-height: 50px;
  padding: 6px 11px;
  border-bottom: 1px solid var(--line-soft);
  cursor: pointer;
  transition:
    background-color 120ms var(--ease-out),
    box-shadow 120ms var(--ease-out);
}

.todo-row:last-child {
  border-bottom: 0;
}

.todo-row:hover {
  background: var(--surface-hover);
}

.todo-row.is-selected {
  background: var(--surface-hover);
  box-shadow: inset 2px 0 0 var(--accent);
}

.todo-row.is-done {
  opacity: 0.62;
}

.todo-row.is-soft-done {
  background: color-mix(in srgb, var(--accent) 4%, transparent);
}

.todo-soft-badge,
.todo-ai-badge {
  flex: 0 0 auto;
  padding: 1px 4px;
  border: 1px solid color-mix(in srgb, var(--accent) 42%, transparent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
  line-height: 1.4;
  white-space: nowrap;
}

.todo-check {
  display: grid;
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  border: 1px solid var(--line-strong);
  color: var(--bg);
  place-items: center;
  transition:
    background-color 130ms var(--ease-out),
    border-color 130ms var(--ease-out);
}

.todo-check:hover {
  border-color: var(--text);
}

.todo-check.is-checked {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.todo-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.todo-title {
  overflow: hidden;
  color: var(--text);
  font-size: 12px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-row.is-done .todo-title {
  color: var(--text-muted);
  text-decoration: line-through;
  text-decoration-thickness: 1px;
}

.todo-note-preview {
  overflow: hidden;
  max-width: 100%;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-meta {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.todo-line {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.todo-line .todo-title {
  flex: 1;
  min-width: 0;
}

.todo-priority {
  flex: 0 0 auto;
  padding: 1px 5px;
  border: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  line-height: 1.4;
}

.todo-priority.is-high {
  border-color: color-mix(in srgb, var(--danger) 45%, transparent);
  color: var(--danger);
}

.todo-priority.is-low {
  color: var(--text-faint);
}

.todo-due {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.todo-due.is-overdue {
  color: var(--danger);
}

.todo-note-flag {
  color: var(--text-muted);
}

.todo-index {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
}

.todo-icon-button {
  display: grid;
  width: 24px;
  height: 24px;
  color: var(--text-faint);
  place-items: center;
  transition: color 130ms var(--ease-out);
}

.todo-icon-button:hover {
  color: var(--danger);
}

.todo-soft-button.is-active,
.todo-icon-button.todo-soft-button:hover {
  color: var(--accent);
}

.todo-ai-toggle {
  display: grid;
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  color: var(--text-faint);
  place-items: center;
  transition: color 130ms var(--ease-out);
}

.todo-ai-toggle:hover,
.todo-ai-toggle.is-active {
  color: var(--accent);
}

.todo-ai-toggle:disabled {
  cursor: default;
  opacity: 0.45;
}

.todo-ai-pending {
  display: flex;
  gap: 7px;
  align-items: center;
  width: fit-content;
  min-height: 28px;
  padding: 0 8px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
  transition:
    background-color 130ms var(--ease-out),
    border-color 130ms var(--ease-out),
    color 130ms var(--ease-out);
}

.todo-ai-pending em {
  color: var(--text-faint);
  font-style: normal;
}

.todo-ai-pending:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-ai-pending.is-active {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
}

.todo-ai-pending.is-active em {
  color: var(--accent);
}

.todo-ai-pending:disabled {
  cursor: default;
  opacity: 0.55;
}

.todo-list-foot {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.todo-clear {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
  transition: color 130ms var(--ease-out);
}

.todo-clear:hover:not(:disabled) {
  color: var(--text);
}

.todo-clear:disabled {
  cursor: not-allowed;
  opacity: 0.35;
}

.todo-state {
  display: flex;
  flex: 1;
  min-height: 250px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 1px dashed var(--line-strong);
  text-align: center;
}

.todo-state > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.09em;
}

.todo-state > strong {
  margin-top: 10px;
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 500;
}

.todo-state p {
  max-width: 320px;
  margin: 7px 0 14px;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.6;
}

.todo-state button {
  display: flex;
  gap: 5px;
  align-items: center;
  padding: 7px 9px;
  border: 1px solid var(--line-strong);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.todo-state button:hover {
  background: var(--text);
  color: var(--bg);
}

.todo-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  padding-right: 2px;
  overflow-y: auto;
  scrollbar-width: thin;
}

.todo-editor,
.todo-progress {
  border: 1px solid var(--line);
  background: var(--surface);
}

.todo-panel-head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  height: 32px;
  padding: 0 11px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.todo-panel-head span:first-child {
  color: var(--text-soft);
}

.todo-editor__body {
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 11px;
}

.todo-panel-head__actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.todo-panel-head__details {
  display: flex;
  gap: 5px;
  align-items: center;
  height: 25px;
  padding: 0 8px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-panel-head__details:not(:disabled):hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-panel-head__details:disabled {
  cursor: default;
  opacity: 0.45;
}

.todo-task-summary {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 8px 10px;
  border-left: 2px solid var(--line-strong);
  background: color-mix(in srgb, var(--surface) 74%, var(--bg));
}

.todo-task-summary__notes {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.todo-task-summary__link {
  display: flex;
  align-items: center;
}

.todo-field--stacked {
  gap: 4px;
}

.todo-editor__pair {
  display: grid;
  grid-template-columns: 0.85fr 1.15fr;
  gap: 8px;
}

.todo-editor__actions {
  display: flex;
  gap: 5px;
  margin-top: 3px;
}

.todo-save,
.todo-ghost {
  flex: 1;
  min-height: 29px;
  padding: 0 8px;
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.todo-save {
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.todo-ghost {
  border: 1px solid var(--line);
  color: var(--text-muted);
}

.todo-ghost:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-editor--empty {
  min-height: 120px;
}

.todo-editor--empty p {
  margin: 0;
  padding: 14px 11px;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.65;
}

.todo-progress__body {
  padding: 11px;
}

.todo-progress__number {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 34px;
  letter-spacing: -0.05em;
  line-height: 1;
}

.todo-progress__number span {
  margin-left: 2px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 12px;
}

.todo-progress__bar {
  height: 3px;
  margin: 10px 0 12px;
  background: var(--line);
}

.todo-progress__bar span {
  display: block;
  height: 100%;
  background: var(--accent);
  transition: width 300ms var(--ease-out);
}

.todo-progress dl {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin: 0;
}

.todo-progress dl div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 5px 0;
  border-bottom: 1px solid var(--line-soft);
}

.todo-progress dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.todo-progress dd {
  margin: 0;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
}

.todo-progress p {
  margin: 10px 0 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

@media (max-width: 1280px) {
  .todo-biz__head {
    gap: 14px;
  }

  .todo-biz__identity {
    max-width: 280px;
  }

  .todo-biz__layout {
    grid-template-columns: 170px minmax(0, 1fr) 300px;
  }
}

@media (max-width: 1120px) {
  .todo-biz__head {
    gap: 12px;
  }

  .todo-biz__identity {
    max-width: 240px;
  }

  .todo-biz__layout {
    grid-template-columns: 160px minmax(0, 1fr) 280px;
  }

  .todo-search {
    order: 10;
    width: 100%;
    margin-left: 0;
  }
}

@media (max-width: 900px) {
  .todo-biz__head {
    grid-template-columns: 1fr;
    align-items: start;
  }

  .todo-biz__identity {
    max-width: none;
  }

  .todo-biz__layout {
    grid-template-columns: 1fr;
  }

  .todo-biz__stats {
    display: none;
  }

  .todo-new {
    margin-left: 0;
  }

  .todo-field--stacked input {
    font-size: 10px;
  }
}
/* Readability pass: +25-30% for long-session use. Display type stays composed. */
.todo-biz__top {
  font-size: 9px;
}

.todo-kicker {
  font-size: 9px;
}

.todo-biz__identity p {
  max-width: 640px;
  font-size: 14px;
  line-height: 1.65;
}

.todo-biz h1 em {
  font-size: 14px;
}

.todo-biz__stats span {
  font-size: 8px;
}

.todo-biz__stats strong {
  font-size: 26px;
}

.todo-toolbar {
  gap: 9px;
}

.todo-filters button {
  height: 32px;
  padding: 0 11px;
  font-size: 8px;
}

.todo-filters button span {
  font-size: 8px;
}

.todo-filter {
  height: 32px;
  padding: 0 9px;
}

.todo-filter > span {
  font-size: 7px;
}

.todo-filter select {
  height: 26px;
  font-size: 8px;
}

.todo-filter-reset {
  font-size: 8px;
}

.todo-new {
  height: 32px;
  padding: 0 13px;
  font-size: 8px;
}

.todo-search {
  height: 32px;
}

.todo-search input {
  font-size: 9px;
}

.todo-error {
  font-size: 10px;
}

.todo-row {
  gap: 12px;
  min-height: 50px;
  padding: 5px 12px;
}

.todo-check {
  width: 24px;
  height: 24px;
}

.todo-title {
  font-size: 15px;
}

.todo-meta {
  gap: 9px;
  font-size: 8px;
}

.todo-index {
  font-size: 8px;
}

.todo-icon-button {
  width: 28px;
  height: 28px;
}

.todo-list-foot {
  font-size: 8px;
}

.todo-clear {
  font-size: 8px;
}

.todo-state > span {
  font-size: 9px;
}

.todo-state > strong {
  font-size: 22px;
}

.todo-state p {
  max-width: 420px;
  font-size: 13px;
  line-height: 1.6;
}

.todo-state button {
  padding: 9px 12px;
  font-size: 9px;
}

.todo-panel-head {
  height: 37px;
  font-size: 8px;
}

.todo-editor__body {
  gap: 12px;
  padding: 13px;
}

.todo-field > span {
  font-size: 8px;
}

.todo-field em {
  font-size: 7px;
}

.todo-field input,
.todo-field select {
  height: 38px;
  font-size: 14px;
}

.todo-field select {
  font-size: 10px;
}

.todo-field textarea {
  min-height: 120px;
  font-size: 13px;
}

.todo-editor__pair {
  gap: 10px;
}

.todo-save,
.todo-ghost {
  min-height: 36px;
  font-size: 8px;
}

.todo-editor--empty p {
  font-size: 13px;
}

.todo-progress__number {
  font-size: 40px;
}

.todo-progress__number span {
  font-size: 14px;
}

.todo-progress dl div {
  padding: 7px 0;
}

.todo-progress dt {
  font-size: 7px;
}

.todo-progress dd {
  font-size: 12px;
}

.todo-progress p {
  font-size: 7px;
}

.todo-new,
.todo-save,
.todo-check.is-checked {
  border-color: var(--accent-fill);
  background: var(--accent-fill);
}

.todo-save:hover {
  border-color: var(--text);
  background: var(--text);
  color: var(--bg);
}

.todo-row {
  padding-left: calc(12px + var(--depth, 0) * 20px);
}

.todo-row.is-nested {
  padding-left: calc(38px + var(--depth, 0) * 20px);
}

.todo-row.is-nested .todo-copy {
  padding-left: calc(var(--depth, 0) * 22px);
}

.todo-row.is-group {
  background: color-mix(in srgb, var(--accent) 7%, var(--surface));
}

.todo-row.is-group .todo-title {
  flex: 0 1 auto;
  color: color-mix(in srgb, var(--accent) 62%, var(--text));
  font-weight: 600;
}

.todo-row.is-group .todo-meta {
  margin-left: auto;
}

.todo-expand {
  display: grid;
  flex: 0 0 auto;
  width: 20px;
  height: 24px;
  color: var(--text-faint);
  place-items: center;
}

.todo-expand:hover {
  color: var(--text);
}

.todo-group-badge {
  margin-left: 7px;
  padding: 1px 4px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  font-weight: 400;
  letter-spacing: 0.04em;
  vertical-align: 2px;
}

/* Solid dot + check: every task in the group is done. */
.todo-group-done {
  display: grid;
  flex: 0 0 auto;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  place-items: center;
}

.todo-group-summary {
  display: flex;
  gap: 9px;
  align-items: center;
  padding: 9px 0;
  border-top: 1px solid var(--line-soft);
  border-bottom: 1px solid var(--line-soft);
}

.todo-group-summary > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 48px;
}

.todo-group-summary span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.todo-group-summary strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 400;
  line-height: 1;
}

.todo-add-sub {
  display: flex;
  gap: 5px;
  align-items: center;
  min-height: 32px;
  margin-left: auto;
  padding: 0 9px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.todo-add-sub:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.todo-task-dates {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 9px 10px;
  border: 1px solid var(--line);
  background: var(--bg);
}

.todo-task-dates div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.todo-task-dates span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-task-dates strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-autosave-hint {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
  line-height: 1.5;
}

.todo-filter-state {
  border: 1px solid var(--line);
  background: var(--surface);
}

.todo-filter-state__body {
  padding: 10px 11px;
}

.todo-filter-state dl {
  display: grid;
  margin: 0;
}

.todo-filter-state dl div {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  padding: 4px 0;
  border-bottom: 1px solid var(--line-soft);
}

.todo-filter-state dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-filter-state dd {
  max-width: 180px;
  margin: 0;
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-filter-state__head {
  display: flex;
  gap: 8px;
  align-items: center;
}

.todo-filter-state__refresh {
  min-height: 24px;
  padding: 0 8px;
  border: 1px solid var(--line);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-filter-state__refresh:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--text);
}

.todo-filter-state__refresh:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.todo-row {
  position: relative;
  cursor: grab;
}

.todo-row.is-dragging {
  opacity: 0.38;
  cursor: grabbing;
}

.todo-row.is-drop-before::before,
.todo-row.is-drop-after::after {
  position: absolute;
  right: 0;
  left: 0;
  z-index: 2;
  height: 2px;
  background: var(--accent);
  content: '';
}

.todo-row.is-drop-before::before {
  top: -1px;
}

.todo-row.is-drop-after::after {
  bottom: -1px;
}

.todo-row.is-drop-inside {
  outline: 1px solid var(--accent);
  outline-offset: -1px;
  background: color-mix(in srgb, var(--accent) 9%, var(--surface));
}

.todo-root-drop {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 3;
  display: flex;
  gap: 6px 12px;
  align-items: baseline;
  padding: 10px 12px;
  border: 1px dashed var(--line-strong);
  background: color-mix(in srgb, var(--surface) 94%, var(--bg));
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.todo-root-drop.is-over {
  border-color: var(--accent);
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}

.todo-root-drop small {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 10px;
}
</style>
