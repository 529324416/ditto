<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  CheckCircle2,
  Circle,
  MessageSquarePlus,
  Pencil,
  Trash2
} from '@lucide/vue'
import type { NotesComment, NotesCommentPatch } from '@shared/notes-comments'
import UiTextarea from '@renderer/ui/UiTextarea.vue'

export interface NotesCommentRailItem {
  comment: NotesComment
  range: { from: number; to: number } | null
}

const props = withDefaults(
  defineProps<{
    items: NotesCommentRailItem[]
    draft?: { quote: string } | null
    activeId?: string | null
  }>(),
  {
    draft: null,
    activeId: null
  }
)

const emit = defineEmits<{
  'add-comment': [body: string]
  'cancel-draft': []
  'update-comment': [id: string, patch: NotesCommentPatch]
  'remove-comment': [id: string]
  'locate-comment': [id: string]
}>()

const draftBody = ref('')
const draftInput = ref<InstanceType<typeof UiTextarea> | null>(null)
const railEl = ref<HTMLElement | null>(null)
const editingId = ref<string | null>(null)
const editBody = ref('')
const deleteArmedId = ref<string | null>(null)

const openItems = computed(() => props.items.filter((item) => !item.comment.resolved))
const resolvedItems = computed(() => props.items.filter((item) => item.comment.resolved))
const openCount = computed(() => openItems.value.length)
const totalCount = computed(() => props.items.length)

watch(
  () => props.draft,
  (draft) => {
    if (!draft) {
      draftBody.value = ''
      return
    }
    draftBody.value = ''
    void nextTick(() => draftInput.value?.focus())
  },
  { immediate: true }
)

watch(
  () => props.activeId,
  (id) => {
    if (!id) return
    deleteArmedId.value = null
    if (editingId.value !== id) editingId.value = null
    void nextTick(() => {
      const card = Array.from(
        railEl.value?.querySelectorAll<HTMLElement>('[data-comment-card]') ?? []
      ).find((element) => element.dataset.commentCard === id)
      card?.scrollIntoView({ block: 'nearest' })
    })
  }
)

function submitDraft(): void {
  const body = draftBody.value.trim()
  if (!body) return
  emit('add-comment', body)
}

function startEdit(comment: NotesComment): void {
  editingId.value = comment.id
  editBody.value = comment.body
  deleteArmedId.value = null
}

function cancelEdit(): void {
  editingId.value = null
  editBody.value = ''
}

function saveEdit(): void {
  if (!editingId.value) return
  const body = editBody.value.trim()
  if (!body) return
  emit('update-comment', editingId.value, { body })
  cancelEdit()
}

function toggleResolved(comment: NotesComment): void {
  emit('update-comment', comment.id, { resolved: !comment.resolved })
}

function armDelete(id: string): void {
  if (deleteArmedId.value === id) {
    deleteArmedId.value = null
    emit('remove-comment', id)
    return
  }
  deleteArmedId.value = id
}

function locate(comment: NotesComment): void {
  emit('locate-comment', comment.id)
}

function quotePreview(quote: string): string {
  const text = quote.replace(/\s+/g, ' ').trim()
  return text.length > 180 ? `${text.slice(0, 180)}…` : text
}
</script>

