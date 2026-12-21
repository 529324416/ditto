<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  AI_MODEL_MAX_LENGTH,
  AI_PROVIDERS,
  aiProviderDefinition,
  isAiProviderId,
  type AiConfig,
  type AiModelInfo,
  type AiProviderId
} from '@shared/ai'
import { TODO_VERSION_DESCRIPTION_MAX } from '@renderer/features/todo/model'
import {
  buildTodoVersionChangelogPrompt,
  detectTodoVersionChangelogLanguage,
  normalizeTodoVersionChangelog,
  type TodoVersionChangelogLanguage,
  type TodoVersionChangelogTask
} from '@renderer/features/todo/version-changelog'
import { aiBridge } from '@renderer/tools/ai'
import UiButton from '@renderer/ui/UiButton.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import UiTextarea from '@renderer/ui/UiTextarea.vue'
import TodoModal from './TodoModal.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    versionTitle: string
    projectTitle: string
    existingDescription: string
    tagOrder: readonly string[]
    tasks: readonly TodoVersionChangelogTask[]
    variant?: 'business' | 'scifi'
  }>(),
  { variant: 'business', existingDescription: '' }
)

const emit = defineEmits<{
  close: []
  apply: [text: string]
}>()

const providerId = ref<AiProviderId>('ollama')
const providerConfig = ref<AiConfig | null>(null)
const model = ref('')
const models = ref<AiModelInfo[]>([])
const modelsLoading = ref(false)
const modelsError = ref('')
const configLoading = ref(false)
const generating = ref(false)
const cancelled = ref(false)
const error = ref('')
const streamChars = ref(0)
const result = ref('')
const truncated = ref(false)
const language = ref<TodoVersionChangelogLanguage>('zh')

let activeRequestId: string | null = null
let runSeq = 0
let modelsSeq = 0

const modelOptions = computed(() => {
  const ids = models.value.map((entry) => entry.id)
  if (model.value && !ids.includes(model.value)) ids.unshift(model.value)
  return ids
})

const canGenerate = computed(
  () =>
    !generating.value &&
    !configLoading.value &&
    Boolean(model.value.trim()) &&
    props.tasks.length > 0
)

const statusText = computed(() => {
  if (configLoading.value) return 'LOADING AI CONFIG…'
  if (generating.value) return `GENERATING · ${streamChars.value} CHARS`
  if (cancelled.value) return 'CANCELLED'
  if (error.value) return 'ERROR'
  if (result.value) {
    return `SAVED TO VERSION · ${result.value.length}/${TODO_VERSION_DESCRIPTION_MAX} CHARS`
  }
  if (modelsLoading.value) return 'LOADING MODELS…'
  return 'READY'
})

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback
}

function abortActive(): void {
  const id = activeRequestId
  activeRequestId = null
  if (!id) return
  try {
    void aiBridge().abort(id)
  } catch {
    // The request may already have settled.
  }
}

async function refreshModels(run: number): Promise<void> {
  const requestedProvider = providerId.value
  const seq = ++modelsSeq
  modelsLoading.value = true
  modelsError.value = ''
  try {
    const response = await aiBridge().listModels(requestedProvider)
    if (run !== runSeq || seq !== modelsSeq || providerId.value !== requestedProvider) return
    if (response.ok) {
      models.value = response.models
      if (!model.value.trim()) {
        const first = response.models[0]?.id
        if (first) model.value = first
      }
    } else {
      models.value = []
      modelsError.value = `${response.error.kind.toUpperCase()} — ${response.error.message}`
    }
  } catch (cause) {
    if (run !== runSeq || seq !== modelsSeq || providerId.value !== requestedProvider) return
    models.value = []
    modelsError.value = errorMessage(cause, 'Could not list models.')
  } finally {
    if (seq === modelsSeq) modelsLoading.value = false
  }
}

