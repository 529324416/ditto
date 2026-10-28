<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ClipboardPaste, Search, Upload } from '@lucide/vue'
import type { IconImportResult, IconMeta } from '@shared/icons'
import AppIcon from './AppIcon.vue'
import {
  ensureIcon,
  ensureIcons,
  ensureIconsLoaded,
  importIconFile,
  importIconSvg,
  removeIcon,
  renameIcon,
  useIconPool
} from '@renderer/stores/icons'

interface Notice {
  kind: 'ok' | 'error'
  text: string
}

const pool = useIconPool()

const search = ref('')
const showBuiltin = ref(false)
const builtinLimit = ref(48)
const busy = ref(false)
const dragActive = ref(false)
const pasteOpen = ref(false)
const pasteText = ref('')
const notice = ref<Notice | null>(null)
const editingId = ref<string | null>(null)
const editingName = ref('')
const confirmingId = ref<string | null>(null)
const selectedId = ref<string | null>(null)

const userIcons = computed(() => pool.metas.filter((meta) => meta.source === 'user'))
const builtinCount = computed(() => pool.metas.filter((meta) => meta.source === 'builtin').length)
const builtinIcons = computed(() => {
  const term = search.value.trim().toLowerCase()
  const all = pool.metas.filter((meta) => meta.source === 'builtin')
  if (!term) return all
  return all.filter(
    (meta) =>
      meta.id.includes(term) ||
      meta.name.toLowerCase().includes(term) ||
      meta.keywords.some((word) => word.includes(term))
  )
})
const visibleBuiltin = computed(() => builtinIcons.value.slice(0, builtinLimit.value))
const previewIcon = computed<IconMeta | null>(
  () => userIcons.value.find((meta) => meta.id === selectedId.value) ?? userIcons.value[0] ?? null
)

watch(
  () => visibleBuiltin.value.map((meta) => meta.id).join(','),
  () => {
    void ensureIcons(visibleBuiltin.value.map((meta) => meta.id))
  },
  { immediate: true }
)

watch(
  previewIcon,
  (meta) => {
    if (meta) void ensureIcon(meta.id)
  },
  { immediate: true }
)

onMounted(() => {
  void ensureIconsLoaded()
})

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function report(result: IconImportResult, success: string): boolean {
  if (result.canceled) return false
  if (result.error) {
    notice.value = { kind: 'error', text: result.error }
    return false
  }
  if (!result.meta) return false
  selectedId.value = result.meta.id
  notice.value = { kind: 'ok', text: success.replace('{name}', result.meta.name) }
  return true
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Icon operation failed'
}

async function upload(): Promise<void> {
  busy.value = true
  notice.value = null
  try {
    report(await importIconFile(), 'Added “{name}”.')
    void ensureIconsLoaded(true)
  } catch (error) {
    notice.value = { kind: 'error', text: messageOf(error) }
  } finally {
    busy.value = false
  }
}

async function submitPaste(): Promise<void> {
  const source = pasteText.value.trim()
  if (!source) return
  busy.value = true
  notice.value = null
  try {
    const ok = report(await importIconSvg(source, 'Pasted icon'), 'Added “{name}”.')
    if (ok) {
      pasteText.value = ''
      pasteOpen.value = false
    }
    void ensureIconsLoaded(true)
  } catch (error) {
    notice.value = { kind: 'error', text: messageOf(error) }
  } finally {
    busy.value = false
  }
}

async function onDrop(event: DragEvent): Promise<void> {
  dragActive.value = false
  const file = event.dataTransfer?.files?.[0]
  if (!file) return
  if (!/\.svg$/i.test(file.name)) {
    notice.value = { kind: 'error', text: 'Drop an .svg file.' }
    return
  }
  busy.value = true
  notice.value = null
  try {
    const text = await file.text()
    report(await importIconSvg(text, file.name.replace(/\.svg$/i, '')), 'Added “{name}”.')
    void ensureIconsLoaded(true)
  } catch (error) {
    notice.value = { kind: 'error', text: messageOf(error) }
  } finally {
    busy.value = false
  }
}

function startRename(meta: IconMeta): void {
  editingId.value = meta.id
  editingName.value = meta.name
  confirmingId.value = null
  selectedId.value = meta.id
}

async function commitRename(): Promise<void> {
  const id = editingId.value
  const name = editingName.value.trim()
  editingId.value = null
  if (!id || !name) return
  busy.value = true
  notice.value = null
  try {
    report(await renameIcon(id, name), 'Renamed to “{name}”.')
  } catch (error) {
    notice.value = { kind: 'error', text: messageOf(error) }
  } finally {
    busy.value = false
  }
}

function requestDelete(id: string): void {
  confirmingId.value = id
  editingId.value = null
  selectedId.value = id
}

