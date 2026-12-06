import { computed, onBeforeUnmount, onMounted, ref, watch, type ComputedRef } from 'vue'
import {
  AI_MODEL_MAX_LENGTH,
  aiProviderDefinition,
  isAiProviderId,
  type AiChatRequest,
  type AiConfig,
  type AiProviderId
} from '@shared/ai'
import { aiBridge } from '@renderer/tools/ai'
import {
  buildTodoReportAiPrompt,
  parseTodoReportAiReview,
  type TodoReportAiSections
} from './report-ai'
import type { TodoDailyReport, TodoReportProject } from './report'

/**
 * REPORT AI review state. The configuration and the generated Markdown are
 * machine-local and per Workspace (localStorage); they are regenerable data,
 * never Workspace documents. Generation is always user-initiated.
 */

export interface TodoReportAiSettings {
  providerId: AiProviderId
  model: string
  excludeProjectIds: string[]
}

export interface TodoReportAiCache {
  markdown: string
  signature: string
  generatedAt: string
  providerId: AiProviderId
  model: string
  /** Project order used for the prompt; keeps cached project sections mapped. */
  projectIds: string[]
}

const SETTINGS_PREFIX = 'ditto:tasks:report-ai:'
const CACHE_PREFIX = 'ditto:tasks:report-ai-cache:'
const CACHE_KEEP_DAYS = 7
const DEFAULT_PROVIDER: AiProviderId = 'ollama'

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // The AI review is optional; a failed cache write must not break REPORT.
  }
}

function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // Ignore a failed cache prune.
  }
}

