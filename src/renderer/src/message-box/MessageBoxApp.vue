<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import {
  AlarmClock,
  AlertTriangle,
  Check,
  CircleAlert,
  Copy,
  Info,
  Languages,
  MessageSquare,
  Sparkles,
  X
} from '@lucide/vue'
import type { MessageBoxIconId, MessageBoxRecord } from '@shared/message-box'

const props = defineProps<{ record: MessageBoxRecord }>()

const ICONS: Record<MessageBoxIconId, Component> = {
  info: Info,
  success: Check,
  warning: AlertTriangle,
  error: CircleAlert,
  translate: Languages,
  alarm: AlarmClock,
  message: MessageSquare,
  ditto: Sparkles
}

const icon = computed(() => ICONS[props.record.icon] ?? Info)
const fallbackTitle = computed(() => props.record.title || props.record.tag)
const leaving = ref(false)
const copiedId = ref('')
let unsubscribe: (() => void) | null = null
let copiedTimer: ReturnType<typeof setTimeout> | null = null

const style = computed<Record<string, string>>(() => {
  const appearance = props.record.appearance
  const background = appearance.background
  const percent = Math.round(background.alpha * 100)
  const backgroundValue =
    background.type === 'solid'
      ? `color-mix(in srgb, ${background.color} ${percent}%, transparent)`
      : `linear-gradient(${background.angle}deg, color-mix(in srgb, ${background.from} ${percent}%, transparent), color-mix(in srgb, ${background.to} ${percent}%, transparent))`
  return {
    '--mb-radius': `${appearance.radius}px`,
    '--mb-padding': `${appearance.padding}px`,
    '--mb-content-padding': `${appearance.contentPadding}px`,
    '--mb-gap': `${appearance.gap}px`,
    '--mb-bg': backgroundValue,
    '--mb-title': appearance.titleColor,
    '--mb-body': appearance.bodyColor,
    '--mb-muted': appearance.mutedColor,
    '--mb-accent': appearance.accentColor,
    '--mb-font-display': appearance.fontDisplay || 'var(--font-display)',
    '--mb-font-body': appearance.fontBody || 'var(--font-body)',
    '--mb-font-mono': appearance.fontMono || 'var(--font-mono)',
    '--mb-title-size': `${appearance.titleSize}px`,
    '--mb-body-size': `${appearance.bodySize}px`,
    '--mb-shadow': `${appearance.shadow.x}px ${appearance.shadow.y}px ${appearance.shadow.blur}px ${appearance.shadow.color}`,
    '--mb-animation': `${appearance.animation.durationMs}ms`
  }
})

const animationClass = computed(() =>
  leaving.value
    ? `is-leave-${props.record.appearance.animation.exit}`
    : `is-enter-${props.record.appearance.animation.enter}`
)

async function runAction(actionId: string): Promise<void> {
  const result = await window.ditto!.messageBox.action(props.record.id, actionId)
  if (!result.ok) return
  const action = props.record.actions.find((entry) => entry.id === actionId)
  if (action?.kind !== 'copy') return
  copiedId.value = actionId
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copiedId.value = ''
  }, 1400)
}

async function close(): Promise<void> {
  await window.ditto!.messageBox.dismiss(props.record.id)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.record.closable) void close()
}

onMounted(async () => {
  unsubscribe = window.ditto!.messageBox.onClosing((id) => {
    if (id === props.record.id) leaving.value = true
  })
  window.addEventListener('keydown', onKeydown)
  await nextTick()
  requestAnimationFrame(() => {
    void window.ditto!.messageBox.ready(props.record.id)
  })
})

onBeforeUnmount(() => {
  unsubscribe?.()
  window.removeEventListener('keydown', onKeydown)
  if (copiedTimer) clearTimeout(copiedTimer)
})
</script>

