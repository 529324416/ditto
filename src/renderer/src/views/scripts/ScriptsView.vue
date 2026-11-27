<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { ScriptDraft, ScriptTrustState } from '@shared/scripts'
import UiButton from '@renderer/ui/UiButton.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiPanel from '@renderer/ui/UiPanel.vue'
import UiTextarea from '@renderer/ui/UiTextarea.vue'
import { notify } from '@renderer/stores/notices'
import { copyDittoLink } from '@renderer/tools/ditto-links/clipboard'
import ScriptCodeEditor from './ScriptCodeEditor.vue'
import {
  approveScript,
  cancelScript,
  checkScriptImports,
  createScript,
  importScript,
  linkScript,
  loadScripts,
  removeScript,
  runScript,
  saveScript,
  selectScript,
  selectedEntry,
  unlinkScript,
  useScripts
} from '@renderer/features/scripts/store'

const scripts = useScripts()
const router = useRouter()

const name = ref('')
const description = ref('')
const entry = ref('main.py')
const argsText = ref('')
const envText = ref('')
const timeoutSeconds = ref(60)
const cwd = ref<'script' | 'workspace'>('script')
const deploy = ref(false)
const confirmApprove = ref(false)
const confirmDelete = ref(false)

const latestRun = computed(() => scripts.runs[0] ?? null)
const canRun = computed(() => {
  const entryState = selectedEntry.value
  if (!entryState) return false
  return entryState.trust === 'trusted' && scripts.entryExists && !entryState.running
})
const isLinked = computed(() => selectedEntry.value?.script.mode === 'linked')

function trustLabel(trust: ScriptTrustState): string {
  if (trust === 'trusted') return 'TRUSTED'
  if (trust === 'missing') return 'MISSING'
  return 'UNKNOWN'
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function fail(title: string, error: unknown): void {
  notify({ level: 'error', title, message: errorMessage(error), source: 'SCRIPTS' })
}

function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    const index = line.indexOf('=')
    if (index <= 0) continue
    env[line.slice(0, index).trim()] = line.slice(index + 1)
  }
  return env
}

function parseArgs(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => line.length > 0)
}

watch(selectedEntry, (entryState) => {
  if (!entryState) return
  name.value = entryState.script.name
  description.value = entryState.script.description
  entry.value = entryState.script.entry
  argsText.value = entryState.script.args.join('\n')
  envText.value = Object.entries(entryState.script.env)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
  timeoutSeconds.value = Math.round(entryState.script.timeoutMs / 1000)
  cwd.value = entryState.script.cwd
  deploy.value = entryState.script.deploy
  confirmApprove.value = false
  confirmDelete.value = false
})

watch(
  () => scripts.selectedId,
  (id) => {
    if (!id) {
      name.value = ''
      description.value = ''
    }
  }
)

async function refresh(): Promise<void> {
  await loadScripts()
}

function select(id: string): void {
  void selectScript(id)
}

async function create(): Promise<void> {
  try {
    const id = await createScript()
    if (id) await selectScript(id)
  } catch (error) {
    fail('NEW SCRIPT', error)
  }
}

async function importFile(): Promise<void> {
  try {
    await importScript()
  } catch (error) {
    fail('IMPORT SCRIPT', error)
  }
}

async function link(): Promise<void> {
  try {
    await linkScript()
  } catch (error) {
    fail('LINK SCRIPT', error)
  }
}

async function relink(): Promise<void> {
  const id = selectedEntry.value?.script.id
  if (!id) return
  try {
    await linkScript(id)
  } catch (error) {
    fail('RELINK SCRIPT', error)
  }
}

async function unlink(): Promise<void> {
  const id = selectedEntry.value?.script.id
  if (!id) return
  try {
    await unlinkScript(id)
  } catch (error) {
    fail('UNLINK SCRIPT', error)
  }
}

