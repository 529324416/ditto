<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Pin, PinOff, X } from '@lucide/vue'
import { isPanelTopmostLocked } from '@shared/panels'

const props = defineProps<{
  panelId: string
  title: string
  subtitle?: string
  /** Let the footer own its height (chat input) instead of the 30px strap. */
  footerGrow?: boolean
}>()

const emit = defineEmits<{ close: [] }>()

const pinned = ref(true)
const pinLocked = computed(() => isPanelTopmostLocked(props.panelId))

async function togglePin(): Promise<void> {
  const state = await window.ditto?.panels?.setAlwaysOnTop(props.panelId, !pinned.value)
  if (state) pinned.value = state.alwaysOnTop
}

onMounted(async () => {
  const state = await window.ditto?.panels?.getState(props.panelId)
  if (state) pinned.value = state.alwaysOnTop
})
</script>

<template>
  <section class="panel-shell">
    <header class="panel-shell__head">
      <div class="panel-shell__identity">
        <slot name="identity">
          <span class="panel-shell__mark" />
          <div class="panel-shell__copy">
            <strong>{{ title }}</strong>
            <small v-if="subtitle">{{ subtitle }}</small>
          </div>
        </slot>
      </div>

      <div class="panel-shell__actions">
        <slot name="actions" />
        <button
          v-if="!pinLocked"
          type="button"
          class="panel-icon-button"
          :class="{ 'is-active': pinned }"
          :title="pinned ? '取消置顶' : '保持置顶'"
          :aria-pressed="pinned"
          @click="togglePin"
        >
          <PinOff v-if="pinned" :size="13" :stroke-width="1.7" />
          <Pin v-else :size="13" :stroke-width="1.7" />
        </button>
        <button
          type="button"
          class="panel-icon-button"
          title="隐藏面板 (Esc)"
          aria-label="Hide panel"
          @click="emit('close')"
        >
          <X :size="14" :stroke-width="1.7" />
        </button>
      </div>
    </header>

    <div class="panel-shell__body">
      <slot />
    </div>

    <footer class="panel-shell__foot" :class="{ 'is-grow': footerGrow }">
      <slot name="footer" />
    </footer>
  </section>
</template>
