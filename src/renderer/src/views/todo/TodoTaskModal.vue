<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Plus, X } from '@lucide/vue'
import type { NewTodoInput, TodoNodeType, TodoPriority } from '@renderer/features/todo/model'

const props = defineProps<{
  open: boolean
  variant: 'business' | 'scifi'
  collections: readonly string[]
  parentId: string | null
  parentTitle: string | null
  inheritedCollection: string | null
}>()

const emit = defineEmits<{
  close: []
  create: [input: NewTodoInput]
}>()

const title = ref('')
const notes = ref('')
const nodeType = ref<TodoNodeType>('task')
const priority = ref<TodoPriority>('normal')
const dueDate = ref('')
const collection = ref('')
const error = ref<string | null>(null)
const titleInput = ref<HTMLInputElement | null>(null)

function reset(): void {
  title.value = ''
  notes.value = ''
  nodeType.value = 'task'
  priority.value = 'normal'
  dueDate.value = ''
  collection.value = ''
  error.value = null
}

function requestClose(): void {
  emit('close')
}

function submit(): void {
  const trimmedTitle = title.value.trim()
  if (!trimmedTitle) {
    error.value = 'A title is required.'
    titleInput.value?.focus()
    return
  }

  const nested = props.parentId !== null
  const input: NewTodoInput = {
    type: nodeType.value,
    parentId: props.parentId,
    title: trimmedTitle,
    notes: notes.value.trim(),
    collection: nested ? props.inheritedCollection : collection.value.trim() || null
  }

  if (nodeType.value === 'task') {
    input.priority = priority.value
    input.dueDate = dueDate.value || null
  }

  emit('create', input)
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  requestClose()
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    reset()
    void nextTick(() => titleInput.value?.focus())
  },
  { immediate: true }
)

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="todo-modal__overlay"
      @click.self="requestClose"
      @keydown.esc.stop.prevent="requestClose"
    >
      <section
        class="todo-modal"
        :class="{ 'is-scifi': variant === 'scifi', 'is-business': variant === 'business' }"
        role="dialog"
        aria-modal="true"
        aria-labelledby="todo-modal-title"
      >
        <header class="todo-modal__head">
          <div>
            <span class="todo-modal__kicker">
              {{ parentTitle ? 'TASK MATRIX / CHILD ENTRY' : 'TASK MATRIX / NEW ENTRY' }}
            </span>
            <h2 id="todo-modal-title">
              {{
                variant === 'scifi'
                  ? nodeType === 'group'
                    ? 'NEW GROUP NODE'
                    : 'NEW TASK NODE'
                  : nodeType === 'group'
                    ? 'NEW TASK GROUP'
                    : 'NEW TASK'
              }}
            </h2>
          </div>
          <button type="button" class="todo-modal__close" aria-label="Close new task" @click="requestClose">
            <X :size="15" :stroke-width="1.6" />
          </button>
        </header>

        <form class="todo-modal__form" @submit.prevent="submit">
          <div class="todo-modal__type">
            <span>CREATE AS</span>
            <div class="todo-modal__type-toggle" role="group" aria-label="Create as">
              <button
                type="button"
                :class="{ 'is-active': nodeType === 'task' }"
                :aria-pressed="nodeType === 'task'"
                @click="nodeType = 'task'"
              >
                TASK
              </button>
              <button
                type="button"
                :class="{ 'is-active': nodeType === 'group' }"
                :aria-pressed="nodeType === 'group'"
                @click="nodeType = 'group'"
              >
                TASK GROUP
              </button>
            </div>
          </div>

          <div v-if="parentTitle" class="todo-modal__context">
            <span>PARENT</span>
            <strong>{{ parentTitle }}</strong>
          </div>

          <label class="todo-modal__field todo-modal__field--full">
            <span>{{ nodeType === 'group' ? 'GROUP TITLE' : 'TITLE' }} <em>REQUIRED</em></span>
            <input
              ref="titleInput"
              v-model="title"
              type="text"
              maxlength="200"
              spellcheck="false"
              :placeholder="nodeType === 'group' ? 'Name this task group' : 'What needs to happen?'"
              autocomplete="off"
            />
          </label>

          <label class="todo-modal__field todo-modal__field--full">
            <span>NOTES</span>
            <textarea
              v-model="notes"
              rows="4"
              maxlength="4000"
              placeholder="Optional detail, context or next step."
              @keydown.ctrl.enter.prevent="submit"
            />
          </label>

          <div v-if="nodeType === 'task'" class="todo-modal__pair">
            <label class="todo-modal__field">
              <span>PRIORITY</span>
              <select v-model="priority">
                <option value="low">LOW</option>
                <option value="normal">NORMAL</option>
                <option value="high">HIGH</option>
              </select>
            </label>
            <label class="todo-modal__field">
              <span>DUE</span>
              <input v-model="dueDate" type="date" />
            </label>
          </div>

          <label v-if="parentId === null" class="todo-modal__field todo-modal__field--full">
            <span>COLLECTION <em>SELECT OR TYPE NEW</em></span>
            <div class="todo-modal__combo">
              <input
                v-model="collection"
                type="text"
                maxlength="80"
                list="todo-modal-collections"
                placeholder="No collection"
                autocomplete="off"
              />
              <span aria-hidden="true">▾</span>
            </div>
            <datalist id="todo-modal-collections">
              <option v-for="name in collections" :key="name" :value="name" />
            </datalist>
          </label>

          <div v-else class="todo-modal__inherited">
            <span>COLLECTION / INHERITED</span>
            <strong>{{ inheritedCollection ?? 'NO COLLECTION' }}</strong>
            <small>The parent group controls collection for this branch.</small>
          </div>

          <p v-if="error" class="todo-modal__error">{{ error }}</p>

          <footer class="todo-modal__foot">
            <span class="todo-modal__hint">ENTER TO ADD · ESC TO CLOSE</span>
            <div class="todo-modal__actions">
              <button type="button" class="todo-modal__cancel" @click="requestClose">CANCEL</button>
              <button type="submit" class="todo-modal__submit">
                <Plus :size="13" :stroke-width="1.8" />
                {{
                  variant === 'scifi'
                    ? nodeType === 'group'
                      ? 'ADD GROUP'
                      : 'ADD NODE'
                    : nodeType === 'group'
                      ? 'ADD GROUP'
                      : 'ADD TASK'
                }}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.todo-modal__overlay {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  padding: 24px;
  overflow: auto;
  background: color-mix(in srgb, var(--bg) 58%, transparent);
  backdrop-filter: blur(9px);
  place-items: center;
}

