<script setup lang="ts">
withDefaults(
  defineProps<{
    values: number[]
    labels?: string[]
    highlight?: number
    tone?: 'default' | 'accent' | 'warm'
    showLabels?: boolean
  }>(),
  {
    labels: () => [],
    highlight: -1,
    tone: 'default',
    showLabels: true
  }
)
</script>

<template>
  <div class="chart" :class="`chart--${tone}`">
    <div v-for="(value, index) in values" :key="index" class="chart-column">
      <div class="chart-track">
        <div
          class="chart-bar"
          :class="{ 'is-highlight': index === highlight }"
          :style="{ height: `${Math.min(100, Math.max(6, value))}%`, '--bar-index': index }"
        />
      </div>
      <span v-if="showLabels && labels[index]" class="chart-label">{{ labels[index] }}</span>
    </div>
  </div>
</template>

<style scoped>
.chart {
  display: flex;
  align-items: flex-end;
  gap: 7px;
  width: 100%;
  height: 100%;
}

.chart-column {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 7px;
  align-items: stretch;
  height: 100%;
  min-width: 0;
}

.chart-track {
  display: flex;
  flex: 1;
  align-items: flex-end;
  min-height: 24px;
}

.chart-bar {
  width: 100%;
  background: var(--chart-bar, color-mix(in srgb, var(--text) 18%, transparent));
  transform-origin: bottom;
  animation: bar-grow 760ms var(--ease-snap) both;
  animation-delay: calc(var(--bar-index) * 45ms + 250ms);
}

.chart-bar.is-highlight {
  background: var(--chart-highlight, var(--accent));
}

.chart-label {
  overflow: hidden;
  color: var(--chart-label, var(--text-faint));
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  line-height: 1;
  text-align: center;
  text-overflow: clip;
  white-space: nowrap;
}

.chart--accent {
  --chart-bar: color-mix(in srgb, var(--on-accent) 24%, transparent);
  --chart-highlight: var(--on-accent);
  --chart-label: color-mix(in srgb, var(--on-accent) 54%, transparent);
}

.chart--warm {
  --chart-bar: color-mix(in srgb, var(--warm-ink) 18%, transparent);
  --chart-highlight: var(--warm-ink);
  --chart-label: var(--warm-muted);
}

@keyframes bar-grow {
  from {
    transform: scaleY(0);
  }
  to {
    transform: scaleY(1);
  }
}
</style>
