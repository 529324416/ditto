<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeft, ChevronRight, Plus } from '@lucide/vue'
import type { CalendarTag } from '@renderer/features/todo/calendar'
import { useTodoCalendar } from '@renderer/features/todo/useTodoCalendar'

const props = defineProps<{
  variant: 'business' | 'scifi'
}>()

const emit = defineEmits<{
  openTask: [id: string]
  createTask: [date: string]
}>()

const { data, goMonth, goToday, selectDate } = useTodoCalendar()
const weekdays = ['MON', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const

const selectedDay = computed(() => data.value.selectedDay)
const monthParts = computed(() => data.value.monthLabel.split(' '))

function requestCreateTask(): void {
  const day = selectedDay.value
  if (day) emit('createTask', day.date)
}

function tagLabel(tag: CalendarTag): string {
  if (tag === 'start') return 'START'
  if (tag === 'end') return 'END'
  return 'DONE'
}
</script>

<template>
  <section class="todo-calendar" :class="`is-${props.variant}`">
    <header class="calendar-head">
      <div>
        <div class="calendar-kicker">
          <span>// CALENDAR</span>
          <span>ALL PROJECTS / PLAN</span>
        </div>
        <h1>Calendar<em>全部项目</em></h1>
        <p>点击日期查看当天开始、结束与完成的任务；右侧 + 可新建当天的任务。</p>
      </div>
      <div class="calendar-summary">
        <div><span>MONTH</span><strong>{{ data.monthLabel }}</strong></div>
        <div>
          <span>START / END / DONE</span>
          <strong>{{ data.totalStart }} / {{ data.totalEnd }} / {{ data.totalDone }}</strong>
        </div>
      </div>
    </header>

    <div class="calendar-layout">
      <section class="calendar-panel">
        <header class="calendar-toolbar">
          <div class="calendar-month-nav">
            <button type="button" aria-label="Previous month" @click="goMonth(-1)">
              <ChevronLeft :size="15" :stroke-width="1.6" />
            </button>
            <strong>{{ data.monthLabel }}</strong>
            <button type="button" aria-label="Next month" @click="goMonth(1)">
              <ChevronRight :size="15" :stroke-width="1.6" />
            </button>
            <button type="button" class="calendar-today" @click="goToday">TODAY</button>
          </div>
          <span class="calendar-toolbar__hint">MONDAY — SUNDAY</span>
        </header>

        <div class="calendar-weekdays" aria-hidden="true">
          <span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span>
        </div>

        <div
          class="calendar-grid"
          :style="{ '--calendar-weeks': data.weekCount }"
        >
          <button
            v-for="day in data.days"
            :key="day.date"
            type="button"
            class="calendar-day"
            :class="{
              'is-outside': !day.inMonth,
              'is-today': day.isToday,
              'is-selected': day.isSelected,
              'has-marks': day.markedTasks.length > 0,
              'has-many-marks': day.markedTasks.length > 1
            }"
            :disabled="!day.inMonth"
            :aria-label="
              day.inMonth
                ? `${day.date}: ${day.startCount} start, ${day.endCount} end, ${day.doneCount} done`
                : undefined
            "
            @click="selectDate(day.date)"
          >
            <span class="calendar-day__number">{{ day.day }}</span>
            <span v-if="day.markedTasks.length" class="calendar-day__marks">
              <span
                v-for="task in day.markedTasks"
                :key="task.id"
                class="calendar-day__mark"
                :title="task.title"
              >
                {{ task.title }}
              </span>
            </span>
            <span v-if="day.inMonth" class="calendar-day__stats">
              <span class="is-start"><em>START</em><strong>{{ day.startCount }}</strong></span>
              <span class="is-end"><em>END</em><strong>{{ day.endCount }}</strong></span>
              <span class="is-done"><em>DONE</em><strong>{{ day.doneCount }}</strong></span>
            </span>
          </button>
        </div>
      </section>

      <aside class="calendar-detail">
        <header class="calendar-detail__head">
          <div>
            <span class="calendar-detail__weekday">{{ data.selectedWeekday }}</span>
            <h2>
              {{ selectedDay?.day ?? '—' }}
              <em>{{ monthParts[0] }} {{ monthParts[1] }}</em>
            </h2>
          </div>
          <span class="calendar-detail__tasks">
            {{ selectedDay?.tasks.length ?? 0 }} TASKS
          </span>
        </header>

        <div class="calendar-detail__status">
          <div><span>START</span><strong>{{ selectedDay?.startCount ?? 0 }}</strong></div>
          <div><span>END</span><strong>{{ selectedDay?.endCount ?? 0 }}</strong></div>
          <div><span>DONE</span><strong>{{ selectedDay?.doneCount ?? 0 }}</strong></div>
        </div>

        <div class="calendar-detail__scroll">
          <button
            v-if="selectedDay"
            type="button"
            class="calendar-add"
            aria-label="Add task on the selected day"
            title="Add task on the selected day"
            @click="requestCreateTask"
          >
            <Plus :size="22" :stroke-width="1.8" />
          </button>

          <article
            v-for="task in selectedDay?.tasks ?? []"
            :key="task.id"
            class="calendar-card"
            role="button"
            tabindex="0"
            :aria-label="`Open ${task.title}`"
            @click="emit('openTask', task.id)"
            @keydown.enter.prevent="emit('openTask', task.id)"
            @keydown.space.prevent="emit('openTask', task.id)"
          >
            <header class="calendar-card__head">
              <h3>{{ task.title }}</h3>
              <div class="calendar-card__tags">
                <span
                  v-for="tag in task.tags"
                  :key="tag"
                  :class="`is-${tag}`"
                >
                  {{ tagLabel(tag) }}
                </span>
              </div>
            </header>

            <div class="calendar-card__project">
              <span>{{ task.projectTitle }}</span>
              <em v-if="task.archived">ARCHIVED</em>
            </div>

            <p v-if="task.notes" class="calendar-card__notes">{{ task.notes }}</p>
            <p v-else class="calendar-card__notes is-empty">NO NOTES</p>
          </article>

          <div v-if="!selectedDay?.tasks.length" class="calendar-detail__empty">
            <strong>NO TASKS ON THIS DATE</strong>
            <span>Select a day with START / END / DONE activity.</span>
          </div>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.todo-calendar {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
}

