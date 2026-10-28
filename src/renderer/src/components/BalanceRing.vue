<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    value: number
    size?: number
  }>(),
  { size: 132 }
)

const clamped = computed(() => Math.min(100, Math.max(0, props.value)))
const dashOffset = computed(() => 100 - clamped.value)
</script>

<template>
  <div class="ring" :style="{ width: `${size}px`, height: `${size}px` }">
    <svg viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <circle class="ring-track" cx="60" cy="60" r="52" pathLength="100" />
      <circle class="ring-ticks" cx="60" cy="60" r="58" pathLength="100" />
      <circle
        class="ring-value"
        cx="60"
        cy="60"
        r="52"
        pathLength="100"
        :style="{ strokeDashoffset: dashOffset }"
      />
      <path class="ring-notches" d="M60 2V9M60 111V118M2 60H9M111 60H118" />
    </svg>
    <div class="ring-center">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.ring {
  position: relative;
  display: grid;
  flex: 0 0 auto;
  place-items: center;
}

.ring svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}

.ring-track {
  stroke: var(--line);
  stroke-width: 1;
}

.ring-ticks {
  stroke: var(--line-soft);
  stroke-width: 0.75;
  stroke-dasharray: 0.4 3.6;
}

.ring-value {
  stroke: var(--accent);
  stroke-width: 2.25;
  stroke-dasharray: 100;
  stroke-linecap: butt;
  transition: stroke-dashoffset 900ms var(--ease-snap);
}

.ring-notches {
  stroke: var(--text-faint);
  stroke-width: 1;
  transform: rotate(90deg);
  transform-origin: center;
}

.ring-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}
</style>
