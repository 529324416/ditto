<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type CSSProperties
} from 'vue'
import { ArrowUpRight, FilePlus2, History } from '@lucide/vue'
import type { AiNotesEditRequest, AiOpenNote } from '@shared/ai-context'
import { notesBaseName } from '@shared/notes'
import { splitNotesFrontmatter } from '@shared/notes-frontmatter'
import NotesEditor from '@renderer/views/notes/NotesEditor.vue'
import PanelShell from '@renderer/tools/panels/PanelShell.vue'
import {
  clampNotesColorBrightness,
  clampNotesFontSize,
  clampNotesTextBrightness,
  normalizeNotesFontFamily,
  normalizeNotesTabSize,
  notesFontStack,
  NOTES_COLOR_BRIGHTNESS_DEFAULT,
  NOTES_FONT_FALLBACK_DEFAULT,
  NOTES_TAB_SIZE_DEFAULT,
  NOTES_TEXT_BRIGHTNESS_DEFAULT,
  type NotesTabSize
} from '@renderer/features/notes/editor-fonts'
import { textLightnessShift, themeTextLightness } from '@renderer/features/notes/editor-colors'
import { onAppearanceApplied, state as appearanceState } from '@renderer/stores/appearance'
import {
  draftState,
  draftWordCount,
  flushDraft,
  hydrateDraftPanel,
  newDraft,
  overwriteDraftOnDisk,
  refreshDrafts,
  refreshDraftFromDisk,
  reloadDraftFromDisk,
  setDraftContent,
  switchDraft,
  syncDraftFolder
} from './store'

const props = defineProps<{ panelId: string }>()

const editorRef = ref<InstanceType<typeof NotesEditor> | null>(null)
const historyOpen = ref(false)

interface DraftTypography {
  bodyFont: string
  bodyFontFallback: string
  codeFont: string
  codeFontFallback: string
  fontSize: number
  textBrightness: number
  colorBrightness: number
  tabSize: NotesTabSize
  lineHeight: number
}

function readTypography(): DraftTypography {
  const defaults: DraftTypography = {
    bodyFont: '',
    bodyFontFallback: NOTES_FONT_FALLBACK_DEFAULT,
    codeFont: '',
    codeFontFallback: NOTES_FONT_FALLBACK_DEFAULT,
    fontSize: 15,
    textBrightness: NOTES_TEXT_BRIGHTNESS_DEFAULT,
    colorBrightness: NOTES_COLOR_BRIGHTNESS_DEFAULT,
    tabSize: NOTES_TAB_SIZE_DEFAULT,
    lineHeight: 1.78
  }
  try {
    const raw = JSON.parse(localStorage.getItem('ditto:notes:editor') ?? '{}') as Record<
      string,
      unknown
    >
    return {
      bodyFont: normalizeNotesFontFamily(raw.bodyFont),
      bodyFontFallback: normalizeNotesFontFamily(raw.bodyFontFallback) || defaults.bodyFontFallback,
      codeFont: normalizeNotesFontFamily(raw.codeFont),
      codeFontFallback: normalizeNotesFontFamily(raw.codeFontFallback) || defaults.codeFontFallback,
      fontSize: clampNotesFontSize(raw.fontSize),
      textBrightness: clampNotesTextBrightness(raw.textBrightness),
      colorBrightness: clampNotesColorBrightness(raw.colorBrightness),
      tabSize: normalizeNotesTabSize(raw.tabSize),
      lineHeight:
        typeof raw.lineHeight === 'number' && Number.isFinite(raw.lineHeight)
          ? Math.min(2.4, Math.max(1.4, raw.lineHeight))
          : defaults.lineHeight
    }
  } catch {
    return defaults
  }
}

const typography = ref<DraftTypography>(readTypography())

const content = computed({
  get: () => splitNotesFrontmatter(draftState.content).body,
  set: (value: string) => {
    const prefix = splitNotesFrontmatter(draftState.content).frontmatter ?? ''
    setDraftContent(`${prefix}${value}`)
  }
})

/** Base text lightness, refreshed only after the theme has painted. */
const themeBaseLightness = ref(themeTextLightness(appearanceState.mode === 'light'))
function refreshThemeBaseLightness(): void {
  themeBaseLightness.value = themeTextLightness(appearanceState.mode === 'light')
}
let stopAppearanceApplied: (() => void) | null = null

const colorLightnessShift = computed(() => {
  void appearanceState.themeId
  void appearanceState.mode
  return textLightnessShift(
    typography.value.colorBrightness,
    appearanceState.mode === 'light',
    themeBaseLightness.value
  )
})

const editorStyle = computed<CSSProperties>(() => ({
  '--notes-editor-font': notesFontStack(
    typography.value.bodyFont,
    'var(--font-theme-body)',
    typography.value.bodyFontFallback
  ),
  '--notes-code-font': notesFontStack(
    typography.value.codeFont,
    'var(--font-theme-mono)',
    typography.value.codeFontFallback
  ),
  '--notes-editor-size': `${typography.value.fontSize}px`,
  '--notes-editor-line-height': String(typography.value.lineHeight),
  '--notes-text-brightness': `${typography.value.textBrightness}%`,
  '--notes-lightness-shift': String(colorLightnessShift.value)
}))

