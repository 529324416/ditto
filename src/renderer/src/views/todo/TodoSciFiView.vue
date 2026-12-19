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
    class="todo-sf"
    :class="{ 'is-flow': mode === 'flow' }"
  >
    <TodoFlowView
      v-if="mode === 'flow'"
      variant="scifi"
      @back="setMode('edit')"
    />
    <template v-else>
    <div class="tsf-top">
      <RouterLink class="tsf-back" to="/modules">
        <ChevronLeft :size="13" :stroke-width="1.5" />
        MODULE ACCESS / TASKS
      </RouterLink>
      <span>DITTO / NODE 01 / TASK MATRIX</span>
      <div class="tsf-top__actions">
        <TodoModeSwitch variant="scifi" />
        <TodoGlobalSearch variant="scifi" @focus="openTaskFromMode" />
        <span class="tsf-sync" :class="{ 'is-error': state.error }"><i /> {{ syncLabel }}</span>
      </div>
    </div>

    <template v-if="mode === 'edit'">
      <header class="tsf-head">
      <div>
        <div class="tsf-kicker">
          <span class="tsf-red">// PROJECT ACCESS</span>
          <span>{{ activeProjectArchived ? 'ARCHIVED PROJECT / VIEW ONLY' : 'ACTIVE PROJECT / TASK MATRIX' }}</span>
        </div>
        <h1>TASKS<em>{{ activeProject?.title ?? 'NO PROJECT' }}</em></h1>
        <p>{{ activeProject?.description || '一个真正可用的本地清单。新增、重命名、设置优先级、标完成，立刻写入本地文档。' }}</p>
      </div>

      <CompletionHeatmap
        :months="completionHeatmap.months"
        :total="completionHeatmap.total"
        variant="scifi"
        bare
        title="COMPLETION ACTIVITY / ALL PROJECTS / LAST 12 MONTHS"
        @select-day="openCompletedDay"
      />

      <div class="tsf-stats">
        <div><span>OPEN</span><strong>{{ stats.open }}</strong></div>
        <div><span>DONE</span><strong>{{ stats.done }}</strong></div>
        <div><span>NODE TOTAL</span><strong>{{ stats.total }}</strong></div>
      </div>
    </header>

    <div class="tsf-grid">
      <TodoProjectRail variant="scifi" />

      <main class="tsf-main" @dragover="onListDragOver">
        <div v-if="!state.loaded" class="tsf-state">
          <span>READING LOCAL DOCUMENT</span>
          <strong>LOADING TASK MATRIX …</strong>
        </div>

        <div v-else-if="!activeProject" class="tsf-state tsf-state--empty">
          <span>NO PROJECT / 00</span>
          <strong>CREATE A PROJECT FIRST.</strong>
          <p>用左侧的 NEW PROJECT 建一个项目；任务和分组都归属于项目。</p>
        </div>

        <template v-else>
        <div v-if="activeProjectArchived" class="tsf-archive-banner">
          <div>
            <span>ARCHIVED PROJECT / VIEW ONLY</span>
            <p>This project is archived. Restore it to add or edit tasks.</p>
          </div>
          <button type="button" @click="restoreActiveProject">RESTORE PROJECT</button>
        </div>

        <div class="tsf-toolbar">
          <div class="tsf-filters" role="group" aria-label="Task filters">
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
            class="tsf-filter-reset todo-groups-toggle"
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
            variant="scifi"
            :options="priorityOptions"
          />

          <TodoFilterSelect
            v-model="aiPendingFilter"
            label="AI PENDING"
            variant="scifi"
            :options="aiPendingOptions"
          />

          <TodoTagFilter
            v-model="tagFilter"
            v-model:match="tagMatch"
            :templates="tagTemplates"
            variant="scifi"
          />

          <label class="tsf-search">
            <Search :size="12" :stroke-width="1.5" />
            <input v-model="query" type="search" placeholder="FILTER NODES" aria-label="Filter tasks by text" />
            <button v-if="query" type="button" aria-label="Clear search" @click="query = ''">
              <X :size="11" :stroke-width="1.6" />
            </button>
          </label>

          <button
            v-if="filtersActive"
            type="button"
            class="tsf-filter-reset"
            @click="resetView"
          >
            CLEAR
          </button>

          <button
            v-if="!activeProjectArchived"
            type="button"
            class="tsf-trash-open"
            :aria-label="`Open recycle bin, ${trashCount} entries`"
            @click="trashOpen = true"
          >
            <Trash2 :size="11" :stroke-width="1.5" />
            TRASH <span>{{ trashCount }}</span>
          </button>

          <button
            v-if="!activeProjectArchived"
            type="button"
            class="tsf-clear"
            :disabled="stats.done === 0"
            @click="clearCompleted"
          >
            CLEAR DONE
          </button>

          <button v-if="!activeProjectArchived" type="button" class="tsf-new" @click="openRootModal">
            <Plus :size="12" :stroke-width="1.6" />
            NEW NODE
          </button>
        </div>

        <TodoDateFocusBanner
          v-if="dateFocusActive"
          :date="completedOn ?? ''"
          :count="dateFocusCount"
          :project-title="activeProject?.title ?? ''"
          variant="scifi"
          @clear="clearCompletedDay"
        />

        <p v-if="state.error" class="tsf-error">LOCAL DOCUMENT / {{ state.error }}</p>

        <template v-if="visibleRows.length">
          <div ref="listRef" class="tsf-list">
            <div
              v-for="(row, index) in visibleRows"
              :key="row.node.id"
              :data-node-id="row.node.id"
              class="tsf-row"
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
              <span class="tsf-row__index">{{ String(index + 1).padStart(2, '0') }}</span>

              <template v-if="isTodoGroup(row.node)">
                <button
                  type="button"
                  class="tsf-expand"
                  :aria-label="row.collapsed ? 'Expand group' : 'Collapse group'"
                  :aria-expanded="!row.collapsed"
                  @click.stop="toggleGroup(row.node.id)"
                >
                  <ChevronRight v-if="row.collapsed" :size="14" :stroke-width="1.6" />
                  <ChevronDown v-else :size="14" :stroke-width="1.6" />
                </button>
                <div class="tsf-row__copy">
                  <div class="tsf-row__line">
                    <span class="tsf-row__title">{{ row.node.title }}</span>
                    <span class="tsf-group-badge">GROUP</span>
                    <span class="tsf-row__meta">
                      <span
                        v-if="row.groupComplete"
                        class="tsf-group-done"
                        role="img"
                        aria-label="All tasks completed"
                        title="All tasks completed"
                      >
                        <Check :size="7" :stroke-width="3" />
                      </span>
                      <span>{{ row.groupTotal }} TASKS</span>
                      <span v-if="row.collapsed">COLLAPSED</span>
                    </span>
                  </div>
                  <span v-if="row.node.notes.trim().length" class="tsf-note-preview">
                    {{ todoNotesPreview(row.node.notes) }}
                  </span>
                </div>
                <span class="tsf-row__state" aria-hidden="true" />
              </template>

              <template v-else>
                <button
                  type="button"
                  class="tsf-check"
                  :class="{ 'is-checked': taskDone(row) }"
                  :aria-label="taskDone(row) ? 'Reopen task' : 'Complete task'"
                  :aria-pressed="taskDone(row)"
                  :disabled="activeProjectArchived"
                  @click.stop="toggleTask(row.node.id)"
                >
                  <Check v-if="taskDone(row)" :size="11" :stroke-width="2" />
                </button>
                <div class="tsf-row__copy">
                  <div class="tsf-row__line">
                    <button
                      v-if="!taskDone(row)"
                      type="button"
                      class="tsf-ai-toggle"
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
                      <Sparkles :size="11" :stroke-width="1.7" />
                    </button>
                    <TodoTagStrip v-if="row.tags.length" :tags="row.tags" />
                    <span class="tsf-row__title">{{ row.node.title }}</span>
                    <span v-if="taskAiPending(row)" class="tsf-ai-badge">
                      AI PENDING
                    </span>
                    <TodoLinkChip
                      v-if="taskLink(row)"
                      :url="taskLink(row)"
                      variant="scifi"
                    />
                    <span class="tsf-priority" :class="`is-${taskPriority(row)}`">
                      {{ todoPriorityLabel(taskPriority(row)) }}
                    </span>
                    <span
                      v-if="taskDueLabel(row)"
                      class="tsf-due"
                      :class="{ 'is-overdue': taskOverdue(row) }"
                    >
                      {{ taskDueLabel(row) }}
                    </span>
                  </div>
                  <span v-if="row.node.notes.trim().length" class="tsf-note-preview">
                    {{ todoNotesPreview(row.node.notes) }}
                  </span>
                </div>
                <span class="tsf-row__state">
                  {{ taskSoftDone(row) ? 'IN PROGRESS' : taskDone(row) ? 'DONE' : 'OPEN' }}
                </span>
              </template>

              <button
                v-if="
                  !activeProjectArchived &&
                  row.node.type === 'task' &&
                  row.node.status === 'open'
                "
                type="button"
                class="tsf-delete tsf-soft"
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
                <Pause v-if="taskSoftDone(row)" :size="12" :stroke-width="1.6" />
                <Play v-else :size="12" :stroke-width="1.6" />
              </button>

              <button
                v-if="!activeProjectArchived"
                type="button"
                class="tsf-delete"
                :aria-label="isTodoGroup(row.node) ? 'Delete group and children' : 'Delete task'"
                :title="isTodoGroup(row.node) ? 'Delete group and children' : 'Delete task'"
                @click.stop="removeNode(row.node.id)"
              >
                <Trash2 :size="12" :stroke-width="1.4" />
              </button>
            </div>
          </div>
          <div class="tsf-footline">
            <span>{{ visibleRows.length }} VISIBLE / {{ stats.total }} TASKS TOTAL · DRAG TO MOVE</span>
            <span>DATA / USERDATA/DOCUMENTS</span>
          </div>

          <div
            v-if="draggingId && draggingIsNested"
            class="tsf-root-drop"
            :class="{ 'is-over': dropTarget?.mode === 'root' }"
            @dragover.prevent="dragOverRoot"
            @drop.prevent="dropOnRoot"
          >
            <span>DROP AT ROOT</span>
            <small>Move here to detach from its group</small>
          </div>
        </template>

        <div v-else class="tsf-state tsf-state--empty">
          <span>{{
            filtersActive ? 'NO MATCH / 00' : activeProjectArchived ? 'ARCHIVED / 00' : 'EMPTY / 00'
          }}</span>
          <strong>{{
            filtersActive
              ? 'NO NODES MATCH THESE FILTERS.'
              : activeProjectArchived
                ? 'THIS PROJECT IS ARCHIVED.'
                : 'NO TASK NODES YET.'
          }}</strong>
          <p>{{
            filtersActive
              ? 'CHANGE THE FILTER COMBINATION OR CLEAR IT.'
              : activeProjectArchived
                ? 'RESTORE THE PROJECT TO ADD TASK NODES.'
                : '写下一个真实目标，THE MATRIX WILL FOLLOW.'
          }}</p>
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
                  : 'NEW NODE'
            }}
            <ArrowUpRight :size="11" :stroke-width="1.5" />
          </button>
        </div>
        </template>
      </main>

      <aside class="tsf-side">
        <TodoBatchPanel
          v-if="batchMode"
          :tasks="batchTasks"
          variant="scifi"
          :archived="activeProjectArchived"
          @clear="clearSelection"
          @delete="deleteSelectedTasks"
        />

        <section v-else-if="selected" class="tsf-panel tsf-editor">
          <div class="tsf-panel__head">
            <span>{{ selectedIsGroup ? 'GROUP NODE / EDIT' : 'TASK NODE / EDIT' }}</span>
            <span class="tsf-panel__head-actions">
              <button
                v-if="selectedTask && !completedTask"
                type="button"
                class="tsf-panel__details"
                :disabled="activeProjectArchived"
                @click="openTaskSettings"
              >
                <SlidersHorizontal :size="10" :stroke-width="1.6" />
                DETAILS
              </button>
              <span>{{ selectedIsGroup ? 'GROUP' : selectedTask?.status.toUpperCase() }}</span>
            </span>
          </div>
          <div class="tsf-editor__body">
            <div v-if="activeProjectArchived" class="tsf-readonly-note">
              <span>ARCHIVED / READ ONLY</span>
              <button type="button" @click="restoreActiveProject">RESTORE</button>
            </div>

            <TodoCompletedTaskCard
              v-if="completedTask"
              :task="completedTask"
              variant="scifi"
              :project-title="activeProject?.title ?? ''"
              :archived="activeProjectArchived"
              @reopen="reopenCompletedTask"
            />

            <template v-else>
              <label class="tsf-field tsf-field--stacked">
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
              variant="scifi"
            />

            <button
              v-if="selectedTask"
              type="button"
              class="tsf-ai-pending"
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

            <label v-if="selectedIsGroup" class="tsf-field tsf-field--stacked">
              <span>NOTES <em>CTRL + ENTER TO SAVE</em></span>
              <UiTextarea
                v-model="draft.notes"
                :rows="4"
                maxlength="4000"
                placeholder="OPTIONAL DETAIL"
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
              class="tsf-task-summary"
            >
              <p v-if="selectedTask.notes.trim()" class="tsf-task-summary__notes">
                {{ selectedTask.notes }}
              </p>
              <div v-if="selectedTask.link" class="tsf-task-summary__link">
                <TodoLinkChip :url="selectedTask.link" variant="scifi" />
              </div>
            </div>

            <div v-if="selectedIsGroup" class="tsf-group-summary">
              <div><span>CHILDREN</span><strong>{{ selectedGroupTotal }}</strong></div>
              <button
                v-if="!activeProjectArchived"
                type="button"
                class="tsf-add-sub"
                @click="openSubtaskModal"
              >
                <Plus :size="11" :stroke-width="1.7" />
                ADD SUBTASK
              </button>
            </div>

            <div v-else class="tsf-editor__pair">
              <label class="tsf-field">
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
              <div class="tsf-field">
                <span>DUE</span>
                <TodoDatePicker
                  :model-value="draft.dueDate"
                  variant="scifi"
                  label="Task due date"
                  clearable
                  wide
                  align="right"
                  :disabled="activeProjectArchived"
                  @update:model-value="onDueDateChange"
                />
              </div>
            </div>

            <div v-if="!selectedIsGroup" class="tsf-tag-section">
              <TodoTagEditor :task-id="selected.id" variant="scifi" />
            </div>

            <TodoDependencySummary
              v-if="selectedTask && !selectedIsGroup"
              :task="selectedTask"
              variant="scifi"
              :disabled="activeProjectArchived"
              @manage="openDependencies"
            />

            <p v-if="formError" class="tsf-error tsf-error--compact">{{ formError }}</p>
            </template>
          </div>
        </section>

        <section v-if="!selected" class="tsf-panel tsf-filter-state">
          <div class="tsf-panel__head">
            <span>FILTER STATE</span>
            <span class="tsf-filter-state__head">
              <span>{{ activeFilterCount ? `${activeFilterCount} ACTIVE` : 'DEFAULT' }}</span>
              <button
                type="button"
                class="tsf-filter-state__refresh"
                :disabled="!filtersActive"
                @click="resetView"
              >
                REFRESH
              </button>
            </span>
          </div>
          <div class="tsf-filter-state__body">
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

        <section v-if="!selected" class="tsf-panel tsf-progress">
          <div class="tsf-panel__head">
            <span>LOCAL PROGRESS</span>
            <span>{{ syncLabel }}</span>
          </div>
          <div class="tsf-progress__body">
            <div class="tsf-progress__number">{{ stats.completion }}<span>%</span></div>
            <div class="tsf-progress__bar"><span :style="{ width: `${stats.completion}%` }" /></div>
            <div class="tsf-progress__rows">
              <div><span>DUE TODAY</span><strong>{{ stats.dueToday }}</strong></div>
              <div><span>OVERDUE</span><strong>{{ stats.overdue }}</strong></div>
              <div><span>TOTAL TASKS</span><strong>{{ stats.total }}</strong></div>
            </div>
            <p>{{ state.lastSavedAt ? `LAST WRITE ${state.lastSavedAt.slice(11, 19)}` : 'NO WRITE YET' }}</p>
          </div>
        </section>

        <TodoProjectHealthPanel
          v-if="!selected"
          :health="activeHealth"
          variant="scifi"
        />
      </aside>
    </div>
    </template>

    <TodoStatsView
      v-else-if="mode === 'stats'"
      variant="scifi"
      @select-day="openCompletedDay"
      @open-project="openProjectFromStats"
    />
    <TodoGanttView
      v-else-if="mode === 'gantt'"
      variant="scifi"
      @open-task="openTaskFromMode"
    />
    <TodoCalendarView
      v-else-if="mode === 'calendar'"
      variant="scifi"
      @open-task="openTaskFromMode"
      @create-task="openCalendarAdd"
    />
    <TodoKanbanView
      v-else-if="mode === 'kanban'"
      variant="scifi"
      @open-task="openTaskFromMode"
      @add-task="openKanbanAdd"
    />
    <TodoVersionView
      v-else-if="mode === 'version'"
      variant="scifi"
      @add-task="openVersionTask"
    />
    <TodoReportView v-else-if="mode === 'report'" variant="scifi" />
    <TodoLoopView v-else-if="mode === 'loop'" variant="scifi" />

    <TodoTaskModal
      :open="modalOpen"
      variant="scifi"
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
      variant="scifi"
      :task-id="settingsTaskId"
      @close="closeTaskSettings"
    />

    <TodoDependencyModal
      :open="dependencyOpen"
      variant="scifi"
      :task-id="dependencyTaskId"
      @close="dependencyOpen = false"
    />

    <TodoTrashModal
      :open="trashOpen"
      variant="scifi"
      @close="trashOpen = false"
    />
    <TodoUndoToast variant="scifi" />
    </template>
  </section>
