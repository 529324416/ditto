<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowUpRight,
  ImagePlus,
  Play,
  RotateCcw,
  Settings
} from '@lucide/vue'
import { useClock } from '@renderer/composables/useClock'
import { MODULES, modulePath } from '@renderer/data/modules'
import { telemetryFor } from '@renderer/data/telemetry'
import {
  canChooseWallpaper,
  chooseWallpaper,
  hasCustomWallpaper,
  hydrateWallpaper,
  resetWallpaper,
  state as wallpaperState,
  wallpaperBackground,
  wallpaperName
} from '@renderer/stores/wallpaper'

const router = useRouter()
const { clock } = useClock()
const root = ref<HTMLElement | null>(null)
const parallax = ref({ x: 0, y: 0 })
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

const wallpaperStyle = computed(() => ({
  backgroundImage: wallpaperBackground.value,
  transform: `translate3d(${parallax.value.x}px, ${parallax.value.y}px, 0) scale(1.035)`
}))

const todayTasks = [
  { label: 'Carrier shell / theme registry', done: true },
  { label: 'Shape Industrial operations', done: true },
  { label: 'Deep work block 02', done: false },
  { label: 'Review notes before close', done: false }
]

const focusModule = computed(() => MODULES.find((module) => module.id === 'focus'))
const notesModule = computed(() => MODULES.find((module) => module.id === 'notes'))
const focusTelemetry = computed(() => telemetryFor('focus'))
const notesTelemetry = computed(() => telemetryFor('notes'))

function onPointerMove(event: PointerEvent): void {
  if (reducedMotion || !root.value) return
  const rect = root.value.getBoundingClientRect()
  const x = (event.clientX - rect.left) / rect.width - 0.5
  const y = (event.clientY - rect.top) / rect.height - 0.5
  parallax.value = { x: x * -13, y: y * -9 }
}

function onPointerLeave(): void {
  parallax.value = { x: 0, y: 0 }
}

function openModule(id: string): void {
  void router.push(modulePath(id))
}

onMounted(() => {
  void hydrateWallpaper()
})
</script>

