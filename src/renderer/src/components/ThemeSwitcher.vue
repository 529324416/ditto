<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, ChevronDown, Lock, Moon, Palette, Sun } from '@lucide/vue'
import { AVAILABLE_THEMES, type ColorMode, type ThemeId } from '@shared/theme'
import {
  activeTheme,
  isLight,
  setMode,
  setTheme,
  state,
  toggleMode
} from '@renderer/stores/appearance'

const open = ref(false)
const root = ref<HTMLElement | null>(null)

const availableCount = computed(() => AVAILABLE_THEMES.length)
const supportsLight = computed(() => activeTheme.value.modes.includes('light'))
const supportsDark = computed(() => activeTheme.value.modes.includes('dark'))
const canToggle = computed(() => supportsLight.value && supportsDark.value)
const themeGroups = computed(() => {
  const labels = ['DEFAULT', 'STUDY', 'REFERENCE', 'ARCHIVE', 'LATEST', 'NEXT', 'ECHO', 'PAPER']
  return [1, 2, 3, 4, 5, 6, 7, 8]
    .map((generation) => ({
      id: `gen-${generation}`,
      label: `GEN.0${generation} / ${labels[generation - 1]}`,
      themes: AVAILABLE_THEMES.filter((theme) => theme.generation === generation)
    }))
    .filter((group) => group.themes.length > 0)
})

function onDocumentPointerDown(event: PointerEvent): void {
  if (!open.value) return
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') open.value = false
}

function changeMode(mode: ColorMode, event: MouseEvent): void {
  setMode(mode, { x: event.clientX, y: event.clientY })
}

function changeTheme(themeId: ThemeId, event: MouseEvent): void {
  setTheme(themeId, { x: event.clientX, y: event.clientY })
  open.value = false
}

