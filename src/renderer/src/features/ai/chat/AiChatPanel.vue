<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  ArrowDown,
  ArrowUp,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  FolderOpen,
  ListTree,
  Loader2,
  Menu,
  PanelRightOpen,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  Square,
  Star,
  Trash2,
  Wrench,
  X
} from '@lucide/vue'
import type { AiModelInfo, AiProviderId } from '@shared/ai'
import type { AiSessionSummary } from '@shared/ai-session'
import { PANEL_IDS } from '@shared/panels'
import { aiChatAppearanceStyle, useAiChatAppearance } from './appearance'
import AiChatShell from './AiChatShell.vue'
import {
  abortRun,
  activeConfigureName,
  activeProviderLabel,
  applyConfigure,
  approveTool,
  chatState,
  createSession,
  deleteSession,
  disposeChatEvents,
  ensureModels,
  filteredSessions,
  initChat,
  openSession,
  providerOptions,
  refreshConfigures,
  renameSession,
  resendLast,
  sendMessage,
  setSearch,
  setThinking,
  supportsThinking,
  switchModel,
  syncChatState,
  thinkingLevelsFor,
  toggleFavorite,
  toggleFavoritesOnly,
  tokenLabel,
  type ChatAttachmentView,
  type ChatToolView
} from './store'
import { renderAssistantMarkdown } from './markdown'

const props = defineProps<{ panelId?: string; embedded?: boolean }>()
const emit = defineEmits<{ close: [] }>()

const { appearance, update } = useAiChatAppearance()
const messageStyle = computed(() => aiChatAppearanceStyle(appearance.value))
const webSearchEnabled = computed(() => appearance.value.webSearchEnabled)
const mirrorLocked = computed(() => chatState.sending && !chatState.isController)

watch(
  () => [appearance.value.glassEnabled, appearance.value.panelAlpha] as const,
  ([enabled, alpha]) => {
    document.documentElement.style.setProperty(
      '--ai-chat-panel-alpha',
      String(enabled ? alpha : 1)
    )
  },
  { immediate: true }
)

const sessionsOpen = ref(false)
const menuOpen = ref(false)
const providerMenuOpen = ref(false)
const modelMenuOpen = ref(false)
const thinkingMenuOpen = ref(false)
const configureMenuOpen = ref(false)
const draft = ref('')
const textarea = ref<HTMLTextAreaElement | null>(null)
const scrollEl = ref<HTMLElement | null>(null)
const copiedId = ref('')
const switching = ref(false)
const providerDraft = ref<AiProviderId>('ollama')
const modelDraft = ref('')
const availableModels = ref<AiModelInfo[]>([])
const attachmentUrls = ref<Record<string, string>>({})
const attachmentMeta = ref<Record<string, { name?: string; mimeType?: string }>>({})
const attachmentLoading = new Set<string>()
const drawer = ref<HTMLElement | null>(null)
const expandedFolders = ref<Set<string>>(new Set())
const contextMenu = ref<{ x: number; y: number; session: AiSessionSummary } | null>(null)
const contextMode = ref<'actions' | 'delete'>('actions')
const renamingPath = ref('')
const renameDraft = ref('')

interface SessionFolderNode {
  name: string
  path: string
  depth: number
  folders: Map<string, SessionFolderNode>
  sessions: AiSessionSummary[]
}

interface SessionTreeRow {
  type: 'folder' | 'session'
  depth: number
  path: string
  name: string
  session?: AiSessionSummary
}

function makeFolder(name: string, path: string, depth: number): SessionFolderNode {
  return { name, path, depth, folders: new Map(), sessions: [] }
}

function pruneEmptyFolders(node: SessionFolderNode): boolean {
  for (const [name, child] of node.folders) {
    if (!pruneEmptyFolders(child)) node.folders.delete(name)
  }
  return node.sessions.length > 0 || node.folders.size > 0
}

function sortFolder(node: SessionFolderNode): void {
  node.sessions.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  for (const child of node.folders.values()) sortFolder(child)
}

const folderTree = computed(() => {
  const root = makeFolder('', '', -1)
  const filtered = Boolean(chatState.search.trim() || chatState.favoritesOnly)

  const ensure = (path: string): SessionFolderNode => {
    if (!path) return root
    let node = root
    const segments = path.split('/')
    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index]
      const currentPath = segments.slice(0, index + 1).join('/')
      let child = node.folders.get(segment)
      if (!child) {
        child = makeFolder(segment, currentPath, index)
        node.folders.set(segment, child)
      }
      node = child
    }
    return node
  }

  if (!filtered) {
    for (const folder of chatState.sessions.folders) ensure(folder)
  }
  for (const session of filteredSessions.value) {
    ensure(session.folder).sessions.push(session)
  }
  sortFolder(root)
  if (filtered) pruneEmptyFolders(root)
  return root
})

const treeRows = computed<SessionTreeRow[]>(() => {
  const rows: SessionTreeRow[] = []
  const allExpanded = Boolean(chatState.search.trim() || chatState.favoritesOnly)

  const walk = (node: SessionFolderNode): void => {
    const folders = [...node.folders.values()].sort((a, b) => a.name.localeCompare(b.name))
    for (const folder of folders) {
      rows.push({
        type: 'folder',
        depth: folder.depth,
        path: folder.path,
        name: folder.name
      })
      if (allExpanded || expandedFolders.value.has(folder.path)) walk(folder)
    }
    for (const session of node.sessions) {
      rows.push({
        type: 'session',
        depth: node.depth + 1,
        path: session.path,
        name: session.title,
        session
      })
    }
  }

  walk(folderTree.value)
  return rows
})

const hasSessionFilter = computed(
  () => Boolean(chatState.search.trim() || chatState.favoritesOnly)
)

const knownFolders = new Set<string>()
watch(
  () => chatState.sessions.folders,
  (folders) => {
    const next = new Set(expandedFolders.value)
    for (const folder of folders) {
      if (knownFolders.has(folder)) continue
      knownFolders.add(folder)
      next.add(folder)
    }
    expandedFolders.value = next
  },
  { immediate: true }
)

function toggleFolder(path: string): void {
  const next = new Set(expandedFolders.value)
  if (next.has(path)) next.delete(path)
  else next.add(path)
  expandedFolders.value = next
}

function closeOverlays(): void {
  sessionsOpen.value = false
  menuOpen.value = false
  closeMenus()
  closeContextMenu()
}

function closeMenus(): void {
  providerMenuOpen.value = false
  modelMenuOpen.value = false
  thinkingMenuOpen.value = false
  configureMenuOpen.value = false
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (
    !providerMenuOpen.value &&
    !modelMenuOpen.value &&
    !thinkingMenuOpen.value &&
    !configureMenuOpen.value
  ) {
    return
  }
  const target = event.target as HTMLElement | null
  if (
    target?.closest(
      '.ai-chat__selectors, .ai-chat__configure-row, .ai-chat__configure-menu'
    )
  ) {
    return
  }
  closeMenus()
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (
    !providerMenuOpen.value &&
    !modelMenuOpen.value &&
    !thinkingMenuOpen.value &&
    !configureMenuOpen.value
  ) {
    return
  }
  event.stopPropagation()
  closeMenus()
}

function toggleSessions(): void {
  sessionsOpen.value = !sessionsOpen.value
  menuOpen.value = false
  closeContextMenu()
  if (sessionsOpen.value) void refreshConfigures()
}

function openSettings(): void {
  menuOpen.value = false
  void window.ditto?.panels?.show(PANEL_IDS.aiChatSettings)
}

function toggleMenu(): void {
  menuOpen.value = !menuOpen.value
  sessionsOpen.value = false
  closeContextMenu()
}

function closeContextMenu(): void {
  contextMenu.value = null
  contextMode.value = 'actions'
}

function openContextMenu(event: MouseEvent, session: AiSessionSummary): void {
  const rect = drawer.value?.getBoundingClientRect()
  contextMenu.value = {
    x: event.clientX - (rect?.left ?? 0),
    y: event.clientY - (rect?.top ?? 0),
    session
  }
  contextMode.value = 'actions'
  menuOpen.value = false
}

