<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  Check,
  Cpu,
  FolderOpen,
  HardDrive,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Zap
} from '@lucide/vue'
import {
  AI_PROVIDERS,
  aiProviderDefinition,
  isAiBaseUrlValid,
  sanitizeAiConfig,
  type AiAttachmentStorageInfo,
  type AiChatResult,
  type AiConfig,
  type AiErrorInfo,
  type AiModelInfo,
  type AiProviderId,
  type AiProviderStatus,
  type AiStatusResponse,
  type AiStreamEvent
} from '@shared/ai'
import type { AiConfigure } from '@shared/ai-configure'
import type { AiToolScope } from '@shared/ai-tools'
import type { McpStatus } from '@shared/mcp'
import { aiBridge } from '@renderer/tools/ai'
import { useWorkspaceStore } from '@renderer/stores/workspace'

interface Status {
  ok: boolean
  message: string
}

const draft = reactive<AiConfig>(sanitizeAiConfig(null))
const router = useRouter()
const models = reactive<Record<AiProviderId, AiModelInfo[]>>({
  ollama: [],
  deepseek: [],
  minimax: [],
  qwen: []
})

const hydrated = ref(false)
const loadError = ref('')
const saveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
const saveError = ref('')
const showKey = ref(false)

const loadingModels = ref(false)
const modelError = ref('')
const testStatus = ref<Status | null>(null)
const testing = ref(false)
const aiStatuses = ref<AiProviderStatus[]>([])

const attachmentInfo = ref<AiAttachmentStorageInfo | null>(null)
const attachmentBusy = ref(false)
const attachmentError = ref('')
const attachmentNotice = ref('')

const configures = ref<AiConfigure[]>([])
const selectedConfigureId = ref('')
const configureDraft = ref<AiConfigure | null>(null)
const configureThinkingMode = ref<'default' | 'off' | 'on'>('default')
const configureAllow = ref('')
const configureDeny = ref('')
const configureBusy = ref(false)
const configureNotice = ref('')
const configureError = ref('')
const configureDeleteArmed = ref(false)

const mcpStatus = ref<McpStatus | null>(null)
const mcpBusy = ref(false)
const mcpError = ref('')
const mcpNotice = ref('')
const mcpShowToken = ref(false)
const mcpStateLabel = computed(() => {
  if (!mcpStatus.value) return '—'
  if (!mcpStatus.value.serverRunning) return 'SERVER OFF'
  return mcpStatus.value.enabled ? 'RUNNING' : 'DISABLED'
})

const prompt = ref('用一句中文确认 Ditto 的 AI 工具层已经连接成功。')
const running = ref(false)
const streamed = ref('')
const thinking = ref('')
const chatResult = ref<AiChatResult | null>(null)
const chatError = ref('')
const elapsedMs = ref(0)
const requestId = ref('')

const provider = computed(() => aiProviderDefinition(draft.activeProvider))
const providerConfig = computed(() => draft.providers[draft.activeProvider])
const currentModels = computed(() => models[draft.activeProvider])
const baseUrlInvalid = computed(
  () => providerConfig.value.baseUrl.trim() !== '' && !isAiBaseUrlValid(providerConfig.value.baseUrl)
)
const keyMissing = computed(
  () => provider.value.requiresApiKey && providerConfig.value.apiKey.trim() === ''
)

const selectedConfigure = computed(
  () => configures.value.find((item) => item.id === selectedConfigureId.value) ?? null
)
const configureModelList = computed(() =>
  configureDraft.value?.providerId ? models[configureDraft.value.providerId] ?? [] : []
)
const configureModelInfo = computed(
  () => configureModelList.value.find((model) => model.id === configureDraft.value?.model) ?? null
)
const configureThinkingSupported = computed(
  () => configureModelInfo.value?.capabilities?.includes('thinking') === true
)
const configureThinkingLevels = computed(() => configureModelInfo.value?.thinkingLevels ?? [])
const providerHealth = computed(
  () => aiStatuses.value.find((status) => status.providerId === draft.activeProvider) ?? null
)
const healthLabel = computed(() => {
  if (!providerHealth.value) return 'UNCHECKED'
  const checkedAt = providerHealth.value.checkedAt
    ? new Date(providerHealth.value.checkedAt).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit'
      })
    : ''
  return `${providerHealth.value.ok ? 'AVAILABLE' : 'UNAVAILABLE'}${checkedAt ? ` · ${checkedAt}` : ''}`
})
const saveLabel = computed(() => {
  if (saveState.value === 'saving') return 'SAVING…'
  if (saveState.value === 'saved') return 'SAVED'
  if (saveState.value === 'error') return 'SAVE FAILED'
  return 'LOCAL CONFIG'
})

let saveTimer: ReturnType<typeof setTimeout> | null = null
let savedTimer: ReturnType<typeof setTimeout> | null = null

function applyConfig(next: AiConfig): void {
  draft.schemaVersion = next.schemaVersion
  draft.activeProvider = next.activeProvider
  draft.providers = next.providers
}

function scheduleSave(): void {
  if (!hydrated.value) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void saveNow()
  }, 500)
}

async function saveNow(): Promise<void> {
  if (!hydrated.value) return
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  saveState.value = 'saving'
  try {
    const saved = await aiBridge().updateConfig(JSON.parse(JSON.stringify(draft)) as AiConfig)
    draft.schemaVersion = saved.schemaVersion
    saveState.value = 'saved'
    saveError.value = ''
    if (savedTimer) clearTimeout(savedTimer)
    savedTimer = setTimeout(() => {
      if (saveState.value === 'saved') saveState.value = 'idle'
    }, 1600)
  } catch (error) {
    saveState.value = 'error'
    saveError.value = error instanceof Error ? error.message : 'Could not save AI config'
  }
}

async function refreshMcp(): Promise<void> {
  try {
    mcpStatus.value = await window.ditto!.mcp.status()
    mcpError.value = ''
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : 'Could not read the MCP status'
  }
}

async function toggleMcp(): Promise<void> {
  if (mcpBusy.value || !mcpStatus.value) return
  mcpBusy.value = true
  mcpError.value = ''
  mcpNotice.value = ''
  try {
    mcpStatus.value = await window.ditto!.mcp.setEnabled(!mcpStatus.value.enabled)
    mcpNotice.value = mcpStatus.value.running
      ? 'MCP server is running.'
      : 'MCP server is stopped.'
  } catch (error) {
    mcpError.value =
      error instanceof Error ? error.message : 'Could not change the MCP server'
  } finally {
    mcpBusy.value = false
  }
}