function quickToggle(event: MouseEvent): void {
  if (!canToggle.value) return
  toggleMode({ x: event.clientX, y: event.clientY })
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div ref="root" class="theme-switcher">
    <button
      class="theme-trigger"
      type="button"
      :aria-expanded="open"
      aria-haspopup="dialog"
      title="Open appearance switcher"
      @click="open = !open"
    >
      <Palette :size="13" :stroke-width="1.6" />
      <span class="theme-trigger__name">{{ activeTheme.label }}</span>
      <span class="theme-trigger__slash">/</span>
      <span class="theme-trigger__mode">{{ state.mode }}</span>
      <component :is="isLight ? Sun : Moon" :size="12" :stroke-width="1.6" />
      <ChevronDown class="theme-trigger__chevron" :size="11" :stroke-width="1.6" />
    </button>

    <Transition name="theme-pop">
      <div v-if="open" class="theme-panel" role="dialog" aria-label="Appearance">
        <div class="theme-panel__head">
          <span>APPEARANCE</span>
          <span>{{ String(availableCount).padStart(2, '0') }} / {{ String(availableCount).padStart(2, '0') }} READY</span>
        </div>

        <div class="theme-list">
          <div v-for="group in themeGroups" :key="group.id" class="theme-group">
            <div class="theme-group__label">
              <span>{{ group.label }}</span>
              <span>{{ String(group.themes.length).padStart(2, '0') }}</span>
            </div>

            <button
              v-for="theme in group.themes"
              :key="theme.id"
              type="button"
              class="theme-row"
              :class="{
                'is-active': theme.id === state.themeId,
                'is-reserved': theme.status === 'reserved'
              }"
              :disabled="theme.status === 'reserved'"
              :aria-pressed="theme.id === state.themeId"
              @click="changeTheme(theme.id, $event)"
            >
              <span class="theme-preview" :class="`theme-preview--${theme.id}`" aria-hidden="true">
                <span class="theme-preview__rail" />
                <span class="theme-preview__block theme-preview__block--a" />
                <span class="theme-preview__block theme-preview__block--b" />
                <span class="theme-preview__line" />
              </span>

              <span class="theme-row__copy">
                <span class="theme-row__name">{{ theme.label }}</span>
                <span class="theme-row__caption">{{ theme.caption }}</span>
              </span>

              <span class="theme-row__state">
                <Check v-if="theme.id === state.themeId" :size="12" :stroke-width="2" />
                <Lock v-else-if="theme.status === 'reserved'" :size="10" :stroke-width="1.6" />
                <template v-if="theme.id === state.themeId">ACTIVE</template>
                <template v-else-if="theme.status === 'reserved'">RESERVED</template>
                <template v-else>SELECT</template>
              </span>
            </button>
          </div>
        </div>

        <div class="mode-block">
          <div class="mode-block__head">
            <span>COLOR MODE</span>
            <span>{{ isLight ? 'LIGHT / 01' : 'DARK / 02' }}</span>
          </div>
          <div class="mode-segmented">
            <button
              type="button"
              :class="{ 'is-active': isLight }"
              :aria-pressed="isLight"
              :disabled="!supportsLight"
              :title="supportsLight ? 'Switch to light mode' : 'This theme is dark only'"
              @click="changeMode('light', $event)"
            >
              <Lock v-if="!supportsLight" :size="12" :stroke-width="1.7" />
              <Sun v-else :size="12" :stroke-width="1.7" />
              {{ supportsLight ? 'LIGHT' : 'N/A' }}
            </button>
            <button
              type="button"
              :class="{ 'is-active': !isLight }"
              :aria-pressed="!isLight"
              :disabled="!supportsDark"
              :title="supportsDark ? 'Switch to dark mode' : 'This theme is light only'"
              @click="changeMode('dark', $event)"
            >
              <Lock v-if="!supportsDark" :size="12" :stroke-width="1.7" />
              <Moon v-else :size="12" :stroke-width="1.7" />
              {{ supportsDark ? 'DARK' : 'N/A' }}
            </button>
          </div>
          <p v-if="!supportsLight" class="mode-note">
            <Lock :size="9" :stroke-width="1.6" />
            {{ activeTheme.label.toUpperCase() }} IS A DARK-ONLY SKIN
          </p>
          <p v-else-if="!supportsDark" class="mode-note">
            <Lock :size="9" :stroke-width="1.6" />
            {{ activeTheme.label.toUpperCase() }} IS A LIGHT-ONLY SKIN
          </p>
          <p v-else class="mode-note mode-note--ready">
            {{ activeTheme.label.toUpperCase() }} SUPPORTS INVERTED LIGHT MODE
          </p>
        </div>

        <button
          type="button"
          class="quick-toggle"
          :disabled="!canToggle"
          :class="{ 'is-disabled': !canToggle }"
          @click="quickToggle"
        >
          <span>QUICK TOGGLE</span>
          <span>
            {{
              canToggle
                ? isLight
                  ? 'GO DARK'
                  : 'GO LIGHT'
                : supportsLight
                  ? 'LIGHT ONLY'
                  : 'DARK ONLY'
            }}
          </span>
          <Lock v-if="!canToggle" :size="11" :stroke-width="1.6" />
          <component :is="isLight ? Moon : Sun" v-else :size="12" :stroke-width="1.6" />
        </button>

        <div class="theme-panel__foot">
          <span>{{ activeTheme.label.toUpperCase() }} / V1</span>
          <span>{{ state.themeId }}.theme</span>
          <span>{{ canToggle ? 'CTRL SHIFT L' : supportsLight ? 'LIGHT ONLY' : 'DARK ONLY' }}</span>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.theme-switcher {
  position: relative;
  -webkit-app-region: no-drag;
}

.theme-trigger {
  display: flex;
  gap: 7px;
  align-items: center;
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
  line-height: 1;
  text-transform: uppercase;
  -webkit-app-region: no-drag;
  transition:
    border-color var(--duration) var(--ease-out),
    background-color var(--duration) var(--ease-out),
    color var(--duration) var(--ease-out);
}

.theme-trigger:hover {
  border-color: var(--line-strong);
  background: var(--surface-hover);
  color: var(--text);
}

.theme-trigger__name {
  color: var(--text);
}

.theme-trigger__slash {
  color: var(--text-faint);
}

.theme-trigger__mode {
  color: var(--accent);
}

.theme-trigger__chevron {
  margin-left: 1px;
  color: var(--text-faint);
}

.theme-panel {
  position: absolute;
  top: calc(100% + 9px);
  right: 0;
  z-index: 80;
  width: 364px;
  max-height: calc(100vh - var(--header-height) - 18px);
  padding: 0;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface-raised);
  box-shadow: var(--shadow-popover);
  overflow-y: auto;
  -webkit-app-region: no-drag;
}

.theme-panel__head,
.theme-panel__foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.14em;
  line-height: 1;
}

.theme-panel__head {
  border-bottom: 1px solid var(--line);
}

