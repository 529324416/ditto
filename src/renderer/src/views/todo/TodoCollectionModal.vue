<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Check, Pencil, Plus, Trash2 } from '@lucide/vue'
import { useTodoStore } from '@renderer/features/todo/store'
import TodoModal from './TodoModal.vue'

const props = defineProps<{
  open: boolean
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  close: []
}>()

const store = useTodoStore()
const collections = computed(() => store.collections.value)
const newTitle = ref('')
const error = ref<string | null>(null)
const editingId = ref<string | null>(null)
const editingTitle = ref('')
const confirmingDeleteId = ref<string | null>(null)
const newInput = ref<HTMLInputElement | null>(null)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    newTitle.value = ''
    error.value = null
    editingId.value = null
    confirmingDeleteId.value = null
    void nextTick(() => newInput.value?.focus())
  }
)

function requestClose(): void {
  emit('close')
}

function create(): void {
  const collection = store.createCollection(newTitle.value)
  if (!collection) {
    error.value = 'COLLECTION NAME IS EMPTY OR ALREADY USED.'
    return
  }
  newTitle.value = ''
  error.value = null
}

function startRename(id: string, title: string): void {
  editingId.value = id
  editingTitle.value = title
  confirmingDeleteId.value = null
  error.value = null
  void nextTick(() =>
    document.querySelector<HTMLInputElement>('.collection-list__edit-input')?.focus()
  )
}

function saveRename(): void {
  if (!editingId.value) return
  if (!store.renameCollection(editingId.value, editingTitle.value)) {
    error.value = 'COLLECTION NAME IS EMPTY OR ALREADY USED.'
    return
  }
  editingId.value = null
  error.value = null
}

function requestDelete(id: string): void {
  if (confirmingDeleteId.value !== id) {
    confirmingDeleteId.value = id
    editingId.value = null
    return
  }
  store.deleteCollection(id)
  confirmingDeleteId.value = null
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  if (editingId.value) {
    editingId.value = null
    return
  }
  if (confirmingDeleteId.value) {
    confirmingDeleteId.value = null
    return
  }
  requestClose()
}

onMounted(() => document.addEventListener('keydown', onDocumentKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onDocumentKeydown))
</script>

