<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RotateCcw } from '@lucide/vue'
import {
  NOTES_BODY_FONT_SUGGESTIONS,
  NOTES_CODE_FONT_SUGGESTIONS,
  NOTES_FONT_SIZE_MAX,
  NOTES_FONT_SIZE_MIN,
  NOTES_TAB_SIZES,
  notesFontStack
} from '@renderer/features/notes/editor-fonts'
import { loadSystemFonts } from '@renderer/features/notes/font-catalog'
import {
  resetEditorPreferences,
  setEditorBodyFont,
  setEditorBodyFontFallback,
  setEditorCodeFont,
  setEditorCodeFontFallback,
  setEditorFontSize,
  setEditorShowToolbar,
  setEditorSlashMenu,
  setEditorTabSize,
  setOutlineSide,
  state as notesState
} from '@renderer/features/notes/store'
import NotesFontPicker from './NotesFontPicker.vue'
import NotesModal from './NotesModal.vue'
import UiRange from '@renderer/ui/UiRange.vue'
import UiSegmented from '@renderer/ui/UiSegmented.vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const OUTLINE_SIDES = ['left', 'right'] as const

const systemFonts = ref<string[]>([])
const fontsLoading = ref(false)
const fontsLoaded = ref(false)

const bodyStack = computed(() =>
  notesFontStack(
    notesState.editor.bodyFont,
    'var(--font-body)',
    notesState.editor.bodyFontFallback
  )
)
const codeStack = computed(() =>
  notesFontStack(
    notesState.editor.codeFont,
    'var(--font-mono)',
    notesState.editor.codeFontFallback
  )
)
const fontSize = computed(() => notesState.editor.fontSize)
const tabSize = computed(() => notesState.editor.tabSize)
const showToolbar = computed(() => notesState.editor.showToolbar)
const slashMenu = computed(() => notesState.editor.slashMenu)
const previewCodeSize = computed(() =>
  Math.max(10, Math.round(fontSize.value * 0.92))
)

function uniqueFonts(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    const name = value.trim()
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    result.push(name)
  }
  return result
}

const bodyFontOptions = computed(() =>
  uniqueFonts([...NOTES_BODY_FONT_SUGGESTIONS, ...systemFonts.value])
)
const codeFontOptions = computed(() =>
  uniqueFonts([...NOTES_CODE_FONT_SUGGESTIONS, ...systemFonts.value])
)

watch(
  () => props.open,
  (open) => {
    if (!open || fontsLoading.value || fontsLoaded.value) return
    fontsLoading.value = true
    // One catalogue per app run; the main process reads the OS font table once
    // at startup, so this resolves immediately after the first call.
    void loadSystemFonts()
      .then((fonts) => {
        systemFonts.value = uniqueFonts(fonts)
      })
      .finally(() => {
        fontsLoading.value = false
        fontsLoaded.value = true
      })
  },
  { immediate: true }
)

function resetTypography(): void {
  resetEditorPreferences()
}

const fontHint = computed(() => {
  if (fontsLoading.value) return 'Loading installed fonts…'
  if (systemFonts.value.length === 0) {
    return 'No installed font could be read. Type a family name to use it anyway.'
  }
  return `${systemFonts.value.length} installed families, read once at startup. Restart Ditto after installing a new font.`
})
</script>

