<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Copy, Plus, Trash2, X } from '@lucide/vue'
import type { TodoTag, TodoTagTemplate } from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import {
  BUILTIN_TAG_TEMPLATE_ID,
  TAG_COLOR_PALETTE,
  createTagItemId,
  defaultTagColor
} from '@renderer/features/todo/tag-templates'
import IconPicker from '@renderer/components/IconPicker.vue'
import AppIcon from '@renderer/components/AppIcon.vue'

const props = defineProps<{
  open: boolean
  variant: 'business' | 'scifi'
  initialTemplateId: string | null
}>()

const emit = defineEmits<{
  close: []
  select: [id: string]
}>()

const store = useTodoStore()
const {
  tagTemplates,
  createTagTemplate,
  saveTagTemplate,
  duplicateTagTemplate,
  deleteTagTemplate,
  tagTemplateUsage,
  tagUsage
} = store

const activeId = ref<string>(BUILTIN_TAG_TEMPLATE_ID)
const draft = ref<TodoTagTemplate | null>(null)
const error = ref<string | null>(null)
const confirmingDelete = ref(false)
const pendingRemove = ref<TodoTag | null>(null)
const saving = ref(false)
const titleInput = ref<HTMLInputElement | null>(null)

const activeTemplate = computed(
  () => tagTemplates.value.find((template) => template.id === activeId.value) ?? null
)
const isBuiltin = computed(() => Boolean(activeTemplate.value?.builtin))
const usage = computed(() => (activeTemplate.value ? tagTemplateUsage(activeTemplate.value.id) : 0))

function clone(template: TodoTagTemplate): TodoTagTemplate {
  return {
    ...template,
    items: template.items.map((item) => ({ ...item }))
  }
}

function selectTemplate(id: string): void {
  activeId.value = id
  error.value = null
  confirmingDelete.value = false
  pendingRemove.value = null
  const template = tagTemplates.value.find((candidate) => candidate.id === id)
  draft.value = template && !template.builtin ? clone(template) : null
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open || event.key !== 'Escape') return
  event.preventDefault()
  if (confirmingDelete.value) {
    confirmingDelete.value = false
    return
  }
  emit('close')
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    error.value = null
    confirmingDelete.value = false
    const preferred =
      props.initialTemplateId &&
      tagTemplates.value.some((template) => template.id === props.initialTemplateId)
        ? props.initialTemplateId
        : BUILTIN_TAG_TEMPLATE_ID
    selectTemplate(preferred)
  },
  { immediate: true }
)

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
})

function addTemplate(): void {
  const template = createTagTemplate('New template')
  if (!template) return
  selectTemplate(template.id)
  void nextTick(() => titleInput.value?.focus())
}

function duplicate(): void {
  if (!activeTemplate.value) return
  const copy = duplicateTagTemplate(activeTemplate.value.id)
  if (!copy) return
  selectTemplate(copy.id)
  void nextTick(() => titleInput.value?.focus())
}

function addTag(): void {
  if (!draft.value) return
  const tag: TodoTag = {
    id: createTagItemId(),
    title: 'New tag',
    iconId: 'tag',
    color: defaultTagColor(draft.value.items.length)
  }
  draft.value.items.push(tag)
}

function removeTag(tag: TodoTag): void {
  if (!draft.value) return
  if (tagUsage(tag.id) > 0) {
    pendingRemove.value = tag
    return
  }
  draft.value.items = draft.value.items.filter((item) => item.id !== tag.id)
}

function confirmRemoveTag(): void {
  const tag = pendingRemove.value
  if (!tag || !draft.value) return
  draft.value.items = draft.value.items.filter((item) => item.id !== tag.id)
  pendingRemove.value = null
}

function save(): void {
  if (!draft.value) return
  const name = draft.value.name.trim()
  if (!name) {
    error.value = 'A template name is required.'
    titleInput.value?.focus()
    return
  }
  const unnamed = draft.value.items.some((item) => !item.title.trim())
  if (unnamed) {
    error.value = 'Every tag needs a title.'
    return
  }
  saving.value = true
  const saved = saveTagTemplate({ ...draft.value, name })
  saving.value = false
  if (!saved) {
    error.value = 'This template could not be saved.'
    return
  }
  emit('select', saved.id)
  emit('close')
}

