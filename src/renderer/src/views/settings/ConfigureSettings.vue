<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  AlertTriangle,
  Bot,
  Download,
  FileText,
  FolderOpen,
  List,
  Package,
  Palette,
  Settings2,
  Upload
} from '@lucide/vue'
import type { ConfigScope } from '@shared/config'
import { notify } from '@renderer/stores/notices'
import {
  ConfigImportError,
  exportConfigScope,
  importConfigScope,
  takeConfigImportNotice
} from '@renderer/stores/config'

interface ConfigureScopeCard {
  id: ConfigScope
  label: string
  zh: string
  description: string
  meta: string
  icon: unknown
}

const SCOPES: readonly ConfigureScopeCard[] = [
  {
    id: 'all',
    label: 'All configuration',
    zh: '整体配置',
    description:
      '把 App、WorkerHub 与 Notes / Tasks / Files 的全部本机配置打包成一份文件。',
    meta: 'APP + WORKERS + MODULES',
    icon: Package
  },
  {
    id: 'app',
    label: 'App',
    zh: '应用配置',
    description: '主题、明暗模式、App 壁纸，以及 Techwear 的自定义背景。',
    meta: 'THEME / WALLPAPER / BACKDROP',
    icon: Palette
  },
  {
    id: 'workers',
    label: 'WorkerHub',
    zh: '后台服务配置',
    description:
      'Todo AI Helper 的开关、频率、额度与 AI 绑定，各 Provider 的 Base URL、模型与 API Key，以及 DittoAIConfigure 预设。',
    meta: 'WORKERS / PROVIDERS / CONFIGURES / KEYS',
    icon: Bot
  },
  {
    id: 'notes',
    label: 'Notes',
    zh: 'Notes 配置',
    description: '正文字体与 fallback、代码字体、字号、Tab、Wide mode、大纲与 Canvas 设置。',
    meta: 'TYPOGRAPHY / OUTLINE / CANVAS',
    icon: FileText
  },
  {
    id: 'tasks',
    label: 'Tasks',
    zh: 'Tasks 配置',
    description: '浏览模式、FLOW 线型 / 吸附 / 隐藏自由节点与每个 Project 的画布视口。',
    meta: 'BROWSE MODE / FLOW PREFS',
    icon: List
  },
  {
    id: 'files',
    label: 'Files',
    zh: 'Files 配置',
    description: '资产库的网格 / 列表视图偏好。',
    meta: 'LIBRARY VIEW',
    icon: FolderOpen
  }
]

const busyScope = ref<ConfigScope | null>(null)
const error = ref<string | null>(null)
const notice = ref<string | null>(null)

function scopeLabel(scope: ConfigScope): string {
  return SCOPES.find((card) => card.id === scope)?.label ?? scope
}

function fileName(path: string | null): string {
  if (!path) return 'configuration file'
  return path.split(/[\\/]/).pop() || path
}

function errorMessage(value: unknown): string {
  if (value instanceof ConfigImportError) return value.message
  if (value instanceof Error && value.message) return value.message
  return 'IMPORT FAILED · INVALID CONFIG DATA'
}

async function runExport(scope: ConfigScope): Promise<void> {
  if (busyScope.value) return
  busyScope.value = scope
  error.value = null
  notice.value = null
  try {
    const outcome = await exportConfigScope(scope)
    if (!outcome.canceled) {
      notice.value = `EXPORTED ${scopeLabel(scope).toUpperCase()} · ${fileName(outcome.filePath)}`
    }
  } catch (value) {
    error.value = errorMessage(value)
  } finally {
    busyScope.value = null
  }
}

async function runImport(scope: ConfigScope): Promise<void> {
  if (busyScope.value) return
  busyScope.value = scope
  error.value = null
  notice.value = null
  try {
    const outcome = await importConfigScope(scope)
    if (!outcome.canceled) {
      // A successful import reloads the renderer to hydrate every preference.
      notice.value = `IMPORTED ${scopeLabel(scope).toUpperCase()}`
    }
  } catch (value) {
    error.value = errorMessage(value)
    notify({
      level: 'error',
      title: 'INVALID CONFIG DATA',
      message: error.value,
      source: 'settings'
    })
  } finally {
    busyScope.value = null
  }
}

