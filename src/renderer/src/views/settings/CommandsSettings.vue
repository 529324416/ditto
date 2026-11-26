<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Keyboard, RotateCcw, Search, X } from '@lucide/vue'
import type { CommandScope } from '@shared/commands'
import {
  allCommands,
  commandBindingLabel,
  commandGlobalFailures,
  commandGlobalSkipped,
  commandSearchText,
  formatAccelerator,
  getCommandPlatform,
  normalizeRecordedAccelerator,
  resetCommandBinding,
  resolveCommandBinding,
  setCommandBinding,
  setCommandCapturing,
  setCommandScope
} from '@renderer/tools/commands'
import type { CommandDefinition, CommandSource } from '@renderer/tools/commands'
import UiSearchField from '@renderer/ui/UiSearchField.vue'

const SOURCE_ORDER: readonly CommandSource[] = [
  'shell',
  'navigation',
  'appearance',
  'notes',
  'tasks',
  'files',
  'tools',
  'workers',
  'scripts'
]

const SOURCE_LABELS: Record<CommandSource, { label: string; zh: string }> = {
  shell: { label: 'SHELL', zh: '外壳与应用级' },
  navigation: { label: 'NAVIGATION', zh: '路由跳转' },
  appearance: { label: 'APPEARANCE', zh: '主题与明暗' },
  notes: { label: 'NOTES', zh: '笔记模块' },
  tasks: { label: 'TASKS', zh: '任务模块' },
  files: { label: 'FILES', zh: '资产库' },
  tools: { label: 'TOOLS', zh: '工具层' },
  workers: { label: 'WORKERS', zh: '后台服务' },
  scripts: { label: 'SCRIPTS', zh: '脚本命令' }
}

const recordingId = ref<string | null>(null)
const recordError = ref<string | null>(null)
const query = ref('')

const normalizedQuery = computed(() => query.value.trim().toLowerCase())

/** Search reuses the command model's own text fields (title / id / keywords / meta). */
const filteredCommands = computed(() =>
  normalizedQuery.value
    ? allCommands.value.filter((definition) =>
        commandSearchText(definition).includes(normalizedQuery.value)
      )
    : allCommands.value
)

const groups = computed(() => {
  const buckets = new Map<CommandSource, CommandDefinition[]>()
  for (const definition of filteredCommands.value) {
    const list = buckets.get(definition.source) ?? []
    list.push(definition)
    buckets.set(definition.source, list)
  }
  return [...buckets.entries()]
    .sort((left, right) => SOURCE_ORDER.indexOf(left[0]) - SOURCE_ORDER.indexOf(right[0]))
    .map(([source, items]) => ({
      source,
      label: SOURCE_LABELS[source].label,
      zh: SOURCE_LABELS[source].zh,
      items
    }))
})

function scopeOf(definition: CommandDefinition): CommandScope {
  return resolveCommandBinding(definition).scope
}

function bindingLabel(definition: CommandDefinition): string {
  return commandBindingLabel(definition)
}

function failureLabel(failure: { id: string; accelerator: string }): string {
  const definition = allCommands.value.find((item) => item.id === failure.id)
  const accelerator = formatAccelerator(failure.accelerator, getCommandPlatform())
  return definition ? `${definition.title} (${accelerator})` : `${failure.id} (${accelerator})`
}

function startRecording(definition: CommandDefinition): void {
  recordingId.value = definition.id
  recordError.value = null
  setCommandCapturing(true)
}

function stopRecording(): void {
  recordingId.value = null
  recordError.value = null
  setCommandCapturing(false)
}

async function applyAccelerator(accelerator: string | null): Promise<void> {
  const id = recordingId.value
  if (!id) return
  const conflict = await setCommandBinding(id, accelerator)
  if (conflict) {
    recordError.value = `已被「${conflict.title}」占用，换一个组合键或先清除对方的绑定。`
    return
  }
  stopRecording()
}

function onRecordKeydown(event: KeyboardEvent): void {
  if (!recordingId.value) return
  event.preventDefault()
  event.stopPropagation()

  if (['Control', 'Shift', 'Alt', 'Meta', 'CapsLock', 'OS'].includes(event.key)) return

  if (event.key === 'Escape') {
    stopRecording()
    return
  }
  if ((event.key === 'Backspace' || event.key === 'Delete') && !event.ctrlKey && !event.metaKey) {
    void applyAccelerator(null)
    return
  }
  const accelerator = normalizeRecordedAccelerator({
    key: event.key,
    code: event.code,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    altKey: event.altKey,
    shiftKey: event.shiftKey,
    isComposing: event.isComposing
  })
  if (!accelerator) {
    recordError.value = '需要组合键（Ctrl / Alt / Shift + 键）或 F1–F24。'
    return
  }
  void applyAccelerator(accelerator)
}

async function clearBinding(definition: CommandDefinition): Promise<void> {
  await setCommandBinding(definition.id, null)
}

async function resetBinding(definition: CommandDefinition): Promise<void> {
  await resetCommandBinding(definition.id)
}