async function confirmDelete(id: string): Promise<void> {
  confirmingId.value = null
  busy.value = true
  notice.value = null
  try {
    const removed = await removeIcon(id)
    if (!removed) {
      notice.value = { kind: 'error', text: 'Only user icons can be deleted.' }
      return
    }
    if (selectedId.value === id) selectedId.value = null
    notice.value = { kind: 'ok', text: 'Icon deleted.' }
    void ensureIconsLoaded(true)
  } catch (error) {
    notice.value = { kind: 'error', text: messageOf(error) }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="icon-pool">
    <header class="icon-pool__head">
      <div class="icon-pool__intro">
        <span class="icon-pool__code">TOOL LAYER / ICON POOL</span>
        <h2>ICONS</h2>
        <p>
          Built-in icons are read-only. Uploaded SVGs are validated and stored under
          <code>userData/icons</code>, then available to every module.
        </p>
      </div>
      <div class="icon-pool__counts">
        <span>{{ userIcons.length }} USER</span>
        <span>{{ builtinCount }} BUILT-IN</span>
      </div>
    </header>

    <div class="icon-pool__actions">
      <button class="ip-btn ip-btn--primary" :disabled="busy" @click="upload">
        <Upload :size="13" :stroke-width="1.6" />
        UPLOAD SVG
      </button>
      <button class="ip-btn" :disabled="busy" @click="pasteOpen = !pasteOpen">
        <ClipboardPaste :size="13" :stroke-width="1.6" />
        PASTE SVG
      </button>
      <span class="icon-pool__hint">or drop an .svg file below · 128 KB max</span>
    </div>

    <div
      class="icon-pool__drop"
      :class="{ 'is-drag': dragActive }"
      @dragenter.prevent="dragActive = true"
      @dragover.prevent
      @dragleave.prevent="dragActive = false"
      @drop.prevent="onDrop"
    >
      <div v-if="userIcons.length === 0" class="icon-pool__empty">
        <span>NO CUSTOM ICONS YET</span>
        <p>Upload an SVG, drop a file here, or paste an AI-generated icon.</p>
      </div>
      <ul v-else class="icon-pool__grid">
        <li
          v-for="meta in userIcons"
          :key="meta.id"
          class="icon-card"
          :class="{ 'is-selected': meta.id === selectedId }"
          @click="selectedId = meta.id"
        >
          <div class="icon-card__preview">
            <AppIcon :id="meta.id" :size="30" />
          </div>
          <template v-if="editingId === meta.id">
            <input
              v-model="editingName"
              class="icon-card__rename"
              spellcheck="false"
              @click.stop
              @keydown.enter.prevent="commitRename"
              @keydown.esc.prevent="editingId = null"
            />
            <div class="icon-card__row">
              <button class="ip-mini" @click.stop="commitRename">SAVE</button>
              <button class="ip-mini" @click.stop="editingId = null">CANCEL</button>
            </div>
          </template>
          <template v-else>
            <span class="icon-card__name">{{ meta.name }}</span>
            <span class="icon-card__meta">{{ formatBytes(meta.bytes) }}</span>
            <div class="icon-card__row">
              <button class="ip-mini" @click.stop="startRename(meta)">RENAME</button>
              <button class="ip-mini ip-mini--danger" @click.stop="requestDelete(meta.id)">
                DELETE
              </button>
            </div>
            <div v-if="confirmingId === meta.id" class="icon-card__confirm" @click.stop>
              <span>Delete “{{ meta.name }}”?</span>
              <button class="ip-mini ip-mini--danger" @click.stop="confirmDelete(meta.id)">
                CONFIRM DELETE
              </button>
              <button class="ip-mini" @click.stop="confirmingId = null">CANCEL</button>
            </div>
          </template>
        </li>
      </ul>
    </div>

    <div v-if="pasteOpen" class="icon-pool__paste">
      <textarea
        v-model="pasteText"
        spellcheck="false"
        placeholder='<svg viewBox="0 0 24 24"><path d="..." /></svg>'
      />
      <div class="icon-pool__paste-row">
        <span>Allowed: basic shapes, paths and local gradients. No script/style/external refs.</span>
        <button class="ip-btn" :disabled="busy || !pasteText.trim()" @click="submitPaste">
          IMPORT
        </button>
      </div>
    </div>

    <div v-if="previewIcon" class="icon-pool__preview">
      <span class="icon-pool__label">PREVIEW / {{ previewIcon.name }}</span>
      <div class="icon-pool__preview-row">
        <AppIcon v-for="size in [12, 16, 24, 32]" :key="size" :id="previewIcon.id" :size="size" />
      </div>
      <div class="icon-pool__preview-row">
        <AppIcon :id="previewIcon.id" :size="24" color="var(--text)" />
        <AppIcon :id="previewIcon.id" :size="24" color="var(--accent)" />
        <AppIcon :id="previewIcon.id" :size="24" color="var(--danger)" />
      </div>
      <span class="icon-pool__hint">
        Size and color are applied with CSS; the stored SVG is never rewritten.
      </span>
    </div>

    <p v-if="notice" class="icon-pool__notice" :class="`is-${notice.kind}`">{{ notice.text }}</p>
    <p v-if="pool.error" class="icon-pool__notice is-error">{{ pool.error }}</p>

    <div class="icon-pool__builtin">
      <button class="icon-pool__toggle" @click="showBuiltin = !showBuiltin">
        {{ showBuiltin ? 'HIDE' : 'BROWSE' }} BUILT-IN ICONS · {{ builtinIcons.length }}
      </button>

      <template v-if="showBuiltin">
        <label class="icon-pool__search">
          <Search :size="13" :stroke-width="1.6" />
          <input v-model="search" spellcheck="false" placeholder="Search 1,800+ Lucide icons…" />
        </label>

        <ul class="icon-pool__grid icon-pool__grid--builtin">
          <li
            v-for="meta in visibleBuiltin"
            :key="meta.id"
            class="icon-card icon-card--builtin"
            :title="meta.id"
          >
            <div class="icon-card__preview">
              <AppIcon :id="meta.id" :size="22" />
            </div>
            <span class="icon-card__name">{{ meta.name }}</span>
          </li>
        </ul>

        <button
          v-if="builtinIcons.length > visibleBuiltin.length"
          class="ip-btn"
          @click="builtinLimit += 48"
        >
          SHOW MORE ({{ builtinIcons.length - visibleBuiltin.length }})
        </button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.icon-pool {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 18px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.icon-pool__head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
}

.icon-pool__intro {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.icon-pool__code,
.icon-pool__label {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  color: var(--text-faint);
}

.icon-pool__intro h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.icon-pool__intro p {
  margin: 0;
  max-width: 62ch;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.5;
}

.icon-pool__intro code {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-soft);
}

.icon-pool__counts {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
  color: var(--text-faint);
  white-space: nowrap;
}

.icon-pool__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.ip-btn {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 6px 10px;
  border: 1px solid var(--line-strong);
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: border-color 120ms ease, color 120ms ease, background 120ms ease;
}

.ip-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--text);
}