async function save(): Promise<void> {
  const entryState = selectedEntry.value
  if (!entryState) return
  if (entryState.script.mode === 'linked' && !scripts.linkedPath) {
    notify({ level: 'warning', title: 'NO LINK', message: 'Choose the linked file first.', source: 'SCRIPTS' })
    return
  }
  const draft: ScriptDraft = {
    id: entryState.script.id,
    name: name.value.trim() || 'Untitled script',
    description: description.value,
    entry: entry.value.trim() || 'main.py',
    args: parseArgs(argsText.value),
    env: parseEnv(envText.value),
    timeoutMs: Math.max(1, Math.round(Number(timeoutSeconds.value) || 60)) * 1000,
    cwd: cwd.value,
    mode: entryState.script.mode,
    deploy: deploy.value
  }
  if (entryState.script.mode === 'managed') draft.content = scripts.content
  try {
    if (await saveScript(draft)) {
      notify({ level: 'success', title: 'SCRIPT SAVED', source: 'SCRIPTS' })
    }
  } catch (error) {
    fail('SAVE SCRIPT', error)
  }
}

async function approve(): Promise<void> {
  const entryState = selectedEntry.value
  if (!entryState || !confirmApprove.value) return
  try {
    await approveScript(entryState.script.id)
    notify({ level: 'success', title: 'SCRIPT APPROVED', source: 'SCRIPTS' })
  } catch (error) {
    fail('APPROVE SCRIPT', error)
  }
}

async function run(): Promise<void> {
  const entryState = selectedEntry.value
  if (!entryState) return
  if (entryState.trust === 'unknown') {
    scripts.reviewOpen = true
    return
  }
  if (entryState.trust === 'missing') {
    notify({ level: 'error', title: 'SCRIPT MISSING', message: 'The entry file cannot be found.', source: 'SCRIPTS' })
    return
  }
  try {
    const outcome = await runScript(entryState.script.id)
    if (!outcome) return
    if (!outcome.ok) {
      notify({
        level: 'error',
        title: 'RUN FAILED',
        message: outcome.message ?? 'The script could not start.',
        source: 'SCRIPTS'
      })
      return
    }
    if (outcome.run?.timedOut) {
      notify({ level: 'warning', title: 'RUN TIMED OUT', message: entryState.script.name, source: 'SCRIPTS' })
    } else if (outcome.run && outcome.run.exitCode !== 0) {
      notify({
        level: 'error',
        title: 'RUN EXITED',
        message: `${entryState.script.name} · exit ${outcome.run.exitCode}`,
        source: 'SCRIPTS'
      })
    }
  } catch (error) {
    fail('RUN SCRIPT', error)
  }
}

async function stop(): Promise<void> {
  const id = selectedEntry.value?.script.id
  if (!id) return
  try {
    await cancelScript(id)
  } catch (error) {
    fail('STOP SCRIPT', error)
  }
}

async function remove(): Promise<void> {
  const id = selectedEntry.value?.script.id
  if (!id || !confirmDelete.value) return
  try {
    await removeScript(id)
    notify({ level: 'success', title: 'SCRIPT DELETED', source: 'SCRIPTS' })
  } catch (error) {
    fail('DELETE SCRIPT', error)
  }
}

async function reveal(): Promise<void> {
  const id = selectedEntry.value?.script.id
  if (!id) return
  await window.ditto?.scripts.reveal(id)
}

function copyLink(): void {
  const id = selectedEntry.value?.script.id
  if (!id) return
  void copyDittoLink({ module: 'scripts', kind: 'script', id })
}

async function checkImports(): Promise<void> {
  const id = selectedEntry.value?.script.id
  if (!id) return
  try {
    await checkScriptImports(id)
  } catch (error) {
    fail('CHECK IMPORTS', error)
  }
}

function openPythonEnv(): void {
  void router.push('/tools/python')
}

onMounted(() => {
  refresh().catch((error) => fail('SCRIPTS', error))
})
</script>