function beginRename(session: AiSessionSummary): void {
  closeContextMenu()
  renamingPath.value = session.path
  renameDraft.value = session.title
  void nextTick(() => {
    const input = drawer.value?.querySelector<HTMLInputElement>('.ai-chat__rename-input')
    input?.focus()
    input?.select()
  })
}

async function commitRename(session: AiSessionSummary): Promise<void> {
  if (renamingPath.value !== session.path) return
  const title = renameDraft.value
  renamingPath.value = ''
  if (title.trim() && title.trim() !== session.title) {
    await renameSession(session.path, title)
  }
}

function cancelRename(): void {
  renamingPath.value = ''
}

async function favoriteFromMenu(session: AiSessionSummary): Promise<void> {
  closeContextMenu()
  await toggleFavorite(session.path)
}

async function deleteFromMenu(session: AiSessionSummary): Promise<void> {
  contextMode.value = 'actions'
  closeContextMenu()
  await deleteSession(session.path)
}

const contextMenuStyle = computed(() => {
  const menu = contextMenu.value
  if (!menu) return {}
  const maxY = Math.max(4, (drawer.value?.clientHeight ?? 420) - 140)
  return {
    left: `${Math.max(4, Math.min(menu.x, 92))}px`,
    top: `${Math.max(4, Math.min(menu.y, maxY))}px`
  }
})

const activeModelOptions = computed(() => {
  const list = [...availableModels.value]
  if (chatState.active?.model && !list.some((model) => model.id === chatState.active?.model)) {
    list.unshift({ id: chatState.active.model })
  }
  return list
})

const providerTriggerLabel = computed(
  () =>
    providerOptions.find((provider) => provider.id === providerDraft.value)?.label ??
    providerDraft.value
)

const modelTriggerLabel = computed(() => {
  const model = activeModelOptions.value.find((item) => item.id === modelDraft.value)
  return model ? modelLabel(model) : modelDraft.value
})

const thinkingSupported = computed(
  () =>
    Boolean(chatState.active) &&
    supportsThinking(chatState.active!.providerId, chatState.active!.model)
)

const thinkingLevels = computed(() =>
  chatState.active
    ? thinkingLevelsFor(chatState.active.providerId, chatState.active.model)
    : []
)

const thinkingLabel = computed(() => {
  const active = chatState.active
  if (!active || active.thinking === null || active.thinking === undefined) return 'DEFAULT'
  if (active.thinking === false) return 'OFF'
  return active.thinkingLevel !== null && active.thinkingLevel !== undefined
    ? String(active.thinkingLevel).toUpperCase()
    : 'ON'
})

const displayMessages = computed(() => {
  const messages = [...chatState.messages]
  if (
    chatState.streamingContent ||
    chatState.streamingThinking ||
    chatState.streamingAttachments.length
  ) {
    messages.push({
      id: 'streaming-assistant',
      role: 'assistant',
      content: chatState.streamingContent,
      ...(chatState.streamingThinking ? { thinking: chatState.streamingThinking } : {}),
      ...(chatState.streamingAttachments.length
        ? { attachments: [...chatState.streamingAttachments] }
        : {})
    })
  }
  return messages
})

/* ----- thinking panel ---------------------------------------------------- */

const THINKING_STREAM_ID = 'streaming-assistant'
const THINKING_SCROLL_THRESHOLD = 24

const thinkingOpen = ref<Record<string, boolean>>({})
/** False once the user scrolls the streaming thinking away from the bottom. */
const thinkingFollow = ref(true)
const thinkingScrollEls = new Map<string, HTMLElement>()

function isThinkingOpen(id: string): boolean {
  return thinkingOpen.value[id] === true
}

function setThinkingOpen(id: string, open: boolean): void {
  thinkingOpen.value = { ...thinkingOpen.value, [id]: open }
}

function scrollThinkingToBottom(id = THINKING_STREAM_ID): void {
  const element = thinkingScrollEls.get(id)
  if (element) element.scrollTop = element.scrollHeight
}

function onThinkingToggle(id: string, event: Event): void {
  const open = (event.target as HTMLDetailsElement).open
  setThinkingOpen(id, open)
  if (open) {
    thinkingFollow.value = true
    void nextTick(() => scrollThinkingToBottom(id))
  }
}

function setThinkingScrollEl(id: string, element: unknown): void {
  if (element instanceof HTMLElement) thinkingScrollEls.set(id, element)
  else thinkingScrollEls.delete(id)
}

function onThinkingScroll(id: string, event: Event): void {
  if (id !== THINKING_STREAM_ID) return
  const element = event.currentTarget as HTMLElement | null
  if (!element) return
  thinkingFollow.value =
    element.scrollHeight - element.scrollTop - element.clientHeight < THINKING_SCROLL_THRESHOLD
}

// A new run opens the panel as soon as the first thinking token arrives.
watch(
  () => chatState.streamingThinking,
  (value, previous) => {
    if (!value) {
      thinkingFollow.value = true
      return
    }
    if (!previous) {
      setThinkingOpen(THINKING_STREAM_ID, true)
      thinkingFollow.value = true
    }
    if (!isThinkingOpen(THINKING_STREAM_ID)) return
    void nextTick(() => {
      if (thinkingFollow.value) scrollThinkingToBottom()
    })
  }
)

// The runtime knows the exact end of the thinking phase; collapse then. A user
// may reopen the panel afterwards and it stays open.
watch(
  () => chatState.streamingThinkingDone,
  (done) => {
    if (!done) return
    setThinkingOpen(THINKING_STREAM_ID, false)
    thinkingFollow.value = true
  }
)

// A different session starts with every historical thinking collapsed.
watch(
  () => chatState.active?.sessionId,
  () => {
    thinkingOpen.value = {}
    thinkingFollow.value = true
    thinkingScrollEls.clear()
  }
)

const TOOL_ARG_COUNT_LIMIT = 3
const TOOL_ARG_VALUE_LIMIT = 60

function toolArgValue(value: unknown): string {
  let text: string
  if (typeof value === 'string') text = value
  else if (typeof value === 'number' || typeof value === 'boolean' || value == null) {
    text = String(value)
  } else {
    try {
      text = JSON.stringify(value) ?? String(value)
    } catch {
      text = String(value)
    }
  }
  text = text.replace(/\s+/g, ' ').trim()
  if (!text) return '""'
  return text.length > TOOL_ARG_VALUE_LIMIT
    ? `${text.slice(0, TOOL_ARG_VALUE_LIMIT - 1)}…`
    : text
}

function toolArgPreview(tool: ChatToolView | undefined): string {
  if (!tool) return ''
  const entries = Object.entries(tool.params ?? {})
  if (!entries.length) return ''
  const parts = entries
    .slice(0, TOOL_ARG_COUNT_LIMIT)
    .map(([key, value]) => `${key}: ${toolArgValue(value)}`)
  if (entries.length > TOOL_ARG_COUNT_LIMIT) {
    parts.push(`+${entries.length - TOOL_ARG_COUNT_LIMIT}`)
  }
  return parts.join(' · ')
}

function isImageAttachment(attachment: ChatAttachmentView): boolean {
  const mime =
    attachment.mimeType ?? attachmentMeta.value[attachment.contentHash]?.mimeType ?? ''
  return mime.startsWith('image/')
}

function attachmentLabel(attachment: ChatAttachmentView): string {
  return (
    attachment.name ??
    attachmentMeta.value[attachment.contentHash]?.name ??
    attachment.contentHash.slice(0, 12)
  )
}

function attachmentUrl(contentHash: string): string {
  return attachmentUrls.value[contentHash] ?? ''
}

async function loadAttachment(attachment: ChatAttachmentView): Promise<void> {
  const sessionId = chatState.active?.sessionId
  const hash = attachment.contentHash
  if (!sessionId || !hash || attachmentUrls.value[hash] || attachmentLoading.has(hash)) return
  attachmentLoading.add(hash)
  try {
    const data = await window.ditto!.ai.readAttachment(sessionId, hash)
    if (!data) return
    const mime = data.mimeType ?? attachment.mimeType ?? 'application/octet-stream'
    attachmentMeta.value = {
      ...attachmentMeta.value,
      [hash]: { name: data.name, mimeType: mime }
    }
    attachmentUrls.value = {
      ...attachmentUrls.value,
      [hash]: `data:${mime};base64,${data.contentBase64}`
    }
  } catch {
    // Missing historical attachments stay as a hash chip.
  } finally {
    attachmentLoading.delete(hash)
  }
}

