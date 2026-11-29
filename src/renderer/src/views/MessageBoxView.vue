<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  AVAILABLE_THEMES,
  isThemeId,
  type ThemeId
} from '@shared/theme'
import {
  isMessageBoxAnchor,
  type MessageBoxAnchor,
  type MessageBoxAnimationPreset,
  type MessageBoxBackground,
  type MessageBoxConfig,
  type MessageBoxDisplay,
  type MessageBoxFocus,
  type MessageBoxIconId,
  type MessageBoxLevel,
  type MessageBoxMouse,
  type MessageBoxProfile,
  type MessageBoxSummary
} from '@shared/message-box'
import type { LocalServerStatus } from '@shared/local-server'
import UiButton from '@renderer/ui/UiButton.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiPanel from '@renderer/ui/UiPanel.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'

const router = useRouter()
const config = ref<MessageBoxConfig | null>(null)
const server = ref<LocalServerStatus | null>(null)
const selectedId = ref('default')
const recent = ref<MessageBoxSummary[]>([])
const busy = ref(false)
const error = ref('')
const notice = ref('')

const anchors: MessageBoxAnchor[] = [
  'top-left',
  'top-center',
  'top-right',
  'center-left',
  'center',
  'center-right',
  'bottom-left',
  'bottom-center',
  'bottom-right'
]
const animations: MessageBoxAnimationPreset[] = [
  'none',
  'fade',
  'slide-up',
  'slide-down',
  'slide-left',
  'slide-right',
  'scale'
]

const form = reactive({
  name: 'Default',
  icon: 'info',
  baseTheme: 'app',
  baseMode: 'auto',
  width: '380',
  height: '260',
  radius: '12',
  padding: '12',
  contentPadding: '16',
  gap: '10',
  backgroundType: 'solid' as 'solid' | 'gradient',
  backgroundColor: '#16171c',
  backgroundFrom: '#1f202d',
  backgroundTo: '#101118',
  backgroundAlpha: '0.96',
  backgroundAngle: '180',
  titleColor: '#f5f7fb',
  bodyColor: '#c8d1e0',
  mutedColor: '#8a96aa',
  accentColor: '#0066ec',
  fontDisplay: '',
  fontBody: '',
  fontMono: '',
  titleSize: '15',
  bodySize: '12',
  shadowBlur: '18',
  shadowX: '0',
  shadowY: '10',
  shadowColor: 'rgba(0, 0, 0, 0.45)',
  enter: 'fade',
  exit: 'fade',
  animationDuration: '180',
  titlebar: true,
  closable: true,
  durationMs: '5000',
  focus: 'click',
  mouse: 'interactive',
  level: 'floating',
  display: 'primary',
  anchor: 'bottom-right',
  offsetX: '0',
  offsetY: '0',
  margin: '16',
  biasX: '',
  biasY: ''
})

const profiles = computed(() => Object.values(config.value?.profiles ?? {}))
const builtinProfiles = ['default', 'translate', 'alarm']
const isBuiltin = computed(() => builtinProfiles.includes(selectedId.value))
const openCount = computed(
  () => recent.value.filter((entry) => entry.status === 'open').length
)
const messageBoxRoute = computed(
  () => server.value?.routes.find((entry) => entry.id === 'message-box') ?? null
)
const apiEndpoint = computed(() =>
  server.value
    ? `${server.value.endpoint}/api/v1/message-box`
    : 'http://127.0.0.1:43110/api/v1/message-box'
)
const sample = computed(() =>
  JSON.stringify(
    {
      tag: 'translate',
      requestId: 'translate-example-1',
      source: 'translate-helper',
      preset: selectedId.value,
      title: 'Ditto Translate',
      durationMs: 12000,
      sections: [
        { label: 'SOURCE', text: 'hello' },
        { label: 'TRANSLATION', text: '你好' }
      ],
      actions: [
        {
          id: 'copy',
          label: 'COPY TRANSLATION',
          kind: 'copy',
          value: '你好',
          primary: true
        }
      ]
    },
    null,
    2
  )
)

function messageOf(value: unknown): string {
  return value instanceof Error ? value.message : String(value)
}