async function rotateMcpToken(): Promise<void> {
  if (mcpBusy.value || !mcpStatus.value) return
  mcpBusy.value = true
  mcpError.value = ''
  mcpNotice.value = ''
  try {
    mcpStatus.value = await window.ditto!.mcp.rotateToken()
    mcpNotice.value = 'Token rotated. Reconnect clients with the new token.'
  } catch (error) {
    mcpError.value = error instanceof Error ? error.message : 'Could not rotate the token'
  } finally {
    mcpBusy.value = false
  }
}

function mcpClientConfig(): string {
  const status = mcpStatus.value
  if (!status) return ''
  return JSON.stringify(
    {
      mcpServers: {
        ditto: {
          type: 'http',
          url: status.endpoint,
          headers: { Authorization: `Bearer ${status.token}` }
        }
      }
    },
    null,
    2
  )
}

async function copyMcpConfig(): Promise<void> {
  const text = mcpClientConfig()
  if (!text) return
  const ok = await window.ditto!.clipboard.writeText(text)
  mcpNotice.value = ok ? 'Client config copied.' : 'Could not copy the client config.'
}

async function copyMcpToken(): Promise<void> {
  const token = mcpStatus.value?.token
  if (!token) return
  const ok = await window.ditto!.clipboard.writeText(token)
  mcpNotice.value = ok ? 'Token copied.' : 'Could not copy the token.'
}

async function copyMcpEndpoint(): Promise<void> {
  const endpoint = mcpStatus.value?.endpoint
  if (!endpoint) return
  const ok = await window.ditto!.clipboard.writeText(endpoint)
  mcpNotice.value = ok ? 'Endpoint copied.' : 'Could not copy the endpoint.'
}

function openLocalServer(): void {
  void router.push('/tools/local-server')
}

function describeError(error: AiErrorInfo): string {
  return `${error.kind.toUpperCase()} — ${error.message}`
}

async function fetchModels(): Promise<void> {
  if (loadingModels.value) return
  loadingModels.value = true
  modelError.value = ''
  try {
    await saveNow()
    const response = await aiBridge().listModels(draft.activeProvider)
    if (!response.ok) {
      modelError.value = describeError(response.error)
      return
    }
    models[draft.activeProvider] = response.models
    autoPickModel(response.models)
  } catch (error) {
    modelError.value = error instanceof Error ? error.message : 'Could not list models'
  } finally {
    loadingModels.value = false
    void refreshAiStatus()
  }
}

async function refreshAiStatus(): Promise<void> {
  try {
    const response: AiStatusResponse = await aiBridge().getStatus()
    aiStatuses.value = response.statuses
  } catch {
    aiStatuses.value = []
  }
}

async function testConnection(): Promise<void> {
  if (testing.value) return
  testing.value = true
  testStatus.value = null
  modelError.value = ''
  try {
    await saveNow()
    const response = await aiBridge().test(draft.activeProvider)
    if (response.ok) {
      models[draft.activeProvider] = response.models
      autoPickModel(response.models)
      testStatus.value = {
        ok: true,
        message: `Connected · ${response.models.length} models · ${response.latencyMs} ms`
      }
    } else {
      testStatus.value = { ok: false, message: describeError(response.error) }
    }
  } catch (error) {
    testStatus.value = {
      ok: false,
      message: error instanceof Error ? error.message : 'Connection test failed'
    }
  } finally {
    testing.value = false
    void refreshAiStatus()
  }
}

function autoPickModel(list: readonly AiModelInfo[]): void {
  if (providerConfig.value.model.trim()) return
  const usable = list.find(isChatModel)
  if (usable) providerConfig.value.model = usable.id
}

function isChatModel(model: AiModelInfo): boolean {
  return !model.capabilities || model.capabilities.includes('completion')
}

function selectModel(model: AiModelInfo): void {
  if (!isChatModel(model)) return
  providerConfig.value.model = model.id
}

function modelMeta(model: AiModelInfo): string {
  if (model.capabilities?.includes('embedding')) return 'EMBEDDING'
  if (model.capabilities && !model.capabilities.includes('completion')) return 'NON-CHAT'
  if (model.parameterSize) return model.parameterSize
  if (model.family) return model.family.toUpperCase()
  if (model.size) return `${Math.round(model.size / 1024 / 1024 / 1024)} GB`
  return 'MODEL'
}

function onStream(event: AiStreamEvent): void {
  if (event.type === 'thinking') thinking.value += event.content
  else if (event.type === 'token') streamed.value += event.content
}

async function runTest(): Promise<void> {
  if (running.value || !prompt.value.trim()) return
  const startedAt = performance.now()
  running.value = true
  streamed.value = ''
  thinking.value = ''
  chatResult.value = null
  chatError.value = ''
  testStatus.value = null
  await saveNow()

  const id = crypto.randomUUID()
  requestId.value = id
  try {
    const response = await aiBridge().chat(
      {
        requestId: id,
        providerId: draft.activeProvider,
        messages: [{ role: 'user', content: prompt.value.trim() }],
        options: providerConfig.value.model.trim()
          ? { model: providerConfig.value.model.trim() }
          : undefined
      },
      onStream
    )
    if (response.ok) {
      chatResult.value = response.result
      streamed.value = response.result.content
      thinking.value = response.result.thinking
    } else if (response.error.kind !== 'aborted') {
      chatError.value = describeError(response.error)
    }
  } catch (error) {
    chatError.value = error instanceof Error ? error.message : 'AI request failed'
  } finally {
    elapsedMs.value = Math.round(performance.now() - startedAt)
    running.value = false
    requestId.value = ''
    void refreshAiStatus()
  }
}

async function abortRun(): Promise<void> {
  if (!requestId.value) return
  await aiBridge().abort(requestId.value)
}

function formatAttachmentBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

async function refreshAttachments(): Promise<void> {
  try {
    attachmentInfo.value = await aiBridge().getAttachmentsInfo()
    attachmentError.value = ''
  } catch (error) {
    attachmentError.value =
      error instanceof Error ? error.message : 'Could not read attachment storage'
  }
}

