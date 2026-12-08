<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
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

const canRetry = computed(
  () => payload.value?.actionId === 'translate' && payload.value?.status === 'error'
)
const retrying = ref(false)

async function retry(): Promise<void> {
  if (!canRetry.value || retrying.value) return
  retrying.value = true
  try {
    await window.ditto?.generalToolbar.retry()
  } finally {
    retrying.value = false
  }
}

const footerNote = computed(() => {
  const current = payload.value
  if (!current) return ''
  if (current.actionId === 'translate') {
    if (current.status === 'pending') return '百度翻译 · 翻译中…'
    if (current.status === 'error') return '翻译失败'
    return '百度翻译 · 标准版免费额度'
  }
  return '占位结果 · 真实动作尚未接入'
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
  window.ditto?.generalToolbar.resizeResult({ width, height })
}

/**
 * The root only exists once a payload arrived, so the observer is attached
 * lazily: attaching it in `onMounted` alone missed the case where the window
 * opened with content already rendered and left the window at its default
 * size (clipped card).
 */
function observeRoot(): void {
  if (!root.value || observer) return
  observer = new ResizeObserver(() => report())
  observer.observe(root.value)
  report()
}

function apply(next: GeneralToolbarResultPayload | null): void {
  if (!next) return
  payload.value = next
  copied.value = false
  void nextTick(() => {
    observeRoot()
    report()
    // A late layout pass (fonts, wrapping) can change the height after the
    // first measurement; re-report once so main never keeps a clipped size.
    window.setTimeout(report, 120)
    window.setTimeout(report, 360)
  })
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
  observeRoot()
  unsubscribe = window.ditto?.generalToolbar.onResult((next) => apply(next)) ?? null
  void window.ditto?.generalToolbar.currentResult().then((next) => {
    if (next && !payload.value) apply(next)
  })
  void nextTick(report)
})

watch(root, () => observeRoot())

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
        <p class="gtr-result" :class="`is-${payload.status}`">{{ payload.body }}</p>
      </div>
      <footer class="gtr-foot">
        <span class="gtr-note">{{ footerNote }}</span>
        <div class="gtr-actions">
          <button
            v-if="canRetry"
            type="button"
            class="gtr-retry"
            :disabled="retrying"
            @click="retry"
          >
            {{ retrying ? '重试中…' : '重试' }}
          </button>
          <button type="button" class="gtr-copy" :disabled="!payload.body" @click="copy">
            {{ copied ? '已复制' : '复制' }}
          </button>
        </div>
      </footer>
    </section>
  </div>
</template>
