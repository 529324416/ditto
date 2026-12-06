<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronDown, Search } from '@lucide/vue'
import AppIcon from './AppIcon.vue'
import { ensureIcons, ensureIconsLoaded, useIconPool } from '@renderer/stores/icons'

const props = withDefaults(
  defineProps<{
    modelValue: string | null
    placeholder?: string
    disabled?: boolean
    label?: string
  }>(),
  {
    modelValue: null,
    placeholder: 'Select icon',
    disabled: false,
    label: 'Icon'
  }
)

const emit = defineEmits<{
  'update:modelValue': [value: string | null]
}>()

const router = useRouter()
const pool = useIconPool()

const open = ref(false)
const query = ref('')
const activeIndex = ref(0)
const triggerRef = ref<HTMLButtonElement | null>(null)
const panelRef = ref<HTMLElement | null>(null)
const searchRef = ref<HTMLInputElement | null>(null)
const panelStyle = ref<Record<string, string>>({})

const selected = computed(() => pool.metas.find((meta) => meta.id === props.modelValue) ?? null)
const triggerLabel = computed(() => {
  if (selected.value) return selected.value.name
  return props.modelValue ? 'Unknown icon' : props.placeholder
})

const ordered = computed(() => [
  ...pool.metas.filter((meta) => meta.source === 'user'),
  ...pool.metas.filter((meta) => meta.source === 'builtin')
])
const matches = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return ordered.value
  return ordered.value.filter(
    (meta) =>
      meta.id.includes(term) ||
      meta.name.toLowerCase().includes(term) ||
      meta.keywords.some((word) => word.includes(term))
  )
})
const visible = computed(() => matches.value.slice(0, 120))

watch(
  () => visible.value.map((meta) => meta.id).join(','),
  () => {
    if (open.value) void ensureIcons(visible.value.map((meta) => meta.id))
  },
  { immediate: true }
)

watch(query, () => {
  activeIndex.value = 0
})

function placePanel(): void {
  const trigger = triggerRef.value
  if (!trigger) return
  const rect = trigger.getBoundingClientRect()
  const width = Math.min(380, Math.max(300, window.innerWidth - 24))
  const panelHeight = Math.min(420, window.innerHeight - 24)
  const openBelow = rect.bottom + 8 + panelHeight <= window.innerHeight
  const top = openBelow ? rect.bottom + 8 : Math.max(12, rect.top - 8 - panelHeight)
  const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12)
  panelStyle.value = {
    top: `${top}px`,
    left: `${left}px`,
    width: `${width}px`,
    maxHeight: `${panelHeight}px`
  }
}

function toggle(): void {
  if (props.disabled) return
  if (open.value) {
    close()
    return
  }
  open.value = true
  query.value = ''
  activeIndex.value = 0
  void ensureIconsLoaded()
  void nextTick(() => {
    placePanel()
    searchRef.value?.focus()
  })
}

function close(): void {
  if (!open.value) return
  open.value = false
  void nextTick(() => triggerRef.value?.focus())
}

function choose(id: string): void {
  emit('update:modelValue', id)
  close()
}