async function chooseAttachmentRoot(): Promise<void> {
  if (attachmentBusy.value) return
  attachmentBusy.value = true
  attachmentError.value = ''
  attachmentNotice.value = ''
  try {
    const result = await aiBridge().chooseAttachmentsRoot()
    if (result.canceled) return
    if (result.error) {
      attachmentError.value = result.error
      return
    }
    if (result.info) attachmentInfo.value = result.info
    attachmentNotice.value = result.warning ?? 'Attachment folder updated.'
  } catch (error) {
    attachmentError.value =
      error instanceof Error ? error.message : 'Could not change the attachment folder'
  } finally {
    attachmentBusy.value = false
  }
}

async function resetAttachmentRoot(): Promise<void> {
  if (attachmentBusy.value || !attachmentInfo.value?.overridden) return
  attachmentBusy.value = true
  attachmentError.value = ''
  attachmentNotice.value = ''
  try {
    const result = await aiBridge().resetAttachmentsRoot()
    if (result.canceled) return
    if (result.error) {
      attachmentError.value = result.error
      return
    }
    if (result.info) attachmentInfo.value = result.info
    attachmentNotice.value = result.warning ?? 'Attachments moved back to the workspace default.'
  } catch (error) {
    attachmentError.value =
      error instanceof Error ? error.message : 'Could not reset the attachment folder'
  } finally {
    attachmentBusy.value = false
  }
}

async function revealAttachmentRoot(): Promise<void> {
  try {
    const opened = await aiBridge().revealAttachmentsRoot()
    if (!opened) attachmentError.value = 'Could not open the attachment folder.'
  } catch (error) {
    attachmentError.value =
      error instanceof Error ? error.message : 'Could not open the attachment folder'
  }
}

async function loadConfigures(preferredId?: string): Promise<void> {
  try {
    configures.value = await window.ditto!.aiConfigures.list()
    const target =
      configures.value.find((item) => item.id === (preferredId ?? selectedConfigureId.value)) ??
      configures.value.find((item) => item.isDefault) ??
      configures.value[0] ??
      null
    if (target) selectConfigure(target.id)
    else {
      selectedConfigureId.value = ''
      configureDraft.value = null
    }
  } catch (error) {
    configureError.value =
      error instanceof Error ? error.message : 'Could not load AI configures'
  }
}

function selectConfigure(id: string): void {
  const configure = configures.value.find((item) => item.id === id) ?? null
  selectedConfigureId.value = configure?.id ?? ''
  configureDeleteArmed.value = false
  configureNotice.value = ''
  configureError.value = ''
  if (!configure) {
    configureDraft.value = null
    return
  }
  configureDraft.value = {
    ...configure,
    toolScope: configure.toolScope
      ? {
          ...(configure.toolScope.providers
            ? { providers: [...configure.toolScope.providers] }
            : {}),
          ...(configure.toolScope.tools ? { tools: [...configure.toolScope.tools] } : {}),
          ...(configure.toolScope.deny ? { deny: [...configure.toolScope.deny] } : {})
        }
      : null
  }
  configureThinkingMode.value =
    configure.thinking === true ? 'on' : configure.thinking === false ? 'off' : 'default'
  configureAllow.value = (configure.toolScope?.tools ?? []).join(', ')
  configureDeny.value = (configure.toolScope?.deny ?? []).join(', ')
  void ensureConfigureModels(configure.providerId)
}

async function ensureConfigureModels(providerId: AiProviderId | null): Promise<void> {
  if (!providerId || models[providerId]?.length) return
  try {
    const response = await aiBridge().listModels(providerId)
    if (response.ok) models[providerId] = response.models
  } catch {
    // Thinking stays hidden until the catalogue is known.
  }
}

async function onConfigureProviderChange(event: Event): Promise<void> {
  if (!configureDraft.value) return
  const value = (event.target as HTMLSelectElement).value
  configureDraft.value.providerId = AI_PROVIDERS.some((item) => item.id === value)
    ? (value as AiProviderId)
    : null
  const providerId = configureDraft.value.providerId
  await ensureConfigureModels(providerId)
  const list = providerId ? models[providerId] ?? [] : []
  if (!list.some((model) => model.id === configureDraft.value?.model)) {
    const first =
      list.find((model) => model.capabilities?.includes('completion')) ?? list[0] ?? null
    configureDraft.value.model = first?.id ?? null
  }
  syncConfigureThinking()
}

function syncConfigureThinking(): void {
  if (!configureThinkingSupported.value) configureThinkingMode.value = 'default'
}

function buildConfigureScope(): AiToolScope | null {
  const tools = configureAllow.value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  const deny = configureDeny.value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  if (!tools.length && !deny.length) return null
  const scope: AiToolScope = {}
  if (tools.length) scope.tools = tools
  if (deny.length) scope.deny = deny
  return scope
}

async function saveConfigure(): Promise<void> {
  const current = configureDraft.value
  if (!current || configureBusy.value) return
  configureBusy.value = true
  configureError.value = ''
  configureNotice.value = ''
  try {
    const supported = configureThinkingSupported.value
    const thinking = supported
      ? configureThinkingMode.value === 'on'
        ? true
        : configureThinkingMode.value === 'off'
          ? false
          : null
      : null
    const saved = await window.ditto!.aiConfigures.save({
      ...current,
      name: current.name.trim() || 'Configure',
      model: current.model?.trim() || null,
      thinking,
      thinkingLevel: thinking === true ? current.thinkingLevel ?? null : null,
      toolScope: buildConfigureScope()
    })
    await loadConfigures(saved.id)
    configureNotice.value = 'Configure saved.'
  } catch (error) {
    configureError.value =
      error instanceof Error ? error.message : 'Could not save the configure'
  } finally {
    configureBusy.value = false
  }
}

async function createConfigure(): Promise<void> {
  if (configureBusy.value) return
  configureBusy.value = true
  configureError.value = ''
  configureNotice.value = ''
  try {
    const saved = await window.ditto!.aiConfigures.save({
      name: 'New configure',
      providerId: draft.activeProvider,
      model: draft.providers[draft.activeProvider].model || null,
      systemPrompt: '',
      thinking: null,
      thinkingLevel: null,
      toolScope: null,
      permission: 'approval'
    })
    await loadConfigures(saved.id)
    configureNotice.value = 'Configure created.'
  } catch (error) {
    configureError.value =
      error instanceof Error ? error.message : 'Could not create the configure'
  } finally {
    configureBusy.value = false
  }
}

