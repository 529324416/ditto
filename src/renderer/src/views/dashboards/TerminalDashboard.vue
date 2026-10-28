<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useClock } from '@renderer/composables/useClock'
import { MODULES, findModule, modulePath } from '@renderer/data/modules'
import { SYSTEM_LOAD, telemetryFor } from '@renderer/data/telemetry'

const router = useRouter()
const { clock } = useClock()
const selectedId = ref(MODULES[0].id)
const command = ref('')
const promptRef = ref<HTMLInputElement | null>(null)
const logRef = ref<HTMLElement | null>(null)

const commandLog = ref<string[]>([
  'DITTO/OS 0.1.0 / terminal profile',
  '[ OK ] carrier shell mounted',
  '[ OK ] local capability bridge',
  '[ OK ] module registry loaded / 06',
  '[ .. ] select a module or type help'
])

const selected = computed(() => findModule(selectedId.value) ?? MODULES[0])
const telemetry = computed(() => telemetryFor(selectedId.value))
const prompt = 'root@ditto:~$'

const asciiBars = computed(() => ({
  signal: asciiBar(78, 12),
  memory: asciiBar(SYSTEM_LOAD, 12),
  focus: asciiBar(telemetry.value.load, 12)
}))

function asciiBar(value: number, size = 10): string {
  const filled = Math.round((Math.max(0, Math.min(100, value)) / 100) * size)
  return `${'#'.repeat(filled)}${'-'.repeat(size - filled)}`
}

function focusPrompt(): void {
  promptRef.value?.focus()
}

function scrollLog(): void {
  void nextTick(() => {
    if (logRef.value) logRef.value.scrollTop = logRef.value.scrollHeight
  })
}

function append(...lines: string[]): void {
  commandLog.value.push(...lines)
  if (commandLog.value.length > 40) {
    commandLog.value = commandLog.value.slice(commandLog.value.length - 40)
  }
  scrollLog()
}

function selectModule(id: string): void {
  selectedId.value = id
  focusPrompt()
}

function cycle(delta: number): void {
  const index = MODULES.findIndex((module) => module.id === selectedId.value)
  const next = (index + delta + MODULES.length) % MODULES.length
  selectedId.value = MODULES[next].id
}

function openModule(id: string): void {
  void router.push(modulePath(id))
}

function resolveTarget(target: string): string | undefined {
  const needle = target.trim().toLowerCase()
  if (!needle) return undefined
  return MODULES.find(
    (module) =>
      module.id === needle ||
      module.index === needle ||
      module.name.toLowerCase() === needle ||
      module.nameZh === target.trim()
  )?.id
}

function runCommand(): void {
  const raw = command.value.trim()
  if (!raw) return

  const [verb = '', ...rest] = raw.split(/\s+/)
  const arg = rest.join(' ')
  append(`${prompt} ${raw}`)
  command.value = ''

  if (verb === 'help') {
    append(
      'available commands:',
      '  help                 show this message',
      '  select <id|1-6>      select a module',
      '  open <id|1-6>        open a module',
      '  status               print local status',
      '  clear                clear the buffer'
    )
    return
  }

  if (verb === 'clear') {
    commandLog.value = [`${prompt} clear`, '[ OK ] buffer cleared']
    scrollLog()
    return
  }

  if (verb === 'status') {
    append(
      `[ SYS ] node=local theme=terminal modules=06 memory=${SYSTEM_LOAD}%`,
      `[ SEL ] ${selected.value.index} ${selected.value.name} / ${telemetry.value.status}`
    )
    return
  }

  if (verb === 'select' || verb === 'open') {
    const target = resolveTarget(arg)
    if (!target) {
      append(`[ ERR ] unknown target: ${arg || '(empty)'}`, 'type help for available commands')
      return
    }
    if (verb === 'select') {
      selectedId.value = target
      append(`[ OK ] selected ${target.toUpperCase()}`)
      return
    }
    append(`[ OK ] opening ${target.toUpperCase()} ...`)
    window.setTimeout(() => openModule(target), 180)
    return
  }

  append(`[ ERR ] command not found: ${verb}`, 'type help for available commands')
}

onMounted(() => {
  void nextTick(() => focusPrompt())
})
</script>