const statusLabel = computed(() => {
  switch (draftState.status) {
    case 'dirty':
      return 'UNSAVED'
    case 'saving':
      return 'SAVING'
    case 'saved':
      return 'SAVED'
    case 'conflict':
      return 'CONFLICT'
    case 'error':
      return draftState.message || 'SAVE FAILED'
    default:
      return draftState.path ? 'READY' : 'NEW DRAFT'
  }
})

const statusClass = computed(() => {
  if (draftState.status === 'conflict' || draftState.status === 'error') return 'is-danger'
  if (draftState.status === 'saving') return 'is-busy'
  if (draftState.status === 'dirty') return 'is-dirty'
  if (draftState.status === 'saved') return 'is-saved'
  return ''
})

const wordCount = computed(() => draftWordCount(content.value))
const folderLabel = computed(() => draftState.folder || 'NOTES ROOT')

function draftTime(mtimeMs: number): string {
  try {
    return new Date(mtimeMs).toLocaleString(undefined, {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return ''
  }
}

async function focusEditor(end = true): Promise<void> {
  await nextTick()
  editorRef.value?.focusEditor(end ? 'end' : 'keep')
}

async function handlePanelAction(action: string): Promise<void> {
  if (action === 'new-draft') {
    await createDraft()
    return
  }
  if (action === 'flush') {
    await flushDraft()
    return
  }
  if (action === 'focus') {
    await syncDraftFolder()
    await refreshDraftFromDisk()
    await focusEditor(false)
  }
}

function onWindowFocus(): void {
  if (!draftState.ready) return
  void (async () => {
    await syncDraftFolder()
    await refreshDraftFromDisk()
    await focusEditor(false)
  })()
}

async function toggleHistory(): Promise<void> {
  if (!historyOpen.value) await refreshDrafts()
  historyOpen.value = !historyOpen.value
}

async function createDraft(): Promise<void> {
  if (!(await newDraft())) return
  historyOpen.value = false
  await focusEditor()
  await refreshDrafts()
}

async function openDraft(path: string): Promise<void> {
  if (!(await switchDraft(path))) return
  historyOpen.value = false
  await focusEditor()
}

async function requestClose(): Promise<void> {
  await flushDraft()
  await window.ditto?.panels?.hide(props.panelId)
}

async function openInNotes(): Promise<void> {
  if (!draftState.path) return
  await flushDraft()
  await window.ditto?.notes?.openInMain(draftState.path)
  await window.ditto?.panels?.hide(props.panelId)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  if (historyOpen.value) {
    event.preventDefault()
    historyOpen.value = false
    return
  }
  void requestClose()
}

let disposeAction: (() => void) | null = null
let stopAiEditRequest: (() => void) | null = null
let aiContextTimer: ReturnType<typeof setTimeout> | null = null

function draftOpenNotes(): AiOpenNote[] {
  if (!draftState.path) return []
  return [{ path: draftState.path, name: notesBaseName(draftState.path) }]
}

function publishDraftAiContext(): void {
  const workspaceId = draftState.workspaceId
  if (!workspaceId || !window.ditto?.ai) return
  const active = draftState.path
    ? {
        path: draftState.path,
        name: notesBaseName(draftState.path),
        mode: 'wysiwyg' as const,
        dirty: draftState.status === 'dirty',
        draft: draftState.content
      }
    : null
  void window.ditto.ai
    .updateContext({ workspaceId, active, openNotes: draftOpenNotes() })
    .catch(() => undefined)
}

function scheduleDraftAiContext(): void {
  if (aiContextTimer) clearTimeout(aiContextTimer)
  aiContextTimer = setTimeout(() => {
    aiContextTimer = null
    publishDraftAiContext()
  }, 250)
}

function clearDraftAiContext(): void {
  const workspaceId = draftState.workspaceId
  if (!workspaceId || !window.ditto?.ai) return
  void window.ditto.ai
    .updateContext({ workspaceId, active: null, openNotes: [] })
    .catch(() => undefined)
}

async function handleAiEditRequest(request: AiNotesEditRequest): Promise<void> {
  const bridge = window.ditto?.ai
  if (!bridge) return
  const fail = (error: string): void => {
    void bridge.respondNotesEdit({ requestId: request.requestId, ok: false, error })
  }

  if (!draftState.path || request.path !== draftState.path) {
    fail('The draft is no longer open.')
    return
  }
  const result =
    request.kind === 'insert'
      ? editorRef.value?.applyMarkdownInsert(request.new)
      : request.kind === 'content'
        ? editorRef.value?.applyMarkdownContent(
            splitNotesFrontmatter(request.old).body,
            splitNotesFrontmatter(request.new).body
          )
        : editorRef.value?.applyMarkdownReplacement(request.old, request.new)
  if (!result) {
    fail('The draft editor is not ready.')
    return
  }
  const prefix = splitNotesFrontmatter(draftState.content).frontmatter ?? ''
  const contentWithPrefix =
    result.content !== undefined ? `${prefix}${result.content}` : undefined
  void bridge.respondNotesEdit({
    requestId: request.requestId,
    ok: result.ok,
    ...(result.error ? { error: result.error } : {}),
    ...(contentWithPrefix !== undefined ? { content: contentWithPrefix } : {})
  })
}

watch(
  () => [draftState.path, draftState.content, draftState.status, draftState.workspaceId],
  scheduleDraftAiContext
)

onMounted(() => {
  disposeAction =
    window.ditto?.panels?.onAction((message) => {
      if (message.panelId !== props.panelId) return
      void handlePanelAction(message.action)
    }) ?? null
  stopAiEditRequest =
    window.ditto?.ai?.onNotesEditRequest((request) => {
      void handleAiEditRequest(request)
    }) ?? null
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('storage', onStorage)
  window.addEventListener('focus', onWindowFocus)
  refreshThemeBaseLightness()
  stopAppearanceApplied = onAppearanceApplied(refreshThemeBaseLightness)

  void (async () => {
    await hydrateDraftPanel()
    await window.ditto?.panels?.ready(props.panelId)
    const pending = (await window.ditto?.panels?.takePending(props.panelId)) ?? []
    for (const action of pending) await handlePanelAction(action)
    await refreshDrafts()
    await focusEditor(true)
    publishDraftAiContext()
  })()
})

onBeforeUnmount(() => {
  disposeAction?.()
  disposeAction = null
  stopAiEditRequest?.()
  stopAiEditRequest = null
  stopAppearanceApplied?.()
  stopAppearanceApplied = null
  if (aiContextTimer) clearTimeout(aiContextTimer)
  aiContextTimer = null
  clearDraftAiContext()
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('storage', onStorage)
  window.removeEventListener('focus', onWindowFocus)
  void flushDraft()
})

function onStorage(event: StorageEvent): void {
  if (event.key !== 'ditto:notes:editor') return
  typography.value = readTypography()
}
</script>

<template>
  <PanelShell :panel-id="panelId" title="DRAFT" :subtitle="folderLabel" @close="requestClose">
    <template #actions>
      <button
        type="button"
        class="panel-icon-button"
        :class="{ 'is-active': historyOpen }"
        title="草稿列表"
        aria-label="Draft history"
        @click="toggleHistory"
      >
        <History :size="13" :stroke-width="1.7" />
      </button>
      <button
        type="button"
        class="panel-icon-button"
        title="新建草稿"
        aria-label="New draft"
        @click="createDraft"
      >
        <FilePlus2 :size="13" :stroke-width="1.7" />
      </button>
    </template>

    <div class="draft-panel" :style="editorStyle">
      <div v-if="!draftState.ready" class="draft-empty">LOADING DRAFT…</div>
      <NotesEditor
        v-else
        ref="editorRef"
        v-model="content"
        :tab-size="typography.tabSize"
        :show-toolbar="false"
        :slash-menu="true"
        :autofocus="true"
      />
      <div
        v-if="draftState.ready && !draftState.content.trim()"
        class="draft-placeholder"
        aria-hidden="true"
      >
        START WRITING…
      </div>

      <div v-if="draftState.status === 'conflict'" class="draft-conflict">
        <span>磁盘上的草稿已被外部修改。</span>
        <button type="button" @click="reloadDraftFromDisk">RELOAD</button>
        <button type="button" @click="overwriteDraftOnDisk">OVERWRITE</button>
      </div>

      <div v-if="historyOpen" class="draft-history">
        <div class="draft-history__head">
          <span>DRAFT HISTORY</span>
          <span>{{ draftState.drafts.length }}</span>
        </div>
        <button
          v-for="draft in draftState.drafts"
          :key="draft.path"
          type="button"
          class="draft-history__item"
          :class="{ 'is-active': draft.path === draftState.path }"
          @click="openDraft(draft.path)"
        >
          <strong>{{ draft.name }}</strong>
          <small>{{ draftTime(draft.mtimeMs) }}</small>
        </button>
        <div v-if="draftState.drafts.length === 0" class="draft-history__empty">NO DRAFTS YET</div>
      </div>
    </div>

    <template #footer>
      <span class="draft-status" :class="statusClass">{{ statusLabel }}</span>
      <span class="draft-meta">{{ wordCount }} WORDS</span>
      <button
        type="button"
        class="draft-open-notes"
        :disabled="!draftState.path"
        title="在主窗口 Notes 中打开"
        @click="openInNotes"
      >
        <ArrowUpRight :size="11" :stroke-width="1.8" />
        OPEN IN NOTES
      </button>
      <span class="draft-folder">{{ folderLabel }}</span>
    </template>
  </PanelShell>
</template>
