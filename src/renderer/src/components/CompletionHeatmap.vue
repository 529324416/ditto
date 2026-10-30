<script setup lang="ts">
import type { HeatmapDay, HeatmapMonth } from '@renderer/features/todo/heatmap'

const props = withDefaults(
  defineProps<{
    months: readonly HeatmapMonth[]
    total: number
    variant: 'business' | 'scifi'
    title?: string
    bare?: boolean
    large?: boolean
  }>(),
  {
    title: 'COMPLETION ACTIVITY / LAST 12 MONTHS',
    bare: false,
    large: false
  }
)

const emit = defineEmits<{
  selectDay: [date: string]
}>()

type HeatmapCell =
  | { kind: 'blank'; key: string }
  | { kind: 'day'; key: string; day: HeatmapDay }

function monthCells(month: HeatmapMonth): HeatmapCell[] {
  const cells: HeatmapCell[] = month.days.map((day) => ({
    kind: 'day',
    key: day.date,
    day
  }))
  const target = month.weekCount * 7
  for (let index = cells.length; index < target; index++) {
    cells.push({ kind: 'blank', key: `${month.key}-tail-${index}` })
  }
  return cells
}

function selectDay(day: HeatmapDay): void {
  if (day.future || day.count === 0) return
  emit('selectDay', day.date)
}
</script>

<template>
  <section
    class="heatmap"
    :class="[`is-${props.variant}`, { 'is-bare': props.bare, 'is-large': props.large }]"
    :aria-label="props.title"
  >
    <header class="heatmap__head">
      <span>{{ props.title }}</span>
      <span class="heatmap__total">TOTAL <strong>{{ props.total }}</strong></span>
    </header>

    <div class="heatmap__months">
      <div v-for="month in props.months" :key="month.key" class="heatmap__month">
        <header class="heatmap__month-head">
          <span>{{ month.label }}</span>
          <strong>{{ month.total }}</strong>
        </header>

        <div class="heatmap__grid">
          <template v-for="cell in monthCells(month)" :key="cell.key">
            <button
              v-if="cell.kind === 'day'"
              type="button"
              class="heatmap__day"
              :class="{ 'is-future': cell.day.future }"
              :data-level="cell.day.level"
              :disabled="cell.day.future || cell.day.count === 0"
              :aria-label="`${cell.day.date}: ${cell.day.count} completed${
                cell.day.count > 0 && !cell.day.future ? '. View completed tasks.' : ''
              }`"
              :title="
                cell.day.count > 0 && !cell.day.future
                  ? `${cell.day.date} · ${cell.day.count} completed · click to view`
                  : `${cell.day.date} · ${cell.day.count} completed`
              "
              @click="selectDay(cell.day)"
            />
            <span v-else class="heatmap__day is-blank" aria-hidden="true" />
          </template>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.heatmap {
  --heat-cell-size: 8px;
  --heat-cell-w: var(--heat-cell-size);
  --heat-cell-h: var(--heat-cell-size);
  --heat-gap: 2px;
  --heat-color: var(--accent);
  --heat-hot: var(--accent);

  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 13px 13px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
}

.heatmap.is-bare {
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.heatmap.is-scifi {
  --heat-cell-size: 7px;
  --heat-hot: var(--accent-focus);

  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 68%, transparent);
}

.heatmap.is-bare.is-scifi {
  background: transparent;
}

.heatmap.is-large {
  --heat-cell-size: 14px;
  --heat-gap: 2px;
}

.heatmap.is-large .heatmap__month-head {
  font-size: 9px;
}

.heatmap.is-large .heatmap__month-head strong {
  font-size: 9px;
}

.heatmap.is-scifi .heatmap__months {
  gap: 8px 6px;
}

.heatmap.is-scifi .heatmap__month-head {
  gap: 4px;
  font-size: 7px;
}

.heatmap.is-scifi .heatmap__month-head strong {
  font-size: 7px;
}

.heatmap__head {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.06em;
}

.heatmap__total strong {
  color: var(--text-soft);
  font-size: 10px;
  font-weight: 400;
}

.heatmap__months {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 11px;
  align-items: flex-start;
  justify-content: center;
  padding: 1px;
}

.heatmap__month {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 6px;
  align-items: center;
}

.heatmap__month-head {
  display: flex;
  gap: 7px;
  align-items: baseline;
  justify-content: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.03em;
  line-height: 1;
  white-space: nowrap;
}

.heatmap__month-head strong {
  color: var(--text-muted);
  font-size: 8px;
  font-weight: 400;
}

.heatmap__grid {
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(7, var(--heat-cell-h));
  grid-auto-columns: var(--heat-cell-w);
  gap: var(--heat-gap);
}

.heatmap__day {
  display: block;
  width: var(--heat-cell-w);
  height: var(--heat-cell-h);
  padding: 0;
  border: 0;
  border-radius: 1.5px;
  background: color-mix(in srgb, var(--line) 60%, transparent);
  cursor: pointer;
}

.heatmap__day:disabled {
  cursor: default;
}

.heatmap__day:not(:disabled):hover {
  outline: 1px solid var(--accent);
  outline-offset: 1px;
}

.heatmap__day:focus-visible {
  outline: 1px solid var(--accent);
  outline-offset: 1px;
}

.heatmap__day[data-level='1'] {
  background: color-mix(in srgb, var(--heat-color) 26%, var(--surface));
}

.heatmap__day[data-level='2'] {
  background: color-mix(in srgb, var(--heat-color) 48%, var(--surface));
}

.heatmap__day[data-level='3'] {
  background: color-mix(in srgb, var(--heat-color) 72%, var(--surface));
}

.heatmap__day[data-level='4'] {
  background: var(--heat-hot);
}

.heatmap__day.is-blank {
  background: transparent;
}

.heatmap__day.is-future {
  background: color-mix(in srgb, var(--line) 28%, transparent);
  opacity: 0.55;
}

.heatmap.is-scifi .heatmap__day[data-level='2'] {
  box-shadow: 0 0 3px color-mix(in srgb, var(--heat-color) 22%, transparent);
}

.heatmap.is-scifi .heatmap__day[data-level='3'] {
  box-shadow:
    0 0 4px color-mix(in srgb, var(--heat-color) 35%, transparent),
    0 0 8px color-mix(in srgb, var(--heat-color) 12%, transparent);
}

.heatmap.is-scifi .heatmap__day[data-level='4'] {
  box-shadow:
    0 0 5px color-mix(in srgb, var(--heat-color) 55%, transparent),
    0 0 10px color-mix(in srgb, var(--heat-color) 25%, transparent);
}

@media (max-width: 1280px) {
  .heatmap {
    --heat-cell-size: 6px;
    --heat-gap: 1.5px;
  }

  .heatmap.is-scifi {
    --heat-cell-size: 6px;
  }

  .heatmap.is-large {
    --heat-cell-size: 10px;
    --heat-gap: 2px;
  }

  .heatmap__months {
    gap: 8px;
  }

  .heatmap__month-head {
    gap: 4px;
    font-size: 7px;
  }

  .heatmap__month-head strong {
    font-size: 7px;
  }
}

@media (max-width: 1000px) {
  .heatmap.is-large {
    --heat-cell-size: 8px;
  }

  .heatmap.is-large .heatmap__month-head,
  .heatmap.is-large .heatmap__month-head strong {
    font-size: 7px;
  }
}
</style>