<template>
  <section class="scripts-page">
    <div class="scripts-page__inner">
      <header class="scripts-page__head">
        <div class="scripts-page__kicker">
          <span class="scripts-page__index">07</span>
          <span>MODULE</span>
          <span class="scripts-page__sep">/</span>
          <span class="scripts-page__muted">SCRIPTS</span>
        </div>
        <div class="scripts-page__row">
          <div class="scripts-page__copy">
            <h1>脚本<span>SCRIPTS</span></h1>
            <p>
              脚本随 Workspace 保存，在本机用 Python venv 执行。来自同步或导入的脚本在确认前不可运行；
              托管脚本由 Ditto 保存源码，链接脚本只引用本机文件。
            </p>
          </div>
          <div class="scripts-page__head-actions">
            <UiButton size="sm" @click="create">NEW</UiButton>
            <UiButton size="sm" @click="importFile">IMPORT</UiButton>
            <UiButton size="sm" @click="link">LINK</UiButton>
          </div>
        </div>
      </header>

      <div class="scripts-page__body">
        <aside class="scripts-page__list">
          <p v-if="scripts.entries.length === 0" class="scripts-page__empty">
            还没有脚本。NEW 创建一个，IMPORT 从磁盘导入，LINK 引用外部文件。
          </p>
          <button
            v-for="item in scripts.entries"
            :key="item.script.id"
            type="button"
            class="scripts-page__row-item"
            :class="{ 'is-active': item.script.id === scripts.selectedId }"
            @click="select(item.script.id)"
          >
            <span class="scripts-page__row-name">{{ item.script.name }}</span>
            <span class="scripts-page__row-meta">
              {{ item.script.engine.toUpperCase() }} · {{ item.script.mode.toUpperCase() }}
            </span>
            <span class="scripts-page__badge" :data-state="item.trust">
              {{ trustLabel(item.trust) }}
            </span>
          </button>
        </aside>

        <UiPanel v-if="selectedEntry" class="scripts-page__detail">
          <div class="scripts-page__detail-head">
            <UiInput v-model="name" class="scripts-page__title" placeholder="Script name" />
            <span class="scripts-page__badge" :data-state="selectedEntry.trust">
              {{ trustLabel(selectedEntry.trust) }}
            </span>
          </div>

          <div class="scripts-page__actions">
            <UiButton size="sm" :disabled="Boolean(scripts.busy)" @click="save">SAVE</UiButton>
            <UiButton
              v-if="selectedEntry.running"
              size="sm"
              variant="danger"
              @click="stop"
            >
              STOP
            </UiButton>
            <UiButton v-else size="sm" variant="primary" :disabled="!canRun" @click="run">
              RUN
            </UiButton>
            <UiButton size="sm" @click="checkImports">CHECK IMPORTS</UiButton>
            <UiButton size="sm" @click="reveal">REVEAL</UiButton>
            <UiButton size="sm" @click="copyLink">COPY LINK</UiButton>
            <UiButton size="sm" @click="relink">
              {{ isLinked ? 'RELINK' : 'LINK FILE' }}
            </UiButton>
            <UiButton v-if="isLinked" size="sm" @click="unlink">UNLINK</UiButton>
            <UiButton
              v-if="!confirmDelete"
              size="sm"
              @click="confirmDelete = true"
            >
              DELETE…
            </UiButton>
            <template v-else>
              <UiButton size="sm" variant="danger" @click="remove">CONFIRM DELETE</UiButton>
              <UiButton size="sm" @click="confirmDelete = false">CANCEL</UiButton>
            </template>
            <span class="scripts-page__busy">{{ scripts.busy }}</span>
          </div>

          <div v-if="selectedEntry.trust === 'unknown'" class="scripts-page__banner">
            <strong>UNKNOWN SCRIPT</strong>
            <p>
              这段内容不是在本机确认过的版本，可能来自 Workspace 同步、导入或磁盘修改。运行前请检查代码与执行参数。
            </p>
            <UiButton size="sm" @click="scripts.reviewOpen = true">REVIEW &amp; APPROVE</UiButton>
          </div>
          <div v-else-if="selectedEntry.trust === 'missing'" class="scripts-page__banner" data-tone="danger">
            <strong>MISSING ENTRY</strong>
            <p>找不到入口文件；托管脚本请恢复文件，链接脚本请 RELINK。</p>
          </div>

          <div v-if="scripts.reviewOpen" class="scripts-page__review">
            <p class="scripts-page__review-title">APPROVAL</p>
            <p>
              该脚本会以你的用户权限在本机运行，能够读写文件、访问网络并执行任意命令。只批准你信任的代码。
            </p>
            <label class="scripts-page__check">
              <input v-model="confirmApprove" type="checkbox" />
              <span>我了解风险，并确认此脚本可以在这台机器上运行。</span>
            </label>
            <div class="scripts-page__actions">
              <UiButton size="sm" variant="primary" :disabled="!confirmApprove" @click="approve">
                APPROVE
              </UiButton>
              <UiButton size="sm" @click="scripts.reviewOpen = false">CANCEL</UiButton>
            </div>
          </div>

          <div class="scripts-page__grid">
            <label class="scripts-page__field">
              <span>DESCRIPTION</span>
              <UiInput v-model="description" placeholder="Optional" />
            </label>
            <label v-if="!isLinked" class="scripts-page__field">
              <span>ENTRY (relative)</span>
              <UiInput v-model="entry" mono />
            </label>
            <label v-else class="scripts-page__field">
              <span>LINKED FILE</span>
              <UiInput :model-value="scripts.linkedPath ?? '未选择'" readonly mono />
            </label>
            <label class="scripts-page__field">
              <span>TIMEOUT (SECONDS)</span>
              <UiInput v-model="timeoutSeconds" mono type="number" />
            </label>
            <label class="scripts-page__field">
              <span>WORKING DIRECTORY</span>
              <select v-model="cwd" class="scripts-page__select">
                <option value="script">SCRIPT FOLDER</option>
                <option value="workspace">WORKSPACE ROOT</option>
              </select>
            </label>
          </div>

          <div class="scripts-page__grid">
            <label class="scripts-page__field">
              <span>ARGS (one per line, passed verbatim)</span>
              <UiTextarea v-model="argsText" :rows="4" mono />
            </label>
            <label class="scripts-page__field">
              <span>ENV (KEY=VALUE per line)</span>
              <UiTextarea v-model="envText" :rows="4" mono />
            </label>
          </div>

          <div class="scripts-page__editor">
            <ScriptCodeEditor
              :model-value="scripts.content"
              :readonly="isLinked"
              @update:model-value="scripts.content = $event"
            />
          </div>

          <label class="scripts-page__check">
            <input
              v-model="deploy"
              type="checkbox"
              :disabled="selectedEntry.trust !== 'trusted'"
            />
            <span>
              DEPLOY TO COMMANDS · 保存后在 Settings → Commands 绑定快捷键
              <template v-if="selectedEntry.trust !== 'trusted'">（需先批准）</template>
            </span>
          </label>

          <div v-if="scripts.imports" class="scripts-page__imports">
            <template v-if="scripts.imports.missing.length">
              <strong>MISSING LIBRARIES</strong>
              <p>{{ scripts.imports.missing.join(', ') }}</p>
              <UiButton size="sm" @click="openPythonEnv">OPEN PYTHON ENV</UiButton>
            </template>
            <template v-else>
              <strong>IMPORTS OK</strong>
              <p>
                {{
                  scripts.imports.thirdParty.length
                    ? scripts.imports.thirdParty.join(', ')
                    : 'No third-party imports detected.'
                }}
              </p>
            </template>
          </div>

          <div class="scripts-page__runs">
            <div class="scripts-page__runs-head">
              <span class="scripts-page__label">LAST RUN</span>
              <span v-if="latestRun" class="scripts-page__hint">
                exit {{ latestRun.exitCode ?? '—' }} · {{ latestRun.durationMs }} ms
                <template v-if="latestRun.timedOut"> · TIMED OUT</template>
              </span>
            </div>
            <pre v-if="latestRun" class="scripts-page__output">{{
              latestRun.stdout + latestRun.stderr
            }}</pre>
            <p v-else class="scripts-page__empty">还没有运行记录。</p>
          </div>
        </UiPanel>

        <UiPanel v-else class="scripts-page__detail scripts-page__detail--empty">
          <p>选择或创建一个脚本。</p>
          <UiButton size="sm" @click="create">NEW SCRIPT</UiButton>
        </UiPanel>
      </div>
    </div>
  </section>
