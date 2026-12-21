<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Search } from '@lucide/vue'
import UiInput from '@renderer/ui/UiInput.vue'
import { readNotes } from '@renderer/features/notes/repository'
import {
  notesSearchFiles,
  searchNoteFile,
  type NotesSearchFileResult
} from '@renderer/features/notes/search'
import { openNote, state as notesState } from '@renderer/features/notes/store'
import NotesModal from './NotesModal.vue'
import NotesTreeIcon from './NotesTreeIcon.vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const query = ref('')
const results = ref<NotesSearchFileResult[]>([])
const searching = ref(false)
const finished = ref(false)
const searchedFiles = ref(0)
const totalFiles = ref(0)
const input = ref<InstanceType<typeof UiInput> | null>(null)

const matchCount = computed(() =>
  results.value.reduce((total, file) => total + file.totalMatches, 0)
)
const hasQuery = computed(() => query.value.trim().length > 0)

const statusLabel = computed(() => {
  if (!hasQuery.value) return 'TYPE TO SEARCH EVERY NOTE'
  if (searching.value) return `SEARCHING · ${searchedFiles.value}/${totalFiles.value} FILES`
  if (!finished.value) return 'SEARCHING…'
  if (results.value.length === 0) return 'NO MATCHES'
  return `${results.value.length} FILES · ${matchCount.value} MATCHES`
})

const emptyTitle = computed(() => {
  if (!hasQuery.value) return 'SEARCH ALL NOTES'
  if (searching.value || !finished.value) return 'SEARCHING…'
  return 'NO MATCHES'
})

const emptyHint = computed(() => {
  if (!hasQuery.value) return 'Markdown notes and canvas text are searched as files are read.'
  if (searching.value || !finished.value) return 'Results appear as each file finishes reading.'
  return 'Try another word, or a shorter query.'
})

let searchTimer: ReturnType<typeof setTimeout> | null = null
let runId = 0

function cancelSearch(): void {
  runId += 1
  if (searchTimer) {
    clearTimeout(searchTimer)
    searchTimer = null
  }
  searching.value = false
}

function reset(): void {
  cancelSearch()
  query.value = ''
  results.value = []
  searchedFiles.value = 0
  totalFiles.value = 0
  finished.value = false
}

watch(
  () => props.open,
  (open) => {
    if (!open) {
      cancelSearch()
      return
    }
    reset()
    void nextTick(() => {
      requestAnimationFrame(() => input.value?.focus())
    })
  }
)

watch(query, () => scheduleSearch())

function scheduleSearch(): void {
  cancelSearch()
  const value = query.value.trim()
  results.value = []
  finished.value = false
  if (!value) {
    searchedFiles.value = 0
    totalFiles.value = 0
    return
  }
  searchTimer = setTimeout(() => {
    searchTimer = null
    void runSearch(value)
  }, 160)
}

/**
 * Reads the tree one file at a time and pushes a result as soon as that file
 * matches, so the list fills progressively instead of waiting for the slowest
 * note. A new query / close bumps `runId` and the stale loop stops at its next
 * check.
 */
async function runSearch(value: string): Promise<void> {
  const run = ++runId
  const files = notesSearchFiles(notesState.entries)
  totalFiles.value = files.length
  searchedFiles.value = 0
  searching.value = true
  for (const file of files) {
    if (run !== runId) return
    let content: string
    try {
      content =
        file.path === notesState.activePath
          ? notesState.draft
          : (await readNotes(file.path)).content
    } catch {
      searchedFiles.value += 1
      continue
    }
    if (run !== runId) return
    const result = searchNoteFile(file, content, value)
    if (result) results.value.push(result)
    searchedFiles.value += 1
    // Let Vue paint between files; the IPC await alone can resolve in the same
    // task for cached / local reads.
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
  }
  if (run !== runId) return
  searching.value = false
  finished.value = true
}

async function openResult(path: string): Promise<void> {
  emit('close')
  await openNote(path)
}

function openFirst(): void {
  const first = results.value[0]
  if (first) void openResult(first.path)
}

onBeforeUnmount(cancelSearch)
</script>

<template>
  <NotesModal
    :open="open"
    kicker="NOTES / SEARCH"
    title="Search all notes"
    modal-class="notes-modal--search"
    @close="emit('close')"
  >
    <div class="notes-search">
      <div class="notes-search__bar">
        <Search class="notes-search__icon" :size="18" :stroke-width="1.7" aria-hidden="true" />
        <UiInput
          ref="input"
          v-model="query"
          class="notes-search__input"
          size="lg"
          tone="sunken"
          :focus-ring="false"
          type="text"
          placeholder="Search every note…"
          spellcheck="false"
          @keydown.enter.prevent="openFirst"
          @keydown.esc.prevent="emit('close')"
        />
        <span class="notes-search__hint">ENTER OPEN · ESC CLOSE</span>
      </div>

      <div class="notes-search__status">
        <span>{{ statusLabel }}</span>
        <span v-if="searching" aria-hidden="true">
          {{ searchedFiles }}/{{ totalFiles }}
        </span>
      </div>

      <div class="notes-search__results" role="list">
        <template v-if="results.length">
          <section
            v-for="file in results"
            :key="file.path"
            class="notes-search__file"
          >
            <button
              type="button"
              class="notes-search__file-head"
              :title="file.path"
              @click="openResult(file.path)"
            >
              <NotesTreeIcon
                kind="file"
                :icon-id="file.iconId"
                :canvas="file.kind === 'canvas'"
                :timeline="file.kind === 'timeline'"
                :size="14"
              />
              <span class="notes-search__file-name">{{ file.name }}</span>
              <span class="notes-search__file-path">{{ file.path }}</span>
              <span class="notes-search__count">
                {{ file.matches.length
                }}<template v-if="file.totalMatches > file.matches.length">
                  / {{ file.totalMatches }}</template>
              </span>
            </button>

            <button
              v-for="(match, matchIndex) in file.matches"
              :key="`${file.path}:${matchIndex}`"
              type="button"
              class="notes-search__hit"
              :title="match.text"
              @click="openResult(file.path)"
            >
              <span class="notes-search__line">{{ match.label }}</span>
              <span class="notes-search__snippet">
                <template v-for="(segment, index) in match.segments" :key="index">
                  <mark v-if="segment.hit">{{ segment.text }}</mark>
                  <span v-else>{{ segment.text }}</span>
                </template>
              </span>
            </button>
          </section>
        </template>

        <div v-else class="notes-search__empty">
          <Search :size="28" :stroke-width="1.2" aria-hidden="true" />
          <strong>{{ emptyTitle }}</strong>
          <span>{{ emptyHint }}</span>
        </div>
      </div>
    </div>
  </NotesModal>
</template>