async function generate(run: number): Promise<void> {
  if (run !== runSeq || !props.open) return
  const modelId = model.value.trim()
  if (!modelId) {
    error.value = '没有可用的 AI Model，请选择 Provider 和 Model。'
    return
  }
  const prompt = buildTodoVersionChangelogPrompt({
    projectTitle: props.projectTitle,
    versionTitle: props.versionTitle,
    tagOrder: props.tagOrder,
    tasks: props.tasks,
    language: language.value
  })
  const requestId = `todo-version-changelog-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  activeRequestId = requestId
  generating.value = true
  cancelled.value = false
  error.value = ''
  streamChars.value = 0
  truncated.value = false

  try {
    const response = await aiBridge().chat(
      {
        requestId,
        providerId: providerId.value,
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user }
        ],
        options: { model: modelId }
      },
      (event) => {
        if (event.requestId !== requestId || event.type !== 'token') return
        streamChars.value += event.content.length
      }
    )
    if (run !== runSeq || !props.open || activeRequestId !== requestId) return
    if (!response.ok) {
      if (response.error.kind === 'aborted' || cancelled.value) {
        cancelled.value = true
        return
      }
      error.value = response.error.message || 'AI 请求失败。'
      return
    }
    const normalized = normalizeTodoVersionChangelog(response.result.content)
    if (!normalized) {
      error.value = '模型返回了空内容。'
      return
    }
    const text = normalized.slice(0, TODO_VERSION_DESCRIPTION_MAX)
    truncated.value = normalized.length > text.length
    result.value = text
    emit('apply', text)
  } catch (cause) {
    if (run !== runSeq || !props.open || activeRequestId !== requestId) return
    if (cancelled.value) return
    error.value = errorMessage(cause, 'AI 请求失败。')
  } finally {
    if (activeRequestId === requestId) {
      activeRequestId = null
      if (run === runSeq) generating.value = false
    }
  }
}

async function begin(): Promise<void> {
  const run = ++runSeq
  configLoading.value = true
  generating.value = false
  cancelled.value = false
  error.value = ''
  streamChars.value = 0
  const stored = props.existingDescription.trim()
  result.value = stored.slice(0, TODO_VERSION_DESCRIPTION_MAX)
  language.value = stored ? detectTodoVersionChangelogLanguage(stored) : 'zh'
  truncated.value = false
  models.value = []
  modelsError.value = ''
  if (props.tasks.length === 0 && !stored) {
    configLoading.value = false
    error.value = '当前版本没有可以汇总的任务。'
    return
  }

  let config: AiConfig | null = null
  try {
    config = await aiBridge().getConfig()
  } catch {
    config = null
  }
  if (run !== runSeq || !props.open) return
  providerConfig.value = config
  const initialProvider = config?.activeProvider ?? 'ollama'
  providerId.value = initialProvider
  model.value = config?.providers[initialProvider]?.model ?? ''
  if (!model.value.trim()) model.value = aiProviderDefinition(initialProvider).defaultModel
  configLoading.value = false
  await refreshModels(run)
  if (run !== runSeq || !props.open) return
  if (!model.value.trim()) model.value = models.value[0]?.id ?? ''
  if (!model.value.trim() && !stored) {
    error.value = '没有可用的 AI Model，请选择 Provider 和 Model。'
    return
  }
  if (!stored) void generate(run)
}

function onProviderChange(event: Event): void {
  const value = (event.target as HTMLSelectElement | null)?.value
  if (!value || !isAiProviderId(value)) return
  providerId.value = value
  model.value =
    providerConfig.value?.providers[value]?.model || aiProviderDefinition(value).defaultModel
  models.value = []
  modelsError.value = ''
  error.value = ''
  cancelled.value = false
  void refreshModels(runSeq)
}

function setModel(value: string): void {
  model.value = value.slice(0, AI_MODEL_MAX_LENGTH)
  error.value = ''
}

function onModelChange(event: Event): void {
  const value = (event.target as HTMLSelectElement | null)?.value ?? ''
  if (value) setModel(value)
}

function onLanguageChange(event: Event): void {
  const value = (event.target as HTMLSelectElement | null)?.value
  if (value !== 'zh' && value !== 'en') return
  language.value = value
  error.value = ''
}

function regenerate(): void {
  if (generating.value) return
  void generate(runSeq)
}

function cancel(): void {
  if (!generating.value) return
  cancelled.value = true
  const id = activeRequestId
  if (!id) return
  try {
    void aiBridge().abort(id)
  } catch {
    // The request may already have settled.
  }
}

function close(): void {
  emit('close')
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      void begin()
      return
    }
    runSeq += 1
    abortActive()
    generating.value = false
    configLoading.value = false
    modelsLoading.value = false
    cancelled.value = false
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  runSeq += 1
  abortActive()
})
</script>

<template>
  <TodoModal
    :open="open"
    kicker="TASKS / VERSION"
    title="GENERATE CHANGELOG"
    :modal-class="
      variant === 'scifi'
        ? 'version-changelog-modal is-scifi is-scroll-body'
        : 'version-changelog-modal is-business is-scroll-body'
    "
    close-title="Close changelog generator"
    @close="close"
  >
    <div class="version-changelog">
      <p class="version-changelog__intro">
        基于 <strong>{{ projectTitle }}</strong> 的版本
        <strong>{{ versionTitle }}</strong> 的全部 {{ tasks.length }}
        个任务生成更新日志，所有任务都按已完成处理。生成结果会自动写入当前版本描述；
        语言只是生成选项，切换语言后重新生成同样会覆盖上一条结果。
        <template v-if="result">
          当前版本已有更新日志，打开弹窗不会重新生成，点击 REGENERATE 才会覆盖它。
        </template>
      </p>

      <div class="version-changelog__config">
        <label class="todo-modal__field version-changelog__field">
          <span>AI PROVIDER</span>
          <UiSelect :value="providerId" :disabled="generating" @change="onProviderChange">
            <option v-for="provider in AI_PROVIDERS" :key="provider.id" :value="provider.id">
              {{ provider.label }}
            </option>
          </UiSelect>
        </label>
        <label class="todo-modal__field version-changelog__field">
          <span>MODEL</span>
          <UiSelect
            v-if="models.length > 0"
            :value="model"
            :disabled="generating || modelsLoading"
            @change="onModelChange"
          >
            <option v-for="id in modelOptions" :key="id" :value="id">{{ id }}</option>
          </UiSelect>
          <UiInput
            v-else
            :model-value="model"
            mono
            :disabled="generating"
            placeholder="model id"
            @update:model-value="setModel"
          />
          <em v-if="modelsLoading" class="version-changelog__hint">正在获取模型列表…</em>
          <em v-else-if="modelsError" class="version-changelog__hint is-error">
            {{ modelsError }}
          </em>
        </label>
        <label class="todo-modal__field version-changelog__field">
          <span>LANGUAGE</span>
          <UiSelect :value="language" :disabled="generating" @change="onLanguageChange">
            <option value="zh">中文</option>
            <option value="en">English</option>
          </UiSelect>
        </label>
      </div>

      <div class="version-changelog__status">
        <span>{{ statusText }}</span>
        <em v-if="truncated" class="is-warning">
          TRUNCATED TO {{ TODO_VERSION_DESCRIPTION_MAX }} CHARS
        </em>
      </div>

      <p v-if="error" class="version-changelog__error">{{ error }}</p>

      <div v-if="result" class="todo-modal__field version-changelog__field version-changelog__result-field">
        <span>LATEST CHANGELOG</span>
        <UiTextarea :model-value="result" readonly :rows="12" />
      </div>
      <p v-else-if="!error" class="version-changelog__empty">
        {{ generating ? '正在根据版本任务生成更新日志…' : '选择 Provider 和 Model 后生成更新日志。' }}
      </p>
    </div>

    <template #footer>
      <span class="version-changelog__foot">
        {{
          generating
            ? 'AI 正在合并同一分组内的相关任务。'
            : result
              ? '已有更新日志；点击 REGENERATE 才会重新生成并覆盖。'
              : '结果会直接写入当前版本描述。'
        }}
      </span>
      <div class="version-changelog__actions">
        <UiButton size="sm" @click="close">CLOSE</UiButton>
        <UiButton v-if="generating" size="sm" variant="danger" @click="cancel">
          CANCEL
        </UiButton>
        <UiButton
          v-else
          size="sm"
          variant="primary"
          accent
          :disabled="!canGenerate"
          @click="regenerate"
        >
          {{ result ? 'REGENERATE' : 'GENERATE' }}
        </UiButton>
      </div>
    </template>
  </TodoModal>
</template>

<style scoped>
.version-changelog-modal {
  width: min(720px, 100%);
}

.version-changelog {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 22px 4px;
}

.version-changelog__intro {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.65;
}

.version-changelog__intro strong {
  color: var(--text);
  font-weight: 600;
}

.version-changelog__config {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 0.75fr);
  gap: 12px;
}

.version-changelog__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.version-changelog__field > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.version-changelog__hint {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  font-style: normal;
  letter-spacing: 0.03em;
}

.version-changelog__hint.is-error {
  color: var(--danger);
}

.version-changelog__status {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.version-changelog__status .is-warning {
  color: var(--danger);
  font-style: normal;
}

.version-changelog__error {
  margin: 0;
  padding: 9px 11px;
  border: 1px solid var(--danger);
  background: color-mix(in srgb, var(--danger) 8%, transparent);
  color: var(--danger);
  font-size: 12px;
  line-height: 1.5;
}

.version-changelog__empty {
  margin: 0;
  color: var(--text-faint);
  font-size: 12px;
}

.version-changelog__result-field :deep(.ui-textarea) {
  min-height: 220px;
  max-height: 320px;
  font-size: 12px;
}

.version-changelog__foot {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.version-changelog__actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

@media (max-width: 620px) {
  .version-changelog__config {
    grid-template-columns: 1fr;
  }
}
</style>