<template>
  <section
    ref="root"
    class="glass-dashboard"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
  >
    <div class="glass-wallpaper" :style="wallpaperStyle" aria-hidden="true" />
    <div class="glass-vignette" aria-hidden="true" />

    <div class="glass-workbench">
      <header class="glass-top glass-surface">
        <div class="glass-brand">
          <span class="glass-brand__mark" aria-hidden="true">
            <i v-for="dot in 9" :key="dot" :class="{ 'is-lit': dot === 3 || dot === 7 }" />
          </span>
          <span class="glass-brand__name">DITTO</span>
          <span class="glass-brand__divider">/</span>
          <span class="glass-brand__sub">WORKBENCH</span>
          <span class="glass-brand__gen">GEN.02</span>
        </div>

        <div class="glass-top__greeting">
          <span>{{ clock.greeting }}</span>
          <strong>{{ clock.weekday }} {{ clock.date }}</strong>
        </div>

        <div class="glass-top__actions">
          <button
            v-if="canChooseWallpaper"
            type="button"
            class="glass-pill glass-pill--wallpaper"
            :disabled="wallpaperState.loading"
            title="Choose a backdrop image"
            @click="chooseWallpaper"
          >
            <ImagePlus :size="13" :stroke-width="1.5" />
            <span>{{ wallpaperState.loading ? 'LOADING' : wallpaperName }}</span>
          </button>
          <button
            v-if="hasCustomWallpaper"
            type="button"
            class="glass-icon-button"
            title="Reset backdrop"
            aria-label="Reset backdrop"
            @click="resetWallpaper"
          >
            <RotateCcw :size="13" :stroke-width="1.5" />
          </button>
          <span class="glass-top__clock">{{ clock.time }}</span>
        </div>
      </header>

      <nav class="glass-rail glass-surface" aria-label="Module navigation">
        <button
          type="button"
          class="glass-rail__mark"
          title="Dashboard"
          aria-label="Dashboard"
          @click="router.push('/')"
        >
          D
        </button>
        <span class="glass-rail__rule" />
        <button
          v-for="module in MODULES"
          :key="module.id"
          type="button"
          class="glass-rail__item"
          :title="`${module.name} — ${module.nameZh}`"
          :aria-label="module.name"
          @click="openModule(module.id)"
        >
          <component :is="module.icon" :size="16" :stroke-width="1.4" />
        </button>
        <span class="glass-rail__rule" />
        <button
          type="button"
          class="glass-rail__item"
          title="Settings"
          aria-label="Settings"
          @click="router.push('/settings')"
        >
          <Settings :size="16" :stroke-width="1.4" />
        </button>
      </nav>

      <div class="glass-main">
        <RouterLink class="glass-focus glass-surface" :to="modulePath('tasks')">
          <div class="glass-focus__head">
            <div>
              <span class="glass-kicker">TODAY'S FOCUS / 01</span>
              <span class="glass-zh">今日焦点</span>
            </div>
            <span class="glass-chip">IN FLOW</span>
          </div>

          <div class="glass-focus__hero">
            <div class="glass-focus__count">02<span>/ 05</span></div>
            <p>
              把今天的注意力留给真正重要的事。<br />
              其余的一切，都可以晚一点。
            </p>
          </div>

          <ul class="glass-task-list">
            <li v-for="task in todayTasks" :key="task.label" :class="{ 'is-done': task.done }">
              <span class="glass-task-list__check">
                <i v-if="task.done" />
              </span>
              <span>{{ task.label }}</span>
              <span class="glass-task-list__line" />
            </li>
          </ul>

          <div class="glass-focus__foot">
            <span>DAILY THROUGHPUT</span>
            <span class="glass-progress"><i /></span>
            <span>40%</span>
            <span class="glass-open">OPEN TASKS <ArrowUpRight :size="13" :stroke-width="1.5" /></span>
          </div>
        </RouterLink>

        <div class="glass-sub-grid">
          <RouterLink class="glass-sub glass-surface" :to="modulePath('focus')">
            <div class="glass-sub__head">
              <span>FOCUS SESSION / 04</span>
              <span>{{ focusTelemetry.channel }}</span>
            </div>
            <div class="glass-timer-row">
              <strong>25:00</strong>
              <span class="glass-play"><Play :size="12" fill="currentColor" :stroke-width="1" /></span>
            </div>
            <div class="glass-sub__foot">
              <span>READY / DEEP WORK</span>
              <span>{{ focusTelemetry.load }}% LOAD</span>
            </div>
          </RouterLink>

          <RouterLink class="glass-sub glass-surface" :to="modulePath('notes')">
            <div class="glass-sub__head">
              <span>QUICK NOTES / 03</span>
              <span>{{ notesTelemetry.load }}% LOAD</span>
            </div>
            <p class="glass-quote">CAPTURE FIRST,<br />ORGANIZE LATER.</p>
            <div class="glass-sub__foot">
              <span>12 ENTRIES</span>
              <span class="glass-open">OPEN <ArrowUpRight :size="12" :stroke-width="1.5" /></span>
            </div>
          </RouterLink>
        </div>
      </div>

      <aside class="glass-side">
        <RouterLink class="glass-side-card glass-surface" :to="modulePath('focus')">
          <div class="glass-side-card__head">
            <span>DAY BALANCE</span>
            <span>06</span>
          </div>
          <div class="glass-balance">
            <div class="glass-balance__ring">
              <span>72<small>%</small></span>
            </div>
            <div class="glass-balance__copy">
              <strong>6.9 <span>/ 8H</span></strong>
              <p>深度工作与恢复时间保持在一个可持续的节奏里。</p>
              <span>ON TRACK</span>
            </div>
          </div>
        </RouterLink>

        <RouterLink class="glass-side-card glass-surface" :to="modulePath('system')">
          <div class="glass-side-card__head">
            <span>SYSTEM / 06</span>
            <span>LOCAL</span>
          </div>
          <div class="glass-system">
            <div class="glass-system__line"><span>MEMORY</span><strong>47.8%</strong></div>
            <div class="glass-system__line"><span>MODULES</span><strong>06 / 06</strong></div>
            <div class="glass-system__line"><span>THEME</span><strong>GLASS</strong></div>
            <div class="glass-bars">
              <i v-for="bar in 18" :key="bar" :class="{ 'is-hot': bar <= 12 }" />
            </div>
          </div>
          <div class="glass-side-card__foot">
            <span>NODE HEALTHY</span>
            <span>OPEN SYSTEM <ArrowUpRight :size="12" :stroke-width="1.5" /></span>
          </div>
        </RouterLink>

        <div class="glass-side-note">
          <span>LOCAL / NO TELEMETRY</span>
          <span>{{ notesModule?.nameZh }} / {{ focusModule?.nameZh }}</span>
        </div>
      </aside>

      <footer class="glass-dock glass-surface">
        <button
          v-for="module in MODULES"
          :key="module.id"
          type="button"
          class="glass-dock__item"
          @click="openModule(module.id)"
        >
          <span>{{ module.index }}</span>
          <strong>{{ module.name }}</strong>
          <em>{{ telemetryFor(module.id).status }}</em>
        </button>
        <span class="glass-dock__state">
          <i />
          ALL LOCAL
        </span>
      </footer>
    </div>

    <span v-if="wallpaperState.error" class="glass-wallpaper-error">
      {{ wallpaperState.error }}
    </span>
  </section>
