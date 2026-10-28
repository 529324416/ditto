<script setup lang="ts">
import { computed } from 'vue'
import type { TodoProjectStat } from '@renderer/features/todo/stats'

const props = defineProps<{
  projects: readonly TodoProjectStat[]
  variant: 'business' | 'scifi'
}>()

const maxTotal = computed(() => Math.max(1, ...props.projects.map((project) => project.total)))

function barHeight(project: TodoProjectStat): number {
  return Math.max(4, Math.round((project.total / maxTotal.value) * 100))
}
</script>

<template>
  <section class="activity-chart" :class="`is-${props.variant}`">
    <header class="activity-chart__head">
      <div>
        <span class="activity-chart__title">RECENT PROJECT ACTIVITY</span>
        <small>STATUS CHANGES · TASKS ADDED · TASKS DELETED</small>
      </div>
      <span class="activity-chart__count">{{ props.projects.length }} PROJECTS</span>
    </header>

    <div v-if="props.projects.length" class="activity-bars">
      <div v-for="project in props.projects" :key="project.id" class="activity-bar">
        <span class="activity-bar__value">{{ project.total }}</span>
        <div class="activity-bar__track" :title="`${project.title}: ${project.total} tasks`">
          <div class="activity-bar__fill" :style="{ height: `${barHeight(project)}%` }">
            <span class="activity-bar__done" :style="{ height: `${project.completion}%` }" />
          </div>
        </div>
        <span class="activity-bar__label">{{ project.title }}</span>
        <span v-if="project.archived" class="activity-bar__tag">ARCHIVED</span>
      </div>
    </div>
    <p v-else class="activity-chart__empty">
      Complete / reopen, add, or delete a task to populate project activity.
    </p>

    <footer class="activity-chart__legend">
      <span><i class="is-done" /> DONE</span>
      <span><i class="is-open" /> OPEN</span>
      <span class="activity-chart__legend-note">SORTED BY MOST RECENT TASK ACTIVITY</span>
    </footer>
  </section>
</template>

<style scoped>
.activity-chart {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px 16px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.activity-chart.is-scifi {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 68%, transparent);
}

.activity-chart__head {
  display: flex;
  gap: 14px;
  align-items: flex-start;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line-soft);
}

.activity-chart__title {
  display: block;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.06em;
}

.activity-chart__head small {
  display: block;
  margin-top: 5px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.activity-chart__count {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.activity-bars {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: end;
  min-height: 150px;
  padding: 4px 2px 0;
}

.activity-bar {
  display: flex;
  flex: 1 1 72px;
  flex-direction: column;
  gap: 5px;
  align-items: center;
  min-width: 0;
}

.activity-bar__value {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
}

.activity-bar__track {
  display: flex;
  align-items: flex-end;
  width: 26px;
  height: 120px;
  background: color-mix(in srgb, var(--line) 28%, transparent);
}

.activity-bar__fill {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  width: 100%;
  background: color-mix(in srgb, var(--text-muted) 24%, transparent);
}

.activity-bar__done {
  width: 100%;
  background: var(--accent);
}

.activity-chart.is-scifi .activity-bar__done {
  background: var(--accent-focus);
  box-shadow: 0 0 5px color-mix(in srgb, var(--accent) 40%, transparent);
}

.activity-bar__label {
  display: -webkit-box;
  width: 100%;
  overflow: hidden;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.02em;
  line-height: 1.35;
  text-align: center;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.activity-bar__tag {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.activity-chart__empty {
  margin: 0;
  padding: 22px 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  text-align: center;
}

.activity-chart__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
  padding-top: 9px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.activity-chart__legend span {
  display: flex;
  gap: 6px;
  align-items: center;
}

.activity-chart__legend i {
  display: inline-block;
  width: 7px;
  height: 7px;
}

.activity-chart__legend i.is-done {
  background: var(--accent);
}

.activity-chart__legend i.is-open {
  background: color-mix(in srgb, var(--text-muted) 24%, transparent);
}

.activity-chart__legend-note {
  margin-left: auto;
  color: var(--text-faint);
}

@media (max-width: 900px) {
  .activity-bar {
    flex-basis: 64px;
  }

  .activity-chart__legend-note {
    display: none;
  }
}
</style>