function requestDelete(): void {
  if (!activeTemplate.value || isBuiltin.value) return
  if (!confirmingDelete.value) {
    confirmingDelete.value = true
    return
  }
  deleteTagTemplate(activeTemplate.value.id)
  confirmingDelete.value = false
  selectTemplate(BUILTIN_TAG_TEMPLATE_ID)
  emit('select', BUILTIN_TAG_TEMPLATE_ID)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="tag-template-modal__overlay" @click.self="emit('close')">
      <section
        class="tag-template-modal"
        :class="`is-${variant}`"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tag-template-modal-title"
      >
        <header class="tag-template-modal__head">
          <div>
            <span class="tag-template-modal__kicker">TODO / TAG SYSTEM / TEMPLATES</span>
            <h2 id="tag-template-modal-title">TAG TEMPLATES</h2>
          </div>
          <button
            type="button"
            class="tag-template-modal__close"
            aria-label="Close tag template manager"
            @click="emit('close')"
          >
            <X :size="15" :stroke-width="1.6" />
          </button>
        </header>

        <div class="tag-template-modal__body">
          <aside class="tag-template-modal__list">
            <span class="tag-template-modal__section">BUILT-IN</span>
            <button
              v-for="template in tagTemplates.filter((entry) => entry.builtin)"
              :key="template.id"
              type="button"
              class="tag-template-modal__entry"
              :class="{ 'is-active': template.id === activeId }"
              @click="selectTemplate(template.id)"
            >
              <span>{{ template.name }}</span>
              <em>{{ template.items.length }}</em>
            </button>

            <span class="tag-template-modal__section">CUSTOM</span>
            <button
              v-for="template in tagTemplates.filter((entry) => !entry.builtin)"
              :key="template.id"
              type="button"
              class="tag-template-modal__entry"
              :class="{ 'is-active': template.id === activeId }"
              @click="selectTemplate(template.id)"
            >
              <span>{{ template.name }}</span>
              <em>{{ template.items.length }}</em>
            </button>

            <button type="button" class="tag-template-modal__new" @click="addTemplate">
              <Plus :size="12" :stroke-width="1.8" />
              NEW TEMPLATE
            </button>
          </aside>

          <div v-if="activeTemplate" class="tag-template-modal__editor">
            <div class="tag-template-modal__editor-head">
              <label class="tag-template-modal__name">
                <span>TEMPLATE NAME <em>{{ isBuiltin ? 'READ-ONLY' : 'REQUIRED' }}</em></span>
                <input
                  v-if="!isBuiltin && draft"
                  ref="titleInput"
                  v-model="draft.name"
                  type="text"
                  maxlength="80"
                  spellcheck="false"
                  placeholder="Template name"
                  autocomplete="off"
                />
                <strong v-else>{{ activeTemplate.name }}</strong>
              </label>
              <span class="tag-template-modal__usage">{{ usage }} PROJECT{{ usage === 1 ? '' : 'S' }}</span>
            </div>

            <div class="tag-template-modal__limit">
              <span>TAG MODE <em>REFERENCE FOR NEW PROJECTS</em></span>
              <div v-if="!isBuiltin && draft" class="tag-template-modal__segmented">
                <button
                  type="button"
                  :class="{ 'is-active': !draft.singleTag }"
                  :aria-pressed="!draft.singleTag"
                  @click="draft.singleTag = false"
                >
                  MULTIPLE
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': draft.singleTag }"
                  :aria-pressed="draft.singleTag"
                  @click="draft.singleTag = true"
                >
                  SINGLE
                </button>
              </div>
              <strong v-else>{{ activeTemplate.singleTag ? 'SINGLE' : 'MULTIPLE' }}</strong>
            </div>

            <div class="tag-template-modal__tags">
              <div
                v-for="(tag, index) in isBuiltin ? activeTemplate.items : (draft?.items ?? [])"
                :key="tag.id"
                class="tag-template-modal__tag"
              >
                <span class="tag-template-modal__index">{{ String(index + 1).padStart(2, '0') }}</span>
                <IconPicker
                  v-if="!isBuiltin && draft"
                  v-model="tag.iconId"
                  class="tag-template-modal__icon"
                  label="Tag icon"
                />
                <span v-else class="tag-template-modal__icon-preview">
                  <AppIcon :id="tag.iconId" :size="16" :color="tag.color" />
                  <span
                    class="tag-template-modal__swatch"
                    :style="{ background: tag.color }"
                    aria-hidden="true"
                  />
                </span>

                <input
                  v-if="!isBuiltin && draft"
                  v-model="tag.title"
                  class="tag-template-modal__tag-title"
                  type="text"
                  maxlength="60"
                  spellcheck="false"
                  placeholder="Tag title"
                  autocomplete="off"
                />
                <span v-else class="tag-template-modal__tag-title">{{ tag.title }}</span>

                <div v-if="!isBuiltin && draft" class="tag-template-modal__colors">
                  <button
                    v-for="color in TAG_COLOR_PALETTE"
                    :key="color"
                    type="button"
                    class="tag-template-modal__color"
                    :class="{ 'is-active': tag.color === color }"
                    :style="{ background: color }"
                    :aria-label="`Use ${color}`"
                    @click="tag.color = color"
                  />
                </div>

                <button
                  v-if="!isBuiltin && draft"
                  type="button"
                  class="tag-template-modal__remove"
                  aria-label="Remove tag"
                  @click="removeTag(tag)"
                >
                  <X :size="12" :stroke-width="1.6" />
                </button>
              </div>

              <div v-if="pendingRemove" class="tag-template-modal__confirm">
                <span>
                  “{{ pendingRemove.title }}” is used by {{ tagUsage(pendingRemove.id) }} task(s).
                  Removing it also strips the tag from those tasks.
                </span>
                <div>
                  <button
                    type="button"
                    class="tag-template-modal__button tag-template-modal__button--danger"
                    @click="confirmRemoveTag"
                  >
                    REMOVE TAG
                  </button>
                  <button
                    type="button"
                    class="tag-template-modal__button"
                    @click="pendingRemove = null"
                  >
                    CANCEL
                  </button>
                </div>
              </div>

              <button
                v-if="!isBuiltin && draft"
                type="button"
                class="tag-template-modal__add"
                @click="addTag"
              >
                <Plus :size="12" :stroke-width="1.8" />
                ADD TAG
              </button>
              <p v-if="!isBuiltin && draft && draft.items.length === 0" class="tag-template-modal__empty">
                This template has no tags yet.
              </p>
            </div>

            <p v-if="error" class="tag-template-modal__error">{{ error }}</p>

            <footer class="tag-template-modal__foot">
              <div class="tag-template-modal__danger-zone">
                <button
                  v-if="isBuiltin"
                  type="button"
                  class="tag-template-modal__button"
                  @click="duplicate"
                >
                  <Copy :size="12" :stroke-width="1.6" />
                  DUPLICATE TO CUSTOM
                </button>
                <template v-else>
                  <button
                    type="button"
                    class="tag-template-modal__button tag-template-modal__button--danger"
                    @click="requestDelete"
                  >
                    <Trash2 :size="12" :stroke-width="1.6" />
                    {{ confirmingDelete ? `DELETE (${usage} IN USE)?` : 'DELETE TEMPLATE' }}
                  </button>
                  <button
                    v-if="confirmingDelete"
                    type="button"
                    class="tag-template-modal__button"
                    @click="confirmingDelete = false"
                  >
                    CANCEL
                  </button>
                </template>
              </div>
              <div class="tag-template-modal__actions">
                <button type="button" class="tag-template-modal__button" @click="emit('close')">
                  CLOSE
                </button>
                <button
                  v-if="!isBuiltin && draft"
                  type="button"
                  class="tag-template-modal__button tag-template-modal__button--primary"
                  :disabled="saving"
                  @click="save"
                >
                  SAVE TEMPLATE
                </button>
              </div>
            </footer>
          </div>

          <div v-else class="tag-template-modal__editor tag-template-modal__editor--empty">
            Select a template.
          </div>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.tag-template-modal__overlay {
  position: fixed;
  inset: 0;
  z-index: 140;
  display: grid;
  padding: 24px;
  overflow: auto;
  background: color-mix(in srgb, var(--bg) 62%, transparent);
  backdrop-filter: blur(9px);
  place-items: center;
}

.tag-template-modal {
  display: flex;
  flex-direction: column;
  width: min(900px, 100%);
  height: min(640px, calc(100vh - 48px));
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-popover);
}

