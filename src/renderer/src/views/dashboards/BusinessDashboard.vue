<script setup lang="ts">
import { ArrowUpRight, Bell, Play } from '@lucide/vue'
import BalanceRing from '@renderer/components/BalanceRing.vue'
import OrbitArt from '@renderer/components/OrbitArt.vue'
import { MODULES, modulePath } from '@renderer/data/modules'
import { useClock } from '@renderer/composables/useClock'
import { useTodoBrowseMode } from '@renderer/features/todo/browse-mode'
import { useTodoStore } from '@renderer/features/todo/store'
import { useAppearance } from '@renderer/stores/appearance'
import DashboardSummaryWidget from './widgets/DashboardSummaryWidget.vue'

const { clock } = useClock()
const { state } = useAppearance()
const { stats: todoStats } = useTodoStore()
const { setMode } = useTodoBrowseMode()

const moduleLinks = MODULES.slice(0, 6)
const recentFiles = ['Q4_STRATEGY.MD', 'DITTO_UI.FIG', 'INBOX_05.TXT']
</script>

<template>
  <section class="dashboard-view">
    <div class="view-bar">
      <div class="view-bar__identity">
        <span class="view-bar__index">01</span>
        <span class="view-bar__title">DASHBOARD</span>
        <span class="view-bar__sep">/</span>
        <span class="view-bar__sub">PERSONAL COMMAND CENTER</span>
      </div>
      <div class="view-bar__status">
        <span class="live-dot" />
        <span>SYNCED {{ clock.time }}</span>
        <span class="view-bar__sep">/</span>
        <span class="view-bar__sub">{{ state.themeId }}.{{ state.mode }}</span>
      </div>
    </div>

    <div class="dashboard-grid">
      <RouterLink
        class="tile tile--task-focus"
        :to="modulePath('tasks')"
        aria-label="Open Today Brief in Kanban"
        @click="setMode('kanban')"
      >
        <OrbitArt class="focus-orbit" variant="quadrant" />
        <DashboardSummaryWidget id="tasks-brief" variant="business" />
      </RouterLink>

      <RouterLink class="tile tile--tasks" :to="modulePath('tasks')">
        <div class="tile-head">
          <div class="tile-heading">
            <span class="tile-kicker">COMPLETED TASKS</span>
            <span class="tile-zh">累计完成</span>
          </div>
          <div class="tile-head-right">
            <span class="tile-index">02</span>
            <ArrowUpRight class="tile-arrow" :size="14" :stroke-width="1.5" />
          </div>
        </div>
        <div class="tasks-main">
          <span class="tasks-number">{{ todoStats.done }}</span>
          <span class="tasks-total">/ {{ todoStats.total }}</span>
        </div>
        <div class="tasks-foot">
          <span>COMPLETION</span>
          <span>{{ todoStats.completion }}%</span>
        </div>
        <div class="tasks-track"><span :style="{ width: `${todoStats.completion}%` }" /></div>
      </RouterLink>

      <RouterLink class="tile tile--notes" :to="modulePath('notes')">
        <OrbitArt class="notes-orbit" variant="quadrant" />
        <div class="tile-head">
          <div class="tile-heading">
            <span class="tile-kicker">QUICK NOTES</span>
            <span class="tile-zh">快速笔记</span>
          </div>
          <div class="tile-head-right">
            <span class="tile-index">03</span>
            <ArrowUpRight class="tile-arrow" :size="14" :stroke-width="1.5" />
          </div>
        </div>

        <div class="notes-body">
          <p class="notes-quote">CAPTURE<br />FIRST,<br /><span>ORGANIZE</span><br />LATER.</p>
          <p class="notes-copy">灵感、片段与未完成的想法，<br />先收进来再说。</p>
        </div>

        <div class="notes-foot">
          <span>12 ENTRIES</span>
          <span class="notes-dots">
            <i class="is-filled" /><i class="is-filled" /><i class="is-filled" /><i /><i />
          </span>
          <span class="notes-link">OPEN NOTES <ArrowUpRight :size="12" :stroke-width="1.6" /></span>
        </div>
      </RouterLink>

      <RouterLink class="tile tile--timer" :to="modulePath('focus')">
        <div class="tile-head">
          <div class="tile-heading">
            <span class="tile-kicker">FOCUS TIMER</span>
            <span class="tile-zh">专注会话</span>
          </div>
          <div class="tile-head-right">
            <span class="tile-index">04</span>
            <ArrowUpRight class="tile-arrow" :size="14" :stroke-width="1.5" />
          </div>
        </div>
        <div class="timer-main">
          <span class="timer-value">25:00</span>
          <span class="timer-action" aria-hidden="true">
            <Play :size="11" fill="currentColor" :stroke-width="1" />
          </span>
        </div>
        <div class="timer-foot">
          <span>READY / DEEP WORK</span>
          <span>25 MIN</span>
        </div>
      </RouterLink>

      <RouterLink class="tile tile--files" :to="modulePath('files')">
        <div class="tile-head">
          <div class="tile-heading">
            <span class="tile-kicker">RECENT FILES</span>
            <span class="tile-zh">最近文件</span>
          </div>
          <div class="tile-head-right">
            <span class="tile-index">05</span>
            <ArrowUpRight class="tile-arrow" :size="14" :stroke-width="1.5" />
          </div>
        </div>
        <div class="files-count">24</div>
        <div class="files-list">
          <span v-for="file in recentFiles" :key="file" class="files-row">
            <i />
            {{ file }}
          </span>
        </div>
      </RouterLink>

      <RouterLink class="tile tile--reminders" :to="modulePath('reminders')">
        <div class="tile-head">
          <div class="tile-heading">
            <span class="tile-kicker">NEXT REMINDER</span>
            <span class="tile-zh">下一项提醒</span>
          </div>
          <div class="tile-head-right">
            <span class="tile-index">02</span>
            <ArrowUpRight class="tile-arrow" :size="14" :stroke-width="1.5" />
          </div>
        </div>
        <div class="reminder-body">
          <div>
            <div class="reminder-time">00:42</div>
            <span class="reminder-caption">DEEP WORK / 25 MIN SESSION</span>
          </div>
          <span class="reminder-icon">
            <Bell :size="18" :stroke-width="1.2" />
          </span>
        </div>
        <div class="reminder-foot">
          <span>03 UPCOMING</span>
          <span class="mini-bars"><i /><i /><i /><i /><i /></span>
        </div>
      </RouterLink>

      <article class="tile tile--matrix">
        <div class="tile-head">
          <div class="tile-heading">
            <span class="tile-kicker">MODULE MATRIX</span>
            <span class="tile-zh">扩展模块</span>
          </div>
          <RouterLink class="matrix-all" to="/modules">
            ALL <ArrowUpRight :size="11" :stroke-width="1.5" />
          </RouterLink>
        </div>
        <div class="matrix-grid">
          <RouterLink
            v-for="module in moduleLinks"
            :key="module.id"
            class="matrix-item"
            :to="modulePath(module.id)"
          >
            <span class="matrix-icon">
              <component :is="module.icon" :size="13" :stroke-width="1.4" />
            </span>
            <span class="matrix-copy">
              <span class="matrix-name">{{ module.name }}</span>
              <span class="matrix-zh">{{ module.nameZh }}</span>
            </span>
            <span class="matrix-state" />
          </RouterLink>
        </div>
      </article>

      <article class="tile tile--balance">
        <div class="tile-head">
          <div class="tile-heading">
            <span class="tile-kicker">DAY BALANCE</span>
            <span class="tile-zh">今日节奏</span>
          </div>
          <div class="tile-head-right">
            <span class="tile-index">06</span>
          </div>
        </div>
        <div class="balance-body">
          <BalanceRing :value="72" :size="128">
            <span class="ring-value">72<span>%</span></span>
            <span class="ring-label">BALANCE</span>
          </BalanceRing>
          <div class="balance-copy">
            <span class="balance-kicker">FOCUS / REST RATIO</span>
            <span class="balance-number">6.9<span>/ 8H</span></span>
            <p>深度工作与恢复时间保持在一个可持续的节奏里。</p>
            <span class="balance-state">ON TRACK</span>
          </div>
        </div>
      </article>

      <RouterLink class="tile tile--library" to="/modules">
        <div class="library-main">
          <span class="library-kicker">CUSTOM DASHBOARD / MODULE LIBRARY</span>
          <span class="library-title">MAKE THE DESK YOURS.</span>
          <span class="library-sub">06 个模块已安装 · 无限扩展的桌面工作台</span>
        </div>
        <div class="library-side">
          <span class="library-count">06 <i>/</i> INSTALLED</span>
          <span class="library-action">
            OPEN LIBRARY
            <span class="library-arrow"><ArrowUpRight :size="16" :stroke-width="1.4" /></span>
          </span>
        </div>
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.dashboard-view {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  padding: 12px var(--page-pad) var(--page-pad);
  overflow: auto;
}