.todo-modal {
  width: min(560px, 100%);
  max-height: calc(100vh - 48px);
  overflow: auto;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-popover);
}

.todo-modal.is-scifi {
  border-color: var(--line-strong);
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

.todo-modal__head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 17px 18px 13px;
  border-bottom: 1px solid var(--line);
}

.todo-modal__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.todo-modal h2 {
  margin: 7px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
}

.todo-modal.is-scifi h2 {
  color: transparent;
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-modal__close {
  display: grid;
  width: 28px;
  height: 28px;
  color: var(--text-faint);
  place-items: center;
  transition: color 130ms var(--ease-out);
}

.todo-modal__close:hover {
  color: var(--text);
}

.todo-modal__form {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 15px 18px 17px;
}

.todo-modal__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.todo-modal__field > span {
  display: flex;
  gap: 7px;
  align-items: baseline;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.todo-modal__field em {
  color: var(--text-faint);
  font-size: 5px;
  font-style: normal;
  letter-spacing: 0.04em;
  opacity: 0.7;
}

.todo-modal__field input,
.todo-modal__field select,
.todo-modal__field textarea {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 0;
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 11px;
}

.todo-modal__field input,
.todo-modal__field select {
  height: 34px;
  padding: 0 9px;
}

.todo-modal__field select {
  color-scheme: inherit;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.todo-modal__field textarea {
  min-height: 82px;
  padding: 9px;
  resize: vertical;
  font-size: 10px;
  line-height: 1.6;
}

.todo-modal__field input:focus,
.todo-modal__field select:focus,
.todo-modal__field textarea:focus {
  border-color: var(--accent);
}

.todo-modal__combo {
  position: relative;
  display: flex;
  align-items: center;
}

.todo-modal__combo input {
  padding-right: 28px;
}

.todo-modal__combo > span {
  position: absolute;
  right: 9px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  pointer-events: none;
}

.todo-modal__pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.todo-modal__error {
  margin: 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
}

.todo-modal__foot {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding-top: 4px;
}

.todo-modal__hint {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.todo-modal__actions {
  display: flex;
  gap: 6px;
}

.todo-modal__cancel,
.todo-modal__submit {
  display: flex;
  gap: 6px;
  align-items: center;
  min-height: 31px;
  padding: 0 12px;
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.todo-modal__cancel {
  border: 1px solid var(--line);
  color: var(--text-muted);
}

.todo-modal__cancel:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.todo-modal__submit {
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.todo-modal.is-business .todo-modal__submit {
  border-color: var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.todo-modal.is-business .todo-modal__submit:hover {
  border-color: var(--text);
  background: var(--text);
  color: var(--bg);
}

.todo-modal__submit:hover {
  background: var(--text);
  border-color: var(--text);
  color: var(--bg);
}

@media (max-width: 560px) {
  .todo-modal__overlay {
    padding: 12px;
    place-items: start center;
  }

  .todo-modal__pair {
    grid-template-columns: 1fr;
  }

  .todo-modal__foot {
    align-items: flex-start;
    flex-direction: column;
  }

  .todo-modal__actions {
    width: 100%;
  }

  .todo-modal__cancel,
  .todo-modal__submit {
    flex: 1;
    justify-content: center;
  }
}
/* Readability pass: larger working controls, still compact at 1120x720. */
.todo-modal {
  width: min(640px, 100%);
}

.todo-modal__head {
  padding: 20px 22px 16px;
}

.todo-modal__kicker {
  font-size: 8px;
}

.todo-modal h2 {
  font-size: 27px;
}

.todo-modal.is-scifi h2 {
  font-size: 25px;
}

.todo-modal__close {
  width: 32px;
  height: 32px;
}

.todo-modal__form {
  gap: 14px;
  padding: 18px 22px 20px;
}

.todo-modal__field {
  gap: 7px;
}

.todo-modal__field > span {
  font-size: 8px;
}

.todo-modal__field em {
  font-size: 7px;
}

.todo-modal__field input,
.todo-modal__field select {
  height: 40px;
  font-size: 14px;
}

.todo-modal__field select {
  font-size: 10px;
}

.todo-modal__field textarea {
  min-height: 112px;
  font-size: 13px;
}

.todo-modal__pair {
  gap: 14px;
}

.todo-modal__error {
  font-size: 9px;
}

.todo-modal__foot {
  padding-top: 6px;
}

.todo-modal__hint {
  font-size: 7px;
}

.todo-modal__cancel,
.todo-modal__submit {
  min-height: 36px;
  padding: 0 15px;
  font-size: 8px;
}

.todo-modal__type {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.todo-modal__type > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.07em;
}

.todo-modal__type-toggle {
  display: flex;
  gap: 2px;
}

.todo-modal__type-toggle button {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-modal__type-toggle button.is-active {
  border-color: var(--accent);
  color: var(--text);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

.todo-modal__context {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding: 8px 10px;
  border-left: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.todo-modal__context span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-modal__context strong {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 400;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.todo-modal__inherited {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: baseline;
  padding: 9px 10px;
  border: 1px solid var(--line);
  background: var(--bg);
}

.todo-modal__inherited > span {
  width: 100%;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.todo-modal__inherited strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
}

.todo-modal__inherited small {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 9px;
}

</style>