<template>
  <NotesModal
    :open="open"
    kicker="NOTES / SETTINGS"
    title="Editor preferences"
    modal-class="notes-modal--settings"
    @close="emit('close')"
  >
    <div class="notes-settings__group">
            <div class="notes-settings__group-head">
              <span>TYPOGRAPHY</span>
              <div class="notes-settings__group-actions">
                <p>Local preference</p>
                <button
                  type="button"
                  class="notes-settings__reset"
                  title="Reset editor preferences"
                  @click="resetTypography"
                >
                  <RotateCcw :size="12" :stroke-width="1.8" />
                  RESET
                </button>
              </div>
            </div>

            <div class="notes-settings__subgroup">
              <span class="notes-settings__subgroup-title">BODY</span>
              <div class="notes-settings__row">
                <span class="notes-settings__label">
                  <span>FONT</span>
                  <small>Paragraphs, lists and tables.</small>
                </span>
                <span class="notes-settings__font-control">
                  <NotesFontPicker
                    :value="notesState.editor.bodyFont"
                    :options="bodyFontOptions"
                    label="Body font family"
                    @update:value="setEditorBodyFont"
                  />
                </span>
              </div>
              <div class="notes-settings__row">
                <span class="notes-settings__label">
                  <span>FALLBACK</span>
                  <small>Fills glyphs the body font lacks.</small>
                </span>
                <span class="notes-settings__font-control">
                  <NotesFontPicker
                    :value="notesState.editor.bodyFontFallback"
                    :options="bodyFontOptions"
                    label="Body fallback font family"
                    empty-label="None"
                    @update:value="setEditorBodyFontFallback"
                  />
                </span>
              </div>
            </div>

            <div class="notes-settings__subgroup">
              <span class="notes-settings__subgroup-title">CODE</span>
              <div class="notes-settings__row">
                <span class="notes-settings__label">
                  <span>FONT</span>
                  <small>Code blocks and inline code.</small>
                </span>
                <span class="notes-settings__font-control">
                  <NotesFontPicker
                    :value="notesState.editor.codeFont"
                    :options="codeFontOptions"
                    label="Code font family"
                    @update:value="setEditorCodeFont"
                  />
                </span>
              </div>
              <div class="notes-settings__row">
                <span class="notes-settings__label">
                  <span>FALLBACK</span>
                  <small>Fills glyphs the code font lacks.</small>
                </span>
                <span class="notes-settings__font-control">
                  <NotesFontPicker
                    :value="notesState.editor.codeFontFallback"
                    :options="codeFontOptions"
                    label="Code fallback font family"
                    empty-label="None"
                    @update:value="setEditorCodeFontFallback"
                  />
                </span>
              </div>
            </div>

            <div class="notes-settings__row">
              <span class="notes-settings__label">
                <span>CODE TAB SIZE</span>
                <small>Spaces inserted by Tab inside a code block.</small>
              </span>
              <UiSegmented
                variant="separated"
                size="sm"
                role="group"
                aria-label="Code tab size"
              >
                <button
                  v-for="size in NOTES_TAB_SIZES"
                  :key="size"
                  type="button"
                  :class="{ 'is-active': tabSize === size }"
                  :aria-pressed="tabSize === size"
                  @click="setEditorTabSize(size)"
                >
                  {{ size }}
                </button>
              </UiSegmented>
            </div>

            <div class="notes-settings__row">
              <span class="notes-settings__label">
                <span>OUTLINE SIDE</span>
                <small>Floating heading panel position.</small>
              </span>
              <UiSegmented
                variant="separated"
                role="group"
                aria-label="Outline panel side"
              >
                <button
                  v-for="side in OUTLINE_SIDES"
                  :key="side"
                  type="button"
                  :class="{ 'is-active': notesState.outlineSide === side }"
                  :aria-pressed="notesState.outlineSide === side"
                  @click="setOutlineSide(side)"
                >
                  {{ side.toUpperCase() }}
                </button>
              </UiSegmented>
            </div>

            <div class="notes-settings__row">
              <span class="notes-settings__label">
                <span>FONT SIZE</span>
                <small>All Markdown text, including code and tables.</small>
              </span>
              <div class="notes-font-size">
                <UiRange
                  :model-value="fontSize"
                  :min="NOTES_FONT_SIZE_MIN"
                  :max="NOTES_FONT_SIZE_MAX"
                  :step="1"
                  aria-label="Markdown font size"
                  @update:model-value="setEditorFontSize"
                />
                <output>{{ fontSize }} px</output>
              </div>
            </div>

          </div>

          <div class="notes-settings__group">
            <div class="notes-settings__group-head">
              <span>INSERTION</span>
              <p>Choose one or both</p>
            </div>

            <div class="notes-settings__row">
              <span class="notes-settings__label">
                <span>FORMATTING TOOLBAR</span>
                <small>Show the formatting controls above the editor.</small>
              </span>
              <UiSegmented
                variant="separated"
                role="group"
                aria-label="Formatting toolbar"
              >
                <button
                  type="button"
                  :class="{ 'is-active': !showToolbar }"
                  :aria-pressed="!showToolbar"
                  @click="setEditorShowToolbar(false)"
                >
                  OFF
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': showToolbar }"
                  :aria-pressed="showToolbar"
                  @click="setEditorShowToolbar(true)"
                >
                  ON
                </button>
              </UiSegmented>
            </div>

            <div class="notes-settings__row">
              <span class="notes-settings__label">
                <span>SLASH MENU</span>
                <small>Type / to insert a block; filter with English ids.</small>
              </span>
              <UiSegmented
                variant="separated"
                role="group"
                aria-label="Slash insert menu"
              >
                <button
                  type="button"
                  :class="{ 'is-active': !slashMenu }"
                  :aria-pressed="!slashMenu"
                  @click="setEditorSlashMenu(false)"
                >
                  OFF
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': slashMenu }"
                  :aria-pressed="slashMenu"
                  @click="setEditorSlashMenu(true)"
                >
                  ON
                </button>
              </UiSegmented>
            </div>
          </div>

          <p class="notes-settings__font-hint">{{ fontHint }}</p>

          <div class="notes-type-preview" aria-live="polite">
            <p
              class="notes-type-preview__body"
              :style="{ fontFamily: bodyStack, fontSize: `${fontSize}px` }"
            >
              The quick brown fox jumps over the lazy dog. 永恒笔记，保持可读。
            </p>
            <code
              class="notes-type-preview__code"
              :style="{ fontFamily: codeStack, fontSize: `${previewCodeSize}px` }"
            >
              const note = 'hello, ditto'
            </code>
            <span class="notes-type-preview__hint">
              Headings keep the theme display face; code uses the selected code font.
              A fallback only fills glyphs the main family lacks; the rest comes from the theme stack.
            </span>
          </div>

          <p class="notes-settings__scope">
            Markdown lives in <code>&lt;workspace&gt;/notes/</code>. Workspace
            export / cloud sync includes the Notes tree and its metadata; typography
            is a local preference.
          </p>
  </NotesModal>
</template>