watch(
  () => {
    const hashes = displayMessages.value.flatMap((message) =>
      (message.attachments ?? []).map((attachment) => attachment.contentHash)
    )
    return {
      sessionId: chatState.active?.sessionId ?? '',
      revision: chatState.attachmentRevision,
      hashes: [...new Set(hashes)].join(',')
    }
  },
  async ({ hashes }) => {
    if (!hashes) return
    const items = displayMessages.value.flatMap((message) => message.attachments ?? [])
    for (const attachment of items) {
      if (isImageAttachment(attachment) || !attachment.mimeType) {
        await loadAttachment(attachment)
      }
    }
  },
  { immediate: true }
)

const canSend = computed(
  () =>
    Boolean(chatState.active) &&
    !chatState.sending &&
    chatState.isController &&
    draft.value.trim().length > 0
)

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function modelLabel(model: AiModelInfo): string {
  if (model.capabilities?.includes('vision')) return `${model.id} · VISION`
  if (model.capabilities?.length) return `${model.id} · TEXT`
  return model.id
}

function setWebSearch(enabled: boolean): void {
  update({ webSearchEnabled: enabled })
}

function hidePanel(): void {
  if (props.embedded) {
    emit('close')
    return
  }
  if (props.panelId) void window.ditto?.panels?.hide(props.panelId)
}

function openInNotesSidebar(): void {
  void window.ditto?.notes?.openSidebar?.('ai')
}

async function openFromList(path: string): Promise<void> {
  if (chatState.sending) return
  sessionsOpen.value = false
  await openSession(path)
}

async function createNewSession(): Promise<void> {
  if (chatState.sending) return
  sessionsOpen.value = false
  await createSession()
}

function onSessionClick(session: AiSessionSummary): void {
  if (chatState.sending || renamingPath.value === session.path) return
  closeContextMenu()
  void openFromList(session.path)
}

async function submit(): Promise<void> {
  if (!canSend.value) return
  closeMenus()
  const text = draft.value.trim()
  draft.value = ''
  resizeInput()
  await nextTick()
  scrollToBottom('auto')
  void sendMessage(text)
}

function onInputKeydown(event: KeyboardEvent): void {
  if (event.isComposing) return
  if (event.key !== 'Enter' || event.shiftKey) return
  event.preventDefault()
  void submit()
}

function resizeInput(): void {
  const element = textarea.value
  if (!element) return
  element.style.height = 'auto'
  element.style.height = `${Math.min(180, element.scrollHeight)}px`
}

function onScroll(): void {
  const element = scrollEl.value
  if (!element) return
  const nearBottom =
    element.scrollHeight - element.scrollTop - element.clientHeight < 48
  chatState.autoScroll = nearBottom
}

function scrollToBottom(behavior: ScrollBehavior = 'smooth'): void {
  const element = scrollEl.value
  if (!element) return
  chatState.autoScroll = true
  element.scrollTo({ top: element.scrollHeight, behavior })
}

function scrollToTop(): void {
  const element = scrollEl.value
  if (!element) return
  chatState.autoScroll = false
  element.scrollTo({ top: 0, behavior: 'smooth' })
}

function onProseClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const anchor = target?.closest('a[data-external="1"]') as HTMLAnchorElement | null
  if (!anchor) return
  event.preventDefault()
  const href = anchor.getAttribute('href')
  if (href) void window.ditto?.shell?.openExternal(href)
}

async function copyMessage(id: string, content: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(content)
    copiedId.value = id
    window.setTimeout(() => {
      if (copiedId.value === id) copiedId.value = ''
    }, 1400)
  } catch {
    chatState.error = 'Could not copy the message.'
  }
}

async function insertMessage(content: string): Promise<void> {
  if (!content.trim()) return
  try {
    const inserted = await window.ditto!.ai.insertIntoActiveNote(content)
    if (!inserted) chatState.error = 'Open a Markdown note in an editor before inserting.'
  } catch (error) {
    chatState.error = error instanceof Error ? error.message : 'Could not insert into the note.'
  }
}

function toggleProviderMenu(): void {
  if (!chatState.active || chatState.sending || switching.value) return
  providerMenuOpen.value = !providerMenuOpen.value
  modelMenuOpen.value = false
  thinkingMenuOpen.value = false
  configureMenuOpen.value = false
}

function toggleModelMenu(): void {
  if (!chatState.active || chatState.sending || switching.value) return
  if (!activeModelOptions.value.length) return
  modelMenuOpen.value = !modelMenuOpen.value
  providerMenuOpen.value = false
  thinkingMenuOpen.value = false
  configureMenuOpen.value = false
}

function toggleThinkingMenu(): void {
  if (!chatState.active || chatState.sending || switching.value) return
  if (!thinkingSupported.value) return
  thinkingMenuOpen.value = !thinkingMenuOpen.value
  providerMenuOpen.value = false
  modelMenuOpen.value = false
  configureMenuOpen.value = false
}

async function chooseThinking(
  thinking: boolean | null,
  level: string | number | null
): Promise<void> {
  closeMenus()
  await setThinking(thinking, level)
}

function toggleConfigureMenu(): void {
  if (!chatState.active) return
  configureMenuOpen.value = !configureMenuOpen.value
  providerMenuOpen.value = false
  modelMenuOpen.value = false
  thinkingMenuOpen.value = false
}

async function chooseConfigure(configureId: string): Promise<void> {
  configureMenuOpen.value = false
  sessionsOpen.value = false
  await applyConfigure(configureId)
}

async function chooseProvider(providerId: AiProviderId): Promise<void> {
  closeMenus()
  if (providerId === providerDraft.value && chatState.active?.providerId === providerId) return
  providerDraft.value = providerId
  await onProviderChange()
}

async function chooseModel(modelId: string): Promise<void> {
  closeMenus()
  if (modelId === modelDraft.value) return
  modelDraft.value = modelId
  await onModelChange()
}

async function onProviderChange(): Promise<void> {
  if (!chatState.active || chatState.sending || switching.value) return
  switching.value = true
  try {
    availableModels.value = await ensureModels(providerDraft.value)
    const next = availableModels.value[0]?.id ?? ''
    modelDraft.value = next
    if (next) await switchModel(providerDraft.value, next)
    else if (chatState.active) providerDraft.value = chatState.active.providerId
  } finally {
    switching.value = false
  }
}

async function onModelChange(): Promise<void> {
  if (!chatState.active || chatState.sending || switching.value || !modelDraft.value) return
  switching.value = true
  try {
    await switchModel(providerDraft.value, modelDraft.value)
  } finally {
    switching.value = false
  }
}

watch(
  () => chatState.active?.sessionId,
  async () => {
    const active = chatState.active
    if (!active) return
    closeMenus()
    providerDraft.value = active.providerId
    modelDraft.value = active.model
    availableModels.value = await ensureModels(active.providerId)
    await nextTick()
    scrollToBottom('auto')
    textarea.value?.focus()
  },
  { immediate: true }
)

watch(
  () => [chatState.streamingContent, chatState.streamingThinking, chatState.messages.length],
  () => {
    if (chatState.autoScroll) void nextTick(() => scrollToBottom('auto'))
  }
)

watch(
  () => chatState.sending,
  (sending) => {
    if (!sending && chatState.autoScroll) void nextTick(() => scrollToBottom('auto'))
  }
)

let disposeAction: (() => void) | null = null

onMounted(() => {
  if (!props.embedded && props.panelId) {
    disposeAction =
      window.ditto?.panels?.onAction((message) => {
        if (message.panelId !== props.panelId) return
        if (message.action === 'focus') textarea.value?.focus()
      }) ?? null
  }
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  document.addEventListener('keydown', onDocumentKeydown, true)
  window.addEventListener('blur', closeMenus)
  void initChat().then(() => {
    if (props.embedded) void syncChatState()
  })
})

onBeforeUnmount(() => {
  disposeAction?.()
  disposeAction = null
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  document.removeEventListener('keydown', onDocumentKeydown, true)
  window.removeEventListener('blur', closeMenus)
  // The embedded store is owned by the main window; keeping its subscription
  // alive lets the sidebar hide/reopen without losing the live mirror.
  if (!props.embedded) disposeChatEvents()
})
</script>

