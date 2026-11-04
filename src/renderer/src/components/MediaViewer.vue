<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ExternalLink, Minus, Music2, Plus, X } from '@lucide/vue'
import {
  mediaViewerKindLabel,
  mediaViewerRef,
  mediaViewerSizeLabel,
  mediaViewerSource
} from '@shared/media'
import { notify } from '@renderer/stores/notices'
import { closeMediaViewer, state } from '@renderer/stores/media-viewer'

const ZOOM_MIN = 1
const ZOOM_MAX = 4
const ZOOM_STEP = 0.5

const closeButton = ref<HTMLButtonElement | null>(null)
const zoom = ref(ZOOM_MIN)
const failed = ref(false)
let previousFocus: HTMLElement | null = null

const item = computed(() => state.item)
const kind = computed(() => item.value?.kind ?? null)
const source = computed(() => (item.value ? mediaViewerSource(item.value.fileId) : ''))
const title = computed(() => {
  if (item.value?.name) return item.value.name
  return state.loading ? 'Loading media…' : 'Media file'
})
const kindLabel = computed(() => (kind.value ? mediaViewerKindLabel(kind.value) : 'MEDIA'))
const sizeLabel = computed(() => mediaViewerSizeLabel(item.value?.size ?? null))
const refLabel = computed(() => (item.value ? mediaViewerRef(item.value) : ''))
const isError = computed(() => Boolean(state.error) || failed.value)
const imageStyle = computed(() =>
  zoom.value > ZOOM_MIN ? { width: `${zoom.value * 100}%` } : undefined
)

function setZoom(value: number): void {
  zoom.value = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 10) / 10))
}

function close(): void {
  closeMediaViewer()
}

async function openExternal(): Promise<void> {
  const current = item.value
  if (!current) return
  try {
    await window.ditto?.files?.open(current.fileId)
    close()
  } catch (error) {
    notify({
      level: 'error',
      title: 'COULD NOT OPEN FILE',
      message: error instanceof Error ? error.message : 'The external application failed to open.',
      source: 'MEDIA VIEWER'
    })
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (!state.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

watch(
  () => state.open,
  async (open) => {
    if (open) {
      previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
      zoom.value = ZOOM_MIN
      failed.value = false
      await nextTick()
      closeButton.value?.focus()
      return
    }
    previousFocus?.focus?.()
    previousFocus = null
  }
)

watch(
  () => item.value?.fileId,
  () => {
    failed.value = false
    zoom.value = ZOOM_MIN
  }
)

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="state.open" class="media-viewer__overlay" @click.self="close">
      <section
        class="media-viewer"
        role="dialog"
        aria-modal="true"
        :aria-label="`Media viewer: ${title}`"
      >
        <header class="media-viewer__head">
          <div class="media-viewer__heading">
            <span class="media-viewer__kicker">TOOLS / MEDIA VIEWER</span>
            <h2 class="media-viewer__name" :title="title">{{ title }}</h2>
            <span class="media-viewer__meta">
              {{ kindLabel }} · {{ sizeLabel }}
              <template v-if="item?.ext"> · {{ item.ext.toUpperCase() }}</template>
            </span>
          </div>
          <div class="media-viewer__tools">
            <div v-if="kind === 'image'" class="media-viewer__zoom" role="group" aria-label="Zoom">
              <button
                type="button"
                class="media-viewer__zoom-button"
                title="Zoom out"
                :disabled="zoom <= ZOOM_MIN"
                @click="setZoom(zoom - ZOOM_STEP)"
              >
                <Minus :size="13" :stroke-width="1.8" />
              </button>
              <button
                type="button"
                class="media-viewer__zoom-value"
                title="Reset to fit"
                @click="setZoom(ZOOM_MIN)"
              >
                {{ zoom <= ZOOM_MIN ? 'FIT' : `${Math.round(zoom * 100)}%` }}
              </button>
              <button
                type="button"
                class="media-viewer__zoom-button"
                title="Zoom in"
                :disabled="zoom >= ZOOM_MAX"
                @click="setZoom(zoom + ZOOM_STEP)"
              >
                <Plus :size="13" :stroke-width="1.8" />
              </button>
            </div>
            <button
              v-if="item"
              type="button"
              class="media-viewer__tool"
              title="Open with the system application"
              @click="openExternal"
            >
              <ExternalLink :size="13" :stroke-width="1.7" />
              <span>OPEN EXTERNALLY</span>
            </button>
            <button
              ref="closeButton"
              type="button"
              class="media-viewer__close"
              title="Close (Esc)"
              aria-label="Close media viewer"
              @click="close"
            >
              <X :size="16" :stroke-width="1.8" />
            </button>
          </div>
        </header>

        <div v-if="state.error" class="media-viewer__state is-error">
          <span>{{ state.error }}</span>
          <button v-if="item" type="button" class="media-viewer__button" @click="openExternal">
            OPEN EXTERNALLY
          </button>
        </div>
        <div v-else-if="!item" class="media-viewer__state">
          <span class="media-viewer__pulse" />
          LOADING MEDIA…
        </div>
        <div v-else-if="failed" class="media-viewer__state is-error">
          <span>THIS {{ kindLabel }} COULD NOT BE LOADED</span>
          <button type="button" class="media-viewer__button" @click="openExternal">
            OPEN EXTERNALLY
          </button>
        </div>

        <div
          v-else
          class="media-viewer__stage"
          :class="{ 'is-zoomed': kind === 'image' && zoom > ZOOM_MIN, 'is-audio': kind === 'audio' }"
        >
          <img
            v-if="kind === 'image'"
            class="media-viewer__image"
            :src="source"
            :style="imageStyle"
            :alt="item.name || 'Media'"
            draggable="false"
            @error="failed = true"
          />
          <video
            v-else-if="kind === 'video'"
            class="media-viewer__video"
            :src="source"
            controls
            autoplay
            playsinline
            @error="failed = true"
          />
          <div v-else class="media-viewer__audio">
            <span class="media-viewer__audio-mark">
              <Music2 :size="34" :stroke-width="1.2" />
            </span>
            <strong :title="title">{{ title }}</strong>
            <audio :src="source" controls autoplay @error="failed = true" />
          </div>
        </div>

        <footer class="media-viewer__foot">
          <span class="media-viewer__ref" :title="refLabel">{{ refLabel || 'NO FILE REFERENCE' }}</span>
          <span class="media-viewer__hint">ESC / CLICK OUTSIDE TO CLOSE</span>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