</template>

<style scoped>
.glass-dashboard {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: #0b1012;
}

.glass-wallpaper {
  position: absolute;
  inset: -20px;
  background-position: center;
  background-size: cover;
  filter: brightness(0.9) saturate(1.08);
  transition: transform 600ms cubic-bezier(0.2, 0.8, 0.2, 1);
  will-change: transform;
}

.glass-vignette {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, rgb(4 8 9 / 28%) 0, transparent 22%, transparent 74%, rgb(4 8 9 / 46%) 100%),
    radial-gradient(ellipse at 50% 44%, transparent 42%, rgb(4 8 9 / 26%) 100%);
  pointer-events: none;
}

.glass-workbench {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 66px minmax(0, 1fr) 326px;
  grid-template-rows: 54px minmax(0, 1fr) 58px;
  gap: 12px;
  width: 100%;
  height: 100%;
  padding: 14px;
}

.glass-surface {
  border: 1px solid rgb(255 255 255 / 20%);
  background:
    linear-gradient(135deg, rgb(255 255 255 / 10%), rgb(255 255 255 / 2%) 32%, transparent 72%),
    rgb(13 19 21 / 54%);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 22%),
    0 28px 70px rgb(0 0 0 / 28%);
  backdrop-filter: blur(28px) saturate(135%);
  -webkit-backdrop-filter: blur(28px) saturate(135%);
}

.glass-top {
  display: flex;
  grid-column: 1 / 4;
  grid-row: 1 / 2;
  gap: 22px;
  align-items: center;
  min-width: 0;
  padding: 0 17px;
  border-radius: 17px;
}

.glass-brand {
  display: flex;
  flex: 0 0 auto;
  gap: 9px;
  align-items: center;
}

.glass-brand__mark {
  display: grid;
  grid-template-columns: repeat(3, 3px);
  gap: 2px;
}

.glass-brand__mark i {
  width: 3px;
  height: 3px;
  background: rgb(255 255 255 / 34%);
}

.glass-brand__mark i.is-lit {
  background: #eaf3ff;
}

.glass-brand__name {
  color: #f4f7f5;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.19em;
}

.glass-brand__divider {
  color: rgb(255 255 255 / 28%);
}