<template>
  <AiChatShell
    :embedded="embedded"
    :panel-id="panelId"
    title="AI CHAT"
    :subtitle="chatState.active ? activeProviderLabel : 'NO SESSION'"
    footer-grow
    @close="hidePanel"
  >
    <template #identity>
      <button
        type="button"
        class="ai-chat__session-trigger"
        :class="{ 'is-open': sessionsOpen }"
        @click="toggleSessions"
      >
        <ListTree :size="14" :stroke-width="1.7" />
        <strong>{{ chatState.title || 'AI CHAT' }}</strong>
        <ChevronDown :size="12" :stroke-width="1.8" />
      </button>
    </template>

    <template #actions>
      <button
        type="button"
        class="panel-icon-button"
        title="New session"
        aria-label="New session"
        :disabled="chatState.sending"
        @click="createNewSession"
      >
        <Plus :size="14" :stroke-width="1.7" />
      </button>
      <button
        v-if="!embedded"
        type="button"
        class="panel-icon-button"
        title="Open in Notes sidebar"
        aria-label="Open in Notes sidebar"
        @click="openInNotesSidebar"
      >
        <PanelRightOpen :size="14" :stroke-width="1.7" />
      </button>
      <button
        type="button"
        class="panel-icon-button"
        :class="{ 'is-active': menuOpen }"
        title="会话菜单"
        aria-label="Session menu"
        @click="toggleMenu"
      >
        <Menu :size="14" :stroke-width="1.7" />
      </button>
    </template>

    <div class="ai-chat__body" @click="closeOverlays">
      <div v-if="mirrorLocked" class="ai-chat__mirror">
        MIRROR · CONTROLLED BY ANOTHER WINDOW
      </div>
      <div
        v-if="sessionsOpen"
        ref="drawer"
        class="ai-chat__drawer ai-chat__drawer--sessions"
        @click.stop="closeContextMenu"
      >
        <div class="ai-chat__drawer-head">
          <span>AI SESSIONS</span>
          <div class="ai-chat__drawer-actions">
            <button
              type="button"
              class="ai-chat__star-filter"
              :class="{ 'is-active': chatState.favoritesOnly }"
              title="只看收藏"
              :aria-pressed="chatState.favoritesOnly"
              @click="toggleFavoritesOnly"
            >
              <Star
                :size="13"
                :stroke-width="1.8"
                :fill="chatState.favoritesOnly ? 'currentColor' : 'none'"
              />
            </button>
            <button
              type="button"
              title="New session"
              :disabled="chatState.sending"
              @click="createNewSession"
            >
              <Plus :size="13" :stroke-width="1.8" />
            </button>
          </div>
        </div>
        <div class="ai-chat__configure" :class="{ 'is-open': configureMenuOpen }">
          <button
            type="button"
            class="ai-chat__configure-row"
            :disabled="!chatState.active || chatState.sending"
            :aria-expanded="configureMenuOpen"
            aria-haspopup="listbox"
            @click="toggleConfigureMenu"
          >
            <span>CONFIGURE</span>
            <strong>{{ activeConfigureName }}</strong>
            <ChevronDown :size="11" :stroke-width="1.8" />
          </button>
          <div
            v-if="configureMenuOpen"
            class="ai-chat__context ai-chat__configure-menu"
            role="listbox"
          >
            <button
              v-for="configure in chatState.configures"
              :key="configure.id"
              type="button"
              role="option"
              :aria-selected="configure.id === chatState.active?.configureId"
              :class="{ 'is-selected': configure.id === chatState.active?.configureId }"
              @click="chooseConfigure(configure.id)"
            >
              {{ configure.name }}
              <small v-if="configure.isDefault">DEFAULT</small>
            </button>
            <p v-if="!chatState.configures.length" class="ai-chat__configure-empty">
              NO CONFIGURES
            </p>
          </div>
        </div>
        <label class="ai-chat__search">
          <Search :size="12" :stroke-width="1.8" />
          <input
            :value="chatState.search"
            type="text"
            placeholder="按标题搜索会话"
            spellcheck="false"
            @input="setSearch(($event.target as HTMLInputElement).value)"
          />
        </label>
        <div class="ai-chat__session-list">
          <div v-if="!treeRows.length" class="ai-chat__drawer-empty">
            {{
              chatState.favoritesOnly
                ? 'NO FAVORITES'
                : chatState.search
                  ? 'NO MATCHES'
                  : 'NO SESSIONS'
            }}
          </div>
          <template v-for="row in treeRows" :key="`${row.type}:${row.path}`">
            <button
              v-if="row.type === 'folder'"
              type="button"
              class="ai-chat__folder-row"
              :style="{ paddingLeft: `${8 + row.depth * 14}px` }"
              @click="toggleFolder(row.path)"
            >
              <ChevronRight
                :size="12"
                :stroke-width="1.8"
                :class="{
                  'is-open': hasSessionFilter || expandedFolders.has(row.path)
                }"
              />
              <FolderOpen
                v-if="hasSessionFilter || expandedFolders.has(row.path)"
                :size="13"
                :stroke-width="1.7"
              />
              <Folder v-else :size="13" :stroke-width="1.7" />
              <span>{{ row.name }}</span>
            </button>

            <div
              v-else
              class="ai-chat__session-row"
              :class="{ 'is-active': row.session?.path === chatState.sessionPath }"
              :style="{ paddingLeft: `${8 + row.depth * 14}px` }"
              :aria-disabled="chatState.sending"
              @click="onSessionClick(row.session!)"
              @contextmenu.prevent.stop="openContextMenu($event, row.session!)"
            >
              <input
                v-if="renamingPath === row.session?.path"
                v-model="renameDraft"
                class="ai-chat__rename-input"
                spellcheck="false"
                @click.stop
                @keydown.enter.stop.prevent="commitRename(row.session!)"
                @keydown.esc.stop.prevent="cancelRename"
                @blur="commitRename(row.session!)"
              />
              <template v-else>
                <span class="ai-chat__session-name">{{ row.session!.title }}</span>
                <Star
                  v-if="row.session!.favorite"
                  class="ai-chat__favorite-mark"
                  :size="11"
                  :stroke-width="1.8"
                  fill="currentColor"
                />
                <small>{{ formatTime(row.session!.updatedAt) }}</small>
              </template>
            </div>
          </template>
        </div>

        <div
          v-if="contextMenu"
          class="ai-chat__context"
          :style="contextMenuStyle"
          @click.stop
        >
          <template v-if="contextMode === 'actions'">
            <button type="button" @click="beginRename(contextMenu.session)">
              <Pencil :size="12" :stroke-width="1.7" />
              RENAME
            </button>
            <button type="button" @click="favoriteFromMenu(contextMenu.session)">
              <Star
                :size="12"
                :stroke-width="1.7"
                :fill="contextMenu.session.favorite ? 'currentColor' : 'none'"
              />
              {{ contextMenu.session.favorite ? 'UNFAVORITE' : 'FAVORITE' }}
            </button>
            <button
              type="button"
              class="is-danger"
              :disabled="chatState.sending"
              @click="contextMode = 'delete'"
            >
              <Trash2 :size="12" :stroke-width="1.7" />
              DELETE
            </button>
          </template>
          <template v-else>
            <p>Delete "{{ contextMenu.session.title }}"?</p>
            <div class="ai-chat__context-confirm">
              <button type="button" class="is-danger" @click="deleteFromMenu(contextMenu.session)">
                DELETE
              </button>
              <button type="button" @click="closeContextMenu">CANCEL</button>
            </div>
          </template>
        </div>
      </div>

      <div v-if="menuOpen" class="ai-chat__menu" @click.stop>
        <div class="ai-chat__menu-title">SESSION</div>
        <button type="button" disabled>
          <span>HISTORY</span>
          <small>Not implemented in this step.</small>
        </button>
        <button type="button" disabled>
          <span>COMPRESS</span>
          <small>Not implemented in this step.</small>
        </button>
        <button type="button" @click="openSettings">
          <span>SETTINGS</span>
          <small>Appearance</small>
        </button>
      </div>

      <div ref="scrollEl" class="ai-chat__messages" :style="messageStyle" @scroll="onScroll">
        <div v-if="chatState.loading" class="ai-chat__empty">
          <Loader2 :size="18" class="is-spinning" />
          <span>LOADING SESSION…</span>
        </div>

        <div v-else-if="!chatState.active" class="ai-chat__empty">
          <div class="ai-chat__empty-mark">AI</div>
          <h2>No session open</h2>
          <p v-if="chatState.error" class="ai-chat__empty-error">{{ chatState.error }}</p>
          <p v-else>Create a session to read the active note and ask for edits.</p>
          <button
            type="button"
            class="ai-chat__primary"
            :disabled="chatState.loading"
            @click="createNewSession"
          >
            <Plus :size="13" :stroke-width="1.8" />
            NEW SESSION
          </button>
        </div>

        <template v-else>
          <div v-if="chatState.error" class="ai-chat__error">
            <span>{{ chatState.error }}</span>
            <button type="button" @click="chatState.error = ''">
              <X :size="12" />
            </button>
          </div>

          <div
            v-for="message in displayMessages"
            :key="message.id"
            class="ai-message"
            :class="`is-${message.role}`"
          >
            <template v-if="message.role === 'user'">
              <div class="ai-message__bubble">{{ message.content }}</div>
              <div v-if="message.attachments?.length" class="ai-message__attachments">
                <template v-for="attachment in message.attachments" :key="attachment.contentHash">
                  <img
                    v-if="isImageAttachment(attachment) && attachmentUrl(attachment.contentHash)"
                    :src="attachmentUrl(attachment.contentHash)"
                    :alt="attachmentLabel(attachment)"
                    class="ai-attachment-image"
                  />
                  <span v-else class="ai-attachment-chip">
                    {{ attachmentLabel(attachment) }}
                  </span>
                </template>
              </div>
            </template>

            <template v-else-if="message.role === 'tool'">
              <details class="ai-tool" :class="{ 'is-error': message.tool?.isSuccess === false }">
                <summary>
                  <Wrench :size="12" :stroke-width="1.8" />
                  <span class="ai-tool__name">{{ message.tool?.name }}</span>
                  <span
                    v-if="message.tool && toolArgPreview(message.tool)"
                    class="ai-tool__args"
                  >{{ toolArgPreview(message.tool) }}</span>
                  <small v-if="message.tool?.isSuccess === true">OK</small>
                  <small v-else-if="message.tool?.isSuccess === false">FAILED</small>
                  <small v-else>RUNNING</small>
                </summary>
                <pre v-if="message.tool && Object.keys(message.tool.params).length">{{
                  JSON.stringify(message.tool.params, null, 2)
                }}</pre>
                <p v-if="message.tool?.error" class="ai-tool__error">{{ message.tool.error }}</p>
              </details>
              <div v-if="message.attachments?.length" class="ai-message__attachments">
                <template v-for="attachment in message.attachments" :key="attachment.contentHash">
                  <img
                    v-if="isImageAttachment(attachment) && attachmentUrl(attachment.contentHash)"
                    :src="attachmentUrl(attachment.contentHash)"
                    :alt="attachmentLabel(attachment)"
                    class="ai-attachment-image"
                  />
                  <span v-else class="ai-attachment-chip">
                    {{ attachmentLabel(attachment) }}
                  </span>
                </template>
              </div>
            </template>

            <template v-else>
              <details
                v-if="message.thinking"
                class="ai-thinking"
                :open="isThinkingOpen(message.id)"
                @toggle="onThinkingToggle(message.id, $event)"
              >
                <summary>
                  <Brain :size="12" :stroke-width="1.8" />
                  THINKING
                </summary>
                <pre
                  :ref="(element) => setThinkingScrollEl(message.id, element)"
                  @scroll="onThinkingScroll(message.id, $event)"
                >{{ message.thinking }}</pre>
              </details>
              <div
                v-if="message.content"
                class="ai-md"
                @click="onProseClick"
                v-html="renderAssistantMarkdown(message.content)"
              ></div>
              <div v-if="message.attachments?.length" class="ai-message__attachments">
                <template v-for="attachment in message.attachments" :key="attachment.contentHash">
                  <img
                    v-if="isImageAttachment(attachment) && attachmentUrl(attachment.contentHash)"
                    :src="attachmentUrl(attachment.contentHash)"
                    :alt="attachmentLabel(attachment)"
                    class="ai-attachment-image"
                  />
                  <span v-else class="ai-attachment-chip">
                    {{ attachmentLabel(attachment) }}
                  </span>
                </template>
              </div>
              <div v-if="message.content" class="ai-message__actions">
                <button
                  type="button"
                  :title="copiedId === message.id ? 'Copied' : 'Copy'"
                  @click="copyMessage(message.id, message.content)"
                >
                  <Check v-if="copiedId === message.id" :size="12" />
                  <Copy v-else :size="12" />
                </button>
                <button type="button" title="Insert into current note" @click="insertMessage(message.content)">
                  <Plus :size="12" />
                </button>
              </div>
            </template>
          </div>

          <div v-if="chatState.sending && !chatState.streamingContent" class="ai-chat__waiting">
            <Loader2 :size="13" class="is-spinning" />
            <span>{{ chatState.pendingApproval ? 'WAITING FOR APPROVAL' : 'THINKING…' }}</span>
          </div>

          <div v-if="chatState.pendingApproval" class="ai-approval">
            <div class="ai-approval__head">
              <Wrench :size="13" :stroke-width="1.8" />
              <span>APPROVAL REQUIRED · {{ chatState.pendingApproval.name }}</span>
            </div>
            <p v-if="chatState.pendingApproval.description">
              {{ chatState.pendingApproval.description }}
            </p>
            <pre>{{ JSON.stringify(chatState.pendingApproval.params, null, 2) }}</pre>
            <div class="ai-approval__actions">
              <button
                type="button"
                class="is-primary"
                :disabled="!chatState.isController"
                @click="approveTool('approve')"
              >
                APPROVE
              </button>
              <button
                type="button"
                :disabled="!chatState.isController"
                @click="approveTool('deny')"
              >
                DENY
              </button>
            </div>
          </div>
        </template>
      </div>

      <div class="ai-chat__float">
        <button
          type="button"
          title="Resend last message"
          :disabled="!chatState.lastUserText || chatState.sending"
          @click="resendLast"
        >
          <RotateCcw :size="12" :stroke-width="1.8" />
        </button>
        <button type="button" title="Scroll to top" @click="scrollToTop">
          <ArrowUp :size="12" :stroke-width="1.8" />
        </button>
        <button type="button" title="Scroll to bottom" @click="scrollToBottom()">
          <ArrowDown :size="12" :stroke-width="1.8" />
        </button>
      </div>
    </div>

    <template #footer>
      <div class="ai-chat__input" @click="closeOverlays">
        <textarea
          ref="textarea"
          v-model="draft"
          rows="1"
          placeholder="输入提示词… / 告诉AI如何帮助你"
          :disabled="!chatState.active || mirrorLocked"
          @input="resizeInput"
          @keydown="onInputKeydown"
        ></textarea>
        <div class="ai-chat__input-bar" :class="{ 'is-embedded': embedded }">
          <div class="ai-chat__selectors" @click.stop @keydown.esc.stop="closeMenus">
            <div class="ai-chat__selector">
              <span>PROVIDER</span>
              <div class="ai-chat__select" :class="{ 'is-open': providerMenuOpen }">
                <button
                  type="button"
                  class="ai-chat__select-trigger"
                  :disabled="!chatState.active || chatState.sending || switching"
                  :aria-expanded="providerMenuOpen"
                  aria-haspopup="listbox"
                  @click="toggleProviderMenu"
                >
                  <span class="ai-chat__select-value">{{ providerTriggerLabel }}</span>
                  <ChevronDown :size="11" :stroke-width="1.8" class="ai-chat__select-chevron" />
                </button>
                <div
                  v-if="providerMenuOpen"
                  class="ai-chat__context ai-chat__select-menu"
                  role="listbox"
                >
                  <button
                    v-for="provider in providerOptions"
                    :key="provider.id"
                    type="button"
                    role="option"
                    :aria-selected="provider.id === providerDraft"
                    :class="{ 'is-selected': provider.id === providerDraft }"
                    @click="chooseProvider(provider.id)"
                  >
                    {{ provider.label }}
                  </button>
                </div>
              </div>
            </div>
            <div class="ai-chat__selector">
              <span>MODEL</span>
              <div class="ai-chat__select" :class="{ 'is-open': modelMenuOpen }">
                <button
                  type="button"
                  class="ai-chat__select-trigger"
                  :disabled="
                    !chatState.active ||
                    chatState.sending ||
                    switching ||
                    !activeModelOptions.length
                  "
                  :aria-expanded="modelMenuOpen"
                  aria-haspopup="listbox"
                  @click="toggleModelMenu"
                >
                  <span class="ai-chat__select-value">{{ modelTriggerLabel }}</span>
                  <ChevronDown :size="11" :stroke-width="1.8" class="ai-chat__select-chevron" />
                </button>
                <div v-if="modelMenuOpen" class="ai-chat__context ai-chat__select-menu" role="listbox">
                  <button
                    v-for="model in activeModelOptions"
                    :key="model.id"
                    type="button"
                    role="option"
                    :aria-selected="model.id === modelDraft"
                    :class="{ 'is-selected': model.id === modelDraft }"
                    @click="chooseModel(model.id)"
                  >
                    {{ modelLabel(model) }}
                  </button>
                </div>
              </div>
            </div>
            <div v-if="thinkingSupported" class="ai-chat__selector">
              <span>THINKING</span>
              <div class="ai-chat__select" :class="{ 'is-open': thinkingMenuOpen }">
                <button
                  type="button"
                  class="ai-chat__select-trigger"
                  :disabled="!chatState.active || chatState.sending || switching"
                  :aria-expanded="thinkingMenuOpen"
                  aria-haspopup="listbox"
                  @click="toggleThinkingMenu"
                >
                  <span class="ai-chat__select-value">{{ thinkingLabel }}</span>
                  <ChevronDown :size="11" :stroke-width="1.8" class="ai-chat__select-chevron" />
                </button>
                <div
                  v-if="thinkingMenuOpen"
                  class="ai-chat__context ai-chat__select-menu"
                  role="listbox"
                >
                  <button
                    type="button"
                    role="option"
                    :aria-selected="chatState.active?.thinking == null"
                    :class="{ 'is-selected': chatState.active?.thinking == null }"
                    @click="chooseThinking(null, null)"
                  >
                    DEFAULT
                  </button>
                  <button
                    type="button"
                    role="option"
                    :aria-selected="chatState.active?.thinking === false"
                    :class="{ 'is-selected': chatState.active?.thinking === false }"
                    @click="chooseThinking(false, null)"
                  >
                    OFF
                  </button>
                  <template v-if="thinkingLevels.length">
                    <button
                      v-for="level in thinkingLevels"
                      :key="`thinking-${level}`"
                      type="button"
                      role="option"
                      :aria-selected="
                        chatState.active?.thinking === true &&
                        chatState.active?.thinkingLevel === level
                      "
                      :class="{
                        'is-selected':
                          chatState.active?.thinking === true &&
                          chatState.active?.thinkingLevel === level
                      }"
                      @click="chooseThinking(true, level)"
                    >
                      {{ String(level).toUpperCase() }}
                    </button>
                  </template>
                  <button
                    v-else
                    type="button"
                    role="option"
                    :aria-selected="
                      chatState.active?.thinking === true &&
                      chatState.active?.thinkingLevel == null
                    "
                    :class="{
                      'is-selected':
                        chatState.active?.thinking === true &&
                        chatState.active?.thinkingLevel == null
                    }"
                    @click="chooseThinking(true, null)"
                  >
                    ON
                  </button>
                </div>
              </div>
            </div>
            <div class="ai-chat__selector">
              <span>WEB</span>
              <div class="ai-chat__select">
                <button
                  type="button"
                  class="ai-chat__select-trigger ai-chat__web-toggle"
                  :class="{ 'is-off': !webSearchEnabled }"
                  :disabled="!chatState.active || chatState.sending"
                  :aria-pressed="webSearchEnabled"
                  aria-label="Allow web search"
                  title="Allow web search tools"
                  @click="setWebSearch(!webSearchEnabled)"
                >
                  <span class="ai-chat__select-value">{{ webSearchEnabled ? 'ON' : 'OFF' }}</span>
                </button>
              </div>
            </div>
          </div>
          <span class="ai-chat__tokens">TOKENS {{ tokenLabel }}</span>
          <button
            v-if="chatState.sending"
            type="button"
            class="ai-chat__send is-stop"
            :disabled="!chatState.isController"
            :title="chatState.isController ? 'Stop' : 'Controlled by another window'"
            @click="abortRun"
          >
            <Square :size="12" />
          </button>
          <button
            v-else
            type="button"
            class="ai-chat__send"
            :disabled="!canSend"
            title="Send"
            @click="submit"
          >
            <Send :size="13" :stroke-width="1.8" />
          </button>
        </div>
      </div>
    </template>
  </AiChatShell>