async function makeConfigureDefault(): Promise<void> {
  if (!selectedConfigureId.value || configureBusy.value) return
  configureBusy.value = true
  configureError.value = ''
  try {
    const saved = await window.ditto!.aiConfigures.setDefault(selectedConfigureId.value)
    await loadConfigures(saved.id)
    configureNotice.value = 'Default configure updated.'
  } catch (error) {
    configureError.value =
      error instanceof Error ? error.message : 'Could not set the default configure'
  } finally {
    configureBusy.value = false
  }
}

async function deleteConfigure(): Promise<void> {
  const current = selectedConfigure.value
  if (!current || configures.value.length <= 1 || configureBusy.value) return
  if (!configureDeleteArmed.value) {
    configureDeleteArmed.value = true
    configureNotice.value = `Click DELETE again to remove "${current.name}".`
    return
  }
  configureDeleteArmed.value = false
  configureBusy.value = true
  configureError.value = ''
  configureNotice.value = ''
  try {
    await window.ditto!.aiConfigures.remove(current.id)
    await loadConfigures()
    configureNotice.value = 'Configure deleted.'
  } catch (error) {
    configureError.value =
      error instanceof Error ? error.message : 'Could not delete the configure'
  } finally {
    configureBusy.value = false
  }
}

const workspaceStore = useWorkspaceStore()

watch(draft, scheduleSave, { deep: true })

watch(
  () => workspaceStore.current.value?.id,
  () => {
    attachmentNotice.value = ''
    void refreshAttachments()
  }
)

watch(
  () => draft.activeProvider,
  () => {
    // Provider-scoped connection feedback must not leak into the next provider.
    testStatus.value = null
    modelError.value = ''
    if (requestId.value) void aiBridge().abort(requestId.value)
  }
)

onMounted(async () => {
  try {
    applyConfig(await aiBridge().getConfig())
    hydrated.value = true
    void refreshAiStatus()
    void refreshAttachments()
    void loadConfigures()
    void refreshMcp()
    const active = aiProviderDefinition(draft.activeProvider)
    const activeConfig = draft.providers[draft.activeProvider]
    const missingKey = active.requiresApiKey && !activeConfig.apiKey.trim()
    if (!models[draft.activeProvider].length && isAiBaseUrlValid(activeConfig.baseUrl) && !missingKey) {
      // Warm the model list for the active provider; failures stay quiet until
      // the user asks for a connection test.
      void fetchModels()
    }
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : 'Could not load AI config'
  }
})

onBeforeUnmount(() => {
  if (saveTimer) clearTimeout(saveTimer)
  if (savedTimer) clearTimeout(savedTimer)
  if (requestId.value) void aiBridge().abort(requestId.value)
  if (hydrated.value) void saveNow()
})
</script>