function num(value: string, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function selectValue(field: string, event: Event): void {
  ;(form as unknown as Record<string, string>)[field] = (
    event.target as HTMLSelectElement
  ).value
}

function fillForm(profile: MessageBoxProfile): void {
  const appearance = profile.appearance
  form.name = profile.name
  form.icon = profile.icon
  form.baseTheme = appearance.baseTheme
  form.baseMode = appearance.baseMode
  form.width = String(appearance.width)
  form.height = String(appearance.height)
  form.radius = String(appearance.radius)
  form.padding = String(appearance.padding)
  form.contentPadding = String(appearance.contentPadding)
  form.gap = String(appearance.gap)
  form.backgroundType = appearance.background.type
  form.backgroundAlpha = String(appearance.background.alpha)
  form.backgroundColor =
    appearance.background.type === 'solid' ? appearance.background.color : '#16171c'
  form.backgroundFrom =
    appearance.background.type === 'gradient' ? appearance.background.from : '#1f202d'
  form.backgroundTo =
    appearance.background.type === 'gradient' ? appearance.background.to : '#101118'
  form.backgroundAngle =
    appearance.background.type === 'gradient' ? String(appearance.background.angle) : '180'
  form.titleColor = appearance.titleColor
  form.bodyColor = appearance.bodyColor
  form.mutedColor = appearance.mutedColor
  form.accentColor = appearance.accentColor
  form.fontDisplay = appearance.fontDisplay
  form.fontBody = appearance.fontBody
  form.fontMono = appearance.fontMono
  form.titleSize = String(appearance.titleSize)
  form.bodySize = String(appearance.bodySize)
  form.shadowBlur = String(appearance.shadow.blur)
  form.shadowX = String(appearance.shadow.x)
  form.shadowY = String(appearance.shadow.y)
  form.shadowColor = appearance.shadow.color
  form.enter = appearance.animation.enter
  form.exit = appearance.animation.exit
  form.animationDuration = String(appearance.animation.durationMs)
  form.titlebar = profile.titlebar
  form.closable = profile.closable
  form.durationMs = String(profile.durationMs)
  form.focus = profile.focus
  form.mouse = profile.mouse
  form.level = profile.level
  form.display = String(profile.position.display)
  form.anchor = profile.position.anchor
  form.offsetX = String(profile.position.offsetX)
  form.offsetY = String(profile.position.offsetY)
  form.margin = String(profile.position.margin)
  form.biasX = profile.position.biasX === null ? '' : String(profile.position.biasX)
  form.biasY = profile.position.biasY === null ? '' : String(profile.position.biasY)
}

function profileFromForm(id: string): MessageBoxProfile {
  const baseTheme: 'app' | ThemeId =
    form.baseTheme === 'app'
      ? 'app'
      : isThemeId(form.baseTheme)
        ? form.baseTheme
        : 'app'
  const baseMode: 'auto' | 'light' | 'dark' =
    form.baseMode === 'light' ? 'light' : form.baseMode === 'dark' ? 'dark' : 'auto'
  const numericDisplay = Number(form.display)
  const display: MessageBoxDisplay =
    form.display === 'cursor' || form.display === 'primary'
      ? form.display
      : Number.isInteger(numericDisplay) && numericDisplay >= 1 && numericDisplay <= 16
        ? numericDisplay
        : 'primary'
  const alpha = clamp(num(form.backgroundAlpha, 0.96), 0, 1)
  const background: MessageBoxBackground =
    form.backgroundType === 'gradient'
      ? {
          type: 'gradient',
          from: form.backgroundFrom,
          to: form.backgroundTo,
          angle: clamp(num(form.backgroundAngle, 180), 0, 360),
          alpha
        }
      : { type: 'solid', color: form.backgroundColor, alpha }
  return {
    id,
    name: form.name.trim() || id,
    icon: form.icon as MessageBoxIconId,
    appearance: {
      baseTheme,
      baseMode,
      width: clamp(num(form.width, 380), 220, 1200),
      height: clamp(num(form.height, 260), 120, 1200),
      radius: clamp(num(form.radius, 12), 0, 64),
      padding: clamp(num(form.padding, 12), 0, 64),
      contentPadding: clamp(num(form.contentPadding, 16), 0, 64),
      gap: clamp(num(form.gap, 10), 0, 48),
      background,
      titleColor: form.titleColor,
      bodyColor: form.bodyColor,
      mutedColor: form.mutedColor,
      accentColor: form.accentColor,
      fontDisplay: form.fontDisplay,
      fontBody: form.fontBody,
      fontMono: form.fontMono,
      titleSize: clamp(num(form.titleSize, 15), 10, 32),
      bodySize: clamp(num(form.bodySize, 12), 9, 24),
      shadow: {
        blur: clamp(num(form.shadowBlur, 18), 0, 80),
        x: clamp(num(form.shadowX, 0), -40, 40),
        y: clamp(num(form.shadowY, 10), -40, 40),
        color: form.shadowColor
      },
      animation: {
        enter: form.enter as MessageBoxAnimationPreset,
        exit: form.exit as MessageBoxAnimationPreset,
        durationMs: clamp(num(form.animationDuration, 180), 0, 1000)
      }
    },
    titlebar: form.titlebar,
    closable: form.closable,
    durationMs: Math.max(0, Math.round(num(form.durationMs, 5000))),
    focus: form.focus as MessageBoxFocus,
    mouse: form.mouse as MessageBoxMouse,
    level: form.level as MessageBoxLevel,
    position: {
      display,
      anchor: (isMessageBoxAnchor(form.anchor) ? form.anchor : 'bottom-right') as MessageBoxAnchor,
      offsetX: clamp(num(form.offsetX, 0), -10000, 10000),
      offsetY: clamp(num(form.offsetY, 0), -10000, 10000),
      margin: clamp(num(form.margin, 16), 0, 200),
      biasX: form.biasX.trim() === '' ? null : clamp(num(form.biasX, 0.5), 0, 1),
      biasY: form.biasY.trim() === '' ? null : clamp(num(form.biasY, 0.5), 0, 1)
    }
  }
}

function select(profileId: string): void {
  const profile = config.value?.profiles[profileId]
  if (!profile) return
  selectedId.value = profileId
  fillForm(profile)
}

async function save(): Promise<boolean> {
  if (!config.value) return false
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const profile = profileFromForm(selectedId.value)
    config.value.profiles[selectedId.value] = profile
    const snapshot = JSON.parse(JSON.stringify(config.value)) as MessageBoxConfig
    config.value = await window.ditto!.messageBox.updateConfig(snapshot)
    const saved =
      config.value.profiles[selectedId.value] ??
      config.value.profiles[config.value.defaultProfile]
    if (saved) {
      selectedId.value = saved.id
      fillForm(saved)
    }
    notice.value = 'SAVED'
    return true
  } catch (value) {
    error.value = messageOf(value)
    return false
  } finally {
    busy.value = false
  }
}