<template>
  <article
    class="message-box"
    :class="[`is-${record.tone}`, animationClass, { 'is-leaving': leaving }]"
    :style="style"
    role="status"
    aria-live="polite"
  >
    <header v-if="record.titlebar" class="message-box__head">
      <span class="message-box__icon" aria-hidden="true">
        <component :is="icon" :size="15" :stroke-width="1.8" />
      </span>
      <strong class="message-box__title">{{ fallbackTitle }}</strong>
      <span class="message-box__source">{{ record.source }} · {{ record.tag }}</span>
      <button
        v-if="record.closable"
        type="button"
        class="message-box__close"
        aria-label="Close message box"
        @click="close"
      >
        <X :size="13" :stroke-width="1.8" />
      </button>
    </header>

    <div class="message-box__body">
      <div v-if="!record.titlebar" class="message-box__hero">
        <span class="message-box__icon is-large" aria-hidden="true">
          <component :is="icon" :size="18" :stroke-width="1.7" />
        </span>
        <div class="message-box__hero-copy">
          <strong class="message-box__title">{{ fallbackTitle }}</strong>
          <span class="message-box__meta">{{ record.source }} · {{ record.tag }}</span>
        </div>
        <button
          v-if="record.closable"
          type="button"
          class="message-box__close"
          aria-label="Close message box"
          @click="close"
        >
          <X :size="13" :stroke-width="1.8" />
        </button>
      </div>

      <div v-if="record.sections.length" class="message-box__sections">
        <section
          v-for="(section, index) in record.sections"
          :key="`${index}-${section.label}`"
          class="message-box__section"
        >
          <span v-if="section.label" class="message-box__label">{{ section.label }}</span>
          <pre class="message-box__text">{{ section.text }}</pre>
        </section>
      </div>

      <footer v-if="record.actions.length" class="message-box__actions">
        <button
          v-for="action in record.actions"
          :key="action.id"
          type="button"
          class="message-box__action"
          :class="{ 'is-primary': action.primary }"
          @click="runAction(action.id)"
        >
          <Copy v-if="action.kind === 'copy'" :size="12" :stroke-width="1.8" />
          {{ copiedId === action.id ? 'COPIED' : action.label }}
        </button>
      </footer>
    </div>
  </article>
</template>

<style scoped>
.message-box {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--mb-body) 18%, transparent);
  border-radius: var(--mb-radius);
  background: var(--mb-bg);
  box-shadow: var(--mb-shadow);
  padding: var(--mb-padding);
  color: var(--mb-body);
  font-family: var(--mb-font-body);
  font-size: var(--mb-body-size);
  line-height: 1.5;
  -webkit-app-region: no-drag;
}

.message-box__head {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: center;
  padding: 10px var(--mb-content-padding);
  border-bottom: 1px solid color-mix(in srgb, var(--mb-body) 14%, transparent);
  -webkit-app-region: drag;
}

.message-box__icon {
  display: grid;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: calc(var(--mb-radius) * 0.6);
  background: color-mix(in srgb, var(--mb-accent) 16%, transparent);
  color: var(--mb-accent);
  place-items: center;
}

.message-box__icon.is-large {
  width: 32px;
  height: 32px;
}

.message-box__title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--mb-title);
  font-family: var(--mb-font-display);
  font-size: var(--mb-title-size);
  font-weight: 600;
  letter-spacing: -0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.message-box__source {
  flex: 0 1 auto;
  max-width: 45%;
  overflow: hidden;
  color: var(--mb-muted);
  font-family: var(--mb-font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.message-box__close {
  display: grid;
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: calc(var(--mb-radius) * 0.5);
  background: transparent;
  color: var(--mb-muted);
  cursor: pointer;
  place-items: center;
  -webkit-app-region: no-drag;
}

.message-box__close:hover {
  background: color-mix(in srgb, var(--mb-body) 10%, transparent);
  color: var(--mb-title);
}

.message-box__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--mb-gap);
  min-height: 0;
  padding: var(--mb-content-padding);
  overflow: hidden;
}

.message-box__hero {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: flex-start;
}

