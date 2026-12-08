<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  GENERAL_TOOLBAR_FONT_DEFAULT,
  type GeneralToolbarAppearance,
  type GeneralToolbarResultPayload
} from '@shared/general-toolbar'

const FALLBACK_APPEARANCE: GeneralToolbarAppearance = {
  followTheme: false,
  tone: 'dark',
  fontSize: GENERAL_TOOLBAR_FONT_DEFAULT
}

const root = ref<HTMLElement | null>(null)
const payload = ref<GeneralToolbarResultPayload | null>(null)
const copied = ref(false)
const lastSize = { width: 0, height: 0 }
let observer: ResizeObserver | null = null
let unsubscribe: (() => void) | null = null
let copyTimer: ReturnType<typeof setTimeout> | null = null

const appearance = computed<GeneralToolbarAppearance>(
  () => payload.value?.appearance ?? FALLBACK_APPEARANCE
)
const resultLabel = computed(() =>
  payload.value?.actionId === 'translate' ? '译文' : '结果'
)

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
  window.ditto?.generalToolbar.resizeResult({ width, height })
}

function apply(next: GeneralToolbarResultPayload | null): void {
  if (!next) return
  payload.value = next
  copied.value = false
  void nextTick(report)
}

async function copy(): Promise<void> {
  if (!payload.value) return
  await window.ditto?.clipboard.writeText(payload.value.body)
  copied.value = true
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    copyTimer = null
    copied.value = false
  }, 1200)
}

function close(): void {
  void window.ditto?.generalToolbar.closeResult()
}

onMounted(() => {
  observer = new ResizeObserver(() => report())
  if (root.value) observer.observe(root.value)
  unsubscribe = window.ditto?.generalToolbar.onResult((next) => apply(next)) ?? null
  void window.ditto?.generalToolbar.currentResult().then((next) => {
    if (next && !payload.value) apply(next)
  })
  void nextTick(report)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
  unsubscribe?.()
  unsubscribe = null
  if (copyTimer) clearTimeout(copyTimer)
})
</script>

<template>
  <div
    v-if="payload"
    ref="root"
    class="gtr-root"
    :data-gt-follow="appearance.followTheme ? '1' : '0'"
    :data-gt-tone="appearance.tone"
    :style="{ '--gt-font': `${appearance.fontSize}px` }"
  >
    <section class="gtr-card">
      <header class="gtr-head" title="拖动可移动窗口">
        <div class="gtr-title">
          <span>{{ payload.title }}</span>
          <span class="gtr-time">{{ payload.updatedAt }}</span>
        </div>
        <button type="button" class="gtr-close" title="关闭" @click="close">×</button>
      </header>
      <div class="gtr-body">
        <div class="gtr-label">原文</div>
        <p class="gtr-source">{{ payload.source }}</p>
        <div class="gtr-label">{{ resultLabel }}</div>
        <p class="gtr-result">{{ payload.body }}</p>
      </div>
      <footer class="gtr-foot">
        <span class="gtr-note">占位结果 · 真实动作尚未接入</span>
        <button type="button" class="gtr-copy" @click="copy">{{ copied ? '已复制' : '复制' }}</button>
      </footer>
    </section>
  </div>
</template>