.view-bar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  height: 21px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  white-space: nowrap;
}

.view-bar__identity,
.view-bar__status {
  display: flex;
  gap: 8px;
  align-items: center;
}

.view-bar__index {
  color: var(--accent);
}

.view-bar__title {
  color: var(--text-soft);
}

.view-bar__sep {
  color: var(--line-strong);
}

.view-bar__sub {
  color: var(--text-faint);
}

.live-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--success);
  animation: live-pulse 2.6s ease-in-out infinite;
}

.dashboard-grid {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(138px, 1fr)) 108px;
  gap: var(--gap);
  min-height: 0;
}

.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 15px 16px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
  animation: tile-in 560ms var(--ease-snap) both;
  transition:
    border-color 200ms var(--ease-out),
    background-color 200ms var(--ease-out),
    transform 200ms var(--ease-out);
}

.tile:hover {
  border-color: var(--line-strong);
}

a.tile:hover {
  background: var(--surface-hover);
  transform: translateY(-1px);
}

.tile:nth-child(2) {
  animation-delay: 45ms;
}

.tile:nth-child(3) {
  animation-delay: 90ms;
}

.tile:nth-child(4) {
  animation-delay: 135ms;
}

.tile:nth-child(5) {
  animation-delay: 180ms;
}

.tile:nth-child(6) {
  animation-delay: 225ms;
}