<template>
  <aside ref="railEl" class="notes-comments" aria-label="Markdown comments">
    <header class="notes-comments__head">
      <div class="notes-comments__title">
        <MessageSquarePlus :size="14" :stroke-width="1.7" />
        <span>COMMENTS</span>
        <em>{{ totalCount }}</em>
      </div>
      <span v-if="openCount" class="notes-comments__count">{{ openCount }} OPEN</span>
    </header>

    <div class="notes-comments__body">
      <section v-if="draft" class="notes-comments__section">
        <div class="notes-comments__label">NEW</div>
        <article class="notes-comment is-draft">
          <div class="notes-comment__quote">{{ quotePreview(draft.quote) }}</div>
          <UiTextarea
            ref="draftInput"
            v-model="draftBody"
            class="notes-comment__textarea"
            :rows="4"
            size="sm"
            tone="sunken"
            :focus-ring="false"
            placeholder="Write a plain-text note…"
            @keydown.ctrl.enter.prevent="submitDraft"
            @keydown.meta.enter.prevent="submitDraft"
          />
          <div class="notes-comment__actions">
            <button type="button" class="notes-comment__action" @click="emit('cancel-draft')">
              CANCEL
            </button>
            <button
              type="button"
              class="notes-comment__action is-primary"
              :disabled="!draftBody.trim()"
              @click="submitDraft"
            >
              ADD COMMENT
            </button>
          </div>
        </article>
      </section>

      <section v-if="openItems.length" class="notes-comments__section">
        <div class="notes-comments__label">OPEN · {{ openItems.length }}</div>
        <article
          v-for="item in openItems"
          :key="item.comment.id"
          class="notes-comment"
          :class="{ 'is-active': activeId === item.comment.id }"
          :data-comment-card="item.comment.id"
          @click="locate(item.comment)"
        >
          <div class="notes-comment__top">
            <button
              type="button"
              class="notes-comment__state"
              title="Mark resolved"
              aria-label="Mark resolved"
              @click.stop="toggleResolved(item.comment)"
            >
              <Circle :size="14" :stroke-width="1.7" />
              OPEN
            </button>
            <span v-if="!item.range" class="notes-comment__orphan">NOT IN NOTE</span>
          </div>
          <blockquote class="notes-comment__quote">{{ quotePreview(item.comment.quote) }}</blockquote>
          <div v-if="editingId === item.comment.id" class="notes-comment__edit" @click.stop>
            <UiTextarea
              v-model="editBody"
              class="notes-comment__textarea"
              :rows="4"
              size="sm"
              tone="sunken"
              :focus-ring="false"
              @keydown.ctrl.enter.prevent="saveEdit"
              @keydown.meta.enter.prevent="saveEdit"
            />
            <div class="notes-comment__actions">
              <button type="button" class="notes-comment__action" @click.stop="cancelEdit">
                CANCEL
              </button>
              <button
                type="button"
                class="notes-comment__action is-primary"
                :disabled="!editBody.trim()"
                @click.stop="saveEdit"
              >
                SAVE
              </button>
            </div>
          </div>
          <template v-else>
            <p class="notes-comment__body">{{ item.comment.body }}</p>
            <div class="notes-comment__actions">
              <button
                type="button"
                class="notes-comment__action"
                title="Edit comment"
                @click.stop="startEdit(item.comment)"
              >
                <Pencil :size="12" :stroke-width="1.7" />
                EDIT
              </button>
              <button
                type="button"
                class="notes-comment__action is-danger"
                :class="{ 'is-armed': deleteArmedId === item.comment.id }"
                title="Delete comment"
                @click.stop="armDelete(item.comment.id)"
              >
                <Trash2 :size="12" :stroke-width="1.7" />
                {{ deleteArmedId === item.comment.id ? 'CONFIRM' : 'DELETE' }}
              </button>
            </div>
          </template>
        </article>
      </section>

      <section v-if="resolvedItems.length" class="notes-comments__section">
        <div class="notes-comments__label">RESOLVED · {{ resolvedItems.length }}</div>
        <article
          v-for="item in resolvedItems"
          :key="item.comment.id"
          class="notes-comment is-resolved"
          :class="{ 'is-active': activeId === item.comment.id }"
          :data-comment-card="item.comment.id"
          @click="locate(item.comment)"
        >
          <div class="notes-comment__top">
            <button
              type="button"
              class="notes-comment__state"
              title="Reopen comment"
              aria-label="Reopen comment"
              @click.stop="toggleResolved(item.comment)"
            >
              <CheckCircle2 :size="14" :stroke-width="1.7" />
              RESOLVED
            </button>
            <span v-if="!item.range" class="notes-comment__orphan">NOT IN NOTE</span>
          </div>
          <blockquote class="notes-comment__quote">{{ quotePreview(item.comment.quote) }}</blockquote>
          <div v-if="editingId === item.comment.id" class="notes-comment__edit" @click.stop>
            <UiTextarea
              v-model="editBody"
              class="notes-comment__textarea"
              :rows="4"
              size="sm"
              tone="sunken"
              :focus-ring="false"
              @keydown.ctrl.enter.prevent="saveEdit"
              @keydown.meta.enter.prevent="saveEdit"
            />
            <div class="notes-comment__actions">
              <button type="button" class="notes-comment__action" @click.stop="cancelEdit">
                CANCEL
              </button>
              <button
                type="button"
                class="notes-comment__action is-primary"
                :disabled="!editBody.trim()"
                @click.stop="saveEdit"
              >
                SAVE
              </button>
            </div>
          </div>
          <template v-else>
            <p class="notes-comment__body">{{ item.comment.body }}</p>
            <div class="notes-comment__actions">
              <button
                type="button"
                class="notes-comment__action"
                title="Edit comment"
                @click.stop="startEdit(item.comment)"
              >
                <Pencil :size="12" :stroke-width="1.7" />
                EDIT
              </button>
              <button
                type="button"
                class="notes-comment__action is-danger"
                :class="{ 'is-armed': deleteArmedId === item.comment.id }"
                title="Delete comment"
                @click.stop="armDelete(item.comment.id)"
              >
                <Trash2 :size="12" :stroke-width="1.7" />
                {{ deleteArmedId === item.comment.id ? 'CONFIRM' : 'DELETE' }}
              </button>
            </div>
          </template>
        </article>
      </section>

      <p v-if="!draft && !items.length" class="notes-comments__empty">
        Select Markdown text and use the comment button to add a plain-text note.
      </p>
    </div>
  </aside>
</template>