<template>
  <section class="tui-dashboard" @click.self="focusPrompt">
    <header class="tui-top">
      <div class="tui-bootline">
        <span class="tui-prompt">{{ prompt }}</span>
        <span>boot --profile terminal --safe</span>
        <span class="tui-bootline__state">CONNECTED</span>
        <span class="tui-bootline__clock">{{ clock.isoDate }} / {{ clock.time }}</span>
      </div>

      <div class="tui-title-row">
        <div class="tui-title">
          <span class="tui-kicker">:: LOCAL OPERATIONS SHELL</span>
          <h1>DITTO<span>://LOCAL.OS</span></h1>
        </div>
        <div class="tui-title-meta">
          <div><span>NODE</span><strong>01 / LOCAL</strong></div>
          <div><span>MODULES</span><strong>06 / 06</strong></div>
          <div><span>THEME</span><strong>TERMINAL.DARK</strong></div>
        </div>
      </div>
    </header>

    <div class="tui-body">
      <nav class="tui-index" aria-label="Module index">
        <div class="tui-section">
          <span>:: MODULE INDEX</span>
          <span>06</span>
        </div>

        <button
          v-for="module in MODULES"
          :key="module.id"
          type="button"
          class="tui-module"
          :class="{ 'is-selected': selectedId === module.id }"
          :aria-pressed="selectedId === module.id"
          @click="selectModule(module.id)"
        >
          <span class="tui-module__index">[{{ module.index }}]</span>
          <span class="tui-module__name">{{ module.name.toUpperCase() }}</span>
          <span class="tui-module__state">{{ telemetryFor(module.id).status }}</span>
          <span class="tui-module__bar">
            [{{ asciiBar(telemetryFor(module.id).load, 10) }}]
            <em>{{ String(telemetryFor(module.id).load).padStart(4, '0') }}%</em>
          </span>
        </button>

        <div class="tui-index__foot">
          <span>UP/DOWN SELECT</span>
          <span>ENTER OPEN</span>
          <span>TYPE HELP</span>
        </div>
      </nav>

      <main class="tui-main" @click="focusPrompt">
        <div class="tui-main__head">
          <div class="tui-section">
            <span>:: SELECTED MODULE</span>
            <span>{{ telemetry.channel }}</span>
          </div>
          <div class="tui-selected-title">
            <span>[{{ selected.index }}]</span>
            <h2>{{ selected.name.toUpperCase() }}</h2>
            <em>{{ selected.nameZh }}</em>
          </div>
          <p class="tui-description">{{ selected.description }}</p>
        </div>

        <div class="tui-metrics">
          <div><span>PRIMARY</span><strong>{{ selected.metric }}{{ selected.unit }}</strong></div>
          <div><span>STATE</span><strong>{{ telemetry.status }}</strong></div>
          <div><span>LOAD</span><strong>{{ telemetry.load }}%</strong></div>
          <div><span>PRIORITY</span><strong>{{ telemetry.priority }}</strong></div>
        </div>

        <div class="tui-actions">
          <button type="button" class="tui-execute" @click="openModule(selected.id)">
            &gt; EXECUTE::{{ selected.id.toUpperCase() }} _
          </button>
          <span>DOUBLE-CLICK NOT NECESSARY IN THIS SHELL</span>
        </div>

        <div class="tui-console">
          <div class="tui-section">
            <span>:: SHELL OUTPUT</span>
            <span>BUFFER</span>
          </div>
          <div ref="logRef" class="tui-console__log">
            <div v-for="(line, index) in commandLog" :key="`${index}-${line}`" class="tui-console__line">
              {{ line }}
            </div>
          </div>

          <form class="tui-command" @submit.prevent="runCommand">
            <span class="tui-command__prompt">{{ prompt }}</span>
            <input
              ref="promptRef"
              v-model="command"
              type="text"
              autocomplete="off"
              spellcheck="false"
              placeholder="type help / open notes"
              aria-label="Terminal command"
              @keydown.up.prevent="cycle(-1)"
              @keydown.down.prevent="cycle(1)"
            />
            <span v-if="!command" class="tui-cursor">█</span>
          </form>
        </div>
      </main>

      <aside class="tui-status">
        <div class="tui-section">
          <span>:: SYSTEM STATUS</span>
          <span>LIVE</span>
        </div>

        <dl class="tui-status__list">
          <div><dt>SESSION</dt><dd>LOCAL_01</dd></div>
          <div><dt>THEME</dt><dd>TERMINAL.DARK</dd></div>
          <div><dt>SELECTED</dt><dd>{{ selected.id.toUpperCase() }}</dd></div>
          <div><dt>TIMESTAMP</dt><dd>{{ clock.time }}</dd></div>
          <div><dt>STORE</dt><dd>JSON / LOCAL</dd></div>
        </dl>

        <div class="tui-status__meter">
          <span>MEMORY</span>
          <code>[{{ asciiBars.memory }}] {{ SYSTEM_LOAD }}%</code>
        </div>
        <div class="tui-status__meter">
          <span>SIGNAL</span>
          <code>[{{ asciiBars.signal }}] 78%</code>
        </div>
        <div class="tui-status__meter">
          <span>MODULE LOAD</span>
          <code>[{{ asciiBars.focus }}] {{ telemetry.load }}%</code>
        </div>

        <div class="tui-status__activity">
          <span>:: ACTIVITY / TODAY</span>
          <div class="tui-activity">
            <span v-for="bar in 14" :key="bar" :class="{ 'is-high': bar === 6 || bar === 11 }">
              {{ bar === 6 || bar === 11 ? '#' : bar % 3 === 0 ? '+' : '.' }}
            </span>
          </div>
          <p>02 / 05 focus targets complete. 03 reminders armed. 12 notes indexed.</p>
        </div>

        <div class="tui-status__foot">
          <span>[ LOCAL ONLY ]</span>
          <span>NO TELEMETRY</span>
        </div>
      </aside>
    </div>

    <footer class="tui-footer">
      <span>CTRL+K COMMAND</span>
      <span>UP/DOWN SELECT</span>
      <span>ENTER EXECUTE</span>
      <span class="tui-footer__right">DITTO // SEED BUILD 0.1.0</span>
    </footer>
  </section>