async function test(): Promise<void> {
  if (!(await save())) return
  busy.value = true
  try {
    const summary = await window.ditto!.messageBox.test(selectedId.value)
    recent.value = await window.ditto!.messageBox.recent()
    notice.value = summary ? 'TEST BOX OPENED' : 'TEST BOX NOT CREATED'
  } catch (value) {
    error.value = messageOf(value)
  } finally {
    busy.value = false
  }
}

async function addProfile(): Promise<void> {
  if (!config.value) return
  const id = `custom-${Date.now().toString(36)}`
  const profile = profileFromForm(selectedId.value)
  profile.id = id
  profile.name = 'Custom'
  config.value.profiles[id] = profile
  selectedId.value = id
  fillForm(profile)
  await save()
}

async function duplicateProfile(): Promise<void> {
  if (!config.value) return
  const id = `${selectedId.value}-copy-${Date.now().toString(36)}`
  const profile = profileFromForm(selectedId.value)
  profile.id = id
  profile.name = `${profile.name} Copy`
  config.value.profiles[id] = profile
  selectedId.value = id
  fillForm(profile)
  await save()
}

async function removeProfile(): Promise<void> {
  if (!config.value) return
  if (builtinProfiles.includes(selectedId.value)) {
    error.value = 'Built-in profiles cannot be deleted.'
    return
  }
  if (selectedId.value === config.value.defaultProfile) {
    error.value = 'Set another default profile before deleting this one.'
    return
  }
  if (Object.keys(config.value.profiles).length <= 1) {
    error.value = 'At least one profile is required.'
    return
  }
  delete config.value.profiles[selectedId.value]
  const next = config.value.profiles[config.value.defaultProfile] ?? profiles.value[0]
  if (next) select(next.id)
  await save()
}