.theme-panel__foot {
  border-top: 1px solid var(--line);
  color: var(--text-faint);
}

.theme-list {
  padding: 7px;
}

.theme-group + .theme-group {
  margin-top: 5px;
  padding-top: 5px;
  border-top: 1px solid var(--line-soft);
}

.theme-group__label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.09em;
}

.theme-group__label span:last-child {
  color: var(--line-strong);
}

.theme-row {
  display: flex;
  gap: 11px;
  align-items: center;
  width: 100%;
  padding: 8px;
  border: 1px solid transparent;
  border-radius: 1px;
  color: var(--text);
  text-align: left;
  transition:
    background-color 160ms var(--ease-out),
    border-color 160ms var(--ease-out);
}

.theme-row:hover:not(:disabled) {
  border-color: var(--line);
  background: var(--surface-hover);
}

.theme-row.is-active {
  border-color: var(--line-strong);
  background: var(--surface-hover);
}

.theme-row.is-reserved {
  cursor: not-allowed;
  opacity: 0.58;
}

.theme-preview {
  position: relative;
  display: block;
  flex: 0 0 auto;
  width: 48px;
  height: 36px;
  overflow: hidden;
  border: 1px solid rgb(255 255 255 / 12%);
  background: #101215;
}

.theme-preview__rail {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 7px;
  border-right: 1px solid rgb(255 255 255 / 10%);
  background: rgb(255 255 255 / 3%);
}

.theme-preview__block {
  position: absolute;
  height: 12px;
}

.theme-preview__block--a {
  top: 7px;
  left: 13px;
  width: 16px;
  background: #5d7590;
}

.theme-preview__block--b {
  top: 7px;
  left: 32px;
  width: 10px;
  background: #cec7b8;
}

.theme-preview__line {
  position: absolute;
  right: 8px;
  bottom: 7px;
  left: 13px;
  height: 9px;
  border: 1px solid rgb(255 255 255 / 12%);
}

.theme-preview--business {
  background: #0c0d0f;
}

.theme-preview--industrial {
  background: #101b26;
}

.theme-preview--industrial .theme-preview__rail {
  background: #e2663a;
  border-color: #e2663a;
}

.theme-preview--industrial .theme-preview__block--a {
  background: #dc5f35;
}

.theme-preview--industrial .theme-preview__block--b {
  background: #9eb3c4;
}

.theme-preview--industrial .theme-preview__line {
  border-color: rgb(226 102 58 / 45%);
}

.theme-preview--terminal {
  background: #0a0907;
  border-color: #3a2a1d;
}

.theme-preview--terminal .theme-preview__rail {
  background: #b26b2b;
  border-color: #b26b2b;
}

.theme-preview--terminal .theme-preview__block--a {
  height: 2px;
  background: #d28b45;
}

.theme-preview--terminal .theme-preview__block--b {
  height: 2px;
  background: #7d572f;
}

.theme-preview--terminal .theme-preview__line {
  border-color: #5b3e26;
  border-style: dashed;
}

.theme-preview--blackline {
  background: #020404;
  border-color: rgb(255 255 255 / 20%);
}

.theme-preview--blackline .theme-preview__rail {
  background: #83f5e5;
  border-color: #83f5e5;
}

.theme-preview--blackline .theme-preview__block--a {
  top: 6px;
  height: 16px;
  border: 1px solid rgb(131 245 229 / 72%);
  background: transparent;
}

.theme-preview--blackline .theme-preview__block--b {
  top: 8px;
  background: #f1f5f3;
}

.theme-preview--blackline .theme-preview__line {
  border-color: rgb(255 255 255 / 22%);
  border-style: dashed;
}

.theme-preview--thermal {
  background: #050505;
  border-color: rgb(255 255 255 / 22%);
}

.theme-preview--thermal .theme-preview__rail {
  background: #f4f1e9;
  border-color: #f4f1e9;
}

.theme-preview--thermal .theme-preview__block--a {
  height: 8px;
  background: #f4f1e9;
}

.theme-preview--thermal .theme-preview__block--b {
  height: 8px;
  background: #ff4438;
}

.theme-preview--thermal .theme-preview__line {
  border-color: rgb(255 255 255 / 42%);
  background: repeating-linear-gradient(
    90deg,
    rgb(255 255 255 / 52%) 0 1px,
    transparent 1px 3px
  );
}