.calendar-head {
  display: flex;
  flex: 0 0 auto;
  gap: 22px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 2px 0 12px;
  border-bottom: 1px solid var(--line);
}

.calendar-kicker {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.calendar-kicker span:first-child {
  color: var(--accent);
}

.calendar-head h1 {
  display: flex;
  gap: 13px;
  align-items: baseline;
  margin: 8px 0 6px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(34px, 4vw, 52px);
  font-weight: 500;
  letter-spacing: -0.045em;
  line-height: 0.95;
}

.calendar-head h1 em {
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 14px;
  font-style: normal;
  font-weight: 400;
  letter-spacing: 0.02em;
}

.calendar-head p {
  max-width: 660px;
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
  line-height: 1.7;
}

.calendar-summary {
  display: flex;
  gap: 20px;
  align-items: flex-end;
  padding-bottom: 2px;
}

.calendar-summary div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  align-items: flex-end;
}

.calendar-summary span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.calendar-summary strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.calendar-layout {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 4fr) minmax(280px, 1fr);
  gap: 12px;
  min-height: 0;
}

.calendar-panel,
.calendar-detail {
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.todo-calendar.is-scifi .calendar-panel,
.todo-calendar.is-scifi .calendar-detail {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 68%, transparent);
}

.calendar-panel {
  display: flex;
  flex-direction: column;
}

.calendar-toolbar {
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-soft);
}

.calendar-month-nav {
  display: flex;
  gap: 7px;
  align-items: center;
}

