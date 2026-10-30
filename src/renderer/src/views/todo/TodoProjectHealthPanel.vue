<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDown, ArrowUp } from '@lucide/vue'
import type { ProjectHealthSnapshot } from '@renderer/features/todo/health/model'
import { projectHealthTrend } from '@renderer/features/todo/health/store'

const props = defineProps<{
  health: ProjectHealthSnapshot | null
  variant: 'business' | 'scifi'
}>()

function levelStyle(score: number | null): Record<string, string> {
  return { '--health-level': `${score ?? 0}%` }
}

const trend = computed(() =>
  props.health ? projectHealthTrend(props.health.projectId) : null
)

// 5 → two up arrows, 4 → one up, 3 → none, 2 → one down, 1 → two down.
const arrowCount = computed(() => {
  switch (trend.value?.level) {
    case 5:
      return 2
    case 4:
      return 1
    case 2:
      return -1
    case 1:
      return -2
    default:
      return 0
  }
})

const trendTitle = computed(() => {
  if (!trend.value) return '7D TREND · NEEDS TODAY AND ONE EARLIER DAY'
  const sign = trend.value.change > 0 ? '+' : ''
  return `7D TREND · ${sign}${trend.value.change} PTS VS PRIOR AVG · ${trend.value.samples} DAYS`
})
</script>

<template>
  <section
    class="project-health"
    :class="[`is-${props.variant}`, { 'is-empty': !props.health || props.health.overall === null }]"
    :style="levelStyle(props.health?.overall ?? null)"
  >
    <header class="project-health__head">
      <span>PROJECT HEALTH</span>
      <span>{{ props.health?.calculatedOn ?? 'NO DATA' }}</span>
    </header>

    <div class="project-health__body">
      <div class="project-health__score-row">
        <strong class="project-health__score">
          {{ props.health?.overall ?? '—' }}<em v-if="props.health?.overall != null">/100</em>
        </strong>
        <div class="project-health__score-side">
          <span class="project-health__label">OVERALL</span>
          <span
            v-if="props.health"
            class="project-health__trend"
            :class="{ 'is-up': arrowCount > 0, 'is-down': arrowCount < 0 }"
            :title="trendTitle"
            :aria-label="trendTitle"
            role="img"
          >
            <ArrowUp
              v-for="index in Math.max(0, arrowCount)"
              :key="`up-${index}`"
              :size="16"
              :stroke-width="2.4"
            />
            <ArrowDown
              v-for="index in Math.max(0, -arrowCount)"
              :key="`down-${index}`"
              :size="16"
              :stroke-width="2.4"
            />
          </span>
        </div>
      </div>
      <div class="project-health__bar">
        <span :style="{ width: `${props.health?.overall ?? 0}%` }" />
      </div>

      <div v-if="props.health && props.health.status === 'ok'" class="project-health__dims">
        <div
          v-for="dimension in props.health.dimensions"
          :key="dimension.id"
          class="project-health__dim"
          :class="{ 'is-empty': dimension.score === null }"
          :style="levelStyle(dimension.score)"
        >
          <span class="project-health__dim-name">{{ dimension.label }}</span>
          <span class="project-health__dim-track">
            <i :style="{ width: `${dimension.score ?? 0}%` }" />
          </span>
          <strong class="project-health__dim-score">{{ dimension.score ?? '—' }}</strong>
        </div>
      </div>
      <p v-else class="project-health__empty">
        {{ props.health ? 'NOT ENOUGH TASK HISTORY YET' : 'HEALTH DATA NOT LOADED' }}
      </p>

      <p v-if="props.health && props.health.status === 'ok'" class="project-health__meta">
        COVERAGE {{ Math.round(props.health.coverage * 100) }}%
      </p>
    </div>
  </section>
</template>

<style scoped>
.project-health {
  --health-color: color-mix(
    in srgb,
    var(--health-low, #a84c43),
    var(--health-high, #53765a) var(--health-level)
  );
  margin-top: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
  overflow: hidden;
}

.project-health.is-scifi {
  border-radius: 0;
}

.project-health__head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  height: 32px;
  padding: 0 11px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.project-health__head span:first-child {
  color: var(--text-soft);
}

.project-health__body {
  padding: 11px;
}

.project-health__score-row {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  justify-content: space-between;
}

.project-health__score-side {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
  padding-top: 3px;
}

.project-health__trend {
  display: inline-flex;
  gap: 1px;
  align-items: center;
  min-height: 17px;
  color: var(--text-faint);
}

.project-health__trend.is-up {
  color: var(--health-high);
}

.project-health__trend.is-down {
  color: var(--health-low);
}

.project-health__score {
  color: var(--health-color);
  font-family: var(--font-display);
  font-size: 40px;
  font-weight: 400;
  letter-spacing: -0.05em;
  line-height: 0.9;
}

.project-health__score em {
  margin-left: 2px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 11px;
  font-style: normal;
  letter-spacing: 0;
}

.project-health__label {
  padding-bottom: 2px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.project-health.is-empty .project-health__score {
  color: var(--text-faint);
}

.project-health__bar {
  height: 5px;
  margin: 9px 0 10px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--line);
}

.project-health__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--health-color);
  transition: width 300ms var(--ease-out);
}

.project-health__dims {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.project-health__dim {
  --health-color: color-mix(
    in srgb,
    var(--health-low, #a84c43),
    var(--health-high, #53765a) var(--health-level)
  );
  display: grid;
  grid-template-columns: minmax(0, 1fr) 66px 25px;
  gap: 7px;
  align-items: center;
}

.project-health__dim-name {
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-health__dim-track {
  display: block;
  height: 3px;
  overflow: hidden;
  background: var(--line);
}

.project-health__dim-track i {
  display: block;
  height: 100%;
  background: var(--health-color);
}

.project-health__dim-score {
  color: var(--health-color);
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 400;
  text-align: right;
}

.project-health__dim.is-empty .project-health__dim-score,
.project-health__dim.is-empty .project-health__dim-name {
  color: var(--text-faint);
}

.project-health__empty,
.project-health__meta {
  margin: 0;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.project-health__empty {
  padding: 9px 0 2px;
}

.project-health__meta {
  margin-top: 9px;
  padding-top: 8px;
  border-top: 1px solid var(--line-soft);
}

@media (max-width: 1120px) {
  .project-health__score {
    font-size: 34px;
  }

  .project-health__dim {
    grid-template-columns: minmax(0, 1fr) 50px 23px;
  }
}
</style>