.message-box__hero-copy {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.message-box__meta {
  overflow: hidden;
  color: var(--mb-muted);
  font-family: var(--mb-font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.message-box__sections {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--mb-gap);
  min-height: 0;
  overflow-y: auto;
}

.message-box__section {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.message-box__label {
  color: var(--mb-muted);
  font-family: var(--mb-font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.message-box__text {
  margin: 0;
  color: var(--mb-body);
  font-family: var(--mb-font-body);
  font-size: var(--mb-body-size);
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.message-box__actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}

.message-box__action {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  padding: 6px 10px;
  border: 1px solid color-mix(in srgb, var(--mb-body) 22%, transparent);
  border-radius: calc(var(--mb-radius) * 0.5);
  background: transparent;
  color: var(--mb-body);
  font-family: var(--mb-font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
  cursor: pointer;
  -webkit-app-region: no-drag;
}

.message-box__action:hover {
  border-color: var(--mb-accent);
  color: var(--mb-title);
}

.message-box__action.is-primary {
  border-color: var(--mb-accent);
  background: var(--mb-accent);
  color: #fff;
}

.message-box__action.is-primary:hover {
  color: #fff;
  filter: brightness(1.08);
}

.is-leaving {
  pointer-events: none;
}

.is-enter-fade {
  animation: mb-fade-in var(--mb-animation) var(--ease-out) both;
}

.is-enter-slide-up {
  animation: mb-up-in var(--mb-animation) var(--ease-out) both;
}

.is-enter-slide-down {
  animation: mb-down-in var(--mb-animation) var(--ease-out) both;
}

.is-enter-slide-left {
  animation: mb-left-in var(--mb-animation) var(--ease-out) both;
}

.is-enter-slide-right {
  animation: mb-right-in var(--mb-animation) var(--ease-out) both;
}

.is-enter-scale {
  animation: mb-scale-in var(--mb-animation) var(--ease-out) both;
}

.is-leave-fade {
  animation: mb-fade-out var(--mb-animation) var(--ease-out) both;
}

.is-leave-slide-up {
  animation: mb-up-out var(--mb-animation) var(--ease-out) both;
}

.is-leave-slide-down {
  animation: mb-down-out var(--mb-animation) var(--ease-out) both;
}

.is-leave-slide-left {
  animation: mb-left-out var(--mb-animation) var(--ease-out) both;
}

.is-leave-slide-right {
  animation: mb-right-out var(--mb-animation) var(--ease-out) both;
}

.is-leave-scale {
  animation: mb-scale-out var(--mb-animation) var(--ease-out) both;
}

.is-enter-none,
.is-leave-none {
  animation: none;
}

@keyframes mb-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes mb-fade-out {
  from {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}

@keyframes mb-up-in {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes mb-up-out {
  from {
    opacity: 1;
    transform: translateY(0);
  }
  to {
    opacity: 0;
    transform: translateY(-10px);
  }
}

@keyframes mb-down-in {
  from {
    opacity: 0;
    transform: translateY(-12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes mb-down-out {
  from {
    opacity: 1;
    transform: translateY(0);
  }
  to {
    opacity: 0;
    transform: translateY(10px);
  }
}

@keyframes mb-left-in {
  from {
    opacity: 0;
    transform: translateX(14px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes mb-left-out {
  from {
    opacity: 1;
    transform: translateX(0);
  }
  to {
    opacity: 0;
    transform: translateX(-12px);
  }
}

@keyframes mb-right-in {
  from {
    opacity: 0;
    transform: translateX(-14px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes mb-right-out {
  from {
    opacity: 1;
    transform: translateX(0);
  }
  to {
    opacity: 0;
    transform: translateX(12px);
  }
}

@keyframes mb-scale-in {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes mb-scale-out {
  from {
    opacity: 1;
    transform: scale(1);
  }
  to {
    opacity: 0;
    transform: scale(0.97);
  }
}

@media (prefers-reduced-motion: reduce) {
  .message-box {
    animation: none !important;
  }
}
</style>