<template>
  <section class="ai-page">
    <div class="ai-page__inner">
      <header class="ai-page__head">
        <div class="ai-page__kicker">
          <span class="ai-page__index">02</span>
          <span>TOOL LAYER</span>
          <span class="ai-page__sep">/</span>
          <span class="ai-page__muted">AI</span>
        </div>
        <div class="ai-page__row">
          <div class="ai-page__copy">
            <h1>AI 工具层<span>AI PROVIDERS</span></h1>
            <p>
              Wireclaw owns every provider protocol: message array in, one completion out, tokens
              streamed back through typed IPC. Keys and network calls stay in the main process;
              features such as Hot or TODO reminders talk to this layer without knowing its
              providers.
            </p>
          </div>
          <div class="ai-page__stats">
            <div class="ai-page__stat">
              <span>PROVIDERS</span>
              <strong>{{ String(AI_PROVIDERS.length).padStart(2, '0') }}</strong>
            </div>
            <div class="ai-page__stat">
              <span>ACTIVE</span>
              <strong class="is-small">{{ provider.label }}</strong>
            </div>
            <div class="ai-page__stat">
              <span>MODELS</span>
              <strong>{{ currentModels.length }}</strong>
            </div>
          </div>
        </div>
      </header>

      <p v-if="loadError" class="ai-banner ai-banner--error">{{ loadError }}</p>

      <div class="ai-layout">
        <aside class="ai-providers">
          <header class="ai-panel__head">
            <span>PROVIDERS</span>
            <span class="ai-panel__head-meta">{{ String(AI_PROVIDERS.length).padStart(2, '0') }}</span>
          </header>
          <button
            v-for="item in AI_PROVIDERS"
            :key="item.id"
            type="button"
            class="provider-card"
            :class="{ 'is-active': draft.activeProvider === item.id }"
            @click="draft.activeProvider = item.id"
          >
            <span class="provider-card__top">
              <span class="provider-card__label">{{ item.label }}</span>
              <span v-if="draft.activeProvider === item.id" class="provider-card__dot"></span>
            </span>
            <span class="provider-card__caption">{{ item.caption }}</span>
            <span class="provider-card__model">
              {{ draft.providers[item.id].model || 'NO MODEL SELECTED' }}
            </span>
          </button>

          <div class="ai-providers__note">
            <Cpu :size="13" :stroke-width="1.5" />
            <span>
              The key is stored as plain text in <code>userData/ai/config.json</code> and never
              enters a Workspace export.
            </span>
          </div>
        </aside>

        <div class="ai-main">
          <section class="ai-panel">
            <header class="ai-panel__head">
              <span>{{ provider.label }}</span>
              <span class="ai-panel__head-meta">{{ provider.caption }} / {{ provider.engine }}</span>
            </header>

            <div class="ai-form">
              <label class="ai-field">
                <span class="ai-field__label">BASE URL</span>
                <input
                  v-model="providerConfig.baseUrl"
                  type="text"
                  spellcheck="false"
                  autocomplete="off"
                  placeholder="http://127.0.0.1:11434"
                  :class="{ 'is-invalid': baseUrlInvalid }"
                />
                <span v-if="baseUrlInvalid" class="ai-field__hint is-error">
                  Must be an absolute http(s) URL.
                </span>
                <span v-else class="ai-field__hint">{{ provider.hint }}</span>
              </label>

              <label class="ai-field">
                <span class="ai-field__label">{{ provider.apiKeyLabel }}</span>
                <span class="ai-field__with-button">
                  <input
                    v-model="providerConfig.apiKey"
                    :type="showKey ? 'text' : 'password'"
                    spellcheck="false"
                    autocomplete="off"
                    :placeholder="provider.requiresApiKey ? 'sk-…' : 'not required'"
                    :disabled="provider.id === 'ollama'"
                  />
                  <button type="button" class="ai-mini" @click="showKey = !showKey">
                    {{ showKey ? 'HIDE' : 'SHOW' }}
                  </button>
                </span>
                <span v-if="keyMissing" class="ai-field__hint is-error">
                  This provider requires an API key before it can be tested.
                </span>
              </label>

              <label class="ai-field">
                <span class="ai-field__label">MODEL</span>
                <span class="ai-field__with-button">
                  <input
                    v-model="providerConfig.model"
                    type="text"
                    spellcheck="false"
                    autocomplete="off"
                    placeholder="model id"
                  />
                  <button
                    type="button"
                    class="ai-mini ai-mini--wide"
                    :disabled="loadingModels"
                    @click="fetchModels"
                  >
                    <Loader2 v-if="loadingModels" :size="12" class="is-spinning" />
                    <RefreshCw v-else :size="12" />
                    FETCH
                  </button>
                </span>
              </label>
            </div>

            <div class="ai-actions">
              <button
                type="button"
                class="ai-button ai-button--primary"
                :disabled="testing"
                @click="testConnection"
              >
                <Loader2 v-if="testing" :size="13" class="is-spinning" />
                <Zap v-else :size="13" />
                {{ testing ? 'TESTING' : 'TEST CONNECTION' }}
              </button>
              <span class="ai-save" :class="`is-${saveState}`">{{ saveLabel }}</span>
              <span v-if="saveError" class="ai-save is-error">{{ saveError }}</span>
            </div>

            <p
              class="ai-status ai-status--health"
              :class="providerHealth ? (providerHealth.ok ? 'is-ok' : 'is-error') : ''"
            >
              AI STATUS — {{ healthLabel }}
              <span v-if="providerHealth?.error"> · {{ providerHealth.error.message }}</span>
            </p>

            <p v-if="testStatus" class="ai-status" :class="testStatus.ok ? 'is-ok' : 'is-error'">
              {{ testStatus.message }}
            </p>
            <p v-if="modelError" class="ai-status is-error">{{ modelError }}</p>

            <div v-if="currentModels.length" class="ai-models">
              <div class="ai-models__head">
                <span>AVAILABLE MODELS</span>
                <span>{{ currentModels.length }}</span>
              </div>
              <div class="ai-models__list">
                <button
                  v-for="model in currentModels"
                  :key="model.id"
                  type="button"
                  class="model-row"
                  :class="{
                    'is-selected': providerConfig.model === model.id,
                    'is-disabled': !isChatModel(model)
                  }"
                  @click="selectModel(model)"
                >
                  <span class="model-row__name">{{ model.id }}</span>
                  <span class="model-row__meta">{{ modelMeta(model) }}</span>
                  <Check
                    v-if="providerConfig.model === model.id"
                    :size="12"
                    class="model-row__check"
                  />
                </button>
              </div>
            </div>
          </section>

          <section class="ai-panel ai-configures">
            <header class="ai-panel__head">
              <span>CONFIGURES</span>
              <span class="ai-panel__head-meta">
                {{ String(configures.length).padStart(2, '0') }} · DITTOAICONFIGURE
              </span>
            </header>

            <div class="ai-configures__body">
              <div class="ai-configures__list">
                <button
                  v-for="configure in configures"
                  :key="configure.id"
                  type="button"
                  class="configure-row"
                  :class="{ 'is-active': configure.id === selectedConfigureId }"
                  @click="selectConfigure(configure.id)"
                >
                  <span class="configure-row__name">{{ configure.name }}</span>
                  <span class="configure-row__meta">
                    {{ configure.providerId ? aiProviderDefinition(configure.providerId).label : 'ACTIVE' }}
                    / {{ configure.model || 'auto' }}
                  </span>
                  <span v-if="configure.isDefault" class="configure-row__badge">DEFAULT</span>
                </button>

                <div class="ai-configures__actions">
                  <button
                    type="button"
                    class="ai-mini"
                    :disabled="configureBusy"
                    @click="createConfigure"
                  >
                    NEW
                  </button>
                  <button
                    type="button"
                    class="ai-mini"
                    :disabled="configureBusy || !selectedConfigure || selectedConfigure.isDefault"
                    @click="makeConfigureDefault"
                  >
                    DEFAULT
                  </button>
                  <button
                    type="button"
                    class="ai-mini is-danger"
                    :disabled="configureBusy || configures.length <= 1"
                    @click="deleteConfigure"
                  >
                    {{ configureDeleteArmed ? 'CONFIRM' : 'DELETE' }}
                  </button>
                </div>
              </div>

              <div v-if="configureDraft" class="ai-configures__editor">
                <div class="ai-configures__grid">
                  <label class="ai-field">
                    <span class="ai-field__label">NAME</span>
                    <input v-model="configureDraft.name" type="text" spellcheck="false" maxlength="60" />
                  </label>
                  <label class="ai-field">
                    <span class="ai-field__label">PERMISSION</span>
                    <select v-model="configureDraft.permission">
                      <option value="readonly">READONLY</option>
                      <option value="approval">APPROVAL</option>
                      <option value="full">FULL</option>
                    </select>
                  </label>
                </div>

                <label class="ai-field">
                  <span class="ai-field__label">SYSTEM PROMPT</span>
                  <textarea
                    v-model="configureDraft.systemPrompt"
                    rows="4"
                    spellcheck="false"
                    placeholder="Empty uses the Ditto default prompt."
                  ></textarea>
                </label>

                <div class="ai-configures__grid">
                  <label class="ai-field">
                    <span class="ai-field__label">PROVIDER</span>
                    <select :value="configureDraft.providerId ?? ''" @change="onConfigureProviderChange">
                      <option value="">ACTIVE PROVIDER</option>
                      <option v-for="item in AI_PROVIDERS" :key="item.id" :value="item.id">
                        {{ item.label }}
                      </option>
                    </select>
                  </label>
                  <label class="ai-field">
                    <span class="ai-field__label">MODEL</span>
                    <input
                      v-model="configureDraft.model"
                      type="text"
                      spellcheck="false"
                      placeholder="model id"
                      @change="syncConfigureThinking"
                      @blur="syncConfigureThinking"
                    />
                  </label>
                </div>

                <div v-if="configureThinkingSupported" class="ai-configures__grid">
                  <label class="ai-field">
                    <span class="ai-field__label">THINKING</span>
                    <select v-model="configureThinkingMode">
                      <option value="default">DEFAULT</option>
                      <option value="off">OFF</option>
                      <option value="on">ON</option>
                    </select>
                  </label>
                  <label v-if="configureThinkingMode === 'on'" class="ai-field">
                    <span class="ai-field__label">THINKING LEVEL</span>
                    <select v-if="configureThinkingLevels.length" v-model="configureDraft.thinkingLevel">
                      <option :value="null">DEFAULT</option>
                      <option v-for="level in configureThinkingLevels" :key="`level-${level}`" :value="level">
                        {{ String(level).toUpperCase() }}
                      </option>
                    </select>
                    <input
                      v-else
                      v-model="configureDraft.thinkingLevel"
                      type="text"
                      spellcheck="false"
                      placeholder="provider default"
                    />
                  </label>
                </div>
                <p v-else class="ai-field__hint">
                  This model does not declare thinking support; the provider default is used.
                </p>

                <div class="ai-configures__grid">
                  <label class="ai-field">
                    <span class="ai-field__label">ALLOW TOOLS</span>
                    <input
                      v-model="configureAllow"
                      type="text"
                      spellcheck="false"
                      placeholder="empty = all; e.g. notes_*, files_*"
                    />
                  </label>
                  <label class="ai-field">
                    <span class="ai-field__label">DENY TOOLS</span>
                    <input
                      v-model="configureDeny"
                      type="text"
                      spellcheck="false"
                      placeholder="comma-separated prefixes"
                    />
                  </label>
                </div>

                <div class="ai-actions">
                  <button
                    type="button"
                    class="ai-button ai-button--primary"
                    :disabled="configureBusy"
                    @click="saveConfigure"
                  >
                    <Loader2 v-if="configureBusy" :size="13" class="is-spinning" />
                    <Check v-else :size="13" />
                    SAVE CONFIGURE
                  </button>
                  <span v-if="configureNotice" class="ai-save is-saved">{{ configureNotice }}</span>
                  <span v-if="configureError" class="ai-save is-error">{{ configureError }}</span>
                </div>
              </div>
            </div>
          </section>

          <section class="ai-panel ai-run">
            <header class="ai-panel__head">
              <span>TEST RUN</span>
              <span class="ai-panel__head-meta">ONE SHOT / STREAM</span>
            </header>
            <div class="ai-run__body">
              <label class="ai-field">
                <span class="ai-field__label">PROMPT</span>
                <textarea v-model="prompt" rows="3" spellcheck="false"></textarea>
              </label>

              <div class="ai-actions">
                <button
                  type="button"
                  class="ai-button ai-button--primary"
                  :disabled="running || !prompt.trim()"
                  @click="runTest"
                >
                  <Loader2 v-if="running" :size="13" class="is-spinning" />
                  <Play v-else :size="13" />
                  {{ running ? 'STREAMING' : 'RUN' }}
                </button>
                <button
                  v-if="running"
                  type="button"
                  class="ai-button"
                  @click="abortRun"
                >
                  <Square :size="12" />
                  ABORT
                </button>
                <span class="ai-run__meta">
                  {{ running ? 'LIVE' : chatResult ? `${elapsedMs} ms` : 'IDLE' }}
                </span>
              </div>

              <div v-if="thinking" class="ai-run__block">
                <span class="ai-run__label">THINKING</span>
                <pre class="ai-run__thinking">{{ thinking }}</pre>
              </div>

              <div class="ai-run__block">
                <span class="ai-run__label">RESPONSE</span>
                <pre v-if="streamed" class="ai-run__output">{{ streamed }}</pre>
                <p v-else class="ai-run__placeholder">
                  {{ running ? 'Waiting for the first token…' : 'Run a prompt to verify the provider.' }}
                </p>
              </div>

              <p v-if="chatError" class="ai-status is-error">{{ chatError }}</p>

              <div v-if="chatResult" class="ai-run__usage">
                <span>MODEL {{ chatResult.model ?? providerConfig.model }}</span>
                <span>
                  PROMPT {{ chatResult.usage?.promptTokens ?? '—' }} · COMPLETION
                  {{ chatResult.usage?.completionTokens ?? '—' }}
                </span>
                <span>FINISH {{ (chatResult.finishReason ?? 'stop').toUpperCase() }}</span>
              </div>
            </div>
          </section>

          <section class="ai-panel ai-mcp">
            <header class="ai-panel__head">
              <span>MCP SERVER</span>
              <span class="ai-panel__head-meta">
                {{ mcpStateLabel }}
                · READ ONLY
              </span>
            </header>
            <div class="ai-mcp__body">
              <div class="ai-configures__grid">
                <label class="ai-field">
                  <span class="ai-field__label">ENDPOINT</span>
                  <span class="ai-field__with-button">
                    <input :value="mcpStatus?.endpoint ?? '—'" type="text" readonly />
                    <button
                      type="button"
                      class="ai-mini"
                      :disabled="!mcpStatus"
                      @click="copyMcpEndpoint"
                    >
                      COPY
                    </button>
                  </span>
                </label>
                <label class="ai-field">
                  <span class="ai-field__label">BEARER TOKEN</span>
                  <span class="ai-field__with-button">
                    <input
                      :value="mcpShowToken ? (mcpStatus?.token ?? '') : '••••••••••••••••'"
                      type="text"
                      readonly
                    />
                    <button
                      type="button"
                      class="ai-mini"
                      @click="mcpShowToken = !mcpShowToken"
                    >
                      {{ mcpShowToken ? 'HIDE' : 'SHOW' }}
                    </button>
                    <button
                      type="button"
                      class="ai-mini"
                      :disabled="!mcpStatus"
                      @click="copyMcpToken"
                    >
                      COPY
                    </button>
                  </span>
                </label>
              </div>

              <div class="ai-actions ai-mcp__actions">
                <button
                  type="button"
                  class="ai-button ai-button--primary"
                  :disabled="mcpBusy || !mcpStatus"
                  @click="toggleMcp"
                >
                  <Loader2 v-if="mcpBusy" :size="13" class="is-spinning" />
                  <Play v-else :size="13" />
                  {{ mcpStatus?.enabled ? 'DISABLE ROUTE' : 'ENABLE ROUTE' }}
                </button>
                <button
                  type="button"
                  class="ai-button"
                  :disabled="mcpBusy"
                  @click="openLocalServer"
                >
                  LOCAL SERVER
                </button>
                <button
                  type="button"
                  class="ai-button"
                  :disabled="mcpBusy || !mcpStatus"
                  @click="copyMcpConfig"
                >
                  COPY CLIENT CONFIG
                </button>
                <button
                  type="button"
                  class="ai-button"
                  :disabled="mcpBusy || !mcpStatus"
                  @click="rotateMcpToken"
                >
                  ROTATE TOKEN
                </button>
                <span class="ai-save">{{ mcpStatus?.tools.length ?? 0 }} READ TOOLS</span>
              </div>

              <p v-if="mcpNotice" class="ai-status is-ok">{{ mcpNotice }}</p>
              <p v-if="mcpError || mcpStatus?.lastError" class="ai-status is-error">
                {{ mcpError || mcpStatus?.lastError }}
              </p>

              <div v-if="mcpStatus?.tools.length" class="ai-mcp__tools">
                <span v-for="tool in mcpStatus.tools" :key="tool" class="ai-mcp__tool">
                  {{ tool }}
                </span>
              </div>

              <p class="ai-field__hint">
                Binds 127.0.0.1 only. Client config uses Streamable HTTP with a bearer
                token. Only read-only tools are exposed in this build; writes stay in the
                local AI Session until the in-app confirmation flow lands.
              </p>
              <p class="ai-field__hint">
                The token is stored in <code>userData/local-server.json</code> and shared by
                every route. The Local Server page owns the listener; this card only enables
                the MCP route.
              </p>
            </div>
          </section>

          <section class="ai-panel ai-storage">
            <header class="ai-panel__head">
              <span>ATTACHMENT STORAGE</span>
              <span class="ai-panel__head-meta">WIRECLAW FILES</span>
            </header>
            <div class="ai-storage__body">
              <div class="ai-storage__row">
                <div class="ai-storage__identity">
                  <span class="ai-field__label">LOCATION</span>
                  <strong>{{ attachmentInfo?.label ?? '—' }}</strong>
                  <span class="ai-storage__mode">
                    {{ attachmentInfo?.overridden ? 'CUSTOM FOLDER' : 'WORKSPACE DEFAULT' }}
                  </span>
                </div>
                <div class="ai-storage__stats">
                  <div class="ai-storage__stat">
                    <span>SESSIONS</span>
                    <strong>{{ attachmentInfo?.sessionCount ?? '—' }}</strong>
                  </div>
                  <div class="ai-storage__stat">
                    <span>FILES</span>
                    <strong>{{ attachmentInfo?.fileCount ?? '—' }}</strong>
                  </div>
                  <div class="ai-storage__stat">
                    <span>SIZE</span>
                    <strong>
                      {{ attachmentInfo ? formatAttachmentBytes(attachmentInfo.totalBytes) : '—' }}
                    </strong>
                  </div>
                </div>
              </div>

              <p class="ai-field__hint">
                Default layout is
                <code>.wireclaw/&lt;sessionId&gt;/&lt;sha256&gt;</code>; changing the folder copies
                and verifies existing attachments before removing the old one.
              </p>
              <p
                v-if="attachmentInfo && !attachmentInfo.inWorkspace"
                class="ai-field__hint is-error"
              >
                This folder is outside the workspace: .ditto export and workspace cloud sync will
                not include attachments.
              </p>

              <p v-if="attachmentNotice" class="ai-status is-ok">{{ attachmentNotice }}</p>
              <p v-if="attachmentError" class="ai-status is-error">{{ attachmentError }}</p>

              <div class="ai-actions">
                <button
                  type="button"
                  class="ai-button"
                  :disabled="attachmentBusy"
                  @click="chooseAttachmentRoot"
                >
                  <Loader2 v-if="attachmentBusy" :size="13" class="is-spinning" />
                  <HardDrive v-else :size="13" />
                  CHANGE FOLDER
                </button>
                <button type="button" class="ai-button" @click="revealAttachmentRoot">
                  <FolderOpen :size="13" />
                  OPEN
                </button>
                <button
                  v-if="attachmentInfo?.overridden"
                  type="button"
                  class="ai-button"
                  :disabled="attachmentBusy"
                  @click="resetAttachmentRoot"
                >
                  <RotateCcw :size="13" />
                  RESET
                </button>
                <span v-if="attachmentBusy" class="ai-save">MIGRATING…</span>
              </div>
            </div>
          </section>
        </div>
      </div>

      <footer class="ai-page__foot">
        <span>TOOL LAYER / AI · PROVIDER CONFIG IN USERDATA</span>
        <span>OPEN VIA CTRL K → AI CONSOLE</span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.ai-page {
  width: 100%;
  height: 100%;
  padding: 24px var(--page-pad) 48px;
  overflow-y: auto;
}

