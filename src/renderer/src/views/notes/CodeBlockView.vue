<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { NodeViewContent, NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { Check, ChevronDown, Code2, Copy } from '@lucide/vue'
import { rememberCodeBlockLanguage } from '@renderer/features/notes/code-language'
import { notesLowlight } from '@renderer/features/notes/code-highlight'
import { copyTextToClipboard } from '@renderer/tools/ditto-links/clipboard'
import UiButton from '@renderer/ui/UiButton.vue'
import UiInput from '@renderer/ui/UiInput.vue'

const props = defineProps(nodeViewProps)

const language = computed(() => String(props.node.attrs.language ?? ''))
const languageLabel = computed(() => (language.value ? language.value.toUpperCase() : 'PLAIN'))
const languageClass = computed(() =>
  language.value ? `language-${language.value}` : undefined
)

const allLanguages = computed(() => {
  const languages = new Set(notesLowlight.listLanguages())
  if (language.value) languages.add(language.value)
  return [...languages].sort((left, right) => left.localeCompare(right))
})

const search = ref('')
const languageOpen = ref(false)
const searchInput = ref<InstanceType<typeof UiInput> | null>(null)
const root = ref<HTMLElement | null>(null)
const filteredLanguages = computed(() => {
  const query = search.value.trim().toLowerCase()
  if (!query) return allLanguages.value
  return allLanguages.value.filter((item) => item.toLowerCase().includes(query))
})

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | null = null

function toggleLanguage(): void {
  languageOpen.value = !languageOpen.value
  if (!languageOpen.value) return
  search.value = ''
  void nextTick(() => searchInput.value?.focus())
}

function closeLanguage(focusEditor = false): void {
  if (!languageOpen.value) return
  languageOpen.value = false
  if (focusEditor) props.editor.commands.focus()
}

function selectLanguage(value: string): void {
  rememberCodeBlockLanguage(value)
  props.updateAttributes({ language: value || null })
  closeLanguage(true)
}

function selectFirst(): void {
  if (!search.value.trim()) return
  const first = filteredLanguages.value[0]
  if (first) selectLanguage(first)
}

async function copyCode(): Promise<void> {
  const ok = await copyTextToClipboard(props.node.textContent)
  copied.value = ok
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copied.value = false
  }, 1400)
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!languageOpen.value) return
  const target = event.target
  if (
    target instanceof Element &&
    target.closest('.notes-code-block__tools, .notes-code-block__menu') &&
    root.value?.contains(target)
  ) {
    return
  }
  closeLanguage()
}

function onDocumentKeyDown(event: KeyboardEvent): void {
  if (!languageOpen.value || event.key !== 'Escape') return
  event.preventDefault()
  closeLanguage(true)
}

watch(languageOpen, (open) => {
  if (open) {
    document.addEventListener('pointerdown', onDocumentPointerDown, true)
    document.addEventListener('keydown', onDocumentKeyDown, true)
  } else {
    document.removeEventListener('pointerdown', onDocumentPointerDown, true)
    document.removeEventListener('keydown', onDocumentKeyDown, true)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  document.removeEventListener('keydown', onDocumentKeyDown, true)
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>

<template>
  <NodeViewWrapper class="notes-code-block" :data-language="language || 'plain'">
    <div ref="root" class="notes-code-block__inner">
      <div class="notes-code-block__tools" contenteditable="false" @keydown.stop>
        <UiButton
          size="xs"
          class="notes-code-block__tool notes-code-block__copy"
          :aria-label="copied ? 'Copied' : 'Copy code'"
          :title="copied ? 'COPIED' : 'COPY'"
          @mousedown.prevent
          @click.stop="copyCode"
        >
          <Check v-if="copied" :size="12" :stroke-width="2" />
          <Copy v-else :size="12" :stroke-width="1.8" />
        </UiButton>
        <UiButton
          size="xs"
          class="notes-code-block__tool notes-code-block__language-toggle"
          aria-label="Code block language"
          title="LANGUAGE"
          @click.stop="toggleLanguage"
        >
          <Code2 :size="12" :stroke-width="1.8" />
          <span class="notes-code-block__language-label">{{ languageLabel }}</span>
          <ChevronDown :size="11" :stroke-width="2" />
        </UiButton>
      </div>

      <div
        v-if="languageOpen"
        class="notes-code-block__menu"
        contenteditable="false"
        @mousedown.stop
        @keydown.stop
        @click.stop
        @paste.stop
        @dragover.stop
        @drop.stop
      >
        <UiInput
          ref="searchInput"
          v-model="search"
          class="notes-code-block__search"
          size="sm"
          tone="sunken"
          mono
          placeholder="Search language…"
          aria-label="Search code language"
          @keydown.enter.prevent="selectFirst"
        />
        <div class="notes-code-block__language-list">
          <button
            type="button"
            class="notes-code-block__language-item"
            :data-active="!language ? 'true' : undefined"
            @click="selectLanguage('')"
          >
            <span>PLAIN</span>
            <Check v-if="!language" :size="12" :stroke-width="2" />
          </button>
          <button
            v-for="item in filteredLanguages"
            :key="item"
            type="button"
            class="notes-code-block__language-item"
            :data-active="item === language ? 'true' : undefined"
            @click="selectLanguage(item)"
          >
            <span>{{ item.toUpperCase() }}</span>
            <Check v-if="item === language" :size="12" :stroke-width="2" />
          </button>
          <p v-if="filteredLanguages.length === 0" class="notes-code-block__empty">
            NO MATCH
          </p>
        </div>
      </div>

      <pre class="notes-code-block__pre"><NodeViewContent as="code" class="hljs notes-code-block__code" :class="languageClass" /></pre>
    </div>
  </NodeViewWrapper>
</template>