</template>

<style scoped>
.tui-dashboard {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 10px 12px 0;
  overflow: hidden;
  font-family: var(--font-mono);
}

.tui-top {
  flex: 0 0 auto;
  padding-bottom: 9px;
  border-bottom: 1px dashed var(--line-strong);
}

.tui-bootline {
  display: flex;
  gap: 11px;
  align-items: center;
  color: var(--text-faint);
  font-size: 7px;
  letter-spacing: 0.03em;
  line-height: 1.4;
}

.tui-prompt {
  color: var(--accent);
}

.tui-bootline__state {
  color: var(--accent);
}

.tui-bootline__state::before {
  margin-right: 5px;
  content: '[';
}

.tui-bootline__state::after {
  margin-left: 5px;
  content: ']';
}

.tui-bootline__clock {
  margin-left: auto;
  color: var(--text-muted);
}

.tui-title-row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
  padding-top: 11px;
}

.tui-kicker,
.tui-section {
  color: var(--text-faint);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.tui-kicker {
  color: var(--accent);
}

.tui-title h1 {
  margin: 3px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(44px, 5.2vw, 68px);
  font-weight: 400;
  letter-spacing: 0.035em;
  line-height: 0.82;
  text-shadow: 0 0 22px color-mix(in srgb, var(--accent) 22%, transparent);
}

.tui-title h1 span {
  color: var(--text-muted);
}

.tui-title-meta {
  display: flex;
  flex: 0 0 auto;
  gap: 0;
  padding-bottom: 2px;
}

.tui-title-meta div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 94px;
  padding: 0 13px;
  border-left: 1px dashed var(--line);
}

.tui-title-meta div:first-child {
  border-left: 0;
}

.tui-title-meta span {
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.tui-title-meta strong {
  color: var(--text-soft);
  font-size: 7px;
  font-weight: 400;
  letter-spacing: 0.04em;
}

.tui-body {
  display: grid;
  flex: 1;
  grid-template-columns: 258px minmax(0, 1fr) 244px;
  min-height: 0;
  overflow: hidden;
}

.tui-index,
.tui-main,
.tui-status {
  min-height: 0;
  overflow: auto;
}

.tui-index {
  padding: 11px 0 0;
  border-right: 1px dashed var(--line);
}

.tui-status {
  padding: 11px 0 0 14px;
  border-left: 1px dashed var(--line);
}

.tui-main {
  display: flex;
  flex-direction: column;
  padding: 11px 17px 0;
}

.tui-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 18px;
  color: var(--text-faint);
  letter-spacing: 0.06em;
}

.tui-section span:last-child {
  color: var(--text-faint);
  opacity: 0.72;
}

.tui-module {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto;
  gap: 0 7px;
  width: 100%;
  padding: 6px 9px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  text-align: left;
  transition:
    background-color 100ms linear,
    color 100ms linear;
}

.tui-module:hover {
  background: var(--surface-hover);
  color: var(--text-soft);
}

.tui-module.is-selected {
  background: var(--accent);
  color: var(--warm-ink);
}

.tui-module__index {
  color: var(--text-faint);
  font-size: 8px;
}

.tui-module.is-selected .tui-module__index,
.tui-module.is-selected .tui-module__state,
.tui-module.is-selected .tui-module__bar {
  color: var(--warm-ink);
}