</template>

<style scoped>
.scripts-page {
  width: 100%;
  height: 100%;
  padding: 22px var(--page-pad) 40px;
  overflow: hidden;
}

.scripts-page__inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(1320px, 100%);
  height: 100%;
  margin: 0 auto;
}

.scripts-page__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
  color: var(--text-faint);
}

.scripts-page__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.scripts-page__sep,
.scripts-page__muted {
  color: var(--text-faint);
}

.scripts-page__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.scripts-page__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.scripts-page h1 {
  display: flex;
  gap: 10px;
  align-items: baseline;
  margin: 0;
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--text);
}

.scripts-page h1 span {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.14em;
  color: var(--text-faint);
}

.scripts-page p {
  max-width: 84ch;
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}

.scripts-page__head-actions {
  display: flex;
  gap: 8px;
  flex: 0 0 auto;
}

.scripts-page__body {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 14px;
  min-height: 0;
  flex: 1 1 auto;
}

.scripts-page__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
  padding-right: 2px;
}

.scripts-page__row-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px 8px;
  padding: 8px 10px;
  border: 1px solid transparent;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: var(--text);
}

.scripts-page__row-item:hover {
  background: var(--surface-raised, var(--surface));
}

.scripts-page__row-item.is-active {
  border-color: var(--accent);
  background: var(--surface-raised, var(--surface));
}