.tile:nth-child(7) {
  animation-delay: 270ms;
}

.tile:nth-child(8) {
  animation-delay: 315ms;
}

.tile:nth-child(9) {
  animation-delay: 360ms;
}

.tile-head {
  position: relative;
  z-index: 2;
  display: flex;
  flex: 0 0 auto;
  align-items: flex-start;
  justify-content: space-between;
  min-height: 26px;
}

.tile-heading {
  display: flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}

.tile-kicker {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.14em;
  line-height: 1.4;
  white-space: nowrap;
}

.tile-zh {
  color: var(--text-faint);
  font-size: 9px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.tile-head-right {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
}

.tile-index {
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
}

.tile-arrow {
  opacity: 0;
  transform: translate(-2px, 2px);
  transition:
    opacity 180ms var(--ease-out),
    transform 220ms var(--ease-snap);
}

a.tile:hover .tile-arrow {
  opacity: 1;
  transform: translate(0, 0);
}

.focus-orbit {
  right: -74px;
  bottom: -98px;
  width: 330px;
  height: 330px;
  color: var(--on-accent);
  opacity: 0.62;
}

.tile--task-focus {
  grid-column: 1 / 5;
  grid-row: 1 / 3;
  padding: 0;
  border-color: var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
}

a.tile--task-focus:hover {
  border-color: var(--accent);
  background: var(--surface-hover);
}

.tile--task-focus .focus-orbit {
  z-index: 0;
  opacity: 0.12;
}

.tile--task-focus :deep(.dashboard-brief) {
  --db-fg: var(--on-accent);
  --db-soft: color-mix(in srgb, var(--on-accent) 88%, transparent);
  --db-muted: color-mix(in srgb, var(--on-accent) 68%, transparent);
  --db-faint: color-mix(in srgb, var(--on-accent) 48%, transparent);
  --db-accent: var(--on-accent);
  padding: 16px;
}

.tile--task-focus :deep(.task-focus-widget) {
  position: relative;
  z-index: 1;
}

.tile--task-focus :deep(.task-focus-widget__kicker) {
  color: var(--on-accent);
}

.tile--task-focus :deep(.task-focus-widget__zh),
.tile--task-focus :deep(.task-focus-widget__open) {
  color: color-mix(in srgb, var(--on-accent) 62%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__metrics div) {
  border-color: color-mix(in srgb, var(--on-accent) 18%, transparent);
  background: color-mix(in srgb, var(--on-accent) 8%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__metrics span) {
  color: color-mix(in srgb, var(--on-accent) 60%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__metrics strong),
.tile--task-focus :deep(.task-focus-widget__metrics .is-overdue strong),
.tile--task-focus :deep(.task-focus-widget__metrics .is-today strong),
.tile--task-focus :deep(.task-focus-widget__metrics .is-start strong),
.tile--task-focus :deep(.task-focus-widget__metrics .is-done strong) {
  color: var(--on-accent);
}

.tile--task-focus :deep(.task-focus-widget__list) {
  border-top-color: color-mix(in srgb, var(--on-accent) 18%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__item) {
  border-bottom-color: color-mix(in srgb, var(--on-accent) 12%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__priority) {
  border-color: color-mix(in srgb, var(--on-accent) 32%, transparent);
  color: color-mix(in srgb, var(--on-accent) 68%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__priority.is-high) {
  border-color: color-mix(in srgb, var(--on-accent) 56%, transparent);
  color: var(--on-accent);
}

.tile--task-focus :deep(.task-focus-widget__priority.is-low) {
  color: color-mix(in srgb, var(--on-accent) 52%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__copy strong) {
  color: var(--on-accent);
}

.tile--task-focus :deep(.task-focus-widget__copy span) {
  color: color-mix(in srgb, var(--on-accent) 58%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__empty) {
  border-top-color: color-mix(in srgb, var(--on-accent) 18%, transparent);
  color: color-mix(in srgb, var(--on-accent) 60%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__empty strong) {
  color: var(--on-accent);
}

.tile--task-focus :deep(.task-focus-widget__action) {
  color: var(--on-accent);
}

.tile--task-focus :deep(.task-focus-widget__foot > span),
.tile--task-focus :deep(.task-focus-widget__foot .task-focus-widget__action) {
  color: color-mix(in srgb, var(--on-accent) 56%, transparent);
}

.tile--task-focus :deep(.task-focus-widget__foot .task-focus-widget__action) {
  color: var(--on-accent);
}

.tile--focus {
  grid-column: 1 / 5;
  grid-row: 1 / 3;
  gap: 0;
  padding: 18px;
  border-color: var(--accent-fill);
  background:
    linear-gradient(
      142deg,
      color-mix(in srgb, var(--accent-fill) 92%, var(--on-accent) 8%),
      var(--accent-fill) 74%
    );
  color: var(--on-accent);
}

.tile--focus:hover {
  border-color: var(--accent);
  background:
    linear-gradient(
      142deg,
      color-mix(in srgb, var(--accent-fill-hover) 92%, var(--on-accent) 8%),
      var(--accent-fill-hover) 74%
    );
}

.tile--focus .tile-kicker,
.tile--focus .tile-zh,
.tile--focus .tile-index {
  color: color-mix(in srgb, var(--on-accent) 58%, transparent);
}

.focus-main {
  position: relative;
  z-index: 2;
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  padding: 12px 0 14px;
}

.focus-number {
  display: flex;
  gap: 10px;
  align-items: baseline;
  font-family: var(--font-display);
  font-size: clamp(78px, 8.4vw, 116px);
  font-weight: 400;
  letter-spacing: -0.065em;
  line-height: 0.82;
}

.focus-total {
  color: color-mix(in srgb, var(--on-accent) 52%, transparent);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.01em;
}

.focus-caption {
  margin-top: 14px;
  color: color-mix(in srgb, var(--on-accent) 55%, transparent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
}

.focus-progress {
  position: relative;
  z-index: 2;
  display: flex;
  gap: 4px;
  height: 5px;
  margin-top: 2px;
}

.focus-progress span {
  flex: 1;
  background: color-mix(in srgb, var(--on-accent) 17%, transparent);
}

.focus-progress span.is-filled {
  background: var(--on-accent);
}

.focus-progress-meta {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 0 15px;
  color: color-mix(in srgb, var(--on-accent) 52%, transparent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.focus-chart {
  position: relative;
  z-index: 2;
  display: flex;
  flex: 0 0 92px;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid color-mix(in srgb, var(--on-accent) 18%, transparent);
}

.focus-chart-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: color-mix(in srgb, var(--on-accent) 54%, transparent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.focus-chart-head span:last-child {
  color: var(--on-accent);
}

.tile--tasks {
  grid-column: 5 / 9;
  grid-row: 1 / 2;
}

.tasks-main {
  display: flex;
  flex: 1;
  gap: 9px;
  align-items: baseline;
  padding-top: 4px;
}

.tasks-number {
  font-family: var(--font-display);
  font-size: clamp(52px, 4.8vw, 68px);
  font-weight: 400;
  letter-spacing: -0.055em;
  line-height: 0.92;
}

.tasks-total {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
}

.tasks-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 7px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.tasks-track {
  height: 3px;
  background: var(--line);
}

.tasks-track span {
  display: block;
  width: 75%;
  height: 100%;
  background: var(--accent);
}

.tile--notes {
  grid-column: 9 / 13;
  grid-row: 1 / 3;
  gap: 0;
  border-color: var(--accent-fill);
  background: var(--accent-fill);
  color: var(--on-accent);
}

.tile--notes:hover {
  border-color: var(--accent);
  background: var(--accent-fill-hover);
}

.tile--notes .tile-kicker,
.tile--notes .tile-zh,
.tile--notes .tile-index {
  color: color-mix(in srgb, var(--on-accent) 56%, transparent);
}

.notes-orbit {
  right: -58px;
  bottom: -70px;
  width: 340px;
  height: 340px;
  color: var(--on-accent);
  opacity: 0.6;
}

.notes-body {
  position: relative;
  z-index: 2;
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  gap: 26px;
  padding: 20px 0;
}

.notes-quote {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(27px, 2.5vw, 37px);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 0.98;
}

.notes-quote span {
  color: color-mix(in srgb, var(--on-accent) 46%, transparent);
}

.notes-copy {
  margin: 0;
  color: color-mix(in srgb, var(--on-accent) 58%, transparent);
  font-size: 11px;
  letter-spacing: 0.02em;
  line-height: 1.7;
}

.notes-foot {
  position: relative;
  z-index: 2;
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding-top: 11px;
  border-top: 1px solid color-mix(in srgb, var(--on-accent) 20%, transparent);
  color: color-mix(in srgb, var(--on-accent) 56%, transparent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.notes-dots {
  display: flex;
  gap: 3px;
  margin-right: auto;
}

.notes-dots i {
  width: 3px;
  height: 3px;
  border: 1px solid color-mix(in srgb, var(--on-accent) 45%, transparent);
  border-radius: 50%;
}

.notes-dots i.is-filled {
  border-color: var(--on-accent);
  background: var(--on-accent);
}

.notes-link {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--on-accent);
  white-space: nowrap;
}

.tile--timer {
  grid-column: 5 / 7;
  grid-row: 2 / 3;
}

.timer-main {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  padding-top: 9px;
}

.timer-value {
  font-family: var(--font-display);
  font-size: clamp(32px, 3.1vw, 43px);
  font-weight: 400;
  letter-spacing: -0.045em;
  line-height: 1;
}

.timer-action {
  display: grid;
  width: 27px;
  height: 27px;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
  color: var(--accent);
  place-items: center;
  transition:
    background-color 160ms var(--ease-out),
    color 160ms var(--ease-out);
}

a.tile--timer:hover .timer-action {
  background: var(--accent);
  color: var(--on-accent);
}

.timer-foot {
  display: flex;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.tile--files {
  grid-column: 7 / 9;
  grid-row: 2 / 3;
}

.files-count {
  padding-top: 2px;
  font-family: var(--font-display);
  font-size: clamp(38px, 3.4vw, 48px);
  font-weight: 400;
  letter-spacing: -0.05em;
  line-height: 1;
}

.files-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: flex-end;
  gap: 3px;
  padding-top: 6px;
}

.files-row {
  display: flex;
  gap: 6px;
  align-items: center;
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.files-row i {
  flex: 0 0 auto;
  width: 3px;
  height: 3px;
  background: var(--line-strong);
}

.tile--reminders {
  grid-column: 1 / 4;
  grid-row: 3 / 4;
}

.reminder-body {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 0;
}

.reminder-time {
  font-family: var(--font-display);
  font-size: clamp(39px, 3.6vw, 52px);
  font-weight: 400;
  letter-spacing: -0.045em;
  line-height: 1;
}

.reminder-caption {
  display: block;
  padding-top: 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.reminder-icon {
  display: grid;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  border: 1px solid var(--line);
  border-radius: 50%;
  color: var(--text-muted);
  place-items: center;
}

.reminder-foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.mini-bars {
  display: flex;
  gap: 2px;
  align-items: flex-end;
  height: 12px;
}

.mini-bars i {
  width: 2px;
  background: var(--line-strong);
}

.mini-bars i:nth-child(1) {
  height: 4px;
}

.mini-bars i:nth-child(2) {
  height: 7px;
}

.mini-bars i:nth-child(3) {
  height: 11px;
}

.mini-bars i:nth-child(4) {
  height: 8px;
}

.mini-bars i:nth-child(5) {
  height: 5px;
}

.tile--matrix {
  grid-column: 4 / 9;
  grid-row: 3 / 4;
}

.matrix-all {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
  transition: color 160ms var(--ease-out);
}

.matrix-all:hover {
  color: var(--accent);
}

.matrix-grid {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding-top: 8px;
}

.matrix-item {
  position: relative;
  display: flex;
  gap: 7px;
  align-items: center;
  min-width: 0;
  padding: 0 7px;
  border: 1px solid var(--line-soft);
  transition:
    border-color 160ms var(--ease-out),
    background-color 160ms var(--ease-out);
}

.matrix-item:hover {
  border-color: var(--line-strong);
  background: var(--surface-hover);
}

.matrix-icon {
  display: grid;
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  color: var(--text-muted);
  place-items: center;
}

.matrix-item:hover .matrix-icon {
  color: var(--accent);
}

.matrix-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.matrix-name {
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 10px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.matrix-zh {
  overflow: hidden;
  color: var(--text-faint);
  font-size: 8px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.matrix-state {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--line-strong);
}

.matrix-item:hover .matrix-state {
  background: var(--accent);
}

.tile--balance {
  grid-column: 9 / 13;
  grid-row: 3 / 4;
}

.balance-body {
  display: flex;
  flex: 1;
  gap: 12px;
  align-items: center;
  min-width: 0;
}

.balance-body :deep(.ring) {
  flex: 0 0 118px;
  width: 118px !important;
  height: 118px !important;
}

.ring-value {
  font-family: var(--font-display);
  font-size: 31px;
  font-weight: 400;
  letter-spacing: -0.05em;
  line-height: 1;
}

.ring-value span {
  margin-left: 1px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
}

.ring-label {
  margin-top: 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.12em;
}

.balance-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.balance-kicker {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.balance-number {
  padding: 3px 0 4px;
  font-family: var(--font-display);
  font-size: 30px;
  font-weight: 400;
  letter-spacing: -0.045em;
  line-height: 1;
}

.balance-number span {
  margin-left: 4px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
}

.balance-copy p {
  max-width: 190px;
  margin: 0 0 4px;
  color: var(--text-muted);
  font-size: 9px;
  line-height: 1.55;
}

.balance-state {
  color: var(--success);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.tile--library {
  display: flex;
  grid-column: 1 / 13;
  grid-row: 4 / 5;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 0 22px;
  border-color: var(--warm);
  background: var(--warm);
  color: var(--warm-ink);
}

.tile--library:hover {
  border-color: var(--warm-ink);
  background: var(--warm-hover);
}

.library-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.library-kicker {
  color: var(--warm-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.13em;
}

.library-title {
  font-family: var(--font-display);
  font-size: clamp(23px, 2.4vw, 32px);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 1;
}

.library-sub {
  color: var(--warm-muted);
  font-size: 9px;
  letter-spacing: 0.02em;
}

.library-side {
  display: flex;
  gap: 28px;
  align-items: center;
}

.library-count {
  color: var(--warm-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.library-count i {
  font-style: normal;
  opacity: 0.45;
}

.library-action {
  display: flex;
  gap: 12px;
  align-items: center;
  color: var(--warm-ink);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  white-space: nowrap;
}

.library-arrow {
  display: grid;
  width: 33px;
  height: 33px;
  border: 1px solid color-mix(in srgb, var(--warm-ink) 45%, transparent);
  border-radius: 50%;
  place-items: center;
  transition:
    background-color 180ms var(--ease-out),
    color 180ms var(--ease-out),
    transform 220ms var(--ease-snap);
}

.tile--library:hover .library-arrow {
  background: var(--warm-ink);
  color: var(--warm);
  transform: translate(2px, -2px);
}

@keyframes tile-in {
  from {
    opacity: 0;
    transform: translateY(9px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes live-pulse {
  0%,
  100% {
    opacity: 1;
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--success) 25%, transparent);
  }
  50% {
    opacity: 0.6;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--success) 0%, transparent);
  }
}

@media (max-width: 1240px) {
  .tile-zh {
    display: none;
  }

  .balance-copy p {
    display: none;
  }

  .notes-copy {
    font-size: 10px;
  }

  .library-sub {
    display: none;
  }
}

@media (max-width: 1040px) {
  .dashboard-grid {
    grid-template-columns: repeat(8, minmax(0, 1fr));
    grid-template-rows: repeat(5, minmax(150px, 1fr)) 104px;
  }

  .tile--focus {
    grid-column: 1 / 4;
    grid-row: 1 / 3;
  }

  .tile--tasks {
    grid-column: 4 / 6;
    grid-row: 1 / 2;
  }

  .tile--notes {
    grid-column: 6 / 9;
    grid-row: 1 / 3;
  }

  .tile--timer {
    grid-column: 4 / 6;
    grid-row: 2 / 3;
  }

  .tile--files {
    display: none;
  }

  .tile--reminders {
    grid-column: 1 / 3;
    grid-row: 3 / 4;
  }

  .tile--matrix {
    grid-column: 3 / 9;
    grid-row: 3 / 4;
  }

  .tile--balance {
    grid-column: 1 / 4;
    grid-row: 4 / 5;
  }

  .tile--library {
    grid-column: 1 / 9;
    grid-row: 5 / 6;
  }

  .balance-copy p {
    display: block;
  }
}
</style>