</template>

<style scoped>
.todo-sf {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 0;
  padding: 13px 18px 18px;
  overflow: auto;
  /* Views have different heights: keep the scrollbar gutter so the top bar
     never shifts left / right when ← / → switches the mode. */
  scrollbar-gutter: stable;
  color: var(--text);
}

.todo-sf.is-flow {
  gap: 0;
  padding: 0;
  overflow: hidden;
  scrollbar-gutter: auto;
}

.tsf-top {
  display: flex;
  gap: 13px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.tsf-top__actions {
  display: flex;
  gap: 10px;
  align-items: center;
}

.tsf-back {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-muted);
  transition: color 130ms linear;
}

.tsf-back:hover {
  color: var(--text);
}

.tsf-sync {
  display: flex;
  gap: 5px;
  align-items: center;
}

.tsf-sync i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--text-soft);
}

.tsf-sync.is-error {
  color: var(--danger);
}

.tsf-sync.is-error i {
  background: var(--danger);
}

.tsf-head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 18px;
  align-items: start;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line);
}

.tsf-head > div:first-child {
  min-width: 0;
  max-width: 460px;
}

.tsf-kicker {
  display: flex;
  gap: 12px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.tsf-red {
  padding: 2px 5px;
  background: var(--accent);
  color: var(--on-accent);
}

.tsf-head h1 {
  display: flex;
  gap: 12px;
  align-items: baseline;
  margin: 10px 0 5px;
  color: transparent;
  font-family: var(--font-display);
  font-size: clamp(38px, 4.8vw, 64px);
  font-weight: 400;
  letter-spacing: 0.015em;
  line-height: 0.9;
  -webkit-text-stroke: 1px color-mix(in srgb, var(--text) 92%, transparent);
}

.tsf-head h1 em {
  max-width: min(420px, 42vw);
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 10px;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
  -webkit-text-stroke: 0;
}

.tsf-head p {
  display: -webkit-box;
  max-width: 560px;
  margin: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 9px;
  line-height: 1.6;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.tsf-stats {
  display: flex;
  flex: 0 0 auto;
  align-self: end;
  padding-bottom: 2px;
}

.tsf-stats div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 64px;
  padding: 0 12px;
  border-left: 1px solid var(--line);
}

.tsf-stats div:first-child {
  border-left: 0;
}

.tsf-stats span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.06em;
}