.ip-btn--primary {
  border-color: var(--accent);
  color: var(--accent);
}

.ip-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.icon-pool__hint {
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--text-faint);
}

.icon-pool__drop {
  min-height: 96px;
  padding: 10px;
  border: 1px dashed var(--line);
  transition: border-color 120ms ease, background 120ms ease;
}

.icon-pool__drop.is-drag {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.icon-pool__empty {
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: center;
  justify-content: center;
  min-height: 74px;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
  color: var(--text-faint);
  text-align: center;
}

.icon-pool__empty p {
  margin: 0;
  font-family: var(--font-body);
  font-size: 12px;
  letter-spacing: 0;
  color: var(--text-muted);
}

.icon-pool__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.icon-pool__grid--builtin {
  grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
  max-height: 280px;
  overflow: auto;
}

.icon-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px;
  border: 1px solid var(--line);
  background: var(--surface-raised);
  cursor: pointer;
  transition: border-color 120ms ease;
}

.icon-card:hover {
  border-color: var(--line-strong);
}

.icon-card.is-selected {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.icon-card--builtin {
  cursor: default;
}

.icon-card__preview {
  display: grid;
  place-items: center;
  width: 100%;
  height: 42px;
  color: var(--text);
  background: var(--surface-sunken);
}

.icon-card__name {
  overflow: hidden;
  font-size: 11px;
  color: var(--text-soft);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.icon-card__meta {
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--text-faint);
}

.icon-card__row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}

.icon-card__confirm {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  padding-top: 6px;
  border-top: 1px solid var(--line-soft);
  font-size: 10px;
  color: var(--text-soft);
}

.icon-card__confirm span {
  flex: 1 1 100%;
  color: var(--danger);
}

.icon-card__rename {
  width: 100%;
  padding: 3px 5px;
  border: 1px solid var(--accent);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 11px;
  outline: none;
}

.ip-mini {
  padding: 1px 3px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
  cursor: pointer;
}

.ip-mini:hover {
  color: var(--accent);
}

.ip-mini--danger:hover {
  color: var(--danger);
}

.icon-pool__paste {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--line);
  background: var(--surface-sunken);
}

.icon-pool__paste textarea {
  min-height: 96px;
  padding: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.5;
  resize: vertical;
  outline: none;
}

.icon-pool__paste textarea:focus {
  border-color: var(--accent);
}

.icon-pool__paste-row {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.icon-pool__paste-row span {
  font-size: 11px;
  color: var(--text-muted);
}

.icon-pool__preview {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border-top: 1px solid var(--line-soft);
}

.icon-pool__preview-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
  color: var(--text);
}

.icon-pool__notice {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.03em;
}

.icon-pool__notice.is-ok {
  color: var(--success);
}

.icon-pool__notice.is-error {
  color: var(--danger);
}

.icon-pool__builtin {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.icon-pool__toggle {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  cursor: pointer;
}

.icon-pool__toggle:hover {
  color: var(--accent);
}

.icon-pool__search {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 6px 8px;
  border: 1px solid var(--line);
  background: var(--surface-raised);
  color: var(--text-faint);
}

.icon-pool__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-body);
  font-size: 12px;
  outline: none;
}
</style>
