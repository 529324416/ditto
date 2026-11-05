<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Search, Upload, X } from '@lucide/vue'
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
const uploading = ref(false)
const uploadError = ref<string | null>(null)
const error = ref<string | null>(null)
const query = ref('')
const type = ref<FilesPickerType>('all')
const selectedId = ref<string | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)
const imageGrid = ref<HTMLElement | null>(null)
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
  uploadError.value = null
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

/**
 * Uploads a brand-new file straight from the picker: main opens the OS dialog,
 * imports the file into the workspace Files library, then the picker reloads and
 * selects the imported entry so it can be inserted with one more click. The type
 * accepted here is whatever this picker can actually insert (image mode, a locked
 * video filter, or any file).
 */
async function upload(): Promise<void> {
  if (uploading.value) return
  const bridge = window.ditto?.files
  if (!bridge) return
  uploading.value = true
  uploadError.value = null
  try {
    const result = await bridge.importFiles(null)
    if (result.canceled) return
    if (result.files.length === 0) {
      uploadError.value = result.skipped[0] ?? 'Nothing was imported'
      return
    }
    const importedIds = new Set(result.files.map((file) => file.id))
    await load()
    const match = visible.value.find((entry) => importedIds.has(entry.id))
    if (!match) {
      const accepted = props.mode === 'image' ? 'image' : props.initialType
      uploadError.value = `${filesPickerTypeLabel(accepted)} only — the file was added to Files`
      return
    }
    selectedId.value = match.id
    await nextTick()
    if (props.mode === 'image') focusImage(match.id)
  } catch (cause) {
    uploadError.value = cause instanceof Error ? cause.message : 'Could not upload the file'
  } finally {
    uploading.value = false
  }
}

function confirm(entry: FilesEntry | null = selected.value): void {
  if (!entry) return
  emit('select', entry)
}

function close(): void {
  emit('close')
}

function imageButtons(): HTMLButtonElement[] {
  return imageGrid.value
    ? [...imageGrid.value.querySelectorAll<HTMLButtonElement>('.files-picker__image')]
    : []
}

function focusImage(id: string): void {
  void nextTick(() => {
    imageButtons()
      .find((button) => button.dataset.entryId === id)
      ?.focus()
  })
}

function selectImage(entry: FilesEntry): void {
  select(entry)
  focusImage(entry.id)
}

function enterImageGrid(): void {
  if (visible.value.length === 0) return
  selectImage(selected.value ?? visible.value[0])
}

function focusSearch(): void {
  searchInput.value?.focus()
}

function onImageFocus(entry: FilesEntry): void {
  selectedId.value = entry.id
}

function moveImage(delta: number): void {
  const entries = visible.value
  if (entries.length === 0) return
  const current = entries.findIndex((entry) => entry.id === selectedId.value)
  const index = current >= 0 ? current : 0
  const next = Math.max(0, Math.min(entries.length - 1, index + delta))
  const entry = entries[next]
  if (entry) selectImage(entry)
}

function moveImageRow(delta: number): void {
  const buttons = imageButtons()
  const first = buttons[0]
  if (!first) return
  const firstTop = first.offsetTop
  const columns = Math.max(
    1,
    buttons.filter((button) => button.offsetTop === firstTop).length
  )
  const current = buttons.find((button) => button.dataset.entryId === selectedId.value) ?? first
  const index = buttons.indexOf(current)
  const nextIndex = index + delta * columns
  if (delta < 0 && nextIndex < 0) {
    focusSearch()
    return
  }
  const target = buttons[nextIndex]
  if (!target) return
  const entry = visible.value.find((item) => item.id === target.dataset.entryId)
  if (entry) selectImage(entry)
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }

  if (props.mode === 'image') {
    const target = event.target as HTMLElement | null
    const inSearch =
      target === searchInput.value || Boolean(target?.closest('.files-picker__search'))
    if (inSearch && event.key === 'ArrowDown') {
      if (visible.value.length > 0) {
        event.preventDefault()
        enterImageGrid()
      }
      return
    }
    if (target?.closest('.files-picker__image')) {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        moveImage(event.key === 'ArrowLeft' ? -1 : 1)
        return
      }
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault()
        moveImageRow(event.key === 'ArrowUp' ? -1 : 1)
        return
      }
    }
  }

  if (event.key === 'Enter' && selected.value) {
    const target = event.target as HTMLElement | null
    if (target?.closest('.files-picker__image, .files-picker__row')) {
      event.preventDefault()
      confirm()
    }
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

          <div v-else class="files-picker__grid" ref="imageGrid">
            <button
              v-for="entry in visible"
              :key="entry.id"
              type="button"
              class="files-picker__image"
              :class="{ 'is-selected': selectedId === entry.id }"
              :data-entry-id="entry.id"
              @focus="onImageFocus(entry)"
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
          <span class="files-picker__selection" :class="{ 'is-error': uploadError }">
            {{ uploadError || (selected ? selected.name : 'NOTHING SELECTED') }}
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
            <button
              type="button"
              class="files-picker__button"
              :disabled="uploading"
              title="Upload a new file into the Files library"
              @click="upload()"
            >
              <Upload :size="12" :stroke-width="1.7" />
              {{ uploading ? 'UPLOADING' : 'UPLOAD' }}
            </button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