async function toggleScope(definition: CommandDefinition): Promise<void> {
  const next: CommandScope = scopeOf(definition) === 'system' ? 'app' : 'system'
  await setCommandScope(definition.id, next)
}

onMounted(() => {
  window.addEventListener('keydown', onRecordKeydown, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onRecordKeydown, true)
  setCommandCapturing(false)
})
</script>

<template>
  <section class="settings-panel">
    <header class="settings-panel__head">
      <div>
        <span class="settings-panel__kicker">
          <Keyboard :size="12" :stroke-width="1.6" />
          SYSTEM / COMMANDS
        </span>
        <h2>命令与快捷键<span>COMMANDS</span></h2>
        <p>
          内置命令由各模块声明，不能删除；可以设置、清除或恢复默认键位。
          标记 GLOBAL 的命令在 Ditto 未聚焦时也会响应，其余只在窗口内生效。
        </p>
      </div>
      <span class="settings-panel__meta">
        {{ normalizedQuery ? `${filteredCommands.length} / ${allCommands.length}` : allCommands.length }}
        COMMANDS
      </span>
    </header>

    <div class="settings-panel__body">
      <p class="settings-note">
        点击键位开始录制：Esc 取消，Backspace 清除。文本编辑区保留常规编辑键，除非命令明确启用。
        {{ getCommandPlatform() === 'darwin' ? 'Command' : 'Ctrl' }} 表示当前平台的主修饰键。
      </p>

      <UiSearchField class="settings-command-search">
        <Search :size="14" :stroke-width="1.7" />
        <input
          v-model="query"
          type="search"
          placeholder="Filter commands · title / id / keyword"
          spellcheck="false"
        />
        <button v-if="query" type="button" title="Clear filter" @click="query = ''">
          <X :size="13" :stroke-width="1.8" />
        </button>
      </UiSearchField>

      <p v-if="commandGlobalSkipped" class="settings-note">
        当前会话不注册系统级快捷键（QA / 开发模式），键位仍会保存。
      </p>

      <p v-if="commandGlobalFailures.length" class="settings-error">
        以下全局快捷键被系统或其它应用占用，未注册：
        <span v-for="failure in commandGlobalFailures" :key="failure.accelerator" class="settings-command__failure">
          {{ failureLabel(failure) }}
        </span>
      </p>

      <p v-if="recordError" class="settings-error">{{ recordError }}</p>

      <p v-if="filteredCommands.length === 0" class="settings-note">
        没有匹配「{{ query.trim() }}」的命令。
      </p>

      <section v-for="group in groups" :key="group.source" class="settings-section">
        <div class="settings-section__head">
          <div>
            <h3>{{ group.label }}</h3>
            <small>{{ group.zh }}</small>
          </div>
          <span class="settings-panel__meta">{{ group.items.length }}</span>
        </div>

        <div class="settings-command-list">
          <div
            v-for="definition in group.items"
            :key="definition.id"
            class="settings-command"
            :class="{ 'is-recording': recordingId === definition.id }"
          >
            <div class="settings-command__copy">
              <strong>
                {{ definition.title }}
                <span v-if="definition.titleZh" class="settings-command__zh">· {{ definition.titleZh }}</span>
              </strong>
              <small v-if="definition.description">{{ definition.description }}</small>
              <span class="settings-command__id">{{ definition.id }}</span>
            </div>

            <div class="settings-command__tags">
              <span v-if="definition.surface" class="settings-badge">SURFACE</span>
              <button
                v-if="definition.scopes.length > 1"
                type="button"
                class="settings-badge is-accent settings-badge--button"
                :title="scopeOf(definition) === 'system' ? '切换为仅窗口内' : '切换为全局'"
                @click="toggleScope(definition)"
              >
                {{ scopeOf(definition).toUpperCase() }}
              </button>
              <span v-else class="settings-badge">{{ scopeOf(definition).toUpperCase() }}</span>
            </div>

            <div class="settings-command__actions">
              <button
                type="button"
                class="settings-command__key"
                :class="{ 'is-recording': recordingId === definition.id }"
                @click="startRecording(definition)"
              >
                {{ recordingId === definition.id ? 'PRESS KEYS…' : bindingLabel(definition) || 'UNBOUND' }}
              </button>
              <button
                type="button"
                class="settings-command__icon"
                title="恢复默认键位"
                aria-label="Reset binding"
                @click="resetBinding(definition)"
              >
                <RotateCcw :size="13" :stroke-width="1.6" />
              </button>
              <button
                type="button"
                class="settings-command__icon"
                title="清除快捷键"
                aria-label="Clear binding"
                :disabled="!bindingLabel(definition)"
                @click="clearBinding(definition)"
              >
                <X :size="13" :stroke-width="1.6" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <p class="settings-note">
        脚本命令在 Scripts 页面勾选 DEPLOY TO COMMANDS 后出现在 SCRIPTS 分组；未批准的脚本不会进入列表。
      </p>
    </div>
  </section>
</template>

<style scoped>
.settings-command-search {
  max-width: 420px;
}
</style>
