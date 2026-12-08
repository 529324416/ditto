<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  GENERAL_TOOLBAR_ACTIONS,
  GENERAL_TOOLBAR_FONT_DEFAULT,
  type GeneralToolbarAppearance,
  type GeneralToolbarPayload
} from '@shared/general-toolbar'

const FALLBACK_APPEARANCE: GeneralToolbarAppearance = {
  followTheme: false,
  tone: 'dark',
  fontSize: GENERAL_TOOLBAR_FONT_DEFAULT
}

const root = ref<HTMLElement | null>(null)
const payload = ref<GeneralToolbarPayload | null>(null)
const busy = ref(false)
const doneId = ref<string | null>(null)
const lastSize = { width: 0, height: 0 }
let observer: ResizeObserver | null = null
let unsubscribe: (() => void) | null = null
let feedbackTimer: ReturnType<typeof setTimeout> | null = null

const appearance = computed<GeneralToolbarAppearance>(
  () => payload.value?.appearance ?? FALLBACK_APPEARANCE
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
  window.ditto?.generalToolbar.resize({ width, height })
}

function apply(next: GeneralToolbarPayload | null): void {
  if (!next) return
  payload.value = next
  doneId.value = null
  void nextTick(report)
}

function closeBar(): void {
  void window.ditto?.generalToolbar.hide()
}

async function run(actionId: string): Promise<void> {
  if (busy.value) return
  const bridge = window.ditto?.generalToolbar
  if (!bridge) return
  busy.value = true
  try {
    const result = await bridge.invoke(actionId)
    if (!result) return
    if (result.kind === 'copied') {
      doneId.value = actionId
      if (feedbackTimer) clearTimeout(feedbackTimer)
      feedbackTimer = setTimeout(() => {
        feedbackTimer = null
        closeBar()
      }, 320)
      return
    }
    if (result.kind === 'result' || result.kind === 'explain' || result.kind === 'search') {
      // The pinned result / explain / search window owns the content now; the bar steps away.
      closeBar()
      return
    }
    console.warn('[ditto] general toolbar action failed', result.message)
    closeBar()
  } finally {
    busy.value = false
  }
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
  <div
    ref="root"
    class="gt-root"
    :data-gt-follow="appearance.followTheme ? '1' : '0'"
    :data-gt-tone="appearance.tone"
    :style="{ '--gt-font': `${appearance.fontSize}px` }"
  >
    <div class="gt-bar" role="toolbar" aria-label="划词动作">
      <button
        v-for="action in GENERAL_TOOLBAR_ACTIONS"
        :key="action.id"
        type="button"
        class="gt-item"
        :class="{ 'is-done': doneId === action.id }"
        :disabled="busy"
        :title="`${action.zh}${action.fake ? '（占位）' : ''}`"
        @click="run(action.id)"
      >
        {{ action.zh }}
      </button>
    </div>
  </div>
</template>