<template>
  <TodoModal
    :open="open"
    layer="confirm"
    title="COLLECTIONS"
    kicker="PROJECTS / COLLECTIONS"
    :modal-class="variant === 'scifi' ? 'collection-modal is-scifi' : 'collection-modal'"
    overlay-class="collection-modal__overlay"
    head-class="collection-modal__head"
    close-class="collection-modal__close"
    body-class="collection-modal__body"
    footer-class="collection-modal__foot"
    close-title="Close"
    :close-icon-size="16"
    @close="requestClose"
  >
    <template #heading>
      <div>
        <span class="collection-modal__kicker">PROJECTS / COLLECTIONS</span>
        <h2>COLLECTIONS</h2>
        <p>Collection 只是 Project 的扁平分类，不包含 Task，也不会嵌套。</p>
      </div>
    </template>

    <div class="collection-modal__create">
      <input
        ref="newInput"
        v-model="newTitle"
        type="text"
        maxlength="80"
        placeholder="New collection name"
        spellcheck="false"
        @keydown.enter.prevent="create"
        @input="error = null"
      />
      <button type="button" @click="create">
        <Plus :size="12" :stroke-width="1.8" />
        ADD COLLECTION
      </button>
    </div>
    <p v-if="error" class="collection-modal__error">{{ error }}</p>

    <ul v-if="collections.length" class="collection-list">
      <li v-for="collection in collections" :key="collection.id">
        <template v-if="editingId === collection.id">
          <input
            v-model="editingTitle"
            type="text"
            maxlength="80"
            spellcheck="false"
            class="collection-list__edit-input"
            @keydown.enter.prevent="saveRename"
            @keydown.esc.prevent="editingId = null"
          />
          <div class="collection-list__actions">
            <button type="button" class="is-primary" @click="saveRename">
              <Check :size="11" :stroke-width="2" />
              SAVE
            </button>
            <button type="button" @click="editingId = null">CANCEL</button>
          </div>
        </template>
        <template v-else-if="confirmingDeleteId === collection.id">
          <span class="collection-list__warn">
            DELETE “{{ collection.title }}”? PROJECTS MOVE TO UNFILED.
          </span>
          <div class="collection-list__actions">
            <button type="button" class="is-danger" @click="requestDelete(collection.id)">
              CONFIRM DELETE
            </button>
            <button type="button" @click="confirmingDeleteId = null">CANCEL</button>
          </div>
        </template>
        <template v-else>
          <div class="collection-list__copy">
            <strong>{{ collection.title }}</strong>
            <small>{{ store.collectionUsage(collection.id) }} PROJECTS</small>
          </div>
          <div class="collection-list__actions">
            <button
              type="button"
              :aria-label="`Rename ${collection.title}`"
              @click="startRename(collection.id, collection.title)"
            >
              <Pencil :size="11" :stroke-width="1.6" />
              RENAME
            </button>
            <button
              type="button"
              class="is-danger"
              :aria-label="`Delete ${collection.title}`"
              @click="requestDelete(collection.id)"
            >
              <Trash2 :size="11" :stroke-width="1.5" />
              DELETE
            </button>
          </div>
        </template>
      </li>
    </ul>
    <div v-else class="collection-modal__empty">
      <strong>NO COLLECTIONS YET</strong>
      <span>Create one above, or from the project editor.</span>
    </div>

    <template #footer>
      <span>{{ collections.length }} {{ collections.length === 1 ? 'COLLECTION' : 'COLLECTIONS' }}</span>
      <button type="button" @click="requestClose">CLOSE</button>
    </template>
  </TodoModal>
</template>

<style scoped>
.collection-modal__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.collection-modal h2 {
  margin: 8px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 27px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1;
}

.collection-modal.is-scifi h2 {
  color: transparent;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.collection-modal__head p {
  max-width: 420px;
  margin: 10px 0 0;
  color: var(--text-faint);
  font-size: 12px;
  line-height: 1.55;
}

.collection-modal__create {
  display: flex;
  gap: 8px;
  align-items: center;
}

.collection-modal__create input,
.collection-list__edit-input {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 9px;
  border: 1px solid var(--line);
  outline: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 12px;
}

.collection-modal__create input:focus,
.collection-list__edit-input:focus {
  border-color: var(--accent);
}

.collection-modal__create button,
.collection-list__actions button,
.collection-modal__foot button {
  display: flex;
  flex: none;
  gap: 4px;
  align-items: center;
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.collection-modal__create button {
  border-color: var(--accent);
  color: var(--accent);
}

.collection-modal__create button:hover,
.collection-list__actions button:hover,
.collection-modal__foot button:hover {
  border-color: var(--text);
  color: var(--text);
}

.collection-modal__error {
  margin: 8px 0 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
}

.collection-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}

.collection-list li {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 11px 0;
  border-top: 1px solid var(--line-soft);
}

.collection-list__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.collection-list__copy strong {
  overflow: hidden;
  color: var(--text);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.collection-list__copy small {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.collection-list__actions {
  display: flex;
  flex: none;
  gap: 5px;
  align-items: center;
}

.collection-list__actions .is-primary {
  border-color: var(--accent);
  color: var(--accent);
}

.collection-list__actions .is-danger {
  color: var(--accent);
}

.collection-list__warn {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.collection-modal__empty {
  display: flex;
  flex-direction: column;
  gap: 7px;
  align-items: center;
  padding: 34px 0 26px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  text-align: center;
}

.collection-modal__empty strong {
  color: var(--text-soft);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.collection-modal__foot button {
  color: var(--text-muted);
}
</style>
