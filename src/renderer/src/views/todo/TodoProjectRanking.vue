<script setup lang="ts">
import { computed, ref } from 'vue'
import type { TodoProjectStat } from '@renderer/features/todo/stats'

const props = defineProps<{
  ranking: readonly TodoProjectStat[]
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  openProject: [id: string]
}>()

const showAll = ref(false)
const visible = computed(() =>
  showAll.value ? props.ranking : props.ranking.slice(0, 10)
)
const expandable = computed(() => props.ranking.length > 10)

function toggle(): void {
  showAll.value = !showAll.value
}
</script>

<template>
  <section class="project-ranking" :class="`is-${props.variant}`">
    <header class="project-ranking__head">
      <div>
        <span class="project-ranking__title">PROJECT COMPLETION RANKING</span>
        <small>ACTIVE PROJECTS ONLY · DONE / TOTAL</small>
      </div>
      <button v-if="expandable" type="button" @click="toggle">
        {{ showAll ? 'COLLAPSE' : `SHOW ALL (${props.ranking.length})` }}
      </button>
      <span v-else class="project-ranking__count">{{ props.ranking.length }} PROJECTS</span>
    </header>

    <ol v-if="props.ranking.length" class="ranking-list">
      <li
        v-for="(project, index) in visible"
        :key="project.id"
        role="button"
        tabindex="0"
        :aria-label="`Open project ${project.title}`"
        @click="emit('openProject', project.id)"
        @keydown.enter.prevent="emit('openProject', project.id)"
        @keydown.space.prevent="emit('openProject', project.id)"
      >
        <span class="ranking-list__index">{{ String(index + 1).padStart(2, '0') }}</span>
        <div class="ranking-list__body">
          <div class="ranking-list__line">
            <span class="ranking-list__name">{{ project.title }}</span>
            <span class="ranking-list__count">{{ project.done }} / {{ project.total }}</span>
            <strong class="ranking-list__percent">{{ project.completion }}%</strong>
          </div>
          <div class="ranking-list__bar">
            <i :style="{ width: `${project.completion}%` }" />
          </div>
        </div>
      </li>
    </ol>
    <p v-else class="project-ranking__empty">
      No active projects with tasks yet.
    </p>
  </section>
</template>

<style scoped>
.project-ranking {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.project-ranking.is-scifi {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 68%, transparent);
}

.project-ranking__head {
  display: flex;
  gap: 14px;
  align-items: flex-start;
  justify-content: space-between;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line-soft);
}

.project-ranking__title {
  display: block;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.06em;
}

.project-ranking__head small {
  display: block;
  margin-top: 5px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.project-ranking__head button,
.project-ranking__count {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.project-ranking__head button {
  min-height: 28px;
  padding: 0 11px;
  border: 1px solid var(--line);
  color: var(--text-soft);
}

.project-ranking__head button:hover {
  border-color: var(--accent);
  color: var(--text);
}

.ranking-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ranking-list li {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  padding: 10px 0;
  border-bottom: 1px solid var(--line-soft);
  cursor: pointer;
}

.ranking-list li:hover {
  background: color-mix(in srgb, var(--accent) 5%, transparent);
}

.ranking-list li:focus-visible {
  outline: 1px solid var(--accent);
  outline-offset: -1px;
}

.ranking-list li:last-child {
  border-bottom: 0;
}

.ranking-list__index {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
}

.ranking-list__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.ranking-list__line {
  display: flex;
  gap: 10px;
  align-items: baseline;
  min-width: 0;
}

.ranking-list__name {
  flex: 1;
  overflow: hidden;
  color: var(--text-soft);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ranking-list__count {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 11px;
}

.ranking-list__percent {
  flex: 0 0 52px;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 400;
  text-align: right;
}

.ranking-list__bar {
  display: block;
  width: 100%;
  height: 4px;
  background: var(--line-soft);
}

.ranking-list__bar i {
  display: block;
  height: 100%;
  background: var(--accent);
}

.project-ranking.is-scifi .ranking-list__bar i {
  background: var(--accent-focus);
  box-shadow: 0 0 4px color-mix(in srgb, var(--accent) 32%, transparent);
}

.project-ranking__empty {
  margin: 0;
  padding: 22px 0;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  text-align: center;
}
</style>