.tsf-stats strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 400;
  line-height: 1;
}

.tsf-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.tsf-field > span {
  display: flex;
  gap: 6px;
  align-items: baseline;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.06em;
}

.tsf-field em {
  color: var(--text-faint);
  font-size: 4px;
  font-style: normal;
  letter-spacing: 0.03em;
  opacity: 0.7;
}

.tsf-field input,
.tsf-field select,
.tsf-field textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 8px;
}

.tsf-field input,
.tsf-field select {
  height: 28px;
  padding: 0 7px;
}

.tsf-field select {
  color-scheme: inherit;
  font-size: 7px;
}

.tsf-field textarea {
  min-height: 90px;
  padding: 7px;
  resize: vertical;
  font-family: var(--font-body);
  font-size: 9px;
  line-height: 1.55;
}

.tsf-field input:focus,
.tsf-field select:focus,
.tsf-field textarea:focus {
  border-color: var(--accent);
}

.tsf-field input:disabled,
.tsf-field select:disabled,
.tsf-field textarea:disabled {
  cursor: not-allowed;
  opacity: 0.62;
}

.tsf-link-field {
  display: flex;
  gap: 3px;
  align-items: center;
  height: 28px;
  padding: 0 4px 0 7px;
  border: 1px solid var(--line);
  background: var(--bg);
}