async function setDefault(): Promise<void> {
  if (!config.value) return
  config.value.defaultProfile = selectedId.value
  await save()
}

async function refreshRecent(): Promise<void> {
  recent.value = await window.ditto!.messageBox.recent()
}

async function dismiss(id: string): Promise<void> {
  await window.ditto!.messageBox.dismiss(id)
  await refreshRecent()
}

async function copyApi(): Promise<void> {
  const ok = await window.ditto!.clipboard.writeText(sample.value)
  notice.value = ok ? 'API SAMPLE COPIED' : 'COPY FAILED'
}

function openLocalServer(): void {
  void router.push('/tools/local-server')
}

onMounted(async () => {
  try {
    config.value = await window.ditto!.messageBox.getConfig()
    server.value = await window.ditto!.localServer.status()
    recent.value = await window.ditto!.messageBox.recent()
    const initial =
      config.value.profiles[config.value.defaultProfile] ??
      Object.values(config.value.profiles)[0]
    if (initial) select(initial.id)
  } catch (value) {
    error.value = messageOf(value)
  }
})
</script>

<template>
  <section class="message-box-page">
    <div class="message-box-page__inner">
      <header class="message-box-page__head">
        <div class="message-box-page__kicker">
          <span class="message-box-page__index">05</span>
          <span>TOOL LAYER</span>
          <span class="message-box-page__sep">/</span>
          <span class="message-box-page__muted">MESSAGE BOX</span>
        </div>
        <div class="message-box-page__row">
          <div class="message-box-page__copy">
            <h1>消息盒 <span>MESSAGE BOX</span></h1>
            <p>
              由 Ditto 创建的小型无边框弹窗。外部程序通过 LocalServer 的
              <code>/api/v1/message-box</code> 发起请求，并用 <code>tag</code> /
              <code>requestId</code> 追踪自己的请求。每个请求独立成窗，翻译和闹钟可以同时存在。
            </p>
          </div>
          <div class="message-box-page__stats">
            <div class="message-box-page__stat">
              <span>PROFILES</span>
              <strong>{{ profiles.length }}</strong>
            </div>
            <div class="message-box-page__stat">
              <span>OPEN</span>
              <strong>{{ openCount }}</strong>
            </div>
            <div class="message-box-page__stat">
              <span>SERVER</span>
              <strong>{{ messageBoxRoute?.running ? 'ON' : 'OFF' }}</strong>
            </div>
          </div>
        </div>
      </header>

      <div v-if="config" class="message-box-page__layout">
        <UiPanel class="message-box-page__rail">
          <div class="message-box-page__section-head">
            <div>
              <span class="message-box-page__label">PROFILES</span>
              <span class="message-box-page__hint">default: {{ config.defaultProfile }}</span>
            </div>
            <UiButton size="xs" :disabled="busy" @click="addProfile">NEW</UiButton>
          </div>
          <div class="message-box-page__profiles">
            <button
              v-for="profile in profiles"
              :key="profile.id"
              type="button"
              class="message-box-page__profile"
              :class="{ 'is-active': profile.id === selectedId }"
              @click="select(profile.id)"
            >
              <strong>{{ profile.name }}</strong>
              <span>{{ profile.id }}</span>
              <span>{{ profile.appearance.width }} × {{ profile.appearance.height }}</span>
            </button>
          </div>
          <div class="message-box-page__rail-actions">
            <UiButton size="xs" :disabled="busy" @click="duplicateProfile">
              DUPLICATE
            </UiButton>
            <UiButton size="xs" :disabled="busy" @click="setDefault">SET DEFAULT</UiButton>
            <UiButton size="xs" variant="danger" :disabled="busy || isBuiltin" @click="removeProfile">
              DELETE
            </UiButton>
          </div>
        </UiPanel>

        <div class="message-box-page__editor">
          <UiPanel class="message-box-page__panel">
            <div class="message-box-page__section-head">
              <div>
                <span class="message-box-page__label">IDENTITY &amp; THEME</span>
                <span class="message-box-page__hint">{{ selectedId }}</span>
              </div>
            </div>
            <div class="message-box-page__grid message-box-page__grid--identity">
              <label class="message-box-page__field">
                <span>NAME</span>
                <UiInput v-model="form.name" />
              </label>
              <label class="message-box-page__field">
                <span>ICON</span>
                <UiSelect :value="form.icon" @change="selectValue('icon', $event)">
                  <option value="info">INFO</option>
                  <option value="success">SUCCESS</option>
                  <option value="warning">WARNING</option>
                  <option value="error">ERROR</option>
                  <option value="translate">TRANSLATE</option>
                  <option value="alarm">ALARM</option>
                  <option value="message">MESSAGE</option>
                  <option value="ditto">DITTO</option>
                </UiSelect>
              </label>
              <label class="message-box-page__field">
                <span>BASE THEME</span>
                <UiSelect :value="form.baseTheme" @change="selectValue('baseTheme', $event)">
                  <option value="app">FOLLOW APP</option>
                  <option v-for="theme in AVAILABLE_THEMES" :key="theme.id" :value="theme.id">
                    {{ theme.label }}
                  </option>
                </UiSelect>
              </label>
              <label class="message-box-page__field">
                <span>BASE MODE</span>
                <UiSelect :value="form.baseMode" @change="selectValue('baseMode', $event)">
                  <option value="auto">AUTO</option>
                  <option value="dark">DARK</option>
                  <option value="light">LIGHT</option>
                </UiSelect>
              </label>
            </div>
          </UiPanel>

          <UiPanel class="message-box-page__panel">
            <div class="message-box-page__section-head">
              <span class="message-box-page__label">SIZE &amp; SURFACE</span>
            </div>
            <div class="message-box-page__grid">
              <label class="message-box-page__field">
                <span>WIDTH (CONTENT)</span>
                <UiInput v-model="form.width" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>HEIGHT (CONTENT)</span>
                <UiInput v-model="form.height" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>RADIUS</span>
                <UiInput v-model="form.radius" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>PADDING</span>
                <UiInput v-model="form.padding" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>CONTENT PADDING</span>
                <UiInput v-model="form.contentPadding" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>CONTENT GAP</span>
                <UiInput v-model="form.gap" type="number" mono />
              </label>
            </div>
          </UiPanel>

          <UiPanel class="message-box-page__panel">
            <div class="message-box-page__section-head">
              <span class="message-box-page__label">BACKGROUND</span>
            </div>
            <div class="message-box-page__grid">
              <label class="message-box-page__field">
                <span>TYPE</span>
                <UiSelect
                  :value="form.backgroundType"
                  @change="selectValue('backgroundType', $event)"
                >
                  <option value="solid">SOLID</option>
                  <option value="gradient">GRADIENT</option>
                </UiSelect>
              </label>
              <label class="message-box-page__field">
                <span>ALPHA (0–1)</span>
                <UiInput v-model="form.backgroundAlpha" mono />
              </label>
              <label v-if="form.backgroundType === 'solid'" class="message-box-page__field">
                <span>COLOR</span>
                <UiInput v-model="form.backgroundColor" mono />
              </label>
              <template v-else>
                <label class="message-box-page__field">
                  <span>FROM</span>
                  <UiInput v-model="form.backgroundFrom" mono />
                </label>
                <label class="message-box-page__field">
                  <span>TO</span>
                  <UiInput v-model="form.backgroundTo" mono />
                </label>
                <label class="message-box-page__field">
                  <span>ANGLE</span>
                  <UiInput v-model="form.backgroundAngle" type="number" mono />
                </label>
              </template>
            </div>
          </UiPanel>

          <UiPanel class="message-box-page__panel">
            <div class="message-box-page__section-head">
              <span class="message-box-page__label">TEXT</span>
            </div>
            <div class="message-box-page__grid">
              <label class="message-box-page__field">
                <span>TITLE COLOR</span>
                <UiInput v-model="form.titleColor" mono />
              </label>
              <label class="message-box-page__field">
                <span>BODY COLOR</span>
                <UiInput v-model="form.bodyColor" mono />
              </label>
              <label class="message-box-page__field">
                <span>MUTED COLOR</span>
                <UiInput v-model="form.mutedColor" mono />
              </label>
              <label class="message-box-page__field">
                <span>ACCENT COLOR</span>
                <UiInput v-model="form.accentColor" mono />
              </label>
              <label class="message-box-page__field">
                <span>TITLE SIZE</span>
                <UiInput v-model="form.titleSize" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>BODY SIZE</span>
                <UiInput v-model="form.bodySize" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>DISPLAY FONT (EMPTY = THEME)</span>
                <UiInput v-model="form.fontDisplay" placeholder="Space Grotesk" />
              </label>
              <label class="message-box-page__field">
                <span>BODY FONT (EMPTY = THEME)</span>
                <UiInput v-model="form.fontBody" placeholder="Microsoft YaHei UI" />
              </label>
              <label class="message-box-page__field">
                <span>MONO FONT (EMPTY = THEME)</span>
                <UiInput v-model="form.fontMono" placeholder="Cascadia Mono" />
              </label>
            </div>
          </UiPanel>

          <UiPanel class="message-box-page__panel">
            <div class="message-box-page__section-head">
              <span class="message-box-page__label">SHADOW &amp; ANIMATION</span>
            </div>
            <div class="message-box-page__grid">
              <label class="message-box-page__field">
                <span>SHADOW BLUR</span>
                <UiInput v-model="form.shadowBlur" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>SHADOW X / Y</span>
                <span class="message-box-page__pair">
                  <UiInput v-model="form.shadowX" type="number" mono />
                  <UiInput v-model="form.shadowY" type="number" mono />
                </span>
              </label>
              <label class="message-box-page__field message-box-page__field--wide">
                <span>SHADOW COLOR</span>
                <UiInput v-model="form.shadowColor" mono />
              </label>
              <label class="message-box-page__field">
                <span>ENTER</span>
                <UiSelect :value="form.enter" @change="selectValue('enter', $event)">
                  <option v-for="item in animations" :key="item" :value="item">
                    {{ item.toUpperCase() }}
                  </option>
                </UiSelect>
              </label>
              <label class="message-box-page__field">
                <span>EXIT</span>
                <UiSelect :value="form.exit" @change="selectValue('exit', $event)">
                  <option v-for="item in animations" :key="item" :value="item">
                    {{ item.toUpperCase() }}
                  </option>
                </UiSelect>
              </label>
              <label class="message-box-page__field">
                <span>ANIMATION MS</span>
                <UiInput v-model="form.animationDuration" type="number" mono />
              </label>
            </div>
          </UiPanel>

          <UiPanel class="message-box-page__panel">
            <div class="message-box-page__section-head">
              <span class="message-box-page__label">BEHAVIOR</span>
            </div>
            <div class="message-box-page__grid">
              <label class="message-box-page__toggle">
                <input v-model="form.titlebar" type="checkbox" />
                <span>TITLE BAR</span>
              </label>
              <label class="message-box-page__toggle">
                <input v-model="form.closable" type="checkbox" />
                <span>CLOSABLE</span>
              </label>
              <label class="message-box-page__field">
                <span>DURATION MS (0 = MANUAL)</span>
                <UiInput v-model="form.durationMs" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>FOCUS</span>
                <UiSelect :value="form.focus" @change="selectValue('focus', $event)">
                  <option value="click">CLICK TO FOCUS</option>
                  <option value="none">NONE</option>
                  <option value="show">FOCUS ON SHOW</option>
                </UiSelect>
              </label>
              <label class="message-box-page__field">
                <span>MOUSE</span>
                <UiSelect :value="form.mouse" @change="selectValue('mouse', $event)">
                  <option value="interactive">INTERACTIVE</option>
                  <option value="pass-through">PASS-THROUGH</option>
                </UiSelect>
              </label>
              <label class="message-box-page__field">
                <span>ALWAYS ON TOP</span>
                <UiSelect :value="form.level" @change="selectValue('level', $event)">
                  <option value="floating">FLOATING</option>
                  <option value="screen-saver">SCREEN SAVER</option>
                </UiSelect>
              </label>
            </div>
          </UiPanel>

          <UiPanel class="message-box-page__panel">
            <div class="message-box-page__section-head">
              <span class="message-box-page__label">POSITION</span>
            </div>
            <div class="message-box-page__grid">
              <label class="message-box-page__field">
                <span>DISPLAY</span>
                <UiSelect :value="form.display" @change="selectValue('display', $event)">
                  <option value="cursor">CURSOR</option>
                  <option value="primary">PRIMARY</option>
                  <option value="1">DISPLAY 1</option>
                  <option value="2">DISPLAY 2</option>
                  <option value="3">DISPLAY 3</option>
                  <option value="4">DISPLAY 4</option>
                </UiSelect>
              </label>
              <label class="message-box-page__field">
                <span>ANCHOR</span>
                <UiSelect :value="form.anchor" @change="selectValue('anchor', $event)">
                  <option v-for="anchor in anchors" :key="anchor" :value="anchor">
                    {{ anchor.toUpperCase() }}
                  </option>
                </UiSelect>
              </label>
              <label class="message-box-page__field">
                <span>OFFSET X / Y</span>
                <span class="message-box-page__pair">
                  <UiInput v-model="form.offsetX" type="number" mono />
                  <UiInput v-model="form.offsetY" type="number" mono />
                </span>
              </label>
              <label class="message-box-page__field">
                <span>MARGIN</span>
                <UiInput v-model="form.margin" type="number" mono />
              </label>
              <label class="message-box-page__field">
                <span>BIAS X (EMPTY = ANCHOR)</span>
                <UiInput v-model="form.biasX" mono placeholder="0.5" />
              </label>
              <label class="message-box-page__field">
                <span>BIAS Y (EMPTY = ANCHOR)</span>
                <UiInput v-model="form.biasY" mono placeholder="0.25" />
              </label>
            </div>
          </UiPanel>

          <div class="message-box-page__actions">
            <UiButton variant="primary" :disabled="busy" @click="save">SAVE</UiButton>
            <UiButton :disabled="busy" @click="test">TEST BOX</UiButton>
            <UiButton :disabled="busy" @click="copyApi">COPY API SAMPLE</UiButton>
            <UiButton :disabled="busy" @click="openLocalServer">LOCAL SERVER</UiButton>
          </div>
          <p v-if="notice" class="message-box-page__note is-ok">{{ notice }}</p>
          <p v-if="error" class="message-box-page__error">{{ error }}</p>
        </div>
      </div>

      <UiPanel class="message-box-page__panel">
        <div class="message-box-page__section-head">
          <div>
            <span class="message-box-page__label">RECENT BOXES</span>
            <span class="message-box-page__hint">{{ recent.length }} / 30</span>
          </div>
          <UiButton size="xs" :disabled="busy" @click="refreshRecent">REFRESH</UiButton>
        </div>
        <div v-if="recent.length" class="message-box-page__recent">
          <div
            v-for="entry in recent"
            :key="entry.id"
            class="message-box-page__recent-row"
          >
            <span class="message-box-page__recent-title">
              <strong>{{ entry.title || entry.tag }}</strong>
              <span>{{ entry.source }} · {{ entry.tag }} · {{ entry.preset }}</span>
            </span>
            <span class="message-box-page__recent-meta">
              {{ entry.status.toUpperCase() }} · {{ entry.actionCount }} ACTION
              {{ entry.actionCount === 1 ? '' : 'S' }}
            </span>
            <UiButton
              v-if="entry.status === 'open'"
              size="xs"
              variant="danger"
              :disabled="busy"
              @click="dismiss(entry.id)"
            >
              DISMISS
            </UiButton>
          </div>
        </div>
        <p v-else class="message-box-page__empty">No message boxes have been created yet.</p>
      </UiPanel>

      <UiPanel class="message-box-page__panel">
        <div class="message-box-page__section-head">
          <div>
            <span class="message-box-page__label">API</span>
            <span class="message-box-page__hint">{{ apiEndpoint }}</span>
          </div>
          <UiButton size="xs" :disabled="busy" @click="copyApi">COPY SAMPLE</UiButton>
        </div>
        <pre class="message-box-page__code">{{ sample }}</pre>
        <p v-if="server && !messageBoxRoute?.running" class="message-box-page__error">
          The Message Box route is disabled in Local Server; external requests will return 404.
        </p>
        <p class="message-box-page__note">
          请求头使用 <code>Authorization: Bearer &lt;token&gt;</code>；token 与端口在
          <code>#/tools/local-server</code> 管理。`tag` 是逻辑请求类型，`requestId`
          是调用方自己的追踪 ID；`replace: true` 会替换同 tag 的旧框。
        </p>
      </UiPanel>

      <footer class="message-box-page__foot">
        <span>TOOL LAYER / MESSAGE BOX</span>
        <span>PROFILE + LIMITED OVERRIDES · MULTI-WINDOW · LOOPBACK API</span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.message-box-page {
  width: 100%;
  height: 100%;
  padding: 22px var(--page-pad) 40px;
  overflow-y: auto;
}