.scripts-page__row-name {
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scripts-page__row-meta {
  grid-row: 2;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--text-faint);
}

.scripts-page__badge {
  grid-row: 1 / span 2;
  align-self: center;
  padding: 1px 4px;
  border: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--text-faint);
}

.scripts-page__badge[data-state='trusted'] {
  border-color: var(--accent);
  color: var(--accent);
}

.scripts-page__badge[data-state='unknown'] {
  border-color: var(--danger);
  color: var(--danger);
}

.scripts-page__badge[data-state='missing'] {
  border-style: dashed;
}

.scripts-page__detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 16px 18px;
  overflow-y: auto;
}

.scripts-page__detail--empty {
  align-items: flex-start;
  justify-content: center;
}

.scripts-page__detail-head {
  display: flex;
  gap: 12px;
  align-items: center;
}

.scripts-page__title {
  flex: 1 1 auto;
}

.scripts-page__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.scripts-page__busy {
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--text-faint);
}

.scripts-page__banner {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid var(--danger);
  background: color-mix(in srgb, var(--danger) 8%, transparent);
}

.scripts-page__banner strong {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--danger);
}

.scripts-page__review {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--line-strong, var(--line));
  background: var(--surface-raised, var(--surface));
}

.scripts-page__review-title {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.scripts-page__check {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  font-size: 12px;
  color: var(--text-soft);
}

.scripts-page__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 10px;
}

.scripts-page__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  color: var(--text-faint);
}

.scripts-page__select {
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 11px;
}

.scripts-page__editor {
  display: flex;
  flex-direction: column;
  min-height: 320px;
  height: 46vh;
}

.scripts-page__imports {
  padding: 10px 12px;
  border: 1px solid var(--line-soft);
}

.scripts-page__imports strong {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.scripts-page__runs {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.scripts-page__runs-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

.scripts-page__label {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.scripts-page__hint {
  font-family: var(--font-mono);
  font-size: 9px;
  color: var(--text-faint);
}

.scripts-page__output {
  max-height: 220px;
  margin: 0;
  padding: 10px 12px;
  overflow: auto;
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.5;
  white-space: pre-wrap;
  color: var(--text-muted);
  background: var(--surface-sunken, var(--surface));
  border: 1px solid var(--line-soft);
}

.scripts-page__empty {
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--text-faint);
}

@media (max-width: 1000px) {
  .scripts-page__body {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }

  .scripts-page__list {
    max-height: 180px;
  }
}
</style>
