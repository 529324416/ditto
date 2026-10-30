<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArchiveRestore, Trash2, X } from '@lucide/vue'
import { TODO_TRASH_RETENTION_DAYS, type TodoTrashEntry } from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'

const props = defineProps<{
  open: boolean
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  close: []
}>()

const store = useTodoStore()
const entries = computed(() => store.state.trash)
const confirmingId = ref<string | null>(null)
const confirmingEmpty = ref(false)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    confirmingId.value = null
    confirmingEmpty.value = false
  }
)

function projectTitle(entry: TodoTrashEntry): string {
  return store.projectById.value.get(entry.projectId)?.title ?? entry.projectTitle
}

function isArchived(entry: TodoTrashEntry): boolean {
  return Boolean(store.projectById.value.get(entry.projectId)?.archivedAt)
}

function kindLabel(entry: TodoTrashEntry): string {
  if (entry.kind === 'clear-completed') return 'BATCH'
  const root = entry.nodes.find((node) => node.id === entry.rootId)
  return root?.type === 'group' ? 'GROUP' : 'TASK'
}

function countLabel(entry: TodoTrashEntry): string {
  const unit = entry.kind === 'clear-completed' ? 'TASKS' : 'NODES'
  return `${entry.nodes.length} ${unit}`
}

function deletedLabel(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'UNKNOWN'
  const pad = (part: number): string => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

function requestRestore(id: string): void {
  store.restoreTrashEntry(id)
  confirmingId.value = null
}

function requestDelete(id: string): void {
  if (confirmingId.value !== id) {
    confirmingEmpty.value = false
    confirmingId.value = id
    return
  }
  store.deleteTrashEntry(id)
  confirmingId.value = null
}

function requestEmpty(): void {
  if (!confirmingEmpty.value) {
    confirmingId.value = null
    confirmingEmpty.value = true
    return
  }
  store.emptyTrash()
  confirmingEmpty.value = false
}

function close(): void {
  emit('close')
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  if (confirmingId.value) {
    confirmingId.value = null
    return
  }
  if (confirmingEmpty.value) {
    confirmingEmpty.value = false
    return
  }
  close()
}

onMounted(() => document.addEventListener('keydown', onDocumentKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onDocumentKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="todo-trash-modal__overlay" @click.self="close">
      <section
        class="todo-trash-modal"
        :class="{ 'is-scifi': variant === 'scifi' }"
        role="dialog"
        aria-modal="true"
        aria-label="Task recycle bin"
      >
        <header class="todo-trash-modal__head">
          <div>
            <span class="todo-trash-modal__kicker">TASKS / RECYCLE BIN</span>
            <h2>DELETED ITEMS</h2>
            <p>删除的 Task / TaskGroup 会保留在这里，也可以立刻用 Undo 恢复。</p>
          </div>
          <button type="button" class="todo-trash-modal__close" aria-label="Close" @click="close">
            <X :size="16" :stroke-width="1.6" />
          </button>
        </header>

        <div class="todo-trash-modal__body">
          <div v-if="!entries.length" class="todo-trash-empty">
            <Trash2 :size="22" :stroke-width="1.4" />
            <strong>RECYCLE BIN IS EMPTY</strong>
            <p>删除任务后会出现在这里，最多保留 {{ TODO_TRASH_RETENTION_DAYS }} 天。</p>
          </div>

          <ul v-else class="todo-trash-list">
            <li v-for="entry in entries" :key="entry.id" class="todo-trash-entry">
              <div class="todo-trash-entry__copy">
                <div class="todo-trash-entry__meta">
                  <span class="todo-trash-entry__badge">{{ kindLabel(entry) }}</span>
                  <span class="todo-trash-entry__project">{{ projectTitle(entry) }}</span>
                  <span v-if="isArchived(entry)" class="todo-trash-entry__archived">ARCHIVED</span>
                  <time>{{ deletedLabel(entry.deletedAt) }}</time>
                </div>
                <strong>{{ entry.title }}</strong>
                <small>{{ countLabel(entry) }} · AUTO-CLEAR {{ TODO_TRASH_RETENTION_DAYS }} DAYS</small>
              </div>

              <div class="todo-trash-entry__actions">
                <template v-if="confirmingId === entry.id">
                  <span class="todo-trash-entry__warn">DELETE PERMANENTLY?</span>
                  <button
                    type="button"
                    class="todo-trash-action todo-trash-action--danger"
                    @click="requestDelete(entry.id)"
                  >
                    CONFIRM
                  </button>
                  <button type="button" class="todo-trash-action" @click="confirmingId = null">
                    CANCEL
                  </button>
                </template>
                <template v-else>
                  <button
                    type="button"
                    class="todo-trash-action"
                    :aria-label="`Restore ${entry.title}`"
                    @click="requestRestore(entry.id)"
                  >
                    <ArchiveRestore :size="12" :stroke-width="1.5" />
                    RESTORE
                  </button>
                  <button
                    type="button"
                    class="todo-trash-action todo-trash-action--danger"
                    :aria-label="`Delete ${entry.title} permanently`"
                    @click="requestDelete(entry.id)"
                  >
                    <Trash2 :size="12" :stroke-width="1.5" />
                    DELETE
                  </button>
                </template>
              </div>
            </li>
          </ul>
        </div>

        <footer class="todo-trash-modal__foot">
          <span>{{ entries.length }} {{ entries.length === 1 ? 'ENTRY' : 'ENTRIES' }}</span>
          <div class="todo-trash-modal__foot-actions">
            <template v-if="confirmingEmpty">
              <span class="todo-trash-entry__warn">EMPTY THE WHOLE BIN?</span>
              <button
                type="button"
                class="todo-trash-action todo-trash-action--danger"
                @click="requestEmpty"
              >
                CONFIRM EMPTY
              </button>
              <button type="button" class="todo-trash-action" @click="confirmingEmpty = false">
                CANCEL
              </button>
            </template>
            <button
              v-else
              type="button"
              class="todo-trash-action todo-trash-action--danger"
              :disabled="!entries.length"
              @click="requestEmpty"
            >
              EMPTY TRASH
            </button>
            <button type="button" class="todo-trash-action" @click="close">CLOSE</button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.todo-trash-modal__overlay {
  position: fixed;
  inset: 0;
  z-index: 130;
  display: grid;
  padding: 24px;
  overflow: auto;
  background: color-mix(in srgb, var(--bg) 58%, transparent);
  backdrop-filter: blur(9px);
  place-items: center;
}

.todo-trash-modal {
  display: flex;
  flex-direction: column;
  width: min(680px, 100%);
  max-height: calc(100vh - 48px);
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-popover);
}

.todo-trash-modal.is-scifi {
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

.todo-trash-modal__head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px 22px 16px;
  border-bottom: 1px solid var(--line);
}

.todo-trash-modal__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.todo-trash-modal h2 {
  margin: 8px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 27px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
}

.todo-trash-modal.is-scifi h2 {
  color: transparent;
  font-size: 25px;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-trash-modal__head p {
  max-width: 430px;
  margin: 10px 0 0;
  color: var(--text-faint);
  font-size: 12px;
  line-height: 1.55;
}

.todo-trash-modal__close {
  display: grid;
  flex: none;
  width: 32px;
  height: 32px;
  color: var(--text-faint);
  place-items: center;
}

.todo-trash-modal__close:hover {
  color: var(--text);
}

.todo-trash-modal__body {
  min-height: 160px;
  padding: 10px 22px 16px;
  overflow-y: auto;
}

.todo-trash-empty {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  min-height: 190px;
  color: var(--text-faint);
  text-align: center;
}

.todo-trash-empty strong {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.todo-trash-empty p {
  margin: 0;
  font-size: 12px;
}

.todo-trash-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.todo-trash-entry {
  display: flex;
  gap: 14px;
  align-items: center;
  justify-content: space-between;
  padding: 11px 12px;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--text) 3%, transparent);
}

.todo-trash-entry__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.todo-trash-entry__meta {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.todo-trash-entry__badge {
  padding: 1px 5px;
  border: 1px solid var(--line-strong);
  color: var(--text);
}

.todo-trash-entry__project {
  overflow: hidden;
  color: var(--text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-trash-entry__archived {
  color: var(--accent);
}

.todo-trash-entry__meta time {
  margin-left: auto;
}

.todo-trash-entry strong {
  overflow: hidden;
  color: var(--text);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-trash-entry small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-trash-entry__actions {
  display: flex;
  flex: none;
  gap: 6px;
  align-items: center;
}

.todo-trash-entry__warn {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.todo-trash-action {
  display: flex;
  gap: 4px;
  align-items: center;
  height: 26px;
  padding: 0 9px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-trash-action:hover:not(:disabled) {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-trash-action--danger {
  color: var(--accent);
}

.todo-trash-action:disabled {
  opacity: 0.4;
}

.todo-trash-modal__foot {
  display: flex;
  gap: 14px;
  align-items: center;
  justify-content: space-between;
  padding: 12px 22px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.todo-trash-modal__foot-actions {
  display: flex;
  gap: 6px;
  align-items: center;
}
</style>