.message-box-page__inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(1280px, 100%);
  margin: 0 auto;
}

.message-box-page__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.message-box-page__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.message-box-page__sep {
  color: var(--line-strong);
}

.message-box-page__muted {
  color: var(--text-faint);
}

.message-box-page__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.message-box-page__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.message-box-page h1 {
  display: flex;
  gap: 10px;
  align-items: baseline;
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.message-box-page h1 span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.14em;
}

.message-box-page p {
  max-width: 84ch;
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.6;
}

.message-box-page code {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  overflow-wrap: anywhere;
}

.message-box-page__stats {
  display: flex;
  gap: 22px;
  align-items: flex-end;
  flex: 0 0 auto;
}

.message-box-page__stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
}

.message-box-page__stat span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.message-box-page__stat strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 500;
}

.message-box-page__layout {
  display: grid;
  gap: 14px;
  grid-template-columns: 230px minmax(0, 1fr);
  align-items: start;
}

.message-box-page__rail {
  position: sticky;
  top: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
}

.message-box-page__profiles {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.message-box-page__profile {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-card);
  background: transparent;
  color: var(--text-muted);
  text-align: left;
  cursor: pointer;
}

.message-box-page__profile:hover {
  background: var(--surface-sunken);
}

.message-box-page__profile.is-active {
  border-color: color-mix(in srgb, var(--accent) 48%, var(--line));
  background: color-mix(in srgb, var(--accent) 8%, var(--surface-sunken));
}