function clockLabel(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function useTodoReportAi(options: {
  report: ComputedRef<TodoDailyReport>
  workspaceId: ComputedRef<string>
}) {
  const { report, workspaceId } = options

  const providerConfig = ref<AiConfig | null>(null)
  const settings = ref<TodoReportAiSettings>({
    providerId: DEFAULT_PROVIDER,
    model: '',
    excludeProjectIds: []
  })
  const cache = ref<TodoReportAiCache | null>(null)
  const configOpen = ref(false)
  const generating = ref(false)
  const cancelled = ref(false)
  const error = ref('')
  const streamChars = ref(0)
  const activeRequestId = ref<string | null>(null)

  function defaultModelFor(providerId: AiProviderId): string {
    const configured = providerConfig.value?.providers?.[providerId]?.model
    return configured || aiProviderDefinition(providerId).defaultModel
  }

  const excludedSet = computed(() => new Set(settings.value.excludeProjectIds))
  const excludedCount = computed(() => settings.value.excludeProjectIds.length)
  const aiProjects = computed(() =>
    report.value.projects.filter((project) => !excludedSet.value.has(project.projectId))
  )
  const providerLabel = computed(() => aiProviderDefinition(settings.value.providerId).label)
  const effectiveModel = computed(
    () => settings.value.model.trim() || defaultModelFor(settings.value.providerId)
  )
  const modelLabel = computed(() => effectiveModel.value || 'PROVIDER DEFAULT')
  const currentSignature = computed(() =>
    [
      report.value.signature,
      settings.value.providerId,
      effectiveModel.value,
      [...settings.value.excludeProjectIds].sort().join(',')
    ].join('|')
  )
  const parseProjects = computed<TodoReportProject[]>(() => {
    const cachedIds = cache.value?.projectIds ?? []
    if (cachedIds.length === 0) return aiProjects.value
    const byId = new Map(report.value.projects.map((project) => [project.projectId, project]))
    return cachedIds
      .map((id) => byId.get(id))
      .filter((project): project is TodoReportProject => Boolean(project))
  })
  const parsed = computed<TodoReportAiSections | null>(() =>
    cache.value ? parseTodoReportAiReview(cache.value.markdown, parseProjects.value) : null
  )
  const stale = computed(() =>
    Boolean(cache.value && cache.value.signature !== currentSignature.value)
  )
  const canGenerate = computed(
    () => !generating.value && report.value.total > 0 && aiProjects.value.length > 0
  )
  const disabledReason = computed(() => {
    if (generating.value) return 'Generating'
    if (report.value.total === 0) return 'No completions today'
    if (aiProjects.value.length === 0) return 'All Projects are excluded'
    return ''
  })
  const cacheTime = computed(() =>
    cache.value?.generatedAt ? clockLabel(cache.value.generatedAt) : null
  )
  const statusText = computed(() => {
    if (generating.value) return `GENERATING · ${streamChars.value} CHARS`
    if (cancelled.value) return 'CANCELLED'
    if (error.value) return 'ERROR'
    if (cache.value) return `GENERATED ${cacheTime.value ?? '—'}`
    return 'NOT GENERATED'
  })

  function settingsKey(): string {
    return `${SETTINGS_PREFIX}${workspaceId.value}`
  }

  function cacheKey(date: string, workspace = workspaceId.value): string {
    return `${CACHE_PREFIX}${workspace}:${date}`
  }

  function readSettings(): TodoReportAiSettings | null {
    if (!workspaceId.value) return null
    const raw = readStorage(settingsKey())
    if (!raw) return null
    try {
      const parsedValue = JSON.parse(raw) as {
        providerId?: unknown
        model?: unknown
        excludeProjectIds?: unknown
      }
      if (!isAiProviderId(parsedValue.providerId)) return null
      const model =
        typeof parsedValue.model === 'string'
          ? parsedValue.model.slice(0, AI_MODEL_MAX_LENGTH)
          : ''
      const excludeProjectIds = Array.isArray(parsedValue.excludeProjectIds)
        ? [
            ...new Set(
              parsedValue.excludeProjectIds.filter((id): id is string => typeof id === 'string')
            )
          ].slice(0, 200)
        : []
      return { providerId: parsedValue.providerId, model, excludeProjectIds }
    } catch {
      return null
    }
  }

  function loadSettings(): void {
    if (!workspaceId.value) return
    const stored = readSettings()
    if (stored) {
      settings.value = stored
      return
    }
    const providerId = providerConfig.value?.activeProvider ?? DEFAULT_PROVIDER
    settings.value = {
      providerId,
      model: defaultModelFor(providerId),
      excludeProjectIds: []
    }
  }

  function persistSettings(): void {
    if (!workspaceId.value) return
    writeStorage(settingsKey(), JSON.stringify(settings.value))
  }

  function readCache(): TodoReportAiCache | null {
    if (!workspaceId.value) return null
    const raw = readStorage(cacheKey(report.value.date))
    if (!raw) return null
    try {
      const parsedValue = JSON.parse(raw) as Partial<TodoReportAiCache>
      if (
        typeof parsedValue.markdown !== 'string' ||
        typeof parsedValue.signature !== 'string' ||
        typeof parsedValue.generatedAt !== 'string'
      ) {
        return null
      }
      return {
        markdown: parsedValue.markdown,
        signature: parsedValue.signature,
        generatedAt: parsedValue.generatedAt,
        providerId: isAiProviderId(parsedValue.providerId)
          ? parsedValue.providerId
          : DEFAULT_PROVIDER,
        model: typeof parsedValue.model === 'string' ? parsedValue.model : '',
        projectIds: Array.isArray(parsedValue.projectIds)
          ? parsedValue.projectIds.filter((id): id is string => typeof id === 'string')
          : []
      }
    } catch {
      return null
    }
  }

  function loadCache(): void {
    if (!workspaceId.value) return
    cache.value = readCache()
    cancelled.value = false
    error.value = ''
    pruneCaches()
  }

  function saveCache(
    value: TodoReportAiCache,
    workspace = workspaceId.value,
    date = report.value.date
  ): void {
    if (!workspace) return
    writeStorage(cacheKey(date, workspace), JSON.stringify(value))
  }

  function pruneCaches(): void {
    const workspace = workspaceId.value
    if (!workspace) return
    const prefix = `${CACHE_PREFIX}${workspace}:`
    try {
      const keys: string[] = []
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index)
        if (key?.startsWith(prefix)) keys.push(key)
      }
      keys.sort()
      const excess = keys.length - CACHE_KEEP_DAYS
      for (let index = 0; index < excess; index += 1) removeStorage(keys[index])
    } catch {
      // localStorage may be unavailable; the cache is optional.
    }
  }

  async function loadProviderConfig(): Promise<void> {
    try {
      providerConfig.value = await aiBridge().getConfig()
    } catch {
      providerConfig.value = null
    }
  }

  function toggleConfig(): void {
    configOpen.value = !configOpen.value
  }

  function closeConfig(): void {
    configOpen.value = false
  }

  function onProviderChange(event: Event): void {
    const value = (event.target as HTMLSelectElement | null)?.value
    if (!value || !isAiProviderId(value)) return
    settings.value = {
      ...settings.value,
      providerId: value,
      model: defaultModelFor(value)
    }
    cancelled.value = false
    error.value = ''
    persistSettings()
  }

  function onModelChange(value: string): void {
    settings.value = {
      ...settings.value,
      model: value.slice(0, AI_MODEL_MAX_LENGTH)
    }
    cancelled.value = false
    error.value = ''
    persistSettings()
  }

  function toggleExclude(projectId: string): void {
    const next = new Set(settings.value.excludeProjectIds)
    if (next.has(projectId)) next.delete(projectId)
    else next.add(projectId)
    settings.value = { ...settings.value, excludeProjectIds: [...next] }
    cancelled.value = false
    error.value = ''
    persistSettings()
  }

  async function cancel(): Promise<void> {
    if (!generating.value) return
    cancelled.value = true
    const id = activeRequestId.value
    if (!id) return
    try {
      await aiBridge().abort(id)
    } catch {
      // The request may have settled between the click and the abort.
    }
  }

  async function generate(): Promise<void> {
    if (!canGenerate.value) return
    const reportValue = report.value
    const workspace = workspaceId.value
    const date = reportValue.date
    const signature = currentSignature.value
    const providerId = settings.value.providerId
    const model = effectiveModel.value
    const projects = aiProjects.value
    const prompt = buildTodoReportAiPrompt(reportValue, projects)
    const requestId = `todo-report-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const request: AiChatRequest = {
      requestId,
      providerId,
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user }
      ]
    }
    if (model) request.options = { model }

    generating.value = true
    cancelled.value = false
    error.value = ''
    streamChars.value = 0
    activeRequestId.value = requestId
    configOpen.value = false

    try {
      const response = await aiBridge().chat(request, (event) => {
        if (event.type === 'token') streamChars.value += event.content.length
      })
      if (!response.ok) {
        if (response.error.kind === 'aborted' || cancelled.value) {
          cancelled.value = true
          return
        }
        error.value = response.error.message || 'AI 请求失败。'
        return
      }
      if (cancelled.value) return
      const markdown = response.result.content.trim()
      if (!markdown) {
        error.value = '模型返回了空内容。'
        return
      }
      const value: TodoReportAiCache = {
        markdown,
        signature,
        generatedAt: new Date().toISOString(),
        providerId,
        model: response.result.model || model,
        projectIds: projects.map((project) => project.projectId)
      }
      saveCache(value, workspace, date)
      if (workspaceId.value === workspace && report.value.date === date) {
        cache.value = value
      }
    } catch (cause) {
      if (cancelled.value) return
      error.value = cause instanceof Error ? cause.message : 'AI 请求失败。'
    } finally {
      generating.value = false
      activeRequestId.value = null
    }
  }

  onMounted(() => {
    void (async () => {
      await loadProviderConfig()
      loadSettings()
      loadCache()
    })()
  })

  watch(workspaceId, () => {
    if (generating.value) void cancel()
    loadSettings()
    loadCache()
  })

  watch(
    () => report.value.date,
    () => {
      if (generating.value) void cancel()
      loadCache()
    }
  )

  onBeforeUnmount(() => {
    if (!generating.value || !activeRequestId.value) return
    try {
      void aiBridge().abort(activeRequestId.value)
    } catch {
      // The bridge is unavailable during a hard unmount; the request dies with it.
    }
  })

  return {
    settings,
    providerConfig,
    cache,
    configOpen,
    generating,
    cancelled,
    error,
    streamChars,
    excludedSet,
    excludedCount,
    aiProjects,
    providerLabel,
    modelLabel,
    parsed,
    stale,
    canGenerate,
    disabledReason,
    cacheTime,
    statusText,
    toggleConfig,
    closeConfig,
    onProviderChange,
    onModelChange,
    toggleExclude,
    generate,
    cancel
  }
}
