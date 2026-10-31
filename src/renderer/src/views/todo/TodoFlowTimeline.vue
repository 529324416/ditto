<script setup lang="ts">
import { X } from '@lucide/vue'
import type { FlowTimelineEntry } from '@renderer/features/todo/flow-timeline'

defineProps<{
  entries: readonly FlowTimelineEntry[]
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  close: []
}>()
</script>

<template>
  <aside class="flow-timeline" :class="`is-${variant}`" aria-label="Milestone timeline">
    <header class="flow-timeline__head">
      <span>MILESTONE TIMELINE</span>
      <span class="flow-timeline__head-right">
        <span>{{ entries.length }} MILESTONES</span>
        <button type="button" class="flow-timeline__close" aria-label="Close timeline" @click="emit('close')">
          <X :size="13" :stroke-width="1.7" />
        </button>
      </span>
    </header>

    <div v-if="entries.length === 0" class="flow-timeline__empty">
      <strong>NO MILESTONES</strong>
      <span>Mark a Task as MILESTONE to place it on this timeline.</span>
    </div>

    <ol v-else class="flow-timeline__list">
      <li
        v-for="entry in entries"
        :key="entry.task.id"
        class="flow-timeline__item"
        :class="entry.completed ? 'is-completed' : 'is-open'"
      >
        <span class="flow-timeline__rail" aria-hidden="true"><i /></span>
        <article class="flow-timeline__card">
          <header class="flow-timeline__meta">
            <span>{{ entry.completed ? 'COMPLETED' : 'OPEN' }}</span>
            <time>{{ entry.momentLabel }}</time>
          </header>
          <strong class="flow-timeline__title">{{ entry.task.title }}</strong>
          <p class="flow-timeline__notes">
            {{ entry.task.notes.trim() || 'NO DESCRIPTION' }}
          </p>
          <div v-if="entry.groups.length" class="flow-timeline__groups">
            <span>GROUPS</span>
            <ul>
              <li v-for="group in entry.groups" :key="group">{{ group }}</li>
              <li v-if="entry.hasMoreGroups" class="flow-timeline__more">…</li>
            </ul>
          </div>
        </article>
      </li>
    </ol>
  </aside>
</template>

<style scoped>
.flow-timeline {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 29;
  display: flex;
  flex-direction: column;
  width: 340px;
  max-height: calc(100% - 32px);
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-popover);
}

.flow-timeline.is-scifi {
  border-radius: 0;
}

.flow-timeline__head {
  display: flex;
  flex: none;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  min-height: 38px;
  padding: 0 8px 0 13px;
  border-bottom: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.flow-timeline__head-right {
  display: flex;
  gap: 7px;
  align-items: center;
}

.flow-timeline__close {
  display: grid;
  width: 24px;
  height: 24px;
  color: var(--text-faint);
  place-items: center;
}

.flow-timeline__close:hover {
  color: var(--text);
}

.flow-timeline__list {
  display: flex;
  flex-direction: column;
  gap: 0;
  min-height: 0;
  margin: 0;
  padding: 13px 14px 15px;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
}

.flow-timeline__item {
  position: relative;
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 9px;
  min-height: 0;
}

.flow-timeline__rail {
  position: relative;
  display: flex;
  justify-content: center;
}

.flow-timeline__rail::after {
  position: absolute;
  top: 15px;
  bottom: -15px;
  width: 1px;
  background: var(--line);
  content: '';
}

.flow-timeline__item:last-child .flow-timeline__rail::after {
  display: none;
}

.flow-timeline__rail i {
  display: block;
  width: 9px;
  height: 9px;
  margin-top: 5px;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
  background: var(--surface);
}

.flow-timeline__item.is-completed .flow-timeline__rail i {
  border-color: var(--accent);
  background: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent);
}

.flow-timeline__item.is-open .flow-timeline__rail i {
  border-color: var(--text-faint);
}

.flow-timeline__card {
  min-width: 0;
  margin-bottom: 10px;
  padding: 10px 11px;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius-card, 2px);
  background: var(--surface-sunken);
}

.flow-timeline__item.is-completed .flow-timeline__card {
  border-color: color-mix(in srgb, var(--accent) 38%, var(--line-soft));
}

.flow-timeline__meta {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.flow-timeline__item.is-completed .flow-timeline__meta span {
  color: var(--accent);
}

.flow-timeline__meta time {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-timeline__title {
  display: block;
  margin-top: 6px;
  overflow: hidden;
  color: var(--text);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  overflow-wrap: anywhere;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-timeline__notes {
  display: -webkit-box;
  margin: 6px 0 0;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
}

.flow-timeline__groups {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
  padding-top: 7px;
  border-top: 1px solid var(--line-soft);
}

.flow-timeline__groups > span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.flow-timeline__groups ul {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.flow-timeline__groups li {
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.flow-timeline__groups .flow-timeline__more {
  color: var(--text-faint);
}

.flow-timeline__empty {
  display: flex;
  flex-direction: column;
  gap: 7px;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  padding: 20px;
  color: var(--text-muted);
  text-align: center;
}

.flow-timeline__empty strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.04em;
}

.flow-timeline__empty span {
  font-size: 10px;
  line-height: 1.5;
}

@media (max-width: 900px) {
  .flow-timeline {
    width: min(310px, calc(100vw - 32px));
  }
}
</style>
