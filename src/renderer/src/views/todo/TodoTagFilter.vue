<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, ChevronDown, Tags } from '@lucide/vue'
import type { TodoTagMatch, TodoTagTemplate } from '@renderer/features/todo/model'
import AppIcon from '@renderer/components/AppIcon.vue'

const props = defineProps<{
  modelValue: string[]
  match: TodoTagMatch
  templates: readonly TodoTagTemplate[]
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
  'update:match': [value: TodoTagMatch]
}>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)

const selected = computed(() => new Set(props.modelValue))
const selectedCount = computed(() => props.modelValue.length)
const allTags = computed(() => props.templates.flatMap((template) => template.items))
const summary = computed(() => {
  if (selectedCount.value === 0) return 'ALL'
  if (selectedCount.value === 1) {
    const tag = allTags.value.find((item) => item.id === props.modelValue[0])
    return tag?.title ?? '1 TAG'
  }
  return `${selectedCount.value} TAGS`
})

function toggle(): void {
  open.value = !open.value
}

function close(): void {
  open.value = false
}

function toggleTag(id: string): void {
  const next = selected.value.has(id)
    ? props.modelValue.filter((value) => value !== id)
    : [...props.modelValue, id]
  emit('update:modelValue', next)
}

function clear(): void {
  emit('update:modelValue', [])
  emit('update:match', 'any')
}

function setMatch(match: TodoTagMatch): void {
  emit('update:match', match)
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!open.value) return
  const target = event.target
  if (target instanceof Node && root.value?.contains(target)) return
  close()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  event.preventDefault()
  close()
  void nextTick(() => button.value?.focus())
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
})
</script>

<template>
  <div
    ref="root"
    class="tag-filter"
    :class="[`is-${variant}`, { 'is-open': open }]"
    @keydown.esc="onKeydown"
  >
    <span class="tag-filter__label">TAGS</span>
    <button
      ref="button"
      type="button"
      class="tag-filter__button"
      :class="{ 'is-active': selectedCount > 0 }"
      aria-haspopup="dialog"
      :aria-expanded="open"
      aria-label="Filter tasks by tag"
      @click="toggle"
      @keydown.esc="onKeydown"
    >
      <Tags :size="11" :stroke-width="1.6" />
      <span class="tag-filter__value">{{ summary }}</span>
      <ChevronDown :size="11" :stroke-width="1.6" />
    </button>

    <div v-if="open" class="tag-filter__menu" role="dialog" aria-label="Filter tasks by tag">
      <header class="tag-filter__head">
        <span>FILTER BY TAG</span>
        <button
          v-if="selectedCount > 0"
          type="button"
          class="tag-filter__clear"
          @click="clear"
        >
          CLEAR
        </button>
        <span v-else class="tag-filter__hint">SELECT ONE OR MORE</span>
      </header>

      <div v-if="selectedCount > 1" class="tag-filter__match">
        <span>MATCH</span>
        <div class="tag-filter__match-buttons" role="group" aria-label="Tag match mode">
          <button
            type="button"
            :class="{ 'is-active': match === 'any' }"
            :aria-pressed="match === 'any'"
            @click="setMatch('any')"
          >
            ANY
          </button>
          <button
            type="button"
            :class="{ 'is-active': match === 'all' }"
            :aria-pressed="match === 'all'"
            @click="setMatch('all')"
          >
            ALL
          </button>
        </div>
        <small>{{ match === 'any' ? 'AT LEAST ONE' : 'EVERY SELECTED TAG' }}</small>
      </div>

      <div class="tag-filter__scroll">
        <section
          v-for="template in templates"
          v-show="template.items.length"
          :key="template.id"
          class="tag-filter__group"
        >
          <span class="tag-filter__group-head">{{ template.name }}</span>
          <button
            v-for="tag in template.items"
            :key="tag.id"
            type="button"
            class="tag-filter__tag"
            :class="{ 'is-selected': selected.has(tag.id) }"
            :aria-pressed="selected.has(tag.id)"
            @click="toggleTag(tag.id)"
          >
            <i class="tag-filter__swatch" :style="{ background: tag.color }" />
            <AppIcon :id="tag.iconId" :size="12" :color="tag.color" />
            <span class="tag-filter__tag-title">{{ tag.title }}</span>
            <Check v-if="selected.has(tag.id)" :size="12" :stroke-width="2" />
          </button>
        </section>
        <p v-if="!allTags.length" class="tag-filter__empty">NO TAGS IN THIS WORKSPACE</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tag-filter {
  position: relative;
  display: flex;
  gap: 6px;
  align-items: center;
  height: 34px;
  padding: 0 9px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.tag-filter__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.tag-filter__button {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 72px;
  max-width: 180px;
  height: 26px;
  padding: 0 7px;
  border: 1px solid transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
  text-align: left;
}

.tag-filter__button:hover,
.tag-filter.is-open .tag-filter__button {
  border-color: var(--line);
  color: var(--text);
}

.tag-filter__button.is-active {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--line));
  color: var(--accent);
}

.tag-filter__value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tag-filter__button svg {
  flex: 0 0 auto;
}

.tag-filter__menu {
  position: absolute;
  top: calc(100% + 5px);
  left: 0;
  z-index: 95;
  display: flex;
  flex-direction: column;
  width: min(340px, 82vw);
  max-height: min(440px, 70vh);
  border: 1px solid var(--line-strong);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-popover);
}

.tag-filter.is-scifi .tag-filter__menu {
  border-radius: 0;
}

.tag-filter__head {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.tag-filter__clear {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.tag-filter__hint {
  color: var(--text-faint);
  font-size: 7px;
}

.tag-filter__match {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 8px 12px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.tag-filter__match-buttons {
  display: flex;
  gap: 2px;
}

.tag-filter__match-buttons button {
  height: 24px;
  padding: 0 9px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.tag-filter__match-buttons button.is-active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
}

.tag-filter__match small {
  margin-left: auto;
  color: var(--text-faint);
  font-size: 7px;
  letter-spacing: 0.03em;
}

.tag-filter__scroll {
  overflow-y: auto;
  padding: 6px;
}

.tag-filter__group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px 0 7px;
  border-bottom: 1px solid var(--line-soft);
}

.tag-filter__group:last-child {
  border-bottom: 0;
}

.tag-filter__group-head {
  padding: 3px 6px 5px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.tag-filter__tag {
  display: flex;
  gap: 7px;
  align-items: center;
  width: 100%;
  min-height: 30px;
  padding: 0 7px;
  color: var(--text-soft);
  font-size: 11px;
  text-align: left;
}

.tag-filter__tag:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.tag-filter__tag.is-selected {
  background: color-mix(in srgb, var(--accent) 9%, transparent);
  color: var(--text);
}

.tag-filter__swatch {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.tag-filter__tag-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tag-filter__tag svg:last-child {
  color: var(--accent);
}

.tag-filter__empty {
  margin: 0;
  padding: 18px 8px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  text-align: center;
}

.tag-filter.is-scifi .tag-filter__label {
  font-size: 6px;
}

.tag-filter.is-scifi .tag-filter__button {
  font-size: 9px;
}

.tag-filter.is-scifi .tag-filter__tag {
  font-size: 10px;
}
</style>