onMounted(() => {
  const imported = takeConfigImportNotice()
  if (imported) {
    notice.value = `IMPORTED ${scopeLabel(imported.scope).toUpperCase()} · APP RELOADED`
  }
})
</script>

<template>
  <section class="settings-panel configure-panel">
    <header class="settings-panel__head">
      <div>
        <span class="settings-panel__kicker">
          <Settings2 :size="12" :stroke-width="1.6" />
          CONFIGURE / 04
        </span>
        <h2>配置导出<span>CONFIGURE</span></h2>
        <p>
          导出或导入本机使用配置。每个范围都可以独立导出，并可用对应按钮导入；导入会先校验
          文件结构，无效数据会直接提示，不会写入任何配置。
        </p>
      </div>
      <span class="settings-panel__meta">LOCAL CONFIG · JSON</span>
    </header>

    <div class="settings-panel__body">
      <section class="settings-section">
        <header class="settings-section__head">
          <div>
            <h3>Configuration exchange</h3>
            <small>
              App / WorkerHub / 模块配置分别导出；ALL 会生成一份包含全部范围的备份文件。
            </small>
          </div>
          <span class="settings-badge">ditto-config</span>
        </header>

        <p class="settings-note configure-warning">
          <AlertTriangle :size="13" :stroke-width="1.7" />
          <span>
            导出文件包含明文 AI API Key、DittoAIConfigure 的系统提示词、App 壁纸与 Techwear 背景图片数据，请只保存在可信位置；
            它不包含 Workspace 文档、Notes 内容或 Files blob。
          </span>
        </p>

        <div class="settings-grid configure-grid">
          <article
            v-for="card in SCOPES"
            :key="card.id"
            class="settings-card configure-card"
            :class="{ 'configure-card--all': card.id === 'all' }"
          >
            <header class="configure-card__head">
              <span class="configure-card__icon">
                <component :is="card.icon" :size="16" :stroke-width="1.5" />
              </span>
              <span class="configure-card__title">
                <strong>{{ card.label }}</strong>
                <small>{{ card.zh }}</small>
              </span>
              <span class="settings-badge">{{ card.id.toUpperCase() }}</span>
            </header>

            <small class="configure-card__description">{{ card.description }}</small>
            <span class="settings-card__meta">
              <span>{{ card.meta }}</span>
              <span>{{ busyScope === card.id ? 'WORKING…' : 'READY' }}</span>
            </span>

            <div class="settings-actions">
              <button
                type="button"
                class="settings-button"
                :class="{ 'is-primary': card.id === 'all' }"
                :disabled="busyScope !== null"
                @click="runExport(card.id)"
              >
                <Download :size="11" :stroke-width="1.7" />
                EXPORT
              </button>
              <button
                type="button"
                class="settings-button"
                :disabled="busyScope !== null"
                @click="runImport(card.id)"
              >
                <Upload :size="11" :stroke-width="1.7" />
                IMPORT
              </button>
            </div>
          </article>
        </div>

        <p v-if="error" class="settings-error">{{ error }}</p>
        <p v-else-if="notice" class="settings-note">{{ notice }}</p>
        <p v-else class="settings-note">
          导入成功后应用会重新载入，以按正常 hydration 链路应用主题、Worker 与模块偏好。
        </p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.configure-grid {
  margin-top: 2px;
}

.configure-warning {
  display: flex;
  gap: 7px;
  align-items: flex-start;
  padding: 9px 10px;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-control);
  background: var(--surface-sunken);
}

.configure-warning svg {
  flex: 0 0 auto;
  margin-top: 2px;
  color: var(--warning, var(--accent));
}

.configure-card {
  gap: 8px;
}

.configure-card--all {
  grid-column: 1 / -1;
}

.configure-card__head {
  display: flex;
  gap: 9px;
  align-items: center;
  min-width: 0;
}

.configure-card__icon {
  display: grid;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  color: var(--accent);
  place-items: center;
}

.configure-card__title {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.configure-card__title strong,
.configure-card__title small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.configure-card__description {
  display: block;
  min-height: 34px;
}

@media (max-width: 1180px) {
  .configure-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
