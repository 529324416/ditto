<script setup lang="ts">
import { computed } from 'vue'
import { RotateCcw, X } from '@lucide/vue'
import {
  CANVAS_TENSION_MAX,
  CANVAS_TENSION_MIN,
  canvasEdgeGeometry,
  type CanvasRect
} from '@renderer/features/notes/canvas'

const props = defineProps<{ open: boolean; tension: number; minimap: boolean }>()
const emit = defineEmits<{
  'update:tension': [value: number]
  'update:minimap': [value: boolean]
  reset: []
  close: []
}>()

const FROM_RECT: CanvasRect = { x: 28, y: 30, width: 110, height: 64 }
const TO_RECT: CanvasRect = { x: 250, y: 96, width: 110, height: 64 }

const previewPath = computed(
  () => canvasEdgeGeometry(FROM_RECT, TO_RECT, 'right', 'left', props.tension).d
)

const tensionLabel = computed(() => `${Math.round(props.tension * 100)}%`)

function onInput(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) emit('update:tension', value)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="notes-modal__overlay" @click.self="emit('close')">
      <section class="notes-modal notes-modal--settings" role="dialog" aria-modal="true">
        <header class="notes-modal__head">
          <div>
            <span class="notes-modal__kicker">NOTES / CANVAS</span>
            <h2 class="notes-modal__title">Canvas settings</h2>
          </div>
          <button type="button" class="notes-modal__close" title="Close" @click="emit('close')">
            <X :size="16" :stroke-width="1.8" />
          </button>
        </header>

        <div class="notes-modal__body">
          <div class="notes-settings__group">
            <div class="notes-settings__group-head">
              <span>LINKS</span>
              <div class="notes-settings__group-actions">
                <button type="button" class="notes-settings__reset" @click="emit('reset')">
                  <RotateCcw :size="11" :stroke-width="1.8" />
                  RESET
                </button>
              </div>
            </div>

            <label class="notes-settings__row">
              <span class="notes-settings__label">
                TENSION
                <em>{{ tensionLabel }}</em>
              </span>
              <input
                class="notes-canvas-settings__range"
                type="range"
                :min="CANVAS_TENSION_MIN"
                :max="CANVAS_TENSION_MAX"
                step="0.05"
                :value="tension"
                @input="onInput"
              />
            </label>

            <svg class="notes-canvas-settings__preview" viewBox="0 0 388 200" aria-hidden="true">
              <rect :x="FROM_RECT.x" :y="FROM_RECT.y" :width="FROM_RECT.width" :height="FROM_RECT.height" rx="6" />
              <rect :x="TO_RECT.x" :y="TO_RECT.y" :width="TO_RECT.width" :height="TO_RECT.height" rx="6" />
              <path :d="previewPath" />
            </svg>

            <p class="notes-canvas-settings__hint">
              Controls how far each link bows away from the card edge. Zoom, pan position and
              collapsed subtrees are stored per canvas on this machine; the
              <code>.canvas</code> file itself stays a plain JSON Canvas document.
            </p>
          </div>

          <div class="notes-settings__group notes-canvas-settings__group-gap">
            <div class="notes-settings__group-head">
              <span>VIEW</span>
            </div>
            <label class="notes-settings__row">
              <span class="notes-settings__label">
                <span>MINIMAP</span>
              </span>
              <div class="notes-canvas-settings__segment" role="group" aria-label="Minimap">
                <button
                  type="button"
                  :class="{ 'is-active': minimap }"
                  @click="emit('update:minimap', true)"
                >
                  ON
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': !minimap }"
                  @click="emit('update:minimap', false)"
                >
                  OFF
                </button>
              </div>
            </label>
            <p class="notes-canvas-settings__hint">
              The minimap shows every card and the visible viewport. Click or drag inside it to
              move the view. Wheel zooms around the pointer; right-drag, Space + drag or the
              middle button pans.
            </p>
          </div>
        </div>
      </section>
    </div>
  </Teleport>
</template>