.glass-brand__sub {
  color: rgb(244 247 245 / 70%);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.glass-brand__gen {
  padding: 2px 5px;
  border: 1px solid rgb(255 255 255 / 22%);
  border-radius: 999px;
  color: rgb(244 247 245 / 50%);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.08em;
}

.glass-top__greeting {
  display: flex;
  flex: 1;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
  color: rgb(244 247 245 / 48%);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.glass-top__greeting strong {
  color: rgb(244 247 245 / 72%);
  font-weight: 400;
}

.glass-top__actions {
  display: flex;
  flex: 0 0 auto;
  gap: 7px;
  align-items: center;
}

.glass-pill,
.glass-icon-button {
  display: flex;
  gap: 7px;
  align-items: center;
  height: 28px;
  border: 1px solid rgb(255 255 255 / 20%);
  background: rgb(255 255 255 / 7%);
  color: rgb(244 247 245 / 72%);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
  transition:
    background-color 160ms var(--ease-out),
    border-color 160ms var(--ease-out);
}

.glass-pill {
  max-width: 210px;
  padding: 0 10px;
  border-radius: 999px;
}

.glass-pill span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.glass-icon-button {
  justify-content: center;
  width: 28px;
  border-radius: 50%;
}

.glass-pill:hover,
.glass-icon-button:hover {
  border-color: rgb(255 255 255 / 40%);
  background: rgb(255 255 255 / 13%);
}

.glass-pill:disabled {
  cursor: wait;
  opacity: 0.55;
}

.glass-top__clock {
  padding-left: 11px;
  border-left: 1px solid rgb(255 255 255 / 19%);
  color: rgb(244 247 245 / 82%);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
}

.glass-rail {
  display: flex;
  grid-column: 1 / 2;
  grid-row: 2 / 3;
  flex-direction: column;
  gap: 5px;
  align-items: center;
  padding: 8px 0;
  border-radius: 19px;
}

.glass-rail__mark,
.glass-rail__item {
  display: grid;
  width: 38px;
  height: 38px;
  color: rgb(244 247 245 / 54%);
  border-radius: 13px;
  place-items: center;
  transition:
    background-color 160ms var(--ease-out),
    color 160ms var(--ease-out);
}

.glass-rail__mark {
  background: rgb(244 247 245 / 90%);
  color: #0d1415;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 600;
}

.glass-rail__item:hover {
  background: rgb(255 255 255 / 11%);
  color: #f4f7f5;
}

.glass-rail__rule {
  width: 20px;
  height: 1px;
  margin: 4px 0;
  background: rgb(255 255 255 / 17%);
}

.glass-main {
  display: grid;
  grid-column: 2 / 3;
  grid-row: 2 / 3;
  grid-template-rows: minmax(0, 1fr) 168px;
  gap: 12px;
  min-width: 0;
  min-height: 0;
}

.glass-focus {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 21px 23px 16px;
  border-radius: 23px;
  transition:
    border-color 200ms var(--ease-out),
    transform 240ms var(--ease-out);
}

.glass-focus:hover {
  border-color: rgb(255 255 255 / 36%);
  transform: translateY(-2px);
}

.glass-focus__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.glass-kicker {
  color: rgb(244 247 245 / 64%);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

.glass-zh {
  margin-left: 8px;
  color: rgb(244 247 245 / 36%);
  font-size: 9px;
}

.glass-chip {
  padding: 4px 8px;
  border: 1px solid rgb(185 210 255 / 35%);
  border-radius: 999px;
  background: rgb(185 210 255 / 10%);
  color: #dbe8ff;
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.glass-focus__hero {
  display: flex;
  flex: 1;
  gap: 32px;
  align-items: flex-end;
  min-height: 0;
  padding: 20px 0 18px;
}

.glass-focus__count {
  color: #f5f7f4;
  font-family: var(--font-display);
  font-size: clamp(86px, 9vw, 132px);
  font-weight: 400;
  letter-spacing: -0.075em;
  line-height: 0.78;
  text-shadow: 0 9px 50px rgb(0 0 0 / 30%);
}

.glass-focus__count span {
  margin-left: 12px;
  color: rgb(244 247 245 / 43%);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0;
}

.glass-focus__hero p {
  max-width: 285px;
  margin: 0 0 5px;
  color: rgb(244 247 245 / 60%);
  font-size: 11px;
  line-height: 1.8;
}

.glass-task-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 0;
  border-top: 1px solid rgb(255 255 255 / 16%);
  list-style: none;
}

.glass-task-list li {
  display: flex;
  gap: 9px;
  align-items: center;
  min-height: 25px;
  border-bottom: 1px solid rgb(255 255 255 / 10%);
  color: rgb(244 247 245 / 66%);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.01em;
}

.glass-task-list li.is-done {
  color: rgb(244 247 245 / 34%);
  text-decoration: line-through;
  text-decoration-color: rgb(244 247 245 / 24%);
}

.glass-task-list__check {
  display: grid;
  flex: 0 0 auto;
  width: 9px;
  height: 9px;
  border: 1px solid rgb(255 255 255 / 38%);
  place-items: center;
}

.glass-task-list__check i {
  width: 4px;
  height: 4px;
  background: #dbe8ff;
}

.glass-task-list__line {
  flex: 1;
  height: 1px;
  margin-left: 5px;
  background: rgb(255 255 255 / 8%);
}

.glass-focus__foot {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: center;
  padding-top: 11px;
  color: rgb(244 247 245 / 42%);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.glass-progress {
  flex: 1;
  max-width: 230px;
  height: 3px;
  overflow: hidden;
  background: rgb(255 255 255 / 13%);
}

.glass-progress i {
  display: block;
  width: 40%;
  height: 100%;
  background: rgb(230 241 255 / 78%);
}

.glass-open {
  display: flex;
  gap: 4px;
  align-items: center;
  margin-left: auto;
  color: rgb(244 247 245 / 72%);
  white-space: nowrap;
}

.glass-sub-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  min-height: 0;
}

.glass-sub {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 13px 15px 11px;
  border-radius: 18px;
  transition:
    border-color 180ms var(--ease-out),
    transform 220ms var(--ease-out);
}

.glass-sub:hover {
  border-color: rgb(255 255 255 / 36%);
  transform: translateY(-2px);
}

.glass-sub__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: rgb(244 247 245 / 45%);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.glass-timer-row {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
}

.glass-timer-row strong {
  color: #f4f7f5;
  font-family: var(--font-display);
  font-size: 38px;
  font-weight: 400;
  letter-spacing: -0.05em;
  line-height: 1;
}

.glass-play {
  display: grid;
  width: 28px;
  height: 28px;
  border: 1px solid rgb(255 255 255 / 38%);
  border-radius: 50%;
  color: #eef4ff;
  background: rgb(255 255 255 / 8%);
  place-items: center;
}

.glass-sub__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: rgb(244 247 245 / 36%);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.06em;
}

.glass-quote {
  flex: 1;
  margin: 0;
  padding-top: 8px;
  color: rgb(244 247 245 / 86%);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1.02;
}

.glass-side {
  display: flex;
  grid-column: 3 / 4;
  grid-row: 2 / 3;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}

.glass-side-card {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  padding: 17px 17px 13px;
  border-radius: 20px;
  transition:
    border-color 180ms var(--ease-out),
    transform 220ms var(--ease-out);
}

.glass-side-card:hover {
  border-color: rgb(255 255 255 / 36%);
  transform: translateY(-2px);
}

.glass-side-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: rgb(244 247 245 / 48%);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.07em;
}

.glass-balance {
  display: flex;
  flex: 1;
  gap: 14px;
  align-items: center;
  padding-top: 9px;
}

.glass-balance__ring {
  position: relative;
  display: grid;
  flex: 0 0 94px;
  width: 94px;
  height: 94px;
  border: 1px solid rgb(255 255 255 / 18%);
  border-radius: 50%;
  background:
    conic-gradient(rgb(232 242 255 / 78%) 0 72%, rgb(255 255 255 / 12%) 72% 100%);
  box-shadow: 0 0 35px rgb(185 210 255 / 8%);
  place-items: center;
}

.glass-balance__ring::before {
  width: 77px;
  height: 77px;
  border-radius: 50%;
  background: rgb(20 27 29 / 92%);
  content: '';
}

.glass-balance__ring span {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #f4f7f5;
  font-family: var(--font-display);
  font-size: 22px;
  letter-spacing: -0.04em;
}

.glass-balance__ring small {
  margin-left: 2px;
  color: rgb(244 247 245 / 45%);
  font-family: var(--font-mono);
  font-size: 6px;
}

.glass-balance__copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.glass-balance__copy strong {
  color: #f4f7f5;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 400;
  letter-spacing: -0.04em;
  line-height: 1;
}

.glass-balance__copy strong span {
  color: rgb(244 247 245 / 45%);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0;
}

.glass-balance__copy p {
  margin: 0;
  color: rgb(244 247 245 / 45%);
  font-size: 9px;
  line-height: 1.6;
}

.glass-balance__copy > span {
  color: #b9d2ff;
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.glass-system {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  gap: 0;
  padding-top: 8px;
}

.glass-system__line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 0;
  border-bottom: 1px solid rgb(255 255 255 / 9%);
  color: rgb(244 247 245 / 40%);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.glass-system__line strong {
  color: rgb(244 247 245 / 74%);
  font-weight: 400;
}

.glass-bars {
  display: flex;
  gap: 3px;
  align-items: flex-end;
  height: 31px;
  padding-top: 12px;
}

.glass-bars i {
  flex: 1;
  height: 35%;
  border-radius: 2px 2px 0 0;
  background: rgb(255 255 255 / 16%);
}

.glass-bars i:nth-child(3n) {
  height: 62%;
}

.glass-bars i:nth-child(4n) {
  height: 82%;
}

.glass-bars i.is-hot {
  background: rgb(185 210 255 / 56%);
}

.glass-side-card__foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  color: rgb(244 247 245 / 35%);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.glass-side-note {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  padding: 0 4px;
  color: rgb(244 247 245 / 36%);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.04em;
}

.glass-dock {
  display: flex;
  grid-column: 1 / 4;
  grid-row: 3 / 4;
  gap: 0;
  align-items: center;
  min-width: 0;
  padding: 0 11px;
  border-radius: 17px;
}

.glass-dock__item {
  display: flex;
  flex: 1;
  gap: 7px;
  align-items: center;
  min-width: 0;
  height: 40px;
  padding: 0 10px;
  border-left: 1px solid rgb(255 255 255 / 13%);
  color: rgb(244 247 245 / 48%);
  text-align: left;
  transition:
    background-color 150ms var(--ease-out),
    color 150ms var(--ease-out);
}

.glass-dock__item:first-child {
  border-left: 0;
}

.glass-dock__item:hover {
  border-radius: 11px;
  background: rgb(255 255 255 / 8%);
  color: #f4f7f5;
}

.glass-dock__item span {
  color: rgb(244 247 245 / 28%);
  font-family: var(--font-mono);
  font-size: 5px;
}

.glass-dock__item strong {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.glass-dock__item em {
  overflow: hidden;
  margin-left: auto;
  color: rgb(244 247 245 / 29%);
  font-family: var(--font-mono);
  font-size: 5px;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.glass-dock__state {
  display: flex;
  flex: 0 0 auto;
  gap: 5px;
  align-items: center;
  padding-left: 15px;
  color: rgb(244 247 245 / 42%);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.05em;
}

.glass-dock__state i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: #b9d2ff;
}

.glass-wallpaper-error {
  position: absolute;
  right: 20px;
  bottom: 17px;
  z-index: 2;
  color: #ffb4ad;
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.04em;
}

@media (max-width: 1180px) {
  .glass-workbench {
    grid-template-columns: 58px minmax(0, 1fr) 282px;
    grid-template-rows: 52px minmax(0, 1fr) 54px;
    gap: 9px;
    padding: 10px;
  }

  .glass-top {
    gap: 13px;
    padding: 0 13px;
  }

  .glass-top__greeting {
    display: none;
  }

  .glass-focus {
    padding: 17px 18px 13px;
  }

  .glass-focus__hero {
    gap: 18px;
  }

  .glass-focus__hero p {
    font-size: 10px;
  }

  .glass-main {
    grid-template-rows: minmax(0, 1fr) 152px;
    gap: 9px;
  }

  .glass-sub-grid {
    gap: 9px;
  }

  .glass-side {
    gap: 9px;
  }

  .glass-balance__ring {
    flex-basis: 78px;
    width: 78px;
    height: 78px;
  }

  .glass-balance__ring::before {
    width: 64px;
    height: 64px;
  }

  .glass-dock__item {
    padding: 0 7px;
  }

  .glass-dock__item em {
    display: none;
  }
}

@media (max-width: 980px) {
  .glass-dashboard {
    overflow: auto;
  }

  .glass-workbench {
    grid-template-columns: 58px minmax(0, 1fr);
    grid-template-rows: auto auto;
    height: auto;
    min-height: 920px;
  }

  .glass-top,
  .glass-dock {
    grid-column: 1 / 3;
  }

  .glass-rail {
    grid-row: 2 / 3;
  }

  .glass-main {
    grid-column: 2 / 3;
    grid-row: 2 / 3;
  }

  .glass-side {
    display: grid;
    grid-column: 1 / 3;
    grid-row: 3 / 4;
    grid-template-columns: 1fr 1fr auto;
  }

  .glass-dock {
    grid-row: 4 / 5;
    overflow-x: auto;
  }

  .glass-side-note {
    display: none;
  }

  .glass-dock__item {
    flex: 0 0 110px;
  }
}
</style>