.ai-page__inner {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: min(1180px, 100%);
  margin: 0 auto;
}

.ai-page__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.ai-page__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.ai-page__sep {
  color: var(--line-strong);
}

.ai-page__muted {
  color: var(--text-faint);
}

.ai-page__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.ai-page__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.ai-page h1 {
  display: flex;
  gap: 12px;
  align-items: baseline;
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 36px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.ai-page h1 span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.14em;
}

.ai-page p {
  max-width: 72ch;
  margin: 0;
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.65;
}

.ai-page code {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
}

.ai-page__stats {
  display: flex;
  flex: 0 0 auto;
  gap: 24px;
  align-items: flex-end;
}

.ai-page__stat {
  display: flex;
  flex-direction: column;
  gap: 3px;
  align-items: flex-end;
}

.ai-page__stat span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.ai-page__stat strong {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 500;
  line-height: 1;
}

.ai-page__stat strong.is-small {
  font-size: 18px;
}

.ai-banner {
  margin: 0;
  padding: 10px 14px;
  border: 1px solid var(--line);
  background: var(--surface-sunken);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.02em;
}

.ai-banner--error {
  border-color: var(--danger);
  color: var(--danger);
}

.ai-layout {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.ai-providers,
.ai-panel {
  border: 1px solid var(--line);
  background: var(--surface);
}

.ai-panel__head {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  height: 38px;
  padding: 0 14px;
  border-bottom: 1px solid var(--line);
  background: var(--surface-sunken);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.12em;
}

.ai-panel__head-meta {
  color: var(--text-faint);
  font-size: 10px;
}

.ai-configures__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px;
}

