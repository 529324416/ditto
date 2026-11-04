<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RotateCcw, X } from '@lucide/vue'
import {
  NOTES_BODY_FONT_SUGGESTIONS,
  NOTES_CODE_FONT_SUGGESTIONS,
  NOTES_FONT_SIZE_MAX,
  NOTES_FONT_SIZE_MIN,
  NOTES_TAB_SIZES,
  notesFontStack
} from '@renderer/features/notes/editor-fonts'
import {
  resetEditorPreferences,
  setEditorBodyFont,
  setEditorCodeFont,
  setEditorFontSize,
  setEditorShowToolbar,
  setEditorSlashMenu,
  setEditorTabSize,
  setOutlineSide,
  state as notesState
} from '@renderer/features/notes/store'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const OUTLINE_SIDES = ['left', 'right'] as const

const systemFonts = ref<string[]>([])
const fontsLoading = ref(false)
const fontsLoaded = ref(false)
const bodyFontDraft = ref(notesState.editor.bodyFont)
const codeFontDraft = ref(notesState.editor.codeFont)

const bodyStack = computed(() =>
  notesFontStack(bodyFontDraft.value, 'var(--font-body)')
)
const codeStack = computed(() =>
  notesFontStack(codeFontDraft.value, 'var(--font-mono)')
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
    void window.ditto?.fonts
      .list()
      .then((fonts) => {
        systemFonts.value = uniqueFonts(fonts)
      })
      .catch(() => {
        systemFonts.value = []
      })
      .finally(() => {
        fontsLoading.value = false
        fontsLoaded.value = true
      })
  },
  { immediate: true }
)

watch(
  () => notesState.editor.bodyFont,
  (value) => {
    bodyFontDraft.value = value
  }
)

watch(
  () => notesState.editor.codeFont,
  (value) => {
    codeFontDraft.value = value
  }
)

function onBodyFontInput(event: Event): void {
  bodyFontDraft.value = (event.target as HTMLInputElement).value
  setEditorBodyFont(bodyFontDraft.value)
}

function onCodeFontInput(event: Event): void {
  codeFontDraft.value = (event.target as HTMLInputElement).value
  setEditorCodeFont(codeFontDraft.value)
}

function clearBodyFont(): void {
  bodyFontDraft.value = ''
  setEditorBodyFont('')
}

function clearCodeFont(): void {
  codeFontDraft.value = ''
  setEditorCodeFont('')
}

function onFontSize(event: Event): void {
  setEditorFontSize(Number((event.target as HTMLInputElement).value))
}

function resetTypography(): void {
  resetEditorPreferences()
}

const fontHint = computed(() => {
  if (fontsLoading.value) return 'Loading installed fonts…'
  if (systemFonts.value.length === 0) {
    return 'Type any installed font family; the suggestions are optional.'
  }
  return `${systemFonts.value.length} installed fonts available. Type any family name or pick a suggestion.`
})
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="notes-modal__overlay" @click.self="emit('close')">
      <section class="notes-modal notes-modal--settings" role="dialog" aria-modal="true">
        <header class="notes-modal__head">
          <div>
            <span class="notes-modal__kicker">NOTES / SETTINGS</span>
            <h2 class="notes-modal__title">Editor preferences</h2>
          </div>
          <button type="button" class="notes-modal__close" title="Close" @click="emit('close')">
            <X :size="16" :stroke-width="1.8" />
          </button>
        </header>

        <div class="notes-modal__body">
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

            <label class="notes-settings__row">
              <span class="notes-settings__label">
                <span>BODY FONT</span>
                <small>Paragraphs, lists and tables.</small>
              </span>
              <span class="notes-settings__font-control">
                <input
                  class="notes-settings__font-input"
                  :value="bodyFontDraft"
                  list="notes-body-fonts"
                  placeholder="Theme default"
                  spellcheck="false"
                  aria-label="Body font family"
                  @input="onBodyFontInput"
                  @change="onBodyFontInput"
                />
                <button
                  type="button"
                  class="notes-settings__font-theme"
                  title="Use the theme body font"
                  @click="clearBodyFont"
                >
                  THEME
                </button>
              </span>
              <datalist id="notes-body-fonts">
                <option v-for="font in bodyFontOptions" :key="font" :value="font" />
              </datalist>
            </label>

            <label class="notes-settings__row">
              <span class="notes-settings__label">
                <span>CODE FONT</span>
                <small>Code blocks, inline code and SOURCE.</small>
              </span>
              <span class="notes-settings__font-control">
                <input
                  class="notes-settings__font-input"
                  :value="codeFontDraft"
                  list="notes-code-fonts"
                  placeholder="Theme default"
                  spellcheck="false"
                  aria-label="Code font family"
                  @input="onCodeFontInput"
                  @change="onCodeFontInput"
                />
                <button
                  type="button"
                  class="notes-settings__font-theme"
                  title="Use the theme code font"
                  @click="clearCodeFont"
                >
                  THEME
                </button>
              </span>
              <datalist id="notes-code-fonts">
                <option v-for="font in codeFontOptions" :key="font" :value="font" />
              </datalist>
            </label>

            <div class="notes-settings__row">
              <span class="notes-settings__label">
                <span>CODE TAB SIZE</span>
                <small>Spaces inserted by Tab inside a code block.</small>
              </span>
              <div class="notes-tab-sizes" role="group" aria-label="Code tab size">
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
              </div>
            </div>

            <div class="notes-settings__row">
              <span class="notes-settings__label">
                <span>OUTLINE SIDE</span>
                <small>Floating heading panel position.</small>
              </span>
              <div class="notes-side-select" role="group" aria-label="Outline panel side">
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
              </div>
            </div>

            <div class="notes-settings__row">
              <span class="notes-settings__label">
                <span>FONT SIZE</span>
                <small>All Markdown text, including code and tables.</small>
              </span>
              <div class="notes-font-size">
                <input
                  type="range"
                  :min="NOTES_FONT_SIZE_MIN"
                  :max="NOTES_FONT_SIZE_MAX"
                  :step="1"
                  :value="fontSize"
                  aria-label="Markdown font size"
                  @input="onFontSize"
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
              <div class="notes-side-select" role="group" aria-label="Formatting toolbar">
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
              </div>
            </div>

            <div class="notes-settings__row">
              <span class="notes-settings__label">
                <span>SLASH MENU</span>
                <small>Type / to insert a block; filter with English ids.</small>
              </span>
              <div class="notes-side-select" role="group" aria-label="Slash insert menu">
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
              </div>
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
            </span>
          </div>

          <p class="notes-settings__scope">
            Markdown lives in <code>&lt;workspace&gt;/notes/</code>. Workspace
            export / cloud sync includes the Notes tree and its metadata; typography
            is a local preference.
          </p>
        </div>
      </section>
    </div>
  </Teleport>
</template>