.tui-module__name {
  overflow: hidden;
  font-size: 10px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tui-module__state {
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.02em;
  text-align: right;
}

.tui-module__bar {
  display: flex;
  grid-column: 2 / 4;
  gap: 7px;
  align-items: center;
  padding-top: 2px;
  color: var(--text-faint);
  font-size: 7px;
  letter-spacing: -0.02em;
  line-height: 1;
}

.tui-module__bar em {
  font-style: normal;
  font-size: 6px;
}

.tui-index__foot {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 14px 9px;
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.tui-main__head {
  flex: 0 0 auto;
}

.tui-selected-title {
  display: flex;
  gap: 10px;
  align-items: baseline;
  padding-top: 8px;
}

.tui-selected-title > span {
  color: var(--accent);
  font-size: 12px;
}

.tui-selected-title h2 {
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(34px, 3.2vw, 45px);
  font-weight: 400;
  letter-spacing: 0.045em;
  line-height: 0.9;
  text-shadow: 0 0 16px color-mix(in srgb, var(--accent) 20%, transparent);
}

.tui-selected-title em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  font-style: normal;
  letter-spacing: 0.02em;
}

.tui-description {
  max-width: 600px;
  margin: 8px 0 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  line-height: 1.65;
}

.tui-metrics {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-top: 11px;
  border-top: 1px dashed var(--line);
  border-bottom: 1px dashed var(--line);
}

.tui-metrics div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 7px 0;
  border-left: 1px dashed var(--line-soft);
}

.tui-metrics div:first-child {
  border-left: 0;
}

.tui-metrics span {
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.tui-metrics strong {
  color: var(--text-soft);
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.tui-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 13px;
  align-items: center;
  padding: 8px 0;
}

.tui-execute {
  padding: 0;
  border: 0;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
  text-align: left;
  transition: color 100ms linear;
}

.tui-execute:hover {
  color: var(--text);
}

.tui-actions > span {
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.tui-console {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  border-top: 1px dashed var(--line-strong);
}

.tui-console__log {
  flex: 0 1 auto;
  max-height: 220px;
  min-height: 48px;
  padding: 4px 0 6px;
  overflow: auto;
}

.tui-console__line {
  padding: 1px 0;
  color: var(--text-muted);
  font-size: 8px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.tui-console__line:first-child {
  color: var(--text-faint);
}

.tui-command {
  display: flex;
  flex: 0 0 31px;
  gap: 7px;
  align-items: center;
  border-top: 1px dashed var(--line);
  color: var(--accent);
  font-size: 9px;
}

.tui-command__prompt {
  flex: 0 0 auto;
}

.tui-command input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 9px;
  caret-color: var(--accent);
}

.tui-command input::placeholder {
  color: var(--text-faint);
}

.tui-cursor {
  color: var(--accent);
  font-size: 9px;
  line-height: 1;
  animation: tui-cursor 1.1s steps(1, end) infinite;
}

.tui-status__list {
  display: flex;
  flex-direction: column;
  margin: 5px 0 12px;
}

.tui-status__list div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 0;
  border-bottom: 1px solid var(--line-soft);
}

.tui-status__list dt {
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.tui-status__list dd {
  overflow: hidden;
  margin: 0;
  color: var(--text-soft);
  font-size: 7px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tui-status__meter {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 7px 0;
  border-bottom: 1px dashed var(--line-soft);
}

.tui-status__meter span {
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.tui-status__meter code {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: -0.01em;
  white-space: nowrap;
}

.tui-status__activity {
  padding-top: 12px;
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.04em;
}

.tui-activity {
  display: flex;
  gap: 2px;
  padding: 8px 0 6px;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1;
}

.tui-activity span.is-high {
  color: var(--accent);
}

.tui-status__activity p {
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 8px;
  line-height: 1.6;
}

.tui-status__foot {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 12px;
  padding-top: 7px;
  border-top: 1px dashed var(--line-soft);
  color: var(--accent);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.tui-footer {
  display: flex;
  flex: 0 0 27px;
  gap: 16px;
  align-items: center;
  border-top: 1px dashed var(--line-strong);
  color: var(--text-faint);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.tui-footer__right {
  margin-left: auto;
  color: var(--text-muted);
}

@keyframes tui-cursor {
  0%,
  48% {
    opacity: 1;
  }

  49%,
  100% {
    opacity: 0;
  }
}

@media (max-width: 1180px) {
  .tui-dashboard {
    padding: 8px 10px 0;
  }

  .tui-body {
    grid-template-columns: 224px minmax(0, 1fr) 210px;
  }

  .tui-main {
    padding-right: 12px;
    padding-left: 12px;
  }

  .tui-title-meta div {
    min-width: 80px;
    padding: 0 9px;
  }

  .tui-title-meta div:last-child {
    display: none;
  }

  .tui-selected-title h2 {
    font-size: 34px;
  }
}

@media (max-width: 980px) {
  .tui-dashboard {
    overflow: auto;
  }

  .tui-body {
    grid-template-columns: 220px minmax(0, 1fr);
    min-height: 540px;
  }

  .tui-status {
    display: none;
  }

  .tui-title-meta {
    display: none;
  }
}
</style>
