<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { SlidersHorizontal, X } from '@lucide/vue'
import {
  todoPriorityLabel,
  type TodoTask
} from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import UiInput from '@renderer/ui/UiInput.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import TodoCompletedTaskCard from './TodoCompletedTaskCard.vue'
import TodoDatePicker from './TodoDatePicker.vue'
import TodoDependencySummary from './TodoDependencySummary.vue'
import TodoLinkChip from './TodoLinkChip.vue'
import TodoMilestoneBadge from './TodoMilestoneBadge.vue'
import TodoTagEditor from './TodoTagEditor.vue'

const props = defineProps<{
  task: TodoTask
  variant: 'business' | 'scifi'
  projectTitle: string
}>()

const emit = defineEmits<{
  close: []
  details: []
  manageDependencies: []
}>()

const store = useTodoStore()
const title = ref(props.task.title)
const done = computed(() => props.task.status === 'done')
const priority = computed(() => todoPriorityLabel(props.task.priority))
const badgeVariant = computed(() => (props.variant === 'scifi' ? 'scifi' : 'business'))

watch(
  () => [props.task.id, props.task.title] as const,
  ([id, nextTitle]) => {
    if (id !== props.task.id) return
    title.value = nextTitle
  }
)

function commitTitle(): void {
  const next = title.value.trim()
  if (!next) {
    title.value = props.task.title
    return
  }
  if (next === props.task.title) return
  if (!store.updateNode(props.task.id, { title: next })) title.value = props.task.title
}

function commitPriority(event: Event): void {
  const value = (event.target as HTMLSelectElement).value as TodoTask['priority']
  if (!store.updateNode(props.task.id, { priority: value })) return
}

function commitDueDate(value: string): void {
  store.updateNode(props.task.id, { dueDate: value || null })
}

function toggleFixed(): void {
  if (done.value) return
  store.setTaskFixed(props.task.id, !props.task.fixed)
}

function completeTask(): void {
  if (done.value) return
  store.toggleTask(props.task.id)
}

function reopen(): void {
  store.toggleTask(props.task.id)
}
</script>

<template>
  <aside class="flow-inspector" :class="`is-${variant}`" aria-label="FLOW task inspector">
    <header class="flow-inspector__head">
      <span>TASK DETAIL</span>
      <span class="flow-inspector__actions">
        <button
          v-if="!done"
          type="button"
          class="flow-inspector__details"
          @click="emit('details')"
        >
          <SlidersHorizontal :size="11" :stroke-width="1.6" />
          DETAILS
        </button>
        <button type="button" class="flow-inspector__close" aria-label="Close inspector" @click="emit('close')">
          <X :size="13" :stroke-width="1.7" />
        </button>
      </span>
    </header>

    <div class="flow-inspector__body">
      <TodoCompletedTaskCard
        v-if="done"
        :task="task"
        :variant="variant"
        :project-title="projectTitle"
        :archived="false"
        @reopen="reopen"
      />

      <template v-else>
        <label class="flow-inspector__field flow-inspector__field--stacked">
          <span>TITLE</span>
          <UiInput
            v-model="title"
            type="text"
            maxlength="200"
            spellcheck="false"
            :focus-ring="false"
            @keydown.enter.prevent="commitTitle"
            @blur="commitTitle"
          />
        </label>

        <div class="flow-inspector__row">
          <TodoMilestoneBadge v-if="task.isMilestone" :variant="badgeVariant" />
          <span class="flow-inspector__priority">{{ priority }}</span>
        </div>

        <div
          v-if="task.notes.trim() || task.link"
          class="flow-inspector__summary"
        >
          <p v-if="task.notes.trim()">{{ task.notes }}</p>
          <TodoLinkChip v-if="task.link" :url="task.link" :variant="variant" />
        </div>

        <div class="flow-inspector__pair">
          <label class="flow-inspector__field">
            <span>PRIORITY</span>
            <UiSelect :value="task.priority" @change="commitPriority">
              <option value="low">LOW</option>
              <option value="normal">NORMAL</option>
              <option value="high">HIGH</option>
            </UiSelect>
          </label>
          <div class="flow-inspector__field">
            <span>DUE</span>
            <TodoDatePicker
              :model-value="task.dueDate ?? ''"
              :variant="variant"
              label="Task due date"
              clearable
              wide
              align="right"
              @update:model-value="commitDueDate"
            />
          </div>
        </div>

        <div class="flow-inspector__section">
          <TodoTagEditor :task-id="task.id" :variant="variant" />
        </div>

        <TodoDependencySummary
          :task="task"
          :variant="variant"
          @manage="emit('manageDependencies')"
        />

        <button
          type="button"
          class="flow-inspector__complete"
          @click="completeTask"
        >
          COMPLETE TASK
        </button>

        <button
          type="button"
          class="flow-inspector__fixed"
          :class="{ 'is-active': task.fixed }"
          :aria-pressed="task.fixed"
          @click="toggleFixed"
        >
          <span>FIXED IN FLOW</span>
          <em>{{ task.fixed ? 'ON' : 'OFF' }}</em>
        </button>
      </template>
    </div>
  </aside>
</template>

<style scoped>
.flow-inspector {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 30;
  display: flex;
  flex-direction: column;
  width: 320px;
  max-height: calc(100% - 32px);
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-popover);
}

.flow-inspector.is-scifi {
  border-radius: 0;
}

.flow-inspector__head {
  display: flex;
  flex: none;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-height: 38px;
  padding: 0 10px 0 13px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.flow-inspector__actions {
  display: flex;
  gap: 4px;
  align-items: center;
}

.flow-inspector__details {
  display: flex;
  gap: 4px;
  align-items: center;
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.flow-inspector__details:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.flow-inspector__close {
  display: grid;
  width: 24px;
  height: 24px;
  color: var(--text-faint);
  place-items: center;
}

.flow-inspector__close:hover {
  color: var(--text);
}

.flow-inspector__body {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-height: 0;
  padding: 11px 13px 13px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.flow-inspector__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.flow-inspector__field--stacked {
  gap: 5px;
}

.flow-inspector__field > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.flow-inspector__field input,
.flow-inspector__field select {
  width: 100%;
  height: 28px;
  padding: 0 7px;
  border: 1px solid var(--line);
  border-radius: 0;
  background: var(--surface-sunken);
  color: var(--text);
  font-size: 11px;
}

.flow-inspector__field input:focus,
.flow-inspector__field select:focus {
  border-color: var(--accent);
  outline: none;
}

.flow-inspector__row {
  display: flex;
  gap: 7px;
  align-items: center;
  min-height: 20px;
}

.flow-inspector__priority {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.flow-inspector__summary {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 0;
  border-top: 1px solid var(--line-soft);
  border-bottom: 1px solid var(--line-soft);
}

.flow-inspector__summary p {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.flow-inspector__pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
  gap: 8px;
}

.flow-inspector__section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.flow-inspector__fixed {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 30px;
  padding: 0 8px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.flow-inspector__complete {
  min-height: 32px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--surface);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.flow-inspector__complete:hover {
  filter: brightness(1.05);
}

.flow-inspector__fixed em {
  color: currentColor;
  font-style: normal;
  opacity: 0.65;
}

.flow-inspector__fixed.is-active {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  color: var(--accent);
}

@media (max-width: 900px) {
  .flow-inspector {
    width: min(300px, calc(100vw - 32px));
  }
}
</style>
