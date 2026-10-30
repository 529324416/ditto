<script setup lang="ts">
import { computed, type Component } from 'vue'
import { AlertTriangle, Check, CircleAlert, Info, X } from '@lucide/vue'
import type { NoticeLevel } from '@shared/notices'
import { dismissNotice, useNotices } from '@renderer/stores/notices'

const notices = useNotices()
const active = computed(() => notices.active)

const icons: Record<NoticeLevel, Component> = {
  info: Info,
  success: Check,
  warning: AlertTriangle,
  error: CircleAlert
}
const labels: Record<NoticeLevel, string> = {
  info: 'INFO',
  success: 'DONE',
  warning: 'WARNING',
  error: 'ERROR'
}

const icon = computed(() => (active.value ? icons[active.value.level] : Info))
const levelLabel = computed(() => (active.value ? labels[active.value.level] : 'INFO'))
const role = computed(() => (active.value?.level === 'error' ? 'alert' : 'status'))
</script>

<template>
  <Teleport to="body">
    <div class="notice-host" aria-live="polite">
      <Transition name="notice">
        <article
          v-if="active"
          :key="active.id"
          class="notice-box"
          :class="`is-${active.level}`"
          :role="role"
        >
          <span class="notice-box__icon" aria-hidden="true">
            <component :is="icon" :size="15" :stroke-width="1.8" />
          </span>

          <div class="notice-box__body">
            <div class="notice-box__meta">
              <span class="notice-box__source">{{ active.source.toUpperCase() }}</span>
              <span class="notice-box__level">{{ levelLabel }}</span>
            </div>
            <strong class="notice-box__title">{{ active.title }}</strong>
            <p v-if="active.message" class="notice-box__message">{{ active.message }}</p>
          </div>

          <button
            type="button"
            class="notice-box__close"
            aria-label="Dismiss notice"
            @click="dismissNotice(active.id)"
          >
            <X :size="13" :stroke-width="1.6" />
          </button>

          <span class="notice-box__progress" aria-hidden="true" />
        </article>
      </Transition>
    </div>
  </Teleport>
</template>

<style scoped>
.notice-host {
  position: fixed;
  top: calc(var(--header-height) + 14px);
  right: 18px;
  z-index: 300;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  width: min(380px, calc(100vw - 32px));
  pointer-events: none;
}

.notice-box {
  --notice-tone: var(--accent);
  position: relative;
  display: grid;
  grid-template-columns: 30px minmax(0, 1fr) 22px;
  gap: 10px;
  width: 100%;
  padding: 11px 11px 11px 12px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--line-strong) 68%, var(--notice-tone) 32%);
  border-left: 3px solid var(--notice-tone);
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--surface-raised) 94%, var(--notice-tone) 6%);
  box-shadow: var(--shadow-popover);
  color: var(--text);
  pointer-events: auto;
}

.notice-box.is-success {
  --notice-tone: var(--success);
}

.notice-box.is-warning {
  --notice-tone: color-mix(in srgb, var(--warm, var(--accent)) 65%, var(--danger) 35%);
}

.notice-box.is-error {
  --notice-tone: var(--danger);
}

.notice-box__icon {
  display: grid;
  width: 30px;
  height: 30px;
  border: 1px solid color-mix(in srgb, var(--notice-tone) 38%, transparent);
  border-radius: var(--radius-control);
  background: color-mix(in srgb, var(--notice-tone) 12%, transparent);
  color: var(--notice-tone);
  place-items: center;
}

.notice-box__body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.notice-box__meta {
  display: flex;
  gap: 8px;
  align-items: center;
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  line-height: 1.2;
  white-space: nowrap;
}

.notice-box__source {
  overflow: hidden;
  color: var(--text-muted);
  text-overflow: ellipsis;
}

.notice-box__level {
  flex: 0 0 auto;
  padding-left: 8px;
  border-left: 1px solid var(--line);
  color: var(--notice-tone);
}

.notice-box__title {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.01em;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notice-box__message {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 11.5px;
  line-height: 1.5;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.notice-box__close {
  display: grid;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--text-faint);
  cursor: pointer;
  place-items: center;
}

.notice-box__close:hover {
  background: var(--surface-sunken);
  color: var(--text);
}

.notice-box__progress {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 2px;
  background: var(--notice-tone);
  transform-origin: left;
  animation: notice-countdown 2000ms linear forwards;
}

.notice-enter-active,
.notice-leave-active {
  transition:
    opacity 160ms var(--ease-out),
    transform 220ms var(--ease-out);
}

.notice-enter-from,
.notice-leave-to {
  opacity: 0;
  transform: translate3d(12px, -5px, 0) scale(0.98);
}

@keyframes notice-countdown {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}

/* Theme-specific surface cues; layout and color still come from semantic tokens. */
:global([data-theme='hangar']) .notice-box {
  border-color: var(--hg-hair-strong);
  border-left-color: var(--notice-tone);
}

:global([data-theme='ledger']) .notice-box {
  border-color: color-mix(in srgb, var(--line-strong) 50%, var(--notice-tone) 50%);
}

:global([data-theme='scifi']) .notice-box__title {
  letter-spacing: 0.04em;
}

@media (prefers-reduced-motion: reduce) {
  .notice-enter-active,
  .notice-leave-active {
    transition: none;
  }

  .notice-box__progress {
    animation: none;
  }
}
</style>