.tag-template-modal.is-scifi {
  border-radius: 0;
}

.tag-template-modal__head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--line);
}

.tag-template-modal__kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.tag-template-modal h2 {
  margin: 7px 0 0;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 500;
  letter-spacing: -0.02em;
}

.tag-template-modal.is-scifi h2 {
  color: transparent;
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.tag-template-modal__close {
  display: grid;
  width: 30px;
  height: 30px;
  color: var(--text-faint);
  place-items: center;
}

.tag-template-modal__close:hover {
  color: var(--text);
}

.tag-template-modal__body {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  min-height: 0;
  flex: 1;
}

.tag-template-modal__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 12px;
  border-right: 1px solid var(--line);
  overflow-y: auto;
}

.tag-template-modal__section {
  padding: 8px 4px 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

.tag-template-modal__entry {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  padding: 7px 8px;
  border: 1px solid transparent;
  color: var(--text-soft);
  font-size: 12px;
  text-align: left;
}

.tag-template-modal__entry em {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  font-style: normal;
}

.tag-template-modal__entry:hover {
  border-color: var(--line);
  color: var(--text);
}

.tag-template-modal__entry.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--text);
}

.tag-template-modal__new,
.tag-template-modal__add {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-height: 30px;
  margin-top: 6px;
  border: 1px dashed var(--line-strong);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.tag-template-modal__new:hover,
.tag-template-modal__add:hover {
  border-color: var(--accent);
  color: var(--accent);
}

.tag-template-modal__editor {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 16px 18px;
  overflow-y: auto;
}

.tag-template-modal__editor--empty {
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
}

.tag-template-modal__editor-head {
  display: flex;
  gap: 14px;
  align-items: flex-end;
  justify-content: space-between;
}

.tag-template-modal__name {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  min-width: 0;
}

.tag-template-modal__name > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.tag-template-modal__name em {
  font-size: 7px;
  font-style: normal;
  opacity: 0.7;
}

.tag-template-modal__name input {
  height: 36px;
  padding: 0 9px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 14px;
  outline: none;
}

.tag-template-modal__name input:focus {
  border-color: var(--accent);
}

.tag-template-modal__name strong {
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 500;
}

.tag-template-modal__usage {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.tag-template-modal__limit {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin-top: 12px;
}

.tag-template-modal__limit > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.tag-template-modal__limit em {
  font-size: 7px;
  font-style: normal;
  opacity: 0.7;
}

.tag-template-modal__limit strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 400;
  letter-spacing: 0.08em;
}

.tag-template-modal__segmented {
  display: inline-flex;
  border: 1px solid var(--line);
}

.tag-template-modal__segmented button {
  min-height: 28px;
  padding: 0 12px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.tag-template-modal__segmented button:hover {
  color: var(--text);
}

.tag-template-modal__segmented button.is-active {
  background: var(--accent-soft);
  color: var(--text);
}

.tag-template-modal__tags {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 14px;
}

.tag-template-modal__tag {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding: 7px 8px;
  border: 1px solid var(--line);
  background: var(--surface-raised);
}

.tag-template-modal__index {
  width: 18px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
}

.tag-template-modal__icon {
  flex: 0 0 auto;
}

.tag-template-modal__icon-preview {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.tag-template-modal__swatch {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.tag-template-modal__tag-title {
  flex: 1;
  min-width: 120px;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 13px;
  outline: none;
}

.tag-template-modal__tag-title:focus {
  border-color: var(--accent);
}

span.tag-template-modal__tag-title {
  display: inline-flex;
  align-items: center;
  border-color: transparent;
  background: transparent;
}

.tag-template-modal__colors {
  display: flex;
  gap: 4px;
  align-items: center;
}

.tag-template-modal__color {
  width: 14px;
  height: 14px;
  border: 1px solid transparent;
  border-radius: 50%;
  cursor: pointer;
}

.tag-template-modal__color.is-active {
  border-color: var(--text);
  box-shadow: 0 0 0 1px var(--bg);
}

.tag-template-modal__remove {
  display: grid;
  width: 24px;
  height: 24px;
  color: var(--text-faint);
  place-items: center;
}

.tag-template-modal__remove:hover {
  color: var(--danger);
}

.tag-template-modal__confirm {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 9px 10px;
  border: 1px solid color-mix(in srgb, var(--danger) 40%, transparent);
  background: color-mix(in srgb, var(--danger) 5%, transparent);
}

.tag-template-modal__confirm > span {
  color: var(--text-soft);
  font-size: 11px;
  line-height: 1.5;
}

.tag-template-modal__confirm > div {
  display: flex;
  gap: 6px;
}

.tag-template-modal__empty {
  margin: 4px 0 0;
  color: var(--text-faint);
  font-size: 11px;
}

.tag-template-modal__error {
  margin: 10px 0 0;
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 9px;
}

.tag-template-modal__foot {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding-top: 14px;
}

.tag-template-modal__danger-zone,
.tag-template-modal__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.tag-template-modal__button {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  justify-content: center;
  min-height: 34px;
  padding: 0 13px;
  border: 1px solid var(--line);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.tag-template-modal__button:hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.tag-template-modal__button--primary {
  border-color: var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.tag-template-modal__button--primary:hover {
  border-color: var(--text);
  background: var(--text);
  color: var(--bg);
}

.tag-template-modal__button--danger {
  border-color: color-mix(in srgb, var(--danger) 48%, transparent);
  color: var(--danger);
}

.tag-template-modal__button--danger:hover {
  border-color: var(--danger);
  color: var(--danger);
}

@media (max-width: 720px) {
  .tag-template-modal__body {
    grid-template-columns: 1fr;
  }

  .tag-template-modal__list {
    max-height: 150px;
    border-right: 0;
    border-bottom: 1px solid var(--line);
  }
}
</style>