.message-box-page__profile strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 600;
}

.message-box-page__profile span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.message-box-page__rail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--line);
}

.message-box-page__editor {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.message-box-page__panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
}

.message-box-page__section-head {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
}

.message-box-page__label {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.message-box-page__hint {
  margin-left: 10px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
}

.message-box-page__grid {
  display: grid;
  gap: 12px 18px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.message-box-page__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.message-box-page__field--wide {
  grid-column: 1 / -1;
}

.message-box-page__grid--identity {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.message-box-page__field > span:first-child {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.message-box-page__field :deep(.ui-input),
.message-box-page__field :deep(.ui-select) {
  width: 100%;
}

.message-box-page__pair {
  display: flex;
  gap: 6px;
}

.message-box-page__pair :deep(.ui-input) {
  flex: 1 1 0;
  min-width: 0;
}

.message-box-page__toggle {
  display: flex;
  gap: 7px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.message-box-page__toggle input {
  accent-color: var(--accent);
}

.message-box-page__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.message-box-page__note,
.message-box-page__error,
.message-box-page__empty {
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.55;
}

.message-box-page__note.is-ok {
  color: var(--success);
}

.message-box-page__error {
  color: var(--danger);
}

.message-box-page__empty {
  padding: 12px;
  border: 1px dashed var(--line);
  border-radius: var(--radius-card);
}

.message-box-page__recent {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  overflow: hidden;
}

.message-box-page__recent-row {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 8px 12px;
  border-top: 1px solid var(--line);
}

.message-box-page__recent-row:first-child {
  border-top: 0;
}

.message-box-page__recent-title {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.message-box-page__recent-title strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.message-box-page__recent-title span,
.message-box-page__recent-meta {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.message-box-page__recent-meta {
  flex: 0 0 auto;
}

.message-box-page__code {
  max-height: 280px;
  margin: 0;
  padding: 12px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface-sunken);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.55;
  white-space: pre;
}

.message-box-page__foot {
  display: flex;
  gap: 16px;
  justify-content: space-between;
  padding-top: 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

@media (max-width: 1000px) {
  .message-box-page__layout {
    grid-template-columns: 1fr;
  }

  .message-box-page__rail {
    position: static;
  }

  .message-box-page__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .message-box-page__row {
    align-items: flex-start;
    flex-direction: column;
  }

  .message-box-page__grid {
    grid-template-columns: 1fr;
  }
}
</style>
