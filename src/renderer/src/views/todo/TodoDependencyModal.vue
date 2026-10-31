<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { X } from '@lucide/vue'
import { isTodoTask, type TodoTask } from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import TodoDependencyPicker from './TodoDependencyPicker.vue'

const props = defineProps<{
  open: boolean
  variant: 'business' | 'scifi'
  taskId: string | null
}>()

const emit = defineEmits<{
  close: []
}>()

const store = useTodoStore()

const task = computed<TodoTask | null>(() => {
  if (!props.taskId) return null
  const node = store.nodeById.value.get(props.taskId)
  return node && isTodoTask(node) ? node : null
})

const projectTitle = computed(() =>
  task.value ? (store.projectById.value.get(task.value.projectId)?.title ?? 'NO PROJECT') : ''
)

const selectedTasks = computed<TodoTask[]>(() => {
  if (!task.value) return []
  return task.value.dependsOn.flatMap((id) => {
    const node = store.nodeById.value.get(id)
    return node && isTodoTask(node) ? [node] : []
  })
})

const readOnly = computed(
  () =>
    !task.value ||
    task.value.status === 'done' ||
    Boolean(store.projectById.value.get(task.value.projectId)?.archivedAt)
)

function apply(ids: string[]): void {
  if (!task.value || readOnly.value) return
  store.setTaskDependencies(task.value.id, ids)
}

function remove(id: string): void {
  if (!task.value) return
  apply(task.value.dependsOn.filter((dependencyId) => dependencyId !== id))
}

function clearAll(): void {
  apply([])
}

function requestClose(): void {
  emit('close')
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  requestClose()
}

watch(
  () => [props.open, props.taskId] as const,
  ([open]) => {
    if (!open) return
    // A deleted / completed Task can no longer be edited; close instead of
    // showing an editor that cannot write anything.
    if (!task.value) emit('close')
  }
)

watch(task, (value) => {
  if (props.open && !value) emit('close')
})

onMounted(() => document.addEventListener('keydown', onDocumentKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onDocumentKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="dep-modal__overlay" @click.self="requestClose">
      <section
        class="dep-modal"
        :class="{ 'is-scifi': variant === 'scifi' }"
        role="dialog"
        aria-modal="true"
        aria-label="Task dependencies"
      >
        <header class="dep-modal__head">
          <div>
            <span class="dep-modal__kicker">TASK MATRIX / DEPENDENCIES</span>
            <h2>DEPENDENCIES</h2>
            <p v-if="task">
              {{ task.title }} <span>· {{ projectTitle }}</span>
            </p>
            <p v-else class="dep-modal__context">The selected Task is no longer available.</p>
          </div>
          <button type="button" class="dep-modal__close" aria-label="Close dependencies" @click="requestClose">
            <X :size="16" :stroke-width="1.6" />
          </button>
        </header>

        <div v-if="task" class="dep-modal__body">
          <div class="dep-modal__selected">
            <div class="dep-modal__selected-head">
              <span>PREREQUISITES</span>
              <span>{{ selectedTasks.length }}</span>
            </div>
            <div v-if="selectedTasks.length" class="dep-modal__chips">
              <span
                v-for="dependency in selectedTasks"
                :key="dependency.id"
                class="dep-modal__chip"
                :class="{ 'is-done': dependency.status === 'done' }"
              >
                <span>{{ dependency.title }}</span>
                <button
                  type="button"
                  :disabled="readOnly"
                  :aria-label="`Remove prerequisite ${dependency.title}`"
                  @click="remove(dependency.id)"
                >
                  <X :size="10" :stroke-width="2" />
                </button>
              </span>
            </div>
            <p v-else class="dep-modal__empty">
              NO PREREQUISITES / THIS TASK CAN START IMMEDIATELY
            </p>
            <p v-if="readOnly" class="dep-modal__read-only">
              READ ONLY · REOPEN THE TASK OR RESTORE THE PROJECT TO EDIT
            </p>
          </div>

          <TodoDependencyPicker
            :project-id="task.projectId"
            :owner-task-id="task.id"
            :model-value="task.dependsOn"
            :variant="variant"
            :disabled="readOnly"
            @update:model-value="apply"
          />
        </div>

        <footer class="dep-modal__foot">
          <span>TASK → PREREQUISITE · SAME PROJECT · ACYCLIC</span>
          <div class="dep-modal__actions">
            <button
              v-if="selectedTasks.length && !readOnly"
              type="button"
              class="dep-modal__clear"
              @click="clearAll"
            >
              CLEAR ALL
            </button>
            <button type="button" class="dep-modal__done" @click="requestClose">CLOSE</button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.dep-modal__overlay {
  position: fixed;
  inset: 0;
  z-index: 148;
  display: grid;
  padding: 24px;
  overflow: auto;
  background: color-mix(in srgb, var(--bg) 58%, transparent);
  backdrop-filter: blur(9px);
  place-items: center;
}

.dep-modal {
  display: flex;
  flex-direction: column;
  width: min(640px, 100%);
  max-height: calc(100vh - 48px);
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-popover);
}

.dep-modal.is-scifi {
  border-radius: 0;
  clip-path: polygon(
    0 0,
    calc(100% - 14px) 0,
    100% 14px,
    100% 100%,
    14px 100%,
    0 calc(100% - 14px)
  );
}

.dep-modal__head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px 22px 16px;
  border-bottom: 1px solid var(--line);
}

.dep-modal__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.dep-modal h2 {
  margin: 8px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 27px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
}

.dep-modal.is-scifi h2 {
  color: transparent;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.dep-modal__head p {
  max-width: 460px;
  margin: 10px 0 0;
  overflow: hidden;
  color: var(--text-soft);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dep-modal__head p span {
  color: var(--text-faint);
}

.dep-modal__context {
  color: var(--text-faint) !important;
}

.dep-modal__close {
  display: grid;
  flex: none;
  width: 32px;
  height: 32px;
  color: var(--text-faint);
  place-items: center;
}

.dep-modal__close:hover {
  color: var(--text);
}

.dep-modal__body {
  display: flex;
  flex-direction: column;
  gap: 15px;
  padding: 16px 22px;
  overflow-y: auto;
}

.dep-modal__selected {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-left: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.dep-modal__selected-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.dep-modal__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.dep-modal__chip {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  max-width: 100%;
  min-height: 24px;
  padding: 0 4px 0 8px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.02em;
}

.dep-modal__chip > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dep-modal__chip.is-done {
  color: var(--text-muted);
}

.dep-modal__chip button {
  display: grid;
  flex: none;
  width: 18px;
  height: 18px;
  color: var(--text-faint);
  place-items: center;
}

.dep-modal__chip button:not(:disabled):hover {
  color: var(--danger);
}

.dep-modal__empty {
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.dep-modal__read-only {
  margin: 0;
  color: var(--warm);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.dep-modal__foot {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 22px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.dep-modal__actions {
  display: flex;
  flex: none;
  gap: 6px;
}

.dep-modal__actions button {
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.dep-modal__actions button:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.dep-modal__actions .dep-modal__done {
  border-color: var(--accent);
  color: var(--accent);
}

@media (max-width: 560px) {
  .dep-modal__overlay {
    padding: 12px;
    place-items: start center;
  }

  .dep-modal__foot {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