.calendar-month-nav button {
  display: grid;
  width: 28px;
  height: 28px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  place-items: center;
}

.calendar-month-nav button:hover {
  border-color: var(--accent);
  color: var(--text);
}

.calendar-month-nav button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.calendar-month-nav strong {
  min-width: 160px;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.04em;
  text-align: center;
}

.calendar-month-nav button.calendar-today {
  width: auto;
  height: 28px;
  padding: 0 9px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.calendar-toolbar__hint {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.calendar-weekdays {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  border-bottom: 1px solid var(--line);
}

.calendar-weekdays span {
  padding: 8px 0;
  border-left: 1px solid var(--line-soft);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
  text-align: center;
}

.calendar-weekdays span:first-child {
  border-left: 0;
}

.calendar-grid {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-template-rows: repeat(var(--calendar-weeks), minmax(0, 1fr));
  min-height: 0;
}

.calendar-day {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: stretch;
  justify-content: space-between;
  min-width: 0;
  min-height: 0;
  padding: 8px;
  overflow: hidden;
  border: 0;
  border-right: 1px solid var(--line-soft);
  border-bottom: 1px solid var(--line-soft);
  background: transparent;
  color: var(--text);
  text-align: left;
}

.calendar-day:nth-child(7n) {
  border-right: 0;
}

.calendar-day:nth-last-child(-n + 7) {
  border-bottom: 0;
}

.calendar-day:hover:not(.is-outside) {
  background: var(--surface-hover);
}

.calendar-day:focus-visible {
  z-index: 1;
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.calendar-day.is-outside {
  cursor: default;
  opacity: 0.25;
}

.calendar-day.is-today {
  background: color-mix(in srgb, var(--accent) 7%, transparent);
}

.calendar-day.is-selected {
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.calendar-day.has-marks {
  background: color-mix(in srgb, var(--accent) 5%, var(--surface));
}

.calendar-day.has-marks.is-today {
  background: color-mix(in srgb, var(--accent) 9%, var(--surface));
}

.calendar-day.has-marks.is-selected {
  background: color-mix(in srgb, var(--accent) 14%, var(--surface));
}

/* Two or three titles need the whole cell; the selected-day panel still shows
 * the START / END / DONE counts. */
.calendar-day.has-many-marks {
  gap: 3px;
  padding: 6px;
}

.calendar-day.has-many-marks .calendar-day__stats {
  display: none;
}

.calendar-day.has-many-marks .calendar-day__mark {
  font-size: 7.5px;
}

.calendar-day__number {
  color: var(--text-soft);
  font-family: var(--font-body);
  font-size: clamp(18px, 1.6vw, 22px);
  font-weight: 700;
  letter-spacing: -0.04em;
  line-height: 1;
}

.calendar-day.is-today .calendar-day__number {
  color: var(--accent);
}

.calendar-day.is-selected .calendar-day__number {
  color: var(--text);
  font-weight: 700;
}

.calendar-day__marks {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.calendar-day__mark {
  display: block;
  overflow: hidden;
  padding-left: 5px;
  border-left: 2px solid var(--accent);
  color: var(--text-soft);
  font-size: 8px;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.calendar-day.is-today .calendar-day__mark {
  color: var(--text);
}

/* Compact windows: the marked titles are the point of the cell, so drop the
 * START / END / DONE strip on marked days and give the titles the height. */
@media (max-height: 840px) {
  .calendar-day.has-marks {
    gap: 2px;
    padding: 5px 6px;
  }

  .calendar-day.has-marks .calendar-day__number {
    font-size: 16px;
  }

  .calendar-day.has-marks .calendar-day__stats {
    display: none;
  }

  .calendar-day__mark {
    font-size: 7px;
    line-height: 1.2;
  }
}

.calendar-day__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 3px;
  width: 100%;
}

.calendar-day__stats > span {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.calendar-day__stats em {
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  font-style: normal;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
}

.calendar-day__stats strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 400;
  line-height: 1;
}

.calendar-day__stats .is-start strong {
  color: var(--accent);
}

.calendar-day__stats .is-end strong {
  color: var(--accent-focus);
}

.calendar-day__stats .is-done strong {
  color: var(--success);
}

.calendar-detail {
  display: flex;
  flex-direction: column;
}

.calendar-detail__head {
  display: flex;
  flex: 0 0 auto;
  gap: 10px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 12px 13px 10px;
  border-bottom: 1px solid var(--line-soft);
}

.calendar-detail__weekday {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.05em;
}

.calendar-detail__head h2 {
  display: flex;
  gap: 6px;
  align-items: baseline;
  margin: 5px 0 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 32px;
  font-weight: 400;
  letter-spacing: -0.03em;
  line-height: 0.9;
}

.calendar-detail__head h2 em {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  font-style: normal;
  letter-spacing: 0.03em;
}

.calendar-detail__tasks {
  flex: 0 0 auto;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.calendar-detail__status {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-bottom: 1px solid var(--line-soft);
}

.calendar-detail__status div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 9px;
  border-left: 1px solid var(--line-soft);
}

.calendar-detail__status div:first-child {
  border-left: 0;
}

.calendar-detail__status span {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.calendar-detail__status strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 400;
  line-height: 1;
}

.calendar-detail__scroll {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  padding: 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.calendar-add {
  display: grid;
  flex: 0 0 auto;
  width: 100%;
  min-height: 88px;
  padding: 0;
  border: 1px dashed var(--line-strong);
  border-radius: 2px;
  background: transparent;
  color: var(--accent);
  place-items: center;
  transition:
    border-color 140ms var(--ease-out),
    background-color 140ms var(--ease-out);
}

.calendar-add:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}

.calendar-add:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.todo-calendar.is-scifi .calendar-add {
  border-radius: 0;
}

.calendar-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 2px;
  background: color-mix(in srgb, var(--surface) 80%, var(--surface-hover));
  cursor: pointer;
}

.calendar-card:hover {
  border-color: var(--accent);
}

.calendar-card:focus-visible {
  outline: 1px solid var(--accent);
  outline-offset: 1px;
}

.todo-calendar.is-scifi .calendar-card {
  border-radius: 0;
  background: color-mix(in srgb, var(--surface) 72%, transparent);
}

.calendar-card__head {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.calendar-card__head h3 {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--text);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
}

.calendar-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.calendar-card__tags span {
  padding: 2px 5px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.03em;
}

.calendar-card__tags .is-start {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--line));
  color: var(--accent);
}

.calendar-card__tags .is-end {
  border-color: color-mix(in srgb, var(--accent-focus) 55%, var(--line));
  color: var(--accent-focus);
}

.calendar-card__tags .is-done {
  border-color: color-mix(in srgb, var(--success) 55%, var(--line));
  color: var(--success);
}

.calendar-card__project {
  display: flex;
  gap: 6px;
  align-items: baseline;
  overflow: hidden;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.calendar-card__project em {
  color: var(--accent);
  font-size: 8px;
  font-style: normal;
}

.calendar-card__notes {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--text-soft);
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
}

.calendar-card__notes.is-empty {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.calendar-detail__empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  padding: 20px;
  color: var(--text-muted);
  text-align: center;
}

.calendar-detail__empty strong {
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.04em;
}

.calendar-detail__empty span {
  max-width: 220px;
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1.6;
}

.todo-calendar.is-scifi .calendar-head h1 {
  color: transparent;
  font-family: var(--font-display);
  font-weight: 400;
  letter-spacing: 0.02em;
  -webkit-text-stroke: 1px var(--text);
}

.todo-calendar.is-scifi .calendar-head h1 em {
  color: var(--text-muted);
  -webkit-text-stroke: 0;
}

@media (max-width: 1100px) {
  .calendar-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(420px, 1.6fr) minmax(260px, 1fr);
  }

  .calendar-summary {
    display: none;
  }
}
</style>
