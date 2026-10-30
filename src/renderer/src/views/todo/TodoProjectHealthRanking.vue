<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ProjectHealthSnapshot } from '@renderer/features/todo/health/model'
import type { TodoProjectStat } from '@renderer/features/todo/stats'

const props = defineProps<{
  ranking: readonly TodoProjectStat[]
  health: Record<string, ProjectHealthSnapshot>
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  openProject: [id: string]
}>()

const ascending = ref(false)

function scoreFor(project: TodoProjectStat): number | null {
  return props.health[project.id]?.overall ?? null
}

function levelStyle(score: number | null): Record<string, string> {
  return { '--health-level': `${score ?? 0}%` }
}

const ordered = computed(() =>
  [...props.ranking].sort((a, b) => {
    const aScore = scoreFor(a)
    const bScore = scoreFor(b)
    if (aScore === null && bScore === null) return a.title.localeCompare(b.title)
    if (aScore === null) return 1
    if (bScore === null) return -1
    return ascending.value ? aScore - bScore : bScore - aScore
  })
)

function toggleSort(): void {
  ascending.value = !ascending.value
}
</script>

<template>
  <section class="health-ranking" :class="`is-${props.variant}`">
    <header class="health-ranking__head">
      <div>
        <span class="health-ranking__title">PROJECT HEALTH RANKING</span>
        <small>ABSOLUTE SCORE · 0–100</small>
      </div>
      <button
        type="button"
        class="health-ranking__sort"
        :aria-label="ascending ? 'Sort health high to low' : 'Sort health low to high'"
        @click="toggleSort"
      >
        {{ ascending ? 'LOW → HIGH' : 'HIGH → LOW' }}
      </button>
    </header>

    <ol v-if="ordered.length" class="health-ranking__list">
      <li
        v-for="(project, index) in ordered"
        :key="project.id"
        :class="{ 'is-empty': scoreFor(project) === null }"
        :style="levelStyle(scoreFor(project))"
        role="button"
        tabindex="0"
        :aria-label="`Open project ${project.title}`"
        @click="emit('openProject', project.id)"
        @keydown.enter.prevent="emit('openProject', project.id)"
        @keydown.space.prevent="emit('openProject', project.id)"
      >
        <span class="health-ranking__index">{{ String(index + 1).padStart(2, '0') }}</span>
        <div class="health-ranking__body">
          <div class="health-ranking__line">
            <span class="health-ranking__name">{{ project.title }}</span>
            <strong class="health-ranking__score">{{ scoreFor(project) ?? '—' }}</strong>
          </div>
          <div class="health-ranking__bar">
            <i :style="{ width: `${scoreFor(project) ?? 0}%` }" />
          </div>
        </div>
      </li>
    </ol>
    <p v-else class="health-ranking__empty">No active projects with health data yet.</p>
  </section>
</template>

<style scoped>
.health-ranking {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.health-ranking.is-scifi {
  border-radius: 0;
}

.health-ranking__head {
  display: flex;
  gap: 14px;
  align-items: flex-start;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line-soft);
}

.health-ranking__title {
  display: block;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.06em;
}

.health-ranking__head small {
  display: block;
  margin-top: 5px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.health-ranking__sort {
  flex: 0 0 auto;
  min-height: 28px;
  padding: 0 11px;
  border: 1px solid var(--line);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.health-ranking__sort:hover {
  border-color: var(--health-high);
  color: var(--text);
}

.health-ranking__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.health-ranking__list li {
  --health-color: color-mix(
    in srgb,
    var(--health-low, #a84c43),
    var(--health-high, #53765a) var(--health-level)
  );
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--line-soft);
  cursor: pointer;
}

.health-ranking__list li:hover {
  background: color-mix(in srgb, var(--health-color) 6%, transparent);
}

.health-ranking__list li:focus-visible {
  outline: 1px solid var(--health-high);
  outline-offset: -1px;
}

.health-ranking__list li:last-child {
  border-bottom: 0;
}

.health-ranking__index {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
}

.health-ranking__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.health-ranking__line {
  display: flex;
  gap: 10px;
  align-items: baseline;
  min-width: 0;
}

.health-ranking__name {
  flex: 1;
  overflow: hidden;
  color: var(--text-soft);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.health-ranking__score {
  flex: 0 0 42px;
  color: var(--health-color);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 400;
  text-align: right;
}

.health-ranking__bar {
  display: block;
  width: 100%;
  height: 4px;
  overflow: hidden;
  background: var(--line-soft);
}

.health-ranking__bar i {
  display: block;
  height: 100%;
  background: var(--health-color);
  transition: width 300ms var(--ease-out);
}

.health-ranking__list li.is-empty .health-ranking__score,
.health-ranking__list li.is-empty .health-ranking__name {
  color: var(--text-faint);
}

.health-ranking__empty {
  margin: 0;
  padding: 22px 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  text-align: center;
}

@media (max-width: 980px) {
  .health-ranking__list li {
    padding: 9px 0;
  }
}
</style>