.tsf-link-field:focus-within {
  border-color: var(--accent);
}

.tsf-link-field.is-invalid {
  border-color: var(--accent);
}

.tsf-link-field input {
  flex: 1;
  min-width: 0;
  height: auto;
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 9px;
}

.tsf-link-field input:focus {
  border: 0;
}

.tsf-link-field__open,
.tsf-link-field__clear {
  display: grid;
  flex: none;
  width: 20px;
  height: 20px;
  color: var(--text-faint);
  place-items: center;
}

.tsf-link-field__open:hover:not(:disabled),
.tsf-link-field__clear:hover {
  color: var(--accent);
}

.tsf-link-field__open:disabled {
  cursor: not-allowed;
  opacity: 0.35;
}

.tsf-link-field__hint {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.03em;
}

.tsf-check:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.tsf-error {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
}

.tsf-error--compact {
  margin-top: 1px;
}

.tsf-grid {
  display: grid;
  flex: 1;
  grid-template-columns: 204px minmax(0, 1fr) 326px;
  gap: 8px;
  align-items: stretch;
  min-height: 0;
}

.tsf-archive-banner {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--line));
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.tsf-archive-banner span {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.tsf-archive-banner p {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.5;
}

.tsf-archive-banner button,
.tsf-readonly-note button {
  flex: 0 0 auto;
  min-height: 26px;
  padding: 0 9px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.tsf-archive-banner button:hover,
.tsf-readonly-note button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.tsf-readonly-note {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 7px 8px;
  border: 1px solid color-mix(in srgb, var(--accent) 34%, var(--line));
  background: color-mix(in srgb, var(--accent) 4%, transparent);
}

.tsf-readonly-note span {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.tsf-main {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  min-height: 0;
}

.tsf-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.tsf-filters {
  display: flex;
  gap: 1px;
}

.tsf-filters button {
  display: flex;
  gap: 4px;
  align-items: center;
  height: 25px;
  padding: 0 8px;
  border: 1px solid transparent;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.tsf-filters button span {
  color: var(--text-faint);
}

.tsf-filters button.is-active {
  border-color: var(--line-strong);
  color: var(--text);
}

.tsf-filters button.is-active span {
  color: var(--accent);
}

.tsf-filter {
  display: flex;
  gap: 5px;
  align-items: center;
  height: 25px;
  padding: 0 6px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.tsf-filter > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 4px;
  letter-spacing: 0.04em;
}

.tsf-filter select {
  max-width: 130px;
  height: 21px;
  padding: 0 2px;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text-soft);
  color-scheme: inherit;
  font-family: var(--font-mono);
  font-size: 5px;
}

.tsf-filter-reset {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.tsf-filter-reset:hover {
  color: var(--text);
}

.todo-groups-toggle.is-active {
  color: var(--accent);
}

.tsf-trash-open {
  display: flex;
  gap: 4px;
  align-items: center;
  height: 25px;
  padding: 0 8px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.tsf-trash-open span {
  color: var(--accent);
}

.tsf-trash-open:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.tsf-new {
  display: flex;
  gap: 5px;
  align-items: center;
  height: 25px;
  margin-left: auto;
  padding: 0 9px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
  transition:
    background-color 130ms linear,
    color 130ms linear;
}

.tsf-new:hover {
  border-color: var(--text);
  background: var(--text);
  color: var(--bg);
}

.tsf-search {
  display: flex;
  gap: 6px;
  align-items: center;
  width: 190px;
  height: 25px;
  padding: 0 7px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text-faint);
}

.tsf-search:focus-within {
  border-color: var(--accent);
}

.tsf-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 6px;
}

.tsf-search input::placeholder {
  color: var(--text-faint);
}

.tsf-search button {
  display: grid;
  width: 14px;
  height: 14px;
  color: var(--text-faint);
  place-items: center;
}

.tsf-clear {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.tsf-clear:hover:not(:disabled) {
  color: var(--text);
}

.tsf-clear:disabled {
  cursor: not-allowed;
  opacity: 0.35;
}

.tsf-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  border: 1px solid var(--line);
  background:
    repeating-linear-gradient(
      0deg,
      transparent 0 35px,
      color-mix(in srgb, var(--text) 2.4%, transparent) 36px
    ),
    color-mix(in srgb, var(--surface) 76%, transparent);
  overflow: auto;
}

.tsf-row {
  display: grid;
  grid-template-columns: 24px 20px minmax(0, 1fr) 44px 24px 24px;
  gap: 8px;
  align-items: center;
  min-height: 47px;
  padding: 6px 9px;
  border-bottom: 1px solid var(--line-soft);
  cursor: pointer;
  transition: background-color 120ms linear;
}

.tsf-row:last-child {
  border-bottom: 0;
}

.tsf-row:hover {
  background: var(--surface-hover);
}

.tsf-row.is-selected {
  background: color-mix(in srgb, var(--accent) 5%, var(--surface));
  box-shadow: inset 2px 0 0 var(--accent);
}

.tsf-row.is-done {
  opacity: 0.58;
}

.tsf-row.is-soft-done {
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.tsf-row.is-soft-done .tsf-row__state {
  color: var(--accent);
}

.tsf-row__index {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
}

.tsf-check {
  display: grid;
  width: 18px;
  height: 18px;
  border: 1px solid var(--line-strong);
  color: var(--bg);
  place-items: center;
}

.tsf-check.is-checked {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.tsf-row__copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.tsf-row__title {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-body);
  font-size: 10px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tsf-note-preview {
  overflow: hidden;
  max-width: 100%;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 9px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tsf-row.is-done .tsf-row__title {
  color: var(--text-muted);
  text-decoration: line-through;
}

.tsf-row__line {
  display: flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
}

.tsf-row__line .tsf-row__title {
  flex: 1;
  min-width: 0;
}

.tsf-ai-toggle {
  display: grid;
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  color: var(--text-faint);
  place-items: center;
  transition: color 130ms var(--ease-out);
}

.tsf-ai-toggle:hover,
.tsf-ai-toggle.is-active {
  color: var(--accent);
}

.tsf-ai-toggle:disabled {
  cursor: default;
  opacity: 0.45;
}

.tsf-ai-pending {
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

.tsf-ai-pending em {
  color: var(--text-faint);
  font-style: normal;
}

.tsf-ai-pending:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.tsf-ai-pending.is-active {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--accent);
}

.tsf-ai-pending.is-active em {
  color: var(--accent);
}

.tsf-ai-pending:disabled {
  cursor: default;
  opacity: 0.55;
}

.tsf-row__meta {
  display: flex;
  flex: 0 0 auto;
  gap: 7px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.tsf-priority {
  flex: 0 0 auto;
  padding: 1px 4px;
  border: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
  line-height: 1.4;
}

.tsf-priority.is-high {
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
  color: var(--accent);
}

.tsf-ai-badge {
  flex: 0 0 auto;
  padding: 1px 4px;
  border: 1px solid color-mix(in srgb, var(--accent) 42%, transparent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
  line-height: 1.4;
  white-space: nowrap;
}

.tsf-due {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.tsf-due.is-overdue {
  color: var(--accent);
}

.tsf-row__state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
  text-align: right;
}

.tsf-delete {
  display: grid;
  width: 22px;
  height: 22px;
  color: var(--text-faint);
  place-items: center;
}

/* In-progress and delete are two separate icons after the state column; pin the
   last one so it never wraps into an implicit second row. */
.tsf-row > .tsf-delete:last-child {
  grid-column: 6;
}

.tsf-delete:hover {
  color: var(--accent);
}

.tsf-soft.is-active,
.tsf-delete.tsf-soft:hover {
  color: var(--accent);
}

.tsf-footline {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.tsf-state {
  display: flex;
  flex: 1;
  min-height: 260px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 1px dashed var(--line-strong);
  text-align: center;
}

.tsf-state > span {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.tsf-state strong {
  margin-top: 10px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 400;
  letter-spacing: 0.01em;
}

.tsf-state p {
  max-width: 300px;
  margin: 7px 0 13px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 9px;
}

.tsf-state button {
  display: flex;
  gap: 4px;
  align-items: center;
  padding: 6px 8px;
  border: 1px solid var(--line-strong);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.tsf-state button:hover {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.tsf-side {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  padding-right: 2px;
  overflow-y: auto;
  scrollbar-width: thin;
}

.tsf-panel {
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface) 76%, transparent);
}

.tsf-panel__head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-height: 29px;
  padding: 0 10px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.tsf-panel__head span:first-child {
  color: var(--text-soft);
}

.tsf-editor__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px;
}

.tsf-panel__head-actions {
  display: flex;
  gap: 7px;
  align-items: center;
}

.tsf-panel__details {
  display: flex;
  gap: 4px;
  align-items: center;
  height: 23px;
  padding: 0 7px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.tsf-panel__details:not(:disabled):hover {
  border-color: var(--accent);
  color: var(--accent);
}

.tsf-panel__details:disabled {
  cursor: default;
  opacity: 0.45;
}

.tsf-task-summary {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 7px 9px;
  border-left: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 4%, transparent);
}

.tsf-task-summary__notes {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.55;
  white-space: pre-wrap;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.tsf-task-summary__link {
  display: flex;
  align-items: center;
}

.tsf-field--stacked {
  gap: 4px;
}

.tsf-editor__pair {
  display: grid;
  grid-template-columns: 0.85fr 1.15fr;
  gap: 7px;
}

.tsf-editor__actions {
  display: flex;
  gap: 5px;
  margin-top: 2px;
}

.tsf-save,
.tsf-ghost {
  flex: 1;
  min-height: 27px;
  padding: 0 7px;
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.tsf-save {
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.tsf-ghost {
  border: 1px solid var(--line);
  color: var(--text-muted);
}

.tsf-ghost:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.tsf-editor--empty p {
  margin: 0;
  padding: 13px 10px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 9px;
  line-height: 1.55;
}

.tsf-progress__body {
  padding: 10px;
}

.tsf-progress__number {
  color: transparent;
  font-family: var(--font-display);
  font-size: 31px;
  letter-spacing: 0.02em;
  line-height: 1;
  -webkit-text-stroke: 1px var(--text);
}

.tsf-progress__number span {
  margin-left: 2px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  -webkit-text-stroke: 0;
}

.tsf-progress__bar {
  height: 2px;
  margin: 9px 0 10px;
  background: var(--line);
}

.tsf-progress__bar span {
  display: block;
  height: 100%;
  background: var(--accent);
  transition: width 300ms var(--ease-out);
}

.tsf-progress__rows {
  display: flex;
  flex-direction: column;
  gap: 0;
}

.tsf-progress__rows div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 5px 0;
  border-bottom: 1px solid var(--line-soft);
}

.tsf-progress__rows div:last-child {
  border-bottom: 0;
}

.tsf-progress__rows span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.tsf-progress__rows strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 400;
}

.tsf-progress p {
  margin: 8px 0 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.03em;
}

@media (max-width: 1280px) {
  .tsf-head {
    gap: 14px;
  }

  .tsf-head > div:first-child {
    max-width: 380px;
  }
}

@media (max-width: 1120px) {
  .tsf-head {
    gap: 12px;
  }

  .tsf-head > div:first-child {
    max-width: 250px;
  }

  .tsf-grid {
    grid-template-columns: 176px minmax(0, 1fr) 280px;
  }

  .tsf-search {
    order: 10;
    width: 100%;
    margin-left: 0;
  }
}

@media (max-width: 900px) {
  .tsf-head {
    grid-template-columns: 1fr;
    align-items: start;
  }

  .tsf-head > div:first-child {
    max-width: none;
  }

  .tsf-grid {
    grid-template-columns: 1fr;
  }

  .tsf-stats {
    display: none;
  }

  .tsf-new {
    margin-left: 0;
  }
}
/* Readability pass: +25-30% for long-session use. Display type stays composed. */
.tsf-top {
  font-size: 8px;
}

.tsf-kicker {
  font-size: 8px;
}

.tsf-head p {
  max-width: 620px;
  font-size: 12px;
  line-height: 1.65;
}

.tsf-head h1 em {
  font-size: 12px;
}

.tsf-stats span {
  font-size: 7px;
}

.tsf-stats strong {
  font-size: 24px;
}

.tsf-toolbar {
  gap: 7px;
}

.tsf-filters button {
  height: 30px;
  padding: 0 9px;
  font-size: 7px;
}

.tsf-filters button span {
  font-size: 7px;
}

.tsf-filter {
  height: 30px;
  padding: 0 7px;
}

.tsf-filter > span {
  font-size: 6px;
}

.tsf-filter select {
  height: 24px;
  font-size: 7px;
}

.tsf-filter-reset {
  font-size: 7px;
}

.tsf-new {
  height: 30px;
  padding: 0 10px;
  font-size: 7px;
}

.tsf-search {
  height: 30px;
}

.tsf-search input {
  font-size: 9px;
}

.tsf-clear {
  font-size: 7px;
}

.tsf-row {
  grid-template-columns: 26px 22px minmax(0, 1fr) 48px 26px 26px;
  gap: 9px;
  min-height: 54px;
  padding: 6px 10px;
}

.tsf-row__index {
  font-size: 8px;
}

.tsf-check {
  width: 22px;
  height: 22px;
}

.tsf-row__title {
  font-size: 13px;
}

.tsf-row__meta {
  gap: 8px;
  font-size: 7px;
}

.tsf-row__state {
  font-size: 7px;
}

.tsf-delete {
  width: 26px;
  height: 26px;
}

.tsf-footline {
  font-size: 7px;
}

.tsf-state > span {
  font-size: 8px;
}

.tsf-state strong {
  font-size: 20px;
}

.tsf-state p {
  max-width: 390px;
  font-size: 12px;
}

.tsf-state button {
  padding: 8px 10px;
  font-size: 8px;
}

.tsf-panel__head {
  min-height: 35px;
  font-size: 7px;
}

.tsf-editor__body {
  gap: 10px;
  padding: 11px;
}

.tsf-field > span {
  font-size: 7px;
}

.tsf-field em {
  font-size: 6px;
}

.tsf-field input,
.tsf-field select {
  height: 36px;
  font-size: 11px;
}

.tsf-field select {
  font-size: 9px;
}

.tsf-field textarea {
  min-height: 112px;
  font-size: 12px;
}

.tsf-save,
.tsf-ghost {
  min-height: 34px;
  font-size: 7px;
}

.tsf-editor--empty p {
  font-size: 12px;
}

.tsf-progress__number {
  font-size: 38px;
}

.tsf-progress__number span {
  font-size: 13px;
}

.tsf-progress__rows span {
  font-size: 7px;
}

.tsf-progress__rows strong {
  font-size: 10px;
}

.tsf-progress p {
  font-size: 7px;
}

.tsf-row {
  padding-left: calc(10px + var(--depth, 0) * 20px);
}

.tsf-row.is-nested {
  padding-left: calc(34px + var(--depth, 0) * 20px);
}

.tsf-row.is-nested .tsf-row__copy {
  padding-left: calc(var(--depth, 0) * 22px);
}

.tsf-row.is-group {
  background: color-mix(in srgb, var(--accent) 7%, var(--surface));
}

.tsf-row.is-group .tsf-row__title {
  flex: 0 1 auto;
  color: color-mix(in srgb, var(--accent) 58%, var(--text));
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.01em;
}

.tsf-row.is-group .tsf-row__meta {
  margin-left: auto;
}

.tsf-expand {
  display: grid;
  width: 20px;
  height: 24px;
  color: var(--text-faint);
  place-items: center;
}

.tsf-expand:hover {
  color: var(--text);
}

.tsf-group-badge {
  margin-left: 6px;
  padding: 1px 4px;
  border: 1px solid color-mix(in srgb, var(--accent) 50%, transparent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  font-weight: 400;
  letter-spacing: 0.04em;
  vertical-align: 1px;
}

/* Solid dot + check: every task in the group is done. */
.tsf-group-done {
  display: grid;
  flex: 0 0 auto;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  place-items: center;
}

.tsf-group-summary {
  display: flex;
  gap: 9px;
  align-items: center;
  padding: 9px 0;
  border-top: 1px solid var(--line-soft);
  border-bottom: 1px solid var(--line-soft);
}

.tsf-group-summary > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 46px;
}

.tsf-group-summary span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.tsf-group-summary strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 400;
  line-height: 1;
}

.tsf-add-sub {
  display: flex;
  gap: 5px;
  align-items: center;
  min-height: 30px;
  margin-left: auto;
  padding: 0 8px;
  border: 1px solid var(--accent);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.tsf-add-sub:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.tsf-task-dates {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 8px 9px;
  border: 1px solid var(--line);
  background: var(--bg);
}

.tsf-task-dates div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.tsf-task-dates span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.tsf-task-dates strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tsf-autosave-hint {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.03em;
  line-height: 1.5;
}

.tsf-filter-state__body {
  padding: 9px 10px;
}

.tsf-filter-state dl {
  display: grid;
  margin: 0;
}

.tsf-filter-state dl div {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  padding: 4px 0;
  border-bottom: 1px solid var(--line-soft);
}

.tsf-filter-state dt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.tsf-filter-state dd {
  max-width: 180px;
  margin: 0;
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tsf-filter-state__head {
  display: flex;
  gap: 8px;
  align-items: center;
}

.tsf-filter-state__refresh {
  min-height: 22px;
  padding: 0 7px;
  border: 1px solid var(--line);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.tsf-filter-state__refresh:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--text);
}

.tsf-filter-state__refresh:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.tsf-row {
  position: relative;
  cursor: grab;
}

.tsf-row.is-dragging {
  opacity: 0.38;
  cursor: grabbing;
}

.tsf-row.is-drop-before::before,
.tsf-row.is-drop-after::after {
  position: absolute;
  right: 0;
  left: 0;
  z-index: 2;
  height: 2px;
  background: var(--accent);
  content: '';
}

.tsf-row.is-drop-before::before {
  top: -1px;
}

.tsf-row.is-drop-after::after {
  bottom: -1px;
}

.tsf-row.is-drop-inside {
  outline: 1px solid var(--accent);
  outline-offset: -1px;
  background: color-mix(in srgb, var(--accent) 12%, var(--surface));
}

.tsf-root-drop {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 3;
  display: flex;
  gap: 6px 12px;
  align-items: baseline;
  padding: 9px 10px;
  border: 1px dashed var(--line-strong);
  background: color-mix(in srgb, var(--surface) 94%, var(--bg));
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.tsf-root-drop.is-over {
  border-color: var(--accent);
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.tsf-root-drop small {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 9px;
}
</style>