function move(delta: number): void {
  if (visible.value.length === 0) return
  const next = Math.min(Math.max(activeIndex.value + delta, 0), visible.value.length - 1)
  activeIndex.value = next
  void nextTick(() => {
    panelRef.value
      ?.querySelector(`[data-icon-option="${CSS.escape(visible.value[next]?.id ?? '')}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  })
}

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const meta = visible.value[activeIndex.value]
    if (meta) choose(meta.id)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!open.value) return
  const target = event.target
  if (!(target instanceof Node)) return
  if (triggerRef.value?.contains(target) || panelRef.value?.contains(target)) return
  close()
}

function manageIcons(): void {
  close()
  void router.push('/tools/icons')
}

onMounted(() => {
  void ensureIconsLoaded()
  document.addEventListener('pointerdown', onDocumentPointerDown)
  window.addEventListener('resize', placePanel)
  window.addEventListener('scroll', placePanel, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  window.removeEventListener('resize', placePanel)
  window.removeEventListener('scroll', placePanel, true)
})
</script>

<template>
  <div class="icon-picker">
    <button
      ref="triggerRef"
      type="button"
      class="icon-picker__trigger"
      :disabled="disabled"
      :aria-label="`${label}: ${triggerLabel}`"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="toggle"
      @keydown.esc.prevent="close"
    >
      <AppIcon v-if="modelValue" :id="modelValue" :size="16" />
      <span v-else class="icon-picker__empty-dot" aria-hidden="true" />
      <span class="icon-picker__value">{{ triggerLabel }}</span>
      <ChevronDown :size="12" :stroke-width="1.6" class="icon-picker__chevron" />
    </button>

    <Teleport to="body">
      <section
        v-if="open"
        ref="panelRef"
        class="icon-picker__panel"
        role="dialog"
        aria-modal="false"
        :aria-label="`${label} picker`"
        :style="panelStyle"
      >
        <label class="icon-picker__search">
          <Search :size="13" :stroke-width="1.6" />
          <input
            ref="searchRef"
            v-model="query"
            type="text"
            spellcheck="false"
            autocomplete="off"
            placeholder="Search 1,800+ icons…"
            aria-label="Search icons"
            @keydown="onSearchKeydown"
          />
          <kbd>ESC</kbd>
        </label>

        <div v-if="visible.length" class="icon-picker__grid" role="listbox" aria-label="Icons">
          <button
            v-for="(meta, index) in visible"
            :key="meta.id"
            type="button"
            role="option"
            :data-icon-option="meta.id"
            :aria-selected="meta.id === modelValue"
            class="icon-picker__option"
            :class="{
              'is-active': index === activeIndex,
              'is-selected': meta.id === modelValue
            }"
            :title="`${meta.name} · ${meta.id}`"
            @mouseenter="activeIndex = index"
            @click="choose(meta.id)"
          >
            <AppIcon :id="meta.id" :size="22" />
            <span class="icon-picker__name">{{ meta.name }}</span>
          </button>
        </div>
        <div v-else class="icon-picker__empty">
          <span>NO MATCHING ICON</span>
          <span>Try a different word, or manage the pool.</span>
        </div>

        <footer class="icon-picker__foot">
          <span>
            {{ matches.length }} MATCHES
            <template v-if="matches.length > visible.length">
              · SHOWING {{ visible.length }}
            </template>
          </span>
          <button type="button" class="icon-picker__manage" @click="manageIcons">
            MANAGE ICONS
          </button>
        </footer>
      </section>
    </Teleport>
  </div>
</template>

<style scoped>
.icon-picker {
  position: relative;
  display: inline-flex;
}

.icon-picker__trigger {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  max-width: 100%;
  min-height: 32px;
  padding: 5px 9px;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  color: var(--text-soft);
  font-family: var(--font-body);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease;
}

.icon-picker__trigger:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--text);
}

.icon-picker__trigger:disabled {
  opacity: 0.4;
  cursor: default;
}

.icon-picker__trigger:focus-visible {
  outline: 1px solid var(--accent-focus);
  outline-offset: 1px;
}

.icon-picker__empty-dot {
  width: 12px;
  height: 12px;
  border: 1px dashed var(--line-strong);
  border-radius: 50%;
}

.icon-picker__value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.icon-picker__chevron {
  margin-left: 2px;
  color: var(--text-faint);
}

.icon-picker__panel {
  position: fixed;
  /* Same popover layer as UiSelect / UiFontPicker: above every modal overlay
     (base 320, confirm 350), so the picker works inside nested modals such as
     the tag-template editor. */
  z-index: 380;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line-strong);
  background: var(--surface-raised);
  box-shadow: var(--shadow-popover);
  overflow: hidden;
}

.icon-picker__search {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 10px 11px;
  border-bottom: 1px solid var(--line);
  color: var(--text-muted);
}

.icon-picker__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-body);
  font-size: 12px;
  outline: none;
}

.icon-picker__search input::placeholder {
  color: var(--text-faint);
}

.icon-picker__search kbd {
  padding: 1px 4px;
  border: 1px solid var(--line);
  background: var(--surface-sunken);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
}

.icon-picker__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding: 8px;
  overflow-y: auto;
}

.icon-picker__option {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: center;
  min-width: 0;
  padding: 8px 4px 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-soft);
  cursor: pointer;
  transition: border-color 100ms ease, background 100ms ease, color 100ms ease;
}

.icon-picker__option.is-active {
  border-color: var(--line);
  background: var(--surface);
  color: var(--text);
}

.icon-picker__option.is-selected {
  border-color: var(--accent);
  color: var(--accent);
}

.icon-picker__name {
  max-width: 100%;
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.icon-picker__empty {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: center;
  padding: 28px 16px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  text-align: center;
}

.icon-picker__empty span:last-child {
  font-family: var(--font-body);
  font-size: 12px;
  letter-spacing: 0;
  color: var(--text-muted);
}

.icon-picker__foot {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 7px 11px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.icon-picker__manage {
  padding: 2px 4px;
  border: 0;
  background: transparent;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
  cursor: pointer;
}

.icon-picker__manage:hover {
  color: var(--text);
}
</style>
