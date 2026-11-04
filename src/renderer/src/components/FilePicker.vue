<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Search, X } from '@lucide/vue'
import { flattenFilesEntries, type FilesEntry } from '@shared/files'
import { filesPreviewUrl } from '@renderer/features/files/model'
import {
  filesPickerType,
  filesPickerTypeLabel,
  filesPickerTypeOptions,
  filesPickerUploadedLabel,
  rankFilesForPicker,
  type FilesPickerType
} from '@renderer/features/files/picker'
import FilesGlyph from './FilesGlyph.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    mode?: 'file' | 'image'
    title?: string
    initialType?: FilesPickerType
    emptyLabel?: string
    lockType?: boolean
  }>(),
  {
    mode: 'file',
    title: '',
    initialType: 'all',
    emptyLabel: '',
    lockType: false
  }
)

const emit = defineEmits<{
  select: [entry: FilesEntry]
  close: []
}>()

const files = ref<FilesEntry[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const query = ref('')
const type = ref<FilesPickerType>('all')
const selectedId = ref<string | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)
const failedPreviews = reactive(new Set<string>())

const visible = computed(() =>
  rankFilesForPicker(files.value, query.value, type.value)
)
const selected = computed(
  () => visible.value.find((entry) => entry.id === selectedId.value) ?? null
)
const typeOptions = computed(() => {
  if (props.lockType) {
    return filesPickerTypeOptions('file').filter(
      (option) => option.id === props.initialType
    )
  }
  return filesPickerTypeOptions(props.mode)
})
const pickerTitle = computed(() =>
  props.title || (props.mode === 'image' ? 'Choose an image' : 'Choose a file')
)
const pickerKicker = computed(() =>
  props.mode === 'image' ? 'FILES / IMAGE PICKER' : 'FILES / PICKER'
)
const emptyText = computed(() => {
  if (props.emptyLabel) return props.emptyLabel
  if (query.value.trim()) return 'NO MATCHING FILES'
  return props.mode === 'image' ? 'NO IMAGES IN THIS WORKSPACE' : 'NO FILES IN THIS WORKSPACE'
})

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  query.value = ''
  selectedId.value = null
  failedPreviews.clear()
  type.value = props.mode === 'image' ? 'image' : props.initialType
  try {
    const bridge = window.ditto?.files
    if (!bridge) throw new Error('Files bridge is unavailable')
    await bridge.scanThumbnails().catch(() => undefined)
    const tree = await bridge.list()
    files.value = flattenFilesEntries(tree.entries).filter((entry) => entry.kind === 'file')
    if (props.mode === 'image' && type.value !== 'image') type.value = 'image'
    await nextTick()
    searchInput.value?.focus()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not load files'
  } finally {
    loading.value = false
  }
}

function preview(entry: FilesEntry): string | null {
  if (failedPreviews.has(entry.id)) return null
  return filesPreviewUrl(entry)
}

function markPreviewFailed(id: string): void {
  failedPreviews.add(id)
}

function select(entry: FilesEntry): void {
  selectedId.value = entry.id
}

function confirm(entry: FilesEntry | null = selected.value): void {
  if (!entry) return
  emit('select', entry)
}

function close(): void {
  emit('close')
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (event.key === 'Enter' && selected.value) {
    event.preventDefault()
    confirm()
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) void load()
  },
  { immediate: true }
)

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="files-picker__overlay" @click.self="close">
      <section
        class="files-picker"
        :class="{ 'is-image': mode === 'image' }"
        role="dialog"
        aria-modal="true"
      >
        <header class="files-picker__head">
          <div>
            <span class="files-picker__kicker">{{ pickerKicker }}</span>
            <h2>{{ pickerTitle }}</h2>
          </div>
          <button type="button" class="files-picker__close" title="Close" @click="close">
            <X :size="16" :stroke-width="1.8" />
          </button>
        </header>

        <div class="files-picker__filters">
          <label class="files-picker__search">
            <Search :size="15" :stroke-width="1.7" />
            <input
              ref="searchInput"
              v-model="query"
              type="search"
              placeholder="Search by title"
              spellcheck="false"
            />
            <button v-if="query" type="button" title="Clear search" @click="query = ''">
              <X :size="13" :stroke-width="1.8" />
            </button>
          </label>
          <label v-if="mode !== 'image' && !lockType" class="files-picker__type">
            <span>TYPE</span>
            <select v-model="type">
              <option v-for="option in typeOptions" :key="option.id" :value="option.id">
                {{ option.label }}
              </option>
            </select>
          </label>
          <span class="files-picker__meta">
            {{ visible.length }} FILES / TITLE → NEWEST
          </span>
        </div>

        <div class="files-picker__body">
          <div v-if="loading" class="files-picker__state">
            <span class="files-picker__pulse" />
            LOADING FILES…
          </div>
          <div v-else-if="error" class="files-picker__state is-error">{{ error }}</div>
          <div v-else-if="visible.length === 0" class="files-picker__state">
            {{ emptyText }}
          </div>

          <ul v-else-if="mode !== 'image'" class="files-picker__list">
            <li v-for="entry in visible" :key="entry.id">
              <button
                type="button"
                class="files-picker__row"
                :class="{ 'is-selected': selectedId === entry.id }"
                @click="select(entry)"
                @dblclick="confirm(entry)"
              >
                <span class="files-picker__thumb">
                  <img
                    v-if="preview(entry)"
                    :src="preview(entry) || ''"
                    alt=""
                    loading="lazy"
                    @error="markPreviewFailed(entry.id)"
                  />
                  <FilesGlyph v-else :entry="entry" :size="19" />
                </span>
                <span class="files-picker__copy">
                  <strong :title="entry.name">{{ entry.name }}</strong>
                  <span>
                    {{ filesPickerTypeLabel(filesPickerType(entry)) }} ·
                    {{ filesPickerUploadedLabel(entry.uploadedAt) }}
                  </span>
                </span>
                <span v-if="selectedId === entry.id" class="files-picker__selected-mark">✓</span>
              </button>
            </li>
          </ul>

          <div v-else class="files-picker__grid">
            <button
              v-for="entry in visible"
              :key="entry.id"
              type="button"
              class="files-picker__image"
              :class="{ 'is-selected': selectedId === entry.id }"
              @click="select(entry)"
              @dblclick="confirm(entry)"
            >
              <span class="files-picker__image-frame">
                <img
                  v-if="preview(entry)"
                  :src="preview(entry) || ''"
                  alt=""
                  loading="lazy"
                  @error="markPreviewFailed(entry.id)"
                />
                <FilesGlyph v-else :entry="entry" :size="28" />
              </span>
              <span class="files-picker__image-name" :title="entry.name">{{ entry.name }}</span>
            </button>
          </div>
        </div>

        <footer class="files-picker__foot">
          <span class="files-picker__selection">
            {{ selected ? selected.name : 'NOTHING SELECTED' }}
          </span>
          <div>
            <button type="button" class="files-picker__button" @click="close">CANCEL</button>
            <button
              type="button"
              class="files-picker__button is-primary"
              :disabled="!selected"
              @click="confirm()"
            >
              SELECT
            </button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
