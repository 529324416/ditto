<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, type Component } from 'vue'
import { Bookmark, Check, Copy, Languages, Lightbulb, Search, X } from '@lucide/vue'
import {
  GENERAL_TOOLBAR_ACTIONS,
  type GeneralToolbarActionResult,
  type GeneralToolbarPayload
} from '@shared/general-toolbar'

const ICONS: Record<string, Component> = {
  copy: Copy,
  translate: Languages,
  explain: Lightbulb,
  search: Search,
  save: Bookmark
}

const root = ref<HTMLElement | null>(null)
const payload = ref<GeneralToolbarPayload | null>(null)
const card = ref<GeneralToolbarActionResult | null>(null)
const busy = ref(false)
const doneId = ref<string | null>(null)
const copiedCard = ref(false)
const lastSize = { width: 0, height: 0 }
let observer: ResizeObserver | null = null
let unsubscribe: (() => void) | null = null
let feedbackTimer: ReturnType<typeof setTimeout> | null = null

const preview = computed(() => {
  const text = payload.value?.text ?? ''
  return text.length > 96 ? `${text.slice(0, 96)}…` : text
})

function report(): void {
  const element = root.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  const width = Math.ceil(rect.width)
  const height = Math.ceil(rect.height)
  if (!width || !height) return
  if (width === lastSize.width && height === lastSize.height) return
  lastSize.width = width
  lastSize.height = height
  window.ditto?.generalToolbar.resize({ width, height })
}

function apply(next: GeneralToolbarPayload | null): void {
  if (!next) return
  payload.value = next
  card.value = null
  doneId.value = null
  copiedCard.value = false
  void nextTick(report)
}

async function run(actionId: string): Promise<void> {
  if (busy.value) return
  const bridge = window.ditto?.generalToolbar
  if (!bridge) return
  busy.value = true
  try {
    const result = await bridge.invoke(actionId)
    if (!result) return
    if (result.kind === 'card') {
      card.value = result
      await nextTick()
      report()
      return
    }
    if (result.kind === 'copied') {
      doneId.value = actionId
      if (feedbackTimer) clearTimeout(feedbackTimer)
      feedbackTimer = setTimeout(() => {
        feedbackTimer = null
        void bridge.hide()
      }, 320)
      return
    }
    card.value = { kind: 'error', title: 'ERROR', body: result.message ?? '', message: null }
    await nextTick()
    report()
  } finally {
    busy.value = false
  }
}

async function copyCard(): Promise<void> {
  if (!card.value?.body) return
  await window.ditto?.clipboard.writeText(card.value.body)
  copiedCard.value = true
  if (feedbackTimer) clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(() => {
    feedbackTimer = null
    void window.ditto?.generalToolbar.hide()
  }, 700)
}

function closeCard(): void {
  card.value = null
  copiedCard.value = false
  void nextTick(report)
}

onMounted(() => {
  observer = new ResizeObserver(() => report())
  if (root.value) observer.observe(root.value)
  unsubscribe = window.ditto?.generalToolbar.onShow((next) => apply(next)) ?? null
  void window.ditto?.generalToolbar.current().then((next) => {
    if (next && !payload.value) apply(next)
  })
  void nextTick(report)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  unsubscribe?.()
  unsubscribe = null
  if (feedbackTimer) clearTimeout(feedbackTimer)
})
</script>

<template>
  <div ref="root" class="gt-root">
    <div class="gt-bar" role="toolbar" aria-label="Selection actions">
      <button
        v-for="(action, index) in GENERAL_TOOLBAR_ACTIONS"
        :key="action.id"
        type="button"
        class="gt-item"
        :class="[`gt-item--${action.id}`, { 'is-done': doneId === action.id }]"
        :disabled="busy"
        :title="`${action.zh} · ${action.label}${action.fake ? ' · placeholder' : ''}`"
        @click="run(action.id)"
      >
        <span class="gt-item__icon">
          <component :is="doneId === action.id ? Check : ICONS[action.id]" :size="16" :stroke-width="1.7" />
        </span>
        <span class="gt-item__label">{{ action.label }}</span>
        <span v-if="index === 0" class="gt-item__divider" aria-hidden="true" />
      </button>
    </div>

    <section v-if="card" class="gt-card" :class="{ 'gt-card--error': card.kind === 'error' }">
      <header class="gt-card__head">
        <div class="gt-card__title">
          <span class="gt-card__title-text">{{ card.title }}</span>
          <span v-if="payload?.truncated" class="gt-card__badge">CLIPPED</span>
          <span class="gt-card__badge gt-card__badge--muted">{{ preview }}</span>
        </div>
        <button type="button" class="gt-card__close" title="Close" @click="closeCard">
          <X :size="14" :stroke-width="1.7" />
        </button>
      </header>
      <div class="gt-card__body">{{ card.body }}</div>
      <footer class="gt-card__foot">
        <span class="gt-card__note">PLACEHOLDER RESULT · 真实动作尚未接入</span>
        <button type="button" class="gt-card__copy" :disabled="!card.body" @click="copyCard">
          {{ copiedCard ? 'COPIED' : 'COPY' }}
        </button>
      </footer>
    </section>
  </div>
</template>