.theme-preview--glass {
  background:
    radial-gradient(circle at 72% 18%, #dce2d4 0, transparent 46%),
    linear-gradient(150deg, #41595a, #a5ae9d 55%, #293f45);
  border-color: rgb(255 255 255 / 35%);
}

.theme-preview--glass .theme-preview__rail {
  background: rgb(255 255 255 / 18%);
  border-color: rgb(255 255 255 / 28%);
}

.theme-preview--glass .theme-preview__block--a {
  background: rgb(255 255 255 / 46%);
}

.theme-preview--glass .theme-preview__block--b {
  background: rgb(255 255 255 / 24%);
}

.theme-preview--glass .theme-preview__line {
  border-color: rgb(255 255 255 / 35%);
  background: rgb(255 255 255 / 7%);
  backdrop-filter: blur(6px);
}

.theme-preview--scifi {
  background:
    linear-gradient(135deg, transparent 0 62%, rgb(255 255 255 / 9%) 62% 63%, transparent 63%),
    #050505;
  border-color: rgb(255 255 255 / 22%);
}

.theme-preview--scifi .theme-preview__rail {
  background: #ad1723;
  border-color: #ad1723;
}

.theme-preview--scifi .theme-preview__block--a {
  height: 11px;
  background: #f2f2ef;
}

.theme-preview--scifi .theme-preview__block--b {
  height: 6px;
  background: #ad1723;
}

.theme-preview--scifi .theme-preview__line {
  border-color: rgb(255 255 255 / 24%);
  background: repeating-linear-gradient(
    90deg,
    rgb(255 255 255 / 38%) 0 1px,
    transparent 1px 4px
  );
}

.theme-preview--hangar {
  background:
    linear-gradient(90deg, transparent 0 49%, rgb(26 26 33 / 14%) 50%, transparent 51%),
    #ffffff;
  border-color: rgb(26 26 33 / 16%);
  box-shadow:
    0 1px 2px rgb(26 26 33 / 8%),
    0 5px 10px rgb(26 26 33 / 14%);
}

.theme-preview--hangar .theme-preview__rail {
  background: #1a1a21;
  border-color: #1a1a21;
}

.theme-preview--hangar .theme-preview__block--a {
  height: 15px;
  background: #ffffff;
  border: 1px solid #1a1a21;
}

.theme-preview--hangar .theme-preview__block--b {
  top: 6px;
  left: 32px;
  width: 8px;
  height: 8px;
  background: #1a1a21;
}

.theme-preview--hangar .theme-preview__line {
  border-color: rgb(26 26 33 / 26%);
  background: repeating-linear-gradient(
    90deg,
    rgb(26 26 33 / 42%) 0 1px,
    transparent 1px 4px
  );
}

.theme-preview--retro-futurism {
  background:
    linear-gradient(rgb(17 17 17 / 8%) 1px, transparent 1px) 0 0 / 8px 8px,
    #e7dfcc;
  border-color: #111111;
}

.theme-preview--retro-futurism .theme-preview__rail {
  background: #d9341b;
  border-color: #d9341b;
}

.theme-preview--retro-futurism .theme-preview__block--a {
  height: 16px;
  background: #111111;
}

.theme-preview--retro-futurism .theme-preview__block--b {
  top: 9px;
  height: 5px;
  background: #d9341b;
}

.theme-preview--retro-futurism .theme-preview__line {
  border-color: rgb(17 17 17 / 55%);
  border-radius: 0;
  background: repeating-linear-gradient(
    90deg,
    rgb(17 17 17 / 60%) 0 1px,
    transparent 1px 5px
  );
}

.theme-preview--techwear {
  background:
    radial-gradient(circle at 72% 22%, rgb(216 255 63 / 22%), transparent 48%),
    linear-gradient(150deg, #1a211c, #070a09 64%);
  border-color: rgb(216 255 63 / 30%);
  box-shadow: 0 0 14px rgb(216 255 63 / 8%);
}

.theme-preview--techwear .theme-preview__rail {
  background: rgb(216 255 63 / 14%);
  border-color: rgb(216 255 63 / 30%);
}

.theme-preview--techwear .theme-preview__block--a {
  height: 14px;
  border: 1px solid rgb(255 255 255 / 24%);
  background: rgb(255 255 255 / 8%);
}

.theme-preview--techwear .theme-preview__block--b {
  top: 6px;
  left: 32px;
  width: 8px;
  height: 8px;
  background: #d8ff3f;
}

.theme-preview--techwear .theme-preview__line {
  border-color: rgb(216 255 63 / 30%);
  background: rgb(255 255 255 / 5%);
  backdrop-filter: blur(6px);
}

.theme-preview--studio {
  border-color: rgb(255 255 255 / 16%);
  border-radius: 6px;
  background: #08090c;
}

.theme-preview--studio .theme-preview__rail {
  border-color: #5b8dff;
  border-radius: 2px 0 0 2px;
  background: #5b8dff;
}

.theme-preview--studio .theme-preview__block--a {
  border-radius: 2px;
  background: #5b8dff;
}

.theme-preview--studio .theme-preview__block--b {
  height: 8px;
  border-radius: 2px;
  background: #35d0b0;
}

.theme-preview--studio .theme-preview__line {
  border-color: rgb(255 255 255 / 14%);
  border-radius: 2px;
  background:
    linear-gradient(90deg, #ff6b6b 0 24%, transparent 24% 100%),
    #11141a;
}

.theme-preview--echo {
  border-color: rgb(233 228 219 / 18%);
  background: #060607;
}

.theme-preview--echo .theme-preview__rail {
  border-color: #ba466b;
  background: #ba466b;
}

.theme-preview--echo .theme-preview__block--a {
  background: #e9e4db;
}

.theme-preview--echo .theme-preview__block--b {
  background: #ba466b;
}

.theme-preview--echo .theme-preview__line {
  border-color: rgb(233 228 219 / 22%);
  background: repeating-linear-gradient(
    90deg,
    rgb(233 228 219 / 52%) 0 1px,
    transparent 1px 3px
  );
}

.theme-preview--paper {
  border-color: rgb(28 29 25 / 10%);
  background: #f1f0ea;
}

.theme-preview--paper .theme-preview__rail {
  border-color: #1c1d19;
  background: #1c1d19;
}

.theme-preview--paper .theme-preview__block--a {
  background: #d9d6cc;
}

.theme-preview--paper .theme-preview__block--b {
  background: #a4492f;
}

.theme-preview--paper .theme-preview__line {
  border-color: rgb(28 29 25 / 12%);
  background: repeating-linear-gradient(
    90deg,
    rgb(28 29 25 / 35%) 0 1px,
    transparent 1px 4px
  );
}

.theme-row__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.theme-row__name {
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 500;
  letter-spacing: 0.01em;
}

.theme-row__caption {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.theme-row__state {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.theme-row.is-active .theme-row__state {
  color: var(--accent);
}

.mode-block {
  padding: 11px 14px 12px;
  border-top: 1px solid var(--line);
}

.mode-block__head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 9px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.13em;
}

.mode-segmented {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--line);
  background: var(--surface-sunken);
}

.mode-segmented button {
  display: flex;
  gap: 7px;
  align-items: center;
  justify-content: center;
  height: 29px;
  border: 1px solid transparent;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
  transition:
    background-color 160ms var(--ease-out),
    border-color 160ms var(--ease-out),
    color 160ms var(--ease-out);
}

.mode-segmented button:hover {
  color: var(--text);
}

.mode-segmented button.is-active {
  border-color: var(--line-strong);
  background: var(--surface-raised);
  color: var(--text);
}

.mode-segmented button:disabled {
  cursor: not-allowed;
  opacity: 0.46;
}

.mode-segmented button:disabled:hover {
  color: var(--text-muted);
}

.mode-note {
  display: flex;
  gap: 6px;
  align-items: center;
  margin: 9px 0 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.07em;
}

.mode-note--ready {
  color: var(--text-faint);
}

.mode-note svg {
  color: var(--accent);
}

.quick-toggle {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  width: calc(100% - 28px);
  margin: 0 14px 13px;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
  transition: color 160ms var(--ease-out);
}

.quick-toggle:hover {
  color: var(--accent);
}

.quick-toggle.is-disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.quick-toggle.is-disabled:hover {
  color: var(--text-faint);
}

.theme-pop-enter-active,
.theme-pop-leave-active {
  transition:
    opacity 140ms var(--ease-out),
    transform 180ms var(--ease-snap);
}

.theme-pop-enter-from,
.theme-pop-leave-to {
  opacity: 0;
  transform: translateY(-5px) scale(0.99);
}

@media (max-width: 1260px) {
  .theme-trigger__name,
  .theme-trigger__slash {
    display: none;
  }
}
</style>