</template>

<style scoped>
.ai-chat__body {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  background: var(--surface);
}

.ai-chat__mirror {
  flex: 0 0 auto;
  padding: 5px 9px;
  border-bottom: 1px solid var(--line);
  background: var(--surface-hover);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.ai-chat__session-trigger {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
  max-width: 320px;
  padding: 3px 5px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
  -webkit-app-region: no-drag;
}

.ai-chat__session-trigger:hover,
.ai-chat__session-trigger.is-open {
  border-color: var(--line);
  background: var(--surface-hover);
}

.ai-chat__session-trigger strong {
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-chat__drawer {
  position: absolute;
  z-index: 6;
  top: 0;
  bottom: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  width: 286px;
  border-right: 1px solid var(--line);
  background: var(--surface-raised);
  box-shadow: 12px 0 28px color-mix(in srgb, #000 20%, transparent);
}

.ai-chat__drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 34px;
  padding: 0 10px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.ai-chat__drawer-head button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-soft);
}

.ai-chat__drawer-head button:disabled,
.ai-chat__session-row:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.ai-chat__configure {
  position: relative;
  margin: 0 8px 6px;
}

.ai-chat__configure-row {
  display: flex;
  gap: 6px;
  align-items: center;
  width: 100%;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  text-align: left;
}

.ai-chat__configure-row strong {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text-soft);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-chat__configure-row:hover:not(:disabled),
.ai-chat__configure.is-open .ai-chat__configure-row {
  background: var(--surface-hover);
  color: var(--text-soft);
}

.ai-chat__configure-row:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.ai-chat__context.ai-chat__configure-menu {
  top: calc(100% + 4px);
  left: 0;
  z-index: 9;
  width: 100%;
  max-height: 240px;
  overflow-y: auto;
  padding: 6px;
}

.ai-chat__context.ai-chat__configure-menu > button {
  height: 30px;
  padding: 0 10px;
}

.ai-chat__context.ai-chat__configure-menu > button small {
  margin-left: auto;
  color: var(--text-faint);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.ai-chat__configure-empty {
  margin: 4px 7px 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
}

.ai-chat__search {
  display: flex;
  gap: 7px;
  align-items: center;
  margin: 8px 10px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-sunken);
  color: var(--text-faint);
}

.ai-chat__search input {
  width: 100%;
  height: 28px;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 11px;
}

.ai-chat__session-list {
  flex: 1;
  padding: 0 6px 10px;
  overflow-y: auto;
}

.ai-chat__folder {
  padding: 9px 6px 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.ai-chat__session-row {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 7px 7px;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-soft);
  text-align: left;
}

.ai-chat__session-row:hover {
  background: var(--surface-hover);
}

.ai-chat__session-row.is-active {
  background: var(--accent-soft);
  color: var(--text);
}

.ai-chat__session-row span {
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-chat__session-row small {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
}

.ai-chat__drawer-empty {
  padding: 18px 8px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  text-align: center;
  letter-spacing: 0.1em;
}

.ai-chat__menu {
  position: absolute;
  z-index: 7;
  top: 6px;
  right: 6px;
  width: 230px;
  padding: 5px;
  border: 1px solid var(--line);
  background: var(--surface-raised);
  box-shadow: 0 12px 28px color-mix(in srgb, #000 25%, transparent);
}

.ai-chat__menu button {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 10px;
  border: 0;
  background: transparent;
  color: var(--text-faint);
  text-align: left;
}

.ai-chat__menu button span {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.ai-chat__menu button small {
  font-size: 10px;
  line-height: 1.5;
}

.ai-chat__messages {
  flex: 1;
  padding: 18px 18px 56px;
  overflow-y: auto;
  scroll-behavior: smooth;
}

.ai-chat__empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  text-align: center;
}

.ai-chat__empty h2 {
  margin: 0;
  color: var(--text);
  font-family: var(--font-body);
  font-size: 17px;
  font-weight: 500;
}

.ai-chat__empty p {
  max-width: 320px;
  margin: 0;
  font-size: 11px;
  line-height: 1.7;
}

.ai-chat__empty-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 1px solid var(--line-strong);
  color: var(--accent);
  font-size: 12px;
  letter-spacing: 0.1em;
}

.ai-chat__empty-error {
  max-width: 340px;
  color: var(--danger) !important;
}

.ai-chat__primary {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  height: 32px;
  margin-top: 4px;
  padding: 0 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.ai-chat__error {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 14px;
  padding: 9px 10px;
  border: 1px solid var(--danger);
  background: color-mix(in srgb, var(--danger) 8%, transparent);
  color: var(--danger);
  font-size: 11px;
  line-height: 1.6;
}

.ai-chat__error button {
  border: 0;
  background: transparent;
  color: var(--danger);
}

.ai-message {
  margin-bottom: 18px;
}

.ai-message.is-user {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: flex-end;
}

.ai-message__bubble {
  max-width: 84%;
  padding: 8px 11px;
  border: 1px solid var(--line);
  border-radius: 10px 10px 3px 10px;
  background: var(--surface-raised);
  color: var(--text);
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.ai-thinking {
  margin-bottom: 8px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
}

.ai-thinking summary {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  cursor: pointer;
  letter-spacing: 0.08em;
}

.ai-thinking pre {
  max-height: 220px;
  margin: 7px 0 0;
  padding: 8px;
  overflow: auto;
  overscroll-behavior: contain;
  border-left: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--ai-chat-assistant-font, var(--font-body));
  font-size: var(--ai-chat-assistant-size, 14px);
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.ai-md {
  color: var(--text);
  font-size: 13px;
  line-height: 1.72;
  word-break: break-word;
}

.ai-md :deep(p) {
  margin: 0 0 9px;
}

.ai-md :deep(h1),
.ai-md :deep(h2),
.ai-md :deep(h3),
.ai-md :deep(h4) {
  margin: 14px 0 7px;
  font-family: var(--font-body);
  line-height: 1.3;
}

.ai-md :deep(h1) {
  font-size: 20px;
}
.ai-md :deep(h2) {
  font-size: 17px;
}
.ai-md :deep(h3) {
  font-size: 15px;
}

.ai-md :deep(ul),
.ai-md :deep(ol) {
  margin: 0 0 9px;
  padding-left: 20px;
}

.ai-md :deep(li) {
  margin: 2px 0;
}

.ai-md :deep(code) {
  padding: 1px 4px;
  border: 1px solid var(--line);
  background: var(--surface-sunken);
  font-family: var(--font-mono);
  font-size: 11px;
}

.ai-md :deep(pre) {
  margin: 0 0 10px;
  padding: 10px;
  overflow-x: auto;
  border: 1px solid var(--line);
  background: var(--surface-sunken);
}

.ai-md :deep(pre code) {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: 11px;
  line-height: 1.6;
}

.ai-md :deep(blockquote) {
  margin: 0 0 10px;
  padding-left: 10px;
  border-left: 2px solid var(--line-strong);
  color: var(--text-muted);
}

.ai-md :deep(table) {
  width: 100%;
  margin-bottom: 10px;
  border-collapse: collapse;
  font-size: 11px;
}

.ai-md :deep(th),
.ai-md :deep(td) {
  padding: 5px 7px;
  border: 1px solid var(--line);
  text-align: left;
}

.ai-md :deep(a) {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.ai-md :deep(hr) {
  margin: 14px 0;
  border: 0;
  border-top: 1px solid var(--line);
}

.ai-md :deep(.katex) {
  font-size: 1.02em;
}

.ai-md :deep(.katex-display) {
  margin: 6px 0 10px;
  padding: 1px 0;
  overflow-x: auto;
  overflow-y: hidden;
}

.ai-md :deep(.katex-display > .katex) {
  font-size: 1.06em;
}

.ai-md-math-error {
  color: var(--danger);
  font-family: var(--font-mono);
  font-size: 11px;
}

.ai-md-image-alt {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
}

.ai-message__attachments {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-width: 100%;
  margin-top: 6px;
}

.ai-attachment-image {
  max-width: min(100%, 380px);
  max-height: 260px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-sunken);
  object-fit: contain;
}

.ai-attachment-chip {
  padding: 3px 7px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-sunken);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
}

.ai-message__actions {
  display: flex;
  gap: 4px;
  margin-top: 5px;
  opacity: 0;
  transition: opacity 120ms var(--ease-out);
}

.ai-message:hover .ai-message__actions {
  opacity: 1;
}

.ai-message__actions button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-faint);
}

.ai-message__actions button:hover {
  color: var(--text);
  background: var(--surface-hover);
}

.ai-tool {
  margin: 8px 0 4px;
  border-left: 2px solid var(--line-strong);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
}

.ai-tool summary {
  display: flex;
  gap: 7px;
  align-items: center;
  padding: 5px 8px;
  cursor: pointer;
  letter-spacing: 0.04em;
}

.ai-tool__name {
  flex: 0 0 auto;
  color: var(--text-soft);
}

.ai-tool__args {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-tool summary small {
  flex: 0 0 auto;
  margin-left: auto;
  color: var(--text-faint);
  font-size: 9px;
}

.ai-tool.is-error {
  border-left-color: var(--danger);
}

.ai-tool.is-error summary small {
  color: var(--danger);
}

.ai-tool pre {
  max-height: 180px;
  margin: 0;
  padding: 6px 8px 8px;
  overflow: auto;
  color: var(--text-faint);
  font-size: 10px;
  line-height: 1.55;
  white-space: pre-wrap;
}

.ai-tool__error {
  margin: 0;
  padding: 0 8px 7px;
  color: var(--danger);
  font-size: 10px;
}

.ai-chat__waiting {
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 8px 0 18px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.ai-approval {
  margin: 10px 0 18px;
  padding: 11px;
  border: 1px solid var(--accent);
  background: var(--accent-soft);
}

.ai-approval__head {
  display: flex;
  gap: 7px;
  align-items: center;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
}

.ai-approval p {
  margin: 8px 0;
  color: var(--text-soft);
  font-size: 11px;
}

.ai-approval pre {
  max-height: 180px;
  margin: 8px 0;
  padding: 8px;
  overflow: auto;
  border: 1px solid var(--line);
  background: var(--surface);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.55;
  white-space: pre-wrap;
}

.ai-approval__actions {
  display: flex;
  gap: 8px;
}

.ai-approval__actions button {
  height: 28px;
  padding: 0 11px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.ai-approval__actions button.is-primary {
  border-color: var(--accent);
  background: var(--surface);
  color: var(--text);
}

.ai-chat__float {
  position: absolute;
  right: 14px;
  bottom: 10px;
  z-index: 4;
  display: flex;
  gap: 3px;
  padding: 4px;
  border: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
  border-radius: var(--radius-control);
  /* Translucent so the toolbar never hides the message text underneath. */
  background: color-mix(in srgb, var(--surface-raised) 70%, transparent);
  box-shadow: 0 6px 16px color-mix(in srgb, #000 14%, transparent);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
}

.ai-chat__float button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 2px;
  background: transparent;
  color: var(--text-faint);
}

.ai-chat__float button:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text);
}

.ai-chat__float button:disabled {
  opacity: 0.35;
}

.ai-chat__input {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 12px;
  border-top: 1px solid var(--line);
  background: var(--surface-raised);
}

.ai-chat__input textarea {
  width: 100%;
  min-height: 34px;
  max-height: 180px;
  padding: 8px 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  outline: 0;
  background: var(--surface-sunken);
  color: var(--text);
  font-family: var(--font-body);
  font-size: 13px;
  line-height: 1.5;
  resize: none;
}

/* No focus ring on the composer: the caret already marks the active field. */
.ai-chat__input textarea:focus,
.ai-chat__input textarea:focus-visible {
  border-color: var(--line);
  outline: 0;
}

.ai-chat__input-bar {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
}

.ai-chat__input-bar.is-embedded {
  flex-wrap: wrap;
  row-gap: 6px;
}

.ai-chat__input-bar.is-embedded .ai-chat__selectors {
  flex: 1 1 100%;
  flex-wrap: wrap;
  row-gap: 4px;
}

.ai-chat__input-bar.is-embedded .ai-chat__tokens {
  margin-left: auto;
}

.ai-chat__selectors {
  display: flex;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.ai-chat__selector {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ai-chat__selector > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

.ai-chat__select {
  position: relative;
  display: flex;
  min-width: 0;
  max-width: 190px;
}

.ai-chat__select-trigger {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  max-width: 100%;
  padding: 1px 3px;
  border: 0;
  border-radius: var(--radius-control);
  outline: 0;
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  text-align: left;
  cursor: pointer;
}

.ai-chat__select-trigger:focus,
.ai-chat__select-trigger:focus-visible {
  outline: 0;
}

.ai-chat__select-trigger:hover:not(:disabled),
.ai-chat__select.is-open .ai-chat__select-trigger {
  background: var(--surface-hover);
  color: var(--text);
}

.ai-chat__select-trigger:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.ai-chat__web-toggle {
  font-size: 10px;
  letter-spacing: 0.06em;
}

.ai-chat__web-toggle.is-off {
  color: var(--text-faint);
}

.ai-chat__select-value {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-chat__select-chevron {
  flex: 0 0 auto;
  opacity: 0.6;
}

/* Reuse the session context menu material for the selector popovers. */
.ai-chat__context.ai-chat__select-menu {
  bottom: calc(100% + 8px);
  left: 0;
  width: max-content;
  min-width: 150px;
  max-width: 280px;
  max-height: 240px;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 6px;
}

.ai-chat__context.ai-chat__select-menu > button {
  height: 30px;
  padding: 0 10px;
  white-space: nowrap;
}

.ai-chat__context.ai-chat__select-menu > button.is-selected {
  background: var(--surface-hover);
  color: var(--text);
}

.ai-chat__tokens {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
}

.ai-chat__send {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--text);
}

.ai-chat__send:disabled {
  border-color: var(--line);
  background: transparent;
  color: var(--text-faint);
}

.ai-chat__send.is-stop {
  border-color: var(--danger);
  color: var(--danger);
}

.ai-chat__drawer-actions {
  display: flex;
  gap: 4px;
  align-items: center;
}

.ai-chat__star-filter.is-active {
  color: var(--accent);
}

.ai-chat__folder-row {
  display: flex;
  gap: 5px;
  align-items: center;
  width: 100%;
  height: 27px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
  text-align: left;
}

.ai-chat__folder-row:hover {
  background: var(--surface-hover);
  color: var(--text-soft);
}

.ai-chat__folder-row .lucide-chevron-right {
  transition: transform 120ms var(--ease-out);
}

.ai-chat__folder-row .lucide-chevron-right.is-open {
  transform: rotate(90deg);
}

.ai-chat__folder-row span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-chat__session-row {
  gap: 5px;
  min-height: 28px;
  padding-top: 3px;
  padding-bottom: 3px;
  cursor: pointer;
}

.ai-chat__session-row[aria-disabled='true'] {
  cursor: not-allowed;
  opacity: 0.5;
}

.ai-chat__session-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-chat__favorite-mark {
  flex: 0 0 auto;
  color: var(--accent);
}

.ai-chat__rename-input {
  width: 100%;
  height: 24px;
  padding: 0 5px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-control);
  outline: 0;
  background: var(--surface-sunken);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 12px;
}

.ai-chat__context {
  position: absolute;
  z-index: 8;
  width: 186px;
  padding: 4px;
  border: 1px solid var(--line-strong);
  background: var(--surface-raised);
  box-shadow: 0 12px 30px color-mix(in srgb, #000 28%, transparent);
}

.ai-chat__context > button {
  display: flex;
  gap: 7px;
  align-items: center;
  width: 100%;
  height: 28px;
  padding: 0 7px;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
  text-align: left;
}

.ai-chat__context > button:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text);
}

.ai-chat__context > button.is-danger {
  color: var(--danger);
}

.ai-chat__context > button:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.ai-chat__context p {
  margin: 6px 7px 8px;
  color: var(--text-soft);
  font-size: 11px;
  line-height: 1.5;
}

.ai-chat__context-confirm {
  display: flex;
  gap: 5px;
  padding: 0 4px 3px;
}

.ai-chat__context-confirm button {
  flex: 1;
  height: 26px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
}

.ai-chat__context-confirm button.is-danger {
  border-color: var(--danger);
  color: var(--danger);
}

.ai-chat__menu-title {
  padding: 6px 8px 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

/* Readability: one step up from the first pass, with softer body text. */
.ai-chat__session-trigger {
  font-size: 11px;
}

.ai-chat__drawer-head {
  font-size: 11px;
}

.ai-chat__folder-row {
  font-size: 10px;
}

.ai-chat__session-row span {
  font-size: 13px;
}

.ai-chat__session-row small {
  font-size: 10px;
}

.ai-chat__search input {
  font-size: 12px;
}

.ai-chat__menu button span {
  font-size: 11px;
}

.ai-chat__menu button small {
  font-size: 11px;
}

.ai-message__bubble {
  color: var(--text-soft);
  font-size: 14px;
}

.ai-md {
  color: var(--text-soft);
  font-size: 14px;
  line-height: 1.75;
}

.ai-md :deep(code),
.ai-md :deep(pre code) {
  font-size: 12px;
}

.ai-thinking {
  font-size: 11px;
}

.ai-tool {
  font-size: 11px;
}

.ai-tool pre {
  font-size: 11px;
}

.ai-chat__input textarea {
  color: var(--text-soft);
  font-size: 14px;
}

.ai-chat__selector > span {
  font-size: 9px;
}

.ai-chat__tokens {
  font-size: 10px;
}

.ai-chat__error {
  font-size: 12px;
}

.ai-approval__head {
  font-size: 11px;
}

.ai-approval p {
  font-size: 12px;
}

.ai-chat__context > button {
  font-size: 11px;
}

.ai-chat__context p {
  font-size: 12px;
}

.ai-chat__context-confirm button {
  font-size: 10px;
}

.is-spinning {
  animation: ai-chat-spin 900ms linear infinite;
}

@keyframes ai-chat-spin {
  to {
    transform: rotate(360deg);
  }
}

/* User-selected appearance (AI chat settings panel). The variables are set on
   `.ai-chat__messages` by `aiChatAppearanceStyle`; the fallbacks keep the panel
   correct when localStorage is unavailable. */
.ai-message__bubble {
  font-family: var(--ai-chat-user-font, var(--font-body));
  font-size: var(--ai-chat-user-size, 14px);
}

.ai-md {
  font-family: var(--ai-chat-assistant-font, var(--font-body));
  font-size: var(--ai-chat-assistant-size, 14px);
}

.ai-md :deep(h1),
.ai-md :deep(h2),
.ai-md :deep(h3),
.ai-md :deep(h4) {
  font-family: var(--ai-chat-assistant-font, var(--font-body));
}

.ai-md :deep(h1) {
  font-size: calc(var(--ai-chat-assistant-size, 14px) * 1.43);
}

.ai-md :deep(h2) {
  font-size: calc(var(--ai-chat-assistant-size, 14px) * 1.21);
}

.ai-md :deep(h3) {
  font-size: calc(var(--ai-chat-assistant-size, 14px) * 1.07);
}

.ai-md :deep(code),
.ai-md :deep(pre code) {
  font-size: calc(var(--ai-chat-assistant-size, 14px) * 0.86);
}

.ai-thinking,
.ai-tool,
.ai-tool pre,
.ai-tool__error {
  font-size: var(--ai-chat-meta-size, 11px);
}

/* Let the acrylic window show through the message area; bubbles and tool cards
   keep their own opaque surfaces. */
.ai-chat__body {
  background: transparent;
}
</style>
