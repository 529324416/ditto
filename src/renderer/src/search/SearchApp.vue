<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { WEB_SEARCH_ENGINE_LABELS } from '@shared/web-search'
import type { GeneralToolbarSearchPayload } from '@shared/general-toolbar'

const payload = ref<GeneralToolbarSearchPayload | null>(null)
const host = ref<HTMLElement | null>(null)
let view: HTMLElement | null = null
let unsubscribe: (() => void) | null = null
let currentUrl = ''

const engineLabel = computed(() => {
  const engine = payload.value?.engine ?? ''
  return WEB_SEARCH_ENGINE_LABELS[engine as keyof typeof WEB_SEARCH_ENGINE_LABELS] ?? engine
})

function ensureView(): void {
  if (!host.value || view) return
  const element = document.createElement('webview')
  element.className = 'se-view'
  element.setAttribute('partition', 'persist:ditto-search')
  element.setAttribute('allowpopups', 'false')
  host.value.appendChild(element)
  view = element
  if (currentUrl) element.setAttribute('src', currentUrl)
}

function apply(next: GeneralToolbarSearchPayload | null): void {
  if (!next) return
  payload.value = next
  currentUrl = next.url
  ensureView()
  if (view && view.getAttribute('src') !== next.url) {
    view.setAttribute('src', next.url)
  }
}

function openExternal(): void {
  const url = payload.value?.url
  if (url) void window.ditto?.shell.openExternal(url)
}

function close(): void {
  void window.ditto?.generalToolbar.closeSearch()
}

onMounted(() => {
  ensureView()
  unsubscribe = window.ditto?.generalToolbar.onSearch((next) => apply(next)) ?? null
  void window.ditto?.generalToolbar.currentSearch().then((next) => {
    if (next && !payload.value) apply(next)
  })
})

onBeforeUnmount(() => {
  unsubscribe?.()
  unsubscribe = null
  view = null
})
</script>

<template>
  <div class="se-root">
    <section class="se-card">
      <header class="se-head">
        <span class="se-title">搜索</span>
        <span class="se-engine">{{ engineLabel }}</span>
        <span class="se-query" :title="payload?.query ?? ''">{{ payload?.query ?? '' }}</span>
        <button type="button" class="se-icon" title="在浏览器打开" @click="openExternal">
          ↗
        </button>
        <button type="button" class="se-icon" title="关闭" @click="close">×</button>
      </header>
      <div ref="host" class="se-body" />
    </section>
  </div>
</template>