.ai-configures__list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.configure-row {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 8px 10px;
  border: 1px solid transparent;
  background: var(--surface-raised);
  color: var(--text-soft);
  font-family: var(--font-mono);
  text-align: left;
  cursor: pointer;
}

.configure-row:hover {
  background: var(--surface-hover);
}

.configure-row.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.configure-row__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--text);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.configure-row__meta {
  color: var(--text-faint);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.configure-row__badge {
  padding: 1px 5px;
  border: 1px solid var(--line-strong);
  color: var(--text-faint);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.ai-configures__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 4px;
}

.ai-configures__editor {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line-soft);
}

.ai-configures__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.ai-mini.is-danger {
  border-color: color-mix(in srgb, var(--danger) 45%, var(--line));
  color: var(--danger);
}

.provider-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  padding: 13px 14px;
  border: 0;
  border-bottom: 1px solid var(--line-soft);
  background: transparent;
  color: var(--text-soft);
  text-align: left;
  cursor: pointer;
  transition:
    background-color 120ms var(--ease-out),
    color 120ms var(--ease-out);
}

.provider-card:hover {
  background: var(--surface-hover);
}

.provider-card.is-active {
  background: var(--accent-soft);
  box-shadow: inset 2px 0 0 var(--accent);
}

.provider-card__top {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
}

.provider-card__label {
  color: var(--text);
  font-size: 15px;
  letter-spacing: 0.01em;
}

.provider-card__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
}

.provider-card__caption {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.provider-card__model {
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.provider-card.is-active .provider-card__model {
  color: var(--text-soft);
}

.ai-providers__note {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  padding: 14px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.6;
}

.ai-providers__note code {
  font-size: 10px;
}

.ai-main {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.ai-storage__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
}

.ai-storage__body .ai-actions {
  padding: 0;
}

.ai-storage__row {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: flex-start;
  justify-content: space-between;
}

.ai-storage__identity {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.ai-storage__identity strong {
  overflow: hidden;
  color: var(--text);
  font-size: 15px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-storage__mode {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.ai-storage__stats {
  display: flex;
  gap: 18px;
}

.ai-storage__stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ai-storage__stat span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.ai-storage__stat strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 500;
}

.ai-storage code {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
}

.ai-form {
  display: grid;
  gap: 14px;
  padding: 16px;
}

.ai-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.ai-field__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.ai-field input,
.ai-field textarea,
.ai-field select {
  width: 100%;
  box-sizing: border-box;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  outline: 0;
  background: var(--surface-sunken);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 13px;
  letter-spacing: 0.01em;
}

.ai-field select {
  height: 37px;
}

.ai-field input:focus,
.ai-field textarea:focus,
.ai-field select:focus {
  border-color: var(--accent);
}

.ai-field textarea {
  min-height: 88px;
  line-height: 1.6;
  resize: vertical;
}

.ai-field input:focus,
.ai-field textarea:focus {
  border-color: var(--accent);
}

.ai-field input.is-invalid {
  border-color: var(--danger);
}

.ai-field input:disabled {
  color: var(--text-faint);
  opacity: 0.7;
}

.ai-field__hint {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.6;
}

.ai-field__hint.is-error {
  color: var(--danger);
}

.ai-field__with-button {
  display: flex;
  gap: 6px;
  align-items: stretch;
}

.ai-field__with-button input {
  flex: 1;
  min-width: 0;
}

.ai-mini {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  justify-content: center;
  padding: 0 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-raised);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
  white-space: nowrap;
  cursor: pointer;
}

.ai-mini--wide {
  min-width: 92px;
}

.ai-mini:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--text);
}

.ai-mini:disabled {
  cursor: default;
  opacity: 0.55;
}

.ai-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 0 16px 16px;
}

.ai-button {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-control);
  background: var(--surface-raised);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.1em;
  cursor: pointer;
}

.ai-button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--text);
}

.ai-button--primary {
  border-color: var(--accent);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.ai-button--primary:hover:not(:disabled) {
  color: var(--on-accent);
  filter: brightness(1.05);
}

.ai-button:disabled {
  cursor: default;
  opacity: 0.55;
}

.ai-save {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.ai-save.is-saved {
  color: var(--success);
}

.ai-save.is-error {
  color: var(--danger);
}

.ai-status {
  margin: 0;
  padding: 10px 16px;
  border-top: 1px solid var(--line-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.6;
  color: var(--text-muted);
}

.ai-status.is-ok {
  color: var(--success);
}

.ai-status.is-error {
  color: var(--danger);
}

.ai-models {
  border-top: 1px solid var(--line);
}

.ai-models__head {
  display: flex;
  justify-content: space-between;
  padding: 10px 16px 7px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.ai-models__list {
  max-height: 190px;
  padding: 0 6px 6px;
  overflow-y: auto;
}

.model-row {
  display: flex;
  gap: 12px;
  align-items: center;
  width: 100%;
  min-height: 38px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-soft);
  text-align: left;
  cursor: pointer;
}

.model-row:hover {
  background: var(--surface-hover);
}

.model-row.is-selected {
  border-color: var(--line-strong);
  background: var(--accent-soft);
  color: var(--text);
}

.model-row.is-disabled {
  cursor: default;
  opacity: 0.45;
}

.model-row__name {
  flex: 1;
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.model-row__meta {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.06em;
}

.model-row__check {
  color: var(--accent);
}

.ai-run__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 16px;
}

.ai-run__body .ai-field {
  padding: 0 16px;
}

.ai-run__body .ai-actions {
  padding: 0 16px;
}

.ai-run__meta {
  margin-left: auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.ai-run__block {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 16px 16px;
}

.ai-run__label {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.ai-run__output,
.ai-run__thinking {
  max-height: 300px;
  margin: 0;
  padding: 13px 14px;
  overflow-y: auto;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-sunken);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.ai-run__thinking {
  max-height: 180px;
  color: var(--text-muted);
  font-size: 12px;
}

.ai-run__placeholder {
  margin: 0;
  padding: 18px 14px;
  border: 1px dashed var(--line);
  border-radius: var(--radius-control);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.03em;
}

.ai-run__usage {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  padding: 0 16px 16px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.08em;
}

.ai-page__foot {
  display: flex;
  justify-content: space-between;
  padding-top: 12px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.is-spinning {
  animation: ai-spin 900ms linear infinite;
}

@keyframes ai-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .is-spinning {
    animation: none;
  }
}

.ai-mcp__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
}

.ai-mcp__actions {
  padding: 0;
}

.ai-mcp__tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ai-mcp__tool {
  padding: 3px 7px;
  border: 1px solid var(--line-soft);
  background: var(--surface-raised);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

@media (max-width: 1040px) {
  .ai-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .ai-page__row {
    flex-direction: column;
    align-items: flex-start;
  }

  .ai-page__stats {
    align-items: flex-start;
  }
}
</style>
