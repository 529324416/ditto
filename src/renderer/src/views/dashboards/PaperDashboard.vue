<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowUpRight, Plus } from '@lucide/vue'
import { MODULES, modulePath } from '@renderer/data/modules'
import { useClock } from '@renderer/composables/useClock'
import { hydrateNotesStore, openNote } from '@renderer/features/notes/store'
import { listNotes } from '@renderer/features/notes/repository'
import { flattenNotesEntries, type NotesEntry } from '@shared/notes'
import { isTodoDueToday, isTodoOverdue, type TodoTask } from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'
import { useAppearance } from '@renderer/stores/appearance'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import {
  hydrateFilesStore,
  isFilesStoreHydrated,
  useFilesStore
} from '@renderer/features/files/store'
import { filesSizeLabel } from '@renderer/features/files/model'
import { flattenFilesEntries, type FilesEntry } from '@shared/files'

const router = useRouter()
const workspaceStore = useWorkspaceStore()
const { clock } = useClock()
const { state } = useAppearance()
const { stats, activeProjects, taskNodes, projectById } = useTodoStore()
const { state: filesState } = useFilesStore()

/* Notes ------------------------------------------------------------------ */

const recentNotes = ref<NotesEntry[]>([])
const notesTotal = ref(0)
const notesError = ref('')
const notesLoading = ref(true)

async function loadNotes(): Promise<void> {
  notesLoading.value = true
  notesError.value = ''
  try {
    const tree = await listNotes()
    const files = flattenNotesEntries(tree.entries).filter((entry) => entry.kind === 'file')
    notesTotal.value = files.length
    recentNotes.value = [...files].sort((left, right) => right.mtimeMs - left.mtimeMs).slice(0, 4)
  } catch {
    recentNotes.value = []
    notesTotal.value = 0
    notesError.value = 'NOTES UNAVAILABLE'
  } finally {
    notesLoading.value = false
  }
}

function noteTitle(note: NotesEntry): string {
  return note.name.replace(/\.[^.]+$/, '')
}

function noteFolder(note: NotesEntry): string {
  const slash = note.path.lastIndexOf('/')
  return slash < 0 ? 'NOTES ROOT' : note.path.slice(0, slash)
}

function noteDate(ms: number): string {
  const date = new Date(ms)
  return `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}

async function openRecentNote(note: NotesEntry): Promise<void> {
  try {
    await hydrateNotesStore()
    if (router.currentRoute.value.path !== '/module/notes') {
      await router.push('/module/notes')
      await nextTick()
    }
    if (!(await openNote(note.path))) await loadNotes()
  } catch {
    notesError.value = 'UNABLE TO OPEN NOTE'
  }
}

/* Files ------------------------------------------------------------------ */

const recentFiles = computed<FilesEntry[]>(() => {
  return flattenFilesEntries(filesState.entries)
    .filter((entry) => entry.kind === 'file')
    .sort((left, right) => right.uploadedAt - left.uploadedAt)
    .slice(0, 4)
})

function fileExt(file: FilesEntry): string {
  return (file.ext || file.mime.split('/').pop() || 'FILE').replace(/^\./, '').toUpperCase()
}

/* Tasks ------------------------------------------------------------------ */

function taskPriority(task: TodoTask): number {
  if (isTodoOverdue(task)) return 0
  if (isTodoDueToday(task)) return 1
  if (task.dueDate) return 2
  return 3
}

function projectTitle(task: TodoTask): string {
  return projectById.value.get(task.projectId)?.title ?? 'NO PROJECT'
}

function dueText(task: TodoTask): string {
  if (isTodoOverdue(task)) return 'OVERDUE'
  if (isTodoDueToday(task)) return 'TODAY'
  if (task.dueDate) return task.dueDate.slice(5).replace('-', ' / ')
  return 'NO DATE'
}

const focusTasks = computed(() => {
  const projectIds = new Set(activeProjects.value.map((project) => project.id))
  return taskNodes()
    .filter((task) => task.status === 'open' && projectIds.has(task.projectId))
    .sort(
      (left, right) =>
        taskPriority(left) - taskPriority(right) ||
        (left.dueDate ?? '9999-12-31').localeCompare(right.dueDate ?? '9999-12-31')
    )
    .slice(0, 4)
})

/* Activity --------------------------------------------------------------- */

const activityValues = computed<number[]>(() => {
  const values = stats.value.activity
  return values.length ? values : [0, 0, 0, 0, 0, 0, 0]
})

const activityMax = computed(() => Math.max(1, ...activityValues.value))

const activityPoints = computed(() => {
  const values = activityValues.value
  const today = new Date()
  const weekdays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
  return values.map((value, index) => {
    const date = new Date(today)
    date.setDate(today.getDate() - (values.length - 1 - index))
    return {
      x: 40 + index * (560 / Math.max(1, values.length - 1)),
      y: 200 - (value / activityMax.value) * 150,
      value,
      label: weekdays[date.getDay()]
    }
  })
})

const activityLine = computed(() =>
  activityPoints.value
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')
)

const activityArea = computed(() => {
  const points = activityPoints.value
  if (!points.length) return ''
  return `${activityLine.value} L ${points[points.length - 1].x} 200 L ${points[0].x} 200 Z`
})

const chartTicks = computed(() =>
  [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    y: 200 - ratio * 160,
    label: Math.round(activityMax.value * ratio)
  }))
)

const sparkPath = computed(() => {
  const points = activityPoints.value
  if (!points.length) return ''
  const step = 240 / Math.max(1, points.length - 1)
  return points
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'} ${index * step} ${34 - (point.value / activityMax.value) * 26}`
    )
    .join(' ')
})

/* Dashboard -------------------------------------------------------------- */

const statTiles = computed(() => [
  {
    ref: '[ 03 ]',
    label: 'OPEN TASKS',
    value: stats.value.open,
    foot: `${stats.value.dueToday} DUE TODAY`,
    tone: 'signal'
  },
  {
    ref: '[ 04 ]',
    label: 'COMPLETED',
    value: stats.value.done,
    foot: `${stats.value.total} TOTAL`,
    tone: 'ok'
  },
  {
    ref: '[ 05 ]',
    label: 'NOTES',
    value: notesTotal.value,
    foot: `${recentNotes.value.length} RECENT`,
    tone: ''
  },
  {
    ref: '[ 06 ]',
    label: 'FILES',
    value: filesState.totalFiles,
    foot: filesSizeLabel(filesState.totalBytes),
    tone: ''
  }
])

const moduleLinks = MODULES.slice(0, 6)

onMounted(() => {
  void loadNotes()
  if (!isFilesStoreHydrated()) void hydrateFilesStore().catch(() => undefined)
})

watch(
  () => workspaceStore.current.value?.id,
  () => {
    void loadNotes()
    if (!isFilesStoreHydrated()) void hydrateFilesStore().catch(() => undefined)
  }
)
</script>

<template>
  <section class="paper-dashboard">
    <div class="paper-bar">
      <div class="paper-bar__id">
        <span class="paper-ref">[ 01 ]</span>
        <span class="paper-micro">DASHBOARD</span>
        <span class="paper-bar__sub">PERSONAL COMMAND CENTER</span>
      </div>
      <div class="paper-bar__meta">
        <span>{{ clock.weekday }} / {{ clock.date }}</span>
        <span class="paper-live"><i />LOCAL / SYNCED</span>
        <span>{{ state.themeId }}.{{ state.mode }}</span>
      </div>
    </div>

    <section class="paper-hero-row" aria-label="Overview">
      <article class="paper-panel paper-hero">
        <div class="paper-hero__copy">
          <div class="paper-kicker">
            <span class="paper-ref">FIG. 01</span>
            <span class="paper-micro">OVERVIEW</span>
          </div>
          <h1 class="paper-hero__title">A quieter<br /><span>command center.</span></h1>
          <p class="paper-hero__lede">
            Tasks, notes, files and tools on one sheet. No hard edges, no noise — just paper, ink
            and a soft shadow.
          </p>
          <div class="paper-hero__actions">
            <RouterLink class="paper-btn paper-btn--primary" :to="modulePath('tasks')">
              OPEN TASKS
              <ArrowUpRight :size="11" :stroke-width="1.7" />
            </RouterLink>
            <RouterLink class="paper-btn" :to="modulePath('notes')">
              OPEN NOTES
              <Plus :size="11" :stroke-width="1.7" />
            </RouterLink>
            <span class="paper-hint">CTRL K TO JUMP</span>
          </div>
          <div class="paper-hero__stats">
            <div>
              <strong>{{ stats.open }}</strong>
              <span>OPEN</span>
            </div>
            <div>
              <strong>{{ String(stats.dueToday).padStart(2, '0') }}</strong>
              <span>DUE TODAY</span>
            </div>
            <div>
              <strong>{{ stats.completion }}<small>%</small></strong>
              <span>COMPLETE</span>
            </div>
          </div>
        </div>

        <div class="paper-hero__figure" aria-hidden="true">
          <span class="paper-fig-label paper-fig-label--tl">FIG. 01 / ORIGIN</span>
          <span class="paper-fig-label paper-fig-label--br">SCALE 1:1</span>

          <svg class="paper-schematic" viewBox="0 0 480 320" fill="none">
            <defs>
              <pattern id="paper-dotgrid" width="12" height="12" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.7" fill="currentColor" opacity="0.18" />
              </pattern>
            </defs>
            <rect width="480" height="320" fill="url(#paper-dotgrid)" opacity="0.28" />

            <g stroke="currentColor" opacity="0.34">
              <path d="M18 42h16M26 34v16M446 278h16M454 270v16" />
            </g>

            <g stroke="currentColor" opacity="0.55">
              <circle cx="292" cy="148" r="94" />
              <circle cx="292" cy="148" r="67" stroke-dasharray="2 5" opacity="0.72" />
              <path d="M170 148h244M292 26v244" opacity="0.32" />
            </g>

            <g stroke="currentColor" opacity="0.48">
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(0 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(30 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(60 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(90 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(120 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(150 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(180 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(210 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(240 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(270 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(300 292 148)" />
              <line x1="292" y1="48" x2="292" y2="55" transform="rotate(330 292 148)" />
            </g>

            <g stroke="currentColor" opacity="0.5">
              <path d="M198 278h188" />
              <path d="M198 272v12M386 272v12" />
              <path d="m204 278-6 3 6 3M380 278l6 3-6 3" />
              <path d="M150 54v188" />
              <path d="M144 54h12M144 242h12" />
            </g>

            <g stroke="currentColor" opacity="0.42">
              <path d="M292 148 398 92" stroke-dasharray="2 4" />
              <circle cx="292" cy="148" r="2.5" fill="currentColor" stroke="none" />
              <circle cx="292" cy="148" r="7" />
            </g>

            <rect x="92" y="90" width="18" height="18" fill="currentColor" opacity="0.08" />
            <rect x="98" y="96" width="6" height="6" fill="currentColor" opacity="0.6" />

            <g fill="currentColor" opacity="0.32">
              <circle cx="58" cy="258" r="1.1" />
              <circle cx="66" cy="258" r="1.1" />
              <circle cx="74" cy="258" r="1.1" />
              <circle cx="82" cy="258" r="1.1" />
              <circle cx="58" cy="266" r="1.1" />
              <circle cx="66" cy="266" r="1.1" />
              <circle cx="74" cy="266" r="1.1" />
              <circle cx="82" cy="266" r="1.1" />
              <circle cx="58" cy="274" r="1.1" />
              <circle cx="66" cy="274" r="1.1" />
              <circle cx="74" cy="274" r="1.1" />
              <circle cx="82" cy="274" r="1.1" />
            </g>

            <g fill="currentColor" opacity="0.42">
              <rect x="412" y="64" width="1" height="116" />
              <rect x="416" y="64" width="3" height="116" />
              <rect x="422" y="64" width="1" height="116" />
              <rect x="426" y="64" width="2" height="116" />
              <rect x="431" y="64" width="1" height="116" />
              <rect x="435" y="64" width="3" height="116" />
              <rect x="441" y="64" width="1" height="116" />
              <rect x="445" y="64" width="2" height="116" />
            </g>

            <text x="30" y="30" class="paper-svg-mono">FIG. 01 / SCALE 1:1</text>
            <text x="292" y="304" text-anchor="middle" class="paper-svg-mono">Ø 188 / REF</text>
            <text x="398" y="88" class="paper-svg-mono">ORIGIN / 0,0</text>
            <text x="30" y="238" class="paper-svg-mono">240</text>
            <text x="292" y="318" text-anchor="middle" class="paper-svg-mono">
              DITTO / LOCAL / 127.0.0.1
            </text>
          </svg>
        </div>
      </article>

      <article class="paper-ink" aria-label="Weekly completion">
        <div class="paper-ink__head">
          <span class="paper-micro">WEEK 49</span>
          <span class="paper-ref">[ 02 ]</span>
        </div>
        <div class="paper-ink__value">{{ stats.completion }}<span>%</span></div>
        <p class="paper-ink__label">TASK COMPLETION</p>
        <div class="paper-ink__bar"><span :style="{ width: `${stats.completion}%` }" /></div>
        <div class="paper-ink__ticks">
          <span>0</span><span>25</span><span>50</span><span>75</span><span>100</span>
        </div>
        <div class="paper-ink__foot">
          <span>{{ stats.done }} / {{ stats.total }}</span>
          <span>{{ stats.dueToday }} DUE TODAY</span>
        </div>
        <svg class="paper-ink__spark" viewBox="0 0 240 34" preserveAspectRatio="none" fill="none">
          <path :d="sparkPath" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke" />
        </svg>
      </article>
    </section>

    <section class="paper-stats" aria-label="Workspace stats">
      <article v-for="tile in statTiles" :key="tile.label" class="paper-stat">
        <div class="paper-stat__head">
          <span class="paper-micro">{{ tile.label }}</span>
          <span class="paper-ref">{{ tile.ref }}</span>
        </div>
        <div class="paper-stat__value">{{ tile.value }}</div>
        <div class="paper-stat__foot">
          <span class="paper-dot" :class="tile.tone ? `is-${tile.tone}` : ''" />
          {{ tile.foot }}
        </div>
      </article>
    </section>

    <section class="paper-split" aria-label="Focus and activity">
      <article class="paper-panel">
        <div class="paper-panel__head">
          <div>
            <span class="paper-micro">TASK FOCUS / 03</span>
            <h2 class="paper-panel__title">Today</h2>
          </div>
          <RouterLink class="paper-link" :to="modulePath('tasks')">
            OPEN TASKS
            <ArrowUpRight :size="9" :stroke-width="1.7" />
          </RouterLink>
        </div>
        <div class="paper-panel__body">
          <RouterLink
            v-for="task in focusTasks"
            :key="task.id"
            class="paper-task"
            :to="modulePath('tasks')"
          >
            <span class="paper-task__box" />
            <span class="paper-task__body">
              <span class="paper-task__title">{{ task.title }}</span>
              <span class="paper-task__meta">
                <span class="paper-tag">{{ projectTitle(task) }}</span>
                {{ dueText(task) }}
              </span>
            </span>
            <span class="paper-task__prio" :class="{ 'is-signal': isTodoOverdue(task) }">
              {{ isTodoOverdue(task) ? 'P1' : 'P2' }}
            </span>
          </RouterLink>
          <div v-if="focusTasks.length === 0" class="paper-empty">
            NO OPEN TASKS / A CLEAN SHEET.
          </div>
          <div class="paper-panel__foot">
            <span>{{ focusTasks.length }} OF {{ stats.open }} SHOWN</span>
            <RouterLink class="paper-link" :to="modulePath('tasks')">VIEW ALL TASKS</RouterLink>
          </div>
        </div>
      </article>

      <article class="paper-panel">
        <div class="paper-panel__head">
          <div>
            <span class="paper-micro">ACTIVITY / 04</span>
            <h2 class="paper-panel__title">Completion rhythm</h2>
          </div>
          <div class="paper-legend">
            <span><i />DONE</span>
            <span><i class="is-soft" />WEEK</span>
          </div>
        </div>
        <div class="paper-panel__body">
          <svg class="paper-chart" viewBox="0 0 640 236" fill="none" aria-label="Last 7 days">
            <g stroke="currentColor" opacity="0.12" stroke-dasharray="2 5">
              <path d="M40 200h560M40 160h560M40 120h560M40 80h560M40 40h560" />
            </g>

            <g class="paper-svg-mono" text-anchor="start" opacity="0.55">
              <text v-for="tick in chartTicks" :key="tick.y" x="6" :y="tick.y + 3">
                {{ tick.label }}
              </text>
            </g>

            <path :d="activityArea" class="paper-chart__area" />
            <path
              :d="activityLine"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linejoin="round"
              vector-effect="non-scaling-stroke"
            />

            <g fill="currentColor">
              <circle
                v-for="point in activityPoints"
                :key="`${point.x}-${point.y}`"
                :cx="point.x"
                :cy="point.y"
                r="1.8"
              />
            </g>

            <g class="paper-svg-mono" text-anchor="middle" opacity="0.5">
              <text v-for="point in activityPoints" :key="`label-${point.x}`" :x="point.x" y="220">
                {{ point.label }}
              </text>
            </g>
          </svg>
          <div class="paper-panel__foot">
            <span>LAST 7 DAYS</span>
            <span>{{ stats.done }} COMPLETED / {{ stats.open }} OPEN</span>
          </div>
        </div>
      </article>
    </section>

    <section class="paper-three" aria-label="Files, notes and modules">
      <article class="paper-panel">
        <div class="paper-panel__head">
          <div>
            <span class="paper-micro">FILES / 05</span>
            <h2 class="paper-panel__title">Recent</h2>
          </div>
          <RouterLink class="paper-link" :to="modulePath('files')">
            LIBRARY
            <ArrowUpRight :size="9" :stroke-width="1.7" />
          </RouterLink>
        </div>
        <div class="paper-panel__body">
          <div class="paper-files">
            <RouterLink
              v-for="file in recentFiles"
              :key="file.id"
              class="paper-file"
              :to="modulePath('files')"
            >
              <span class="paper-file__thumb" :data-type="fileExt(file)">
                <span>{{ fileExt(file) }}</span>
              </span>
              <span class="paper-file__copy">
                <strong>{{ file.name }}</strong>
                <small>{{ filesSizeLabel(file.size) }}</small>
              </span>
            </RouterLink>
            <div v-if="recentFiles.length === 0" class="paper-empty">
              NO FILES / DROP ONE IN.
            </div>
          </div>
          <div class="paper-panel__foot">
            <span>{{ filesState.totalFiles }} FILES / {{ filesSizeLabel(filesState.totalBytes) }}</span>
            <RouterLink class="paper-link" :to="modulePath('files')">OPEN FILES</RouterLink>
          </div>
        </div>
      </article>

      <article class="paper-panel">
        <div class="paper-panel__head">
          <div>
            <span class="paper-micro">NOTES / 06</span>
            <h2 class="paper-panel__title">Recent edits</h2>
          </div>
          <RouterLink class="paper-link" :to="modulePath('notes')">
            ALL NOTES
            <ArrowUpRight :size="9" :stroke-width="1.7" />
          </RouterLink>
        </div>
        <div class="paper-panel__body">
          <div class="paper-notes">
            <button
              v-for="(note, index) in recentNotes"
              :key="note.path"
              type="button"
              class="paper-note"
              :class="{ 'is-active': index === 0 }"
              @click="openRecentNote(note)"
            >
              <span class="paper-note__date">{{ noteDate(note.mtimeMs) }}</span>
              <span class="paper-note__copy">
                <strong>{{ noteTitle(note) }}</strong>
                <small>{{ noteFolder(note) }}</small>
              </span>
              <ArrowUpRight class="paper-note__arrow" :size="9" :stroke-width="1.7" />
            </button>
            <div v-if="notesLoading" class="paper-empty">READING NOTES...</div>
            <div v-else-if="notesError" class="paper-empty">{{ notesError }}</div>
            <div v-else-if="recentNotes.length === 0" class="paper-empty">
              NO NOTES YET / START A SHEET.
            </div>
          </div>
          <div class="paper-panel__foot">
            <span>{{ notesTotal }} NOTES</span>
            <RouterLink class="paper-link" :to="modulePath('notes')">OPEN NOTES</RouterLink>
          </div>
        </div>
      </article>

      <article class="paper-panel">
        <div class="paper-panel__head">
          <div>
            <span class="paper-micro">MODULES / 07</span>
            <h2 class="paper-panel__title">Workspace</h2>
          </div>
          <RouterLink class="paper-link" to="/modules">
            LIBRARY
            <ArrowUpRight :size="9" :stroke-width="1.7" />
          </RouterLink>
        </div>
        <div class="paper-panel__body">
          <div class="paper-modules">
            <RouterLink
              v-for="module in moduleLinks"
              :key="module.id"
              class="paper-module"
              :to="modulePath(module.id)"
            >
              <span class="paper-module__icon">
                <component :is="module.icon" :size="13" :stroke-width="1.4" />
              </span>
              <span class="paper-module__copy">
                <strong>{{ module.name }}</strong>
                <small>{{ module.nameZh }}</small>
              </span>
              <ArrowUpRight class="paper-module__arrow" :size="9" :stroke-width="1.7" />
            </RouterLink>
          </div>
          <div class="paper-panel__foot">
            <span>{{ moduleLinks.length }} MODULES</span>
            <span>LOCAL-FIRST</span>
          </div>
        </div>
      </article>
    </section>
  </section>
</template>

<style scoped>
.paper-dashboard {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: 100%;
  height: 100%;
  padding: 18px 20px 30px;
  overflow-y: auto;
  color: var(--text);
}

/* Micro type ------------------------------------------------------------- */

.paper-micro,
.paper-ref {
  font-family: var(--font-mono);
  line-height: 1.3;
  text-transform: uppercase;
}

.paper-micro {
  color: var(--text-muted);
  font-size: 9px;
  letter-spacing: 0.13em;
}

.paper-ref {
  color: var(--text-faint);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.paper-svg-mono {
  fill: currentColor;
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.11em;
  text-transform: uppercase;
  opacity: 0.62;
}

/* View bar --------------------------------------------------------------- */

.paper-bar {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  justify-content: space-between;
  padding: 2px 2px 0;
}

.paper-bar__id {
  display: flex;
  gap: 10px;
  align-items: baseline;
}

.paper-bar__sub {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.1em;
}

.paper-bar__meta {
  display: flex;
  gap: 13px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.08em;
}

.paper-live {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.paper-live i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--success);
}

/* Material --------------------------------------------------------------- */

.paper-panel {
  position: relative;
  min-width: 0;
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--paper-shadow-panel);
}

.paper-panel__head {
  display: flex;
  gap: 14px;
  align-items: flex-start;
  justify-content: space-between;
  padding: 15px 17px 0;
}

.paper-panel__title {
  margin: 3px 0 0;
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 500;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.paper-panel__body {
  padding: 13px 17px 17px;
}

.paper-panel__foot {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding-top: 12px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.08em;
}

.paper-link {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  transition: color 140ms var(--ease-out);
}

.paper-link:hover {
  color: var(--text);
}

/* Hero ------------------------------------------------------------------- */

.paper-hero-row {
  display: grid;
  grid-template-columns: minmax(0, 1.62fr) minmax(286px, 0.72fr);
  gap: 14px;
}

.paper-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(250px, 0.96fr);
  overflow: hidden;
  background: var(--surface-raised);
}

.paper-hero__copy {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 26px 28px 24px;
}

.paper-kicker {
  display: flex;
  gap: 10px;
  align-items: center;
}

.paper-kicker::after {
  flex: 1;
  height: 1px;
  background: repeating-linear-gradient(90deg, var(--line) 0 1px, transparent 1px 7px);
  content: '';
  opacity: 0.6;
}

.paper-hero__title {
  max-width: 520px;
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(38px, 3.6vw, 53px);
  font-weight: 500;
  letter-spacing: -0.045em;
  line-height: 0.98;
}

.paper-hero__title span {
  color: var(--text-muted);
}

.paper-hero__lede {
  max-width: 42ch;
  margin: 0;
  color: var(--text-soft);
  font-size: 13.5px;
  line-height: 1.65;
}

.paper-hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  padding-top: 2px;
}

.paper-hint {
  margin-left: 4px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
}

.paper-hero__stats {
  display: flex;
  margin-top: auto;
  padding-top: 18px;
}

.paper-hero__stats > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding-right: 22px;
}

.paper-hero__stats > div + div {
  padding-left: 22px;
}

.paper-hero__stats strong {
  font-family: var(--font-display);
  font-size: 25px;
  font-weight: 500;
  letter-spacing: -0.045em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.paper-hero__stats strong small {
  color: var(--text-muted);
  font-size: 13px;
}

.paper-hero__stats span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.1em;
}

.paper-hero__figure {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 270px;
  padding: 14px;
  background: var(--surface-sunken);
  color: var(--text-muted);
}

.paper-schematic {
  width: 100%;
  max-width: 400px;
  height: auto;
  color: var(--text-muted);
}

.paper-fig-label {
  position: absolute;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7.5px;
  letter-spacing: 0.12em;
}

.paper-fig-label--tl {
  top: 16px;
  left: 18px;
}

.paper-fig-label--br {
  right: 18px;
  bottom: 16px;
}

/* Buttons ---------------------------------------------------------------- */

.paper-btn {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 13px;
  border-radius: var(--radius-control);
  background: var(--surface-raised);
  box-shadow: var(--paper-shadow-control);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  transition:
    transform 140ms var(--ease-out),
    box-shadow 140ms var(--ease-out),
    background-color 140ms var(--ease-out),
    color 140ms var(--ease-out);
}

.paper-btn:hover {
  background: var(--surface-raised);
  box-shadow: var(--paper-shadow-raise);
  transform: translateY(-1px);
}

.paper-btn:active {
  transform: translateY(0);
  box-shadow: var(--paper-shadow-control);
}

.paper-btn--primary {
  background: var(--paper-ink);
  box-shadow: var(--paper-primary-shadow);
  color: var(--on-accent);
}

.paper-btn--primary:hover {
  background: var(--accent-fill-hover);
  box-shadow: var(--paper-primary-shadow-hover);
}

/* Ink tile --------------------------------------------------------------- */

.paper-ink {
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 17px 18px 16px;
  border-radius: var(--radius-card);
  background: var(--paper-ink);
  box-shadow: var(--paper-ink-shadow);
  color: var(--on-accent);
}

.paper-ink::before {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, color-mix(in srgb, var(--on-accent) 4.5%, transparent) 1px, transparent 1px),
    linear-gradient(to bottom, color-mix(in srgb, var(--on-accent) 4.5%, transparent) 1px, transparent 1px);
  background-size: 22px 22px;
  content: '';
  mask-image: linear-gradient(180deg, #000 0%, transparent 82%);
  pointer-events: none;
}

.paper-ink__head,
.paper-ink__value,
.paper-ink__label,
.paper-ink__bar,
.paper-ink__ticks,
.paper-ink__foot,
.paper-ink__spark {
  position: relative;
  z-index: 1;
}

.paper-ink__head {
  display: flex;
  justify-content: space-between;
}

.paper-ink__head .paper-micro {
  color: color-mix(in srgb, var(--on-accent) 52%, transparent);
}

.paper-ink__head .paper-ref {
  color: color-mix(in srgb, var(--on-accent) 36%, transparent);
}

.paper-ink__value {
  margin-top: 20px;
  font-family: var(--font-display);
  font-size: 54px;
  font-weight: 500;
  letter-spacing: -0.055em;
  line-height: 0.92;
  font-variant-numeric: tabular-nums;
}

.paper-ink__value span {
  color: color-mix(in srgb, var(--on-accent) 50%, transparent);
  font-size: 22px;
}

.paper-ink__label {
  margin: 6px 0 0;
  color: color-mix(in srgb, var(--on-accent) 46%, transparent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
}

.paper-ink__bar {
  height: 7px;
  margin-top: 22px;
  overflow: hidden;
  border-radius: 1px;
  background: color-mix(in srgb, var(--on-accent) 14%, transparent);
}

.paper-ink__bar span {
  display: block;
  height: 100%;
  border-radius: 1px;
  background: var(--on-accent);
}

.paper-ink__ticks {
  display: flex;
  justify-content: space-between;
  margin-top: 5px;
  color: color-mix(in srgb, var(--on-accent) 30%, transparent);
  font-family: var(--font-mono);
  font-size: 7.5px;
  letter-spacing: 0.06em;
}

.paper-ink__foot {
  display: flex;
  justify-content: space-between;
  margin-top: 14px;
  color: color-mix(in srgb, var(--on-accent) 55%, transparent);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.paper-ink__spark {
  width: 100%;
  height: 34px;
  margin-top: auto;
  padding-top: 12px;
  opacity: 0.45;
}

/* Stats ------------------------------------------------------------------ */

.paper-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.paper-stat {
  display: flex;
  flex-direction: column;
  min-height: 96px;
  padding: 14px 16px 13px;
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--paper-shadow-panel);
  transition:
    box-shadow 160ms var(--ease-out),
    transform 160ms var(--ease-out);
}

.paper-stat:hover {
  box-shadow: var(--paper-shadow-raise);
  transform: translateY(-1px);
}

.paper-stat__head {
  display: flex;
  justify-content: space-between;
}

.paper-stat__value {
  margin-top: auto;
  font-family: var(--font-display);
  font-size: 30px;
  font-weight: 500;
  letter-spacing: -0.05em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.paper-stat__foot {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 8px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.07em;
}

.paper-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--text-faint);
}

.paper-dot.is-signal {
  background: var(--paper-signal);
}

.paper-dot.is-ok {
  background: var(--success);
}

/* Rows ------------------------------------------------------------------- */

.paper-split {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 1.28fr);
  gap: 14px;
}

.paper-three {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

/* Tasks ------------------------------------------------------------------ */

.paper-task {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  padding: 9px 8px;
  border-radius: 3px;
  transition: background-color 120ms var(--ease-out);
}

.paper-task:hover {
  background: var(--surface-sunken);
}

.paper-task__box {
  width: 16px;
  height: 16px;
  border-radius: 2px;
  background: var(--surface-sunken);
  box-shadow: var(--paper-inset-shadow);
}

.paper-task__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.paper-task__title {
  overflow: hidden;
  color: var(--text);
  font-size: 13px;
  font-weight: 500;
  letter-spacing: -0.005em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.paper-task__meta {
  display: flex;
  gap: 9px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.paper-tag {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: var(--radius-chip);
  background: var(--surface-sunken);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.paper-task__prio {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.paper-task__prio.is-signal {
  color: var(--paper-signal);
}

/* Chart ------------------------------------------------------------------ */

.paper-chart {
  width: 100%;
  height: auto;
  overflow: visible;
  color: var(--text);
}

.paper-chart__area {
  fill: var(--paper-chart-fill);
}

.paper-legend {
  display: flex;
  gap: 14px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.07em;
}

.paper-legend span {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.paper-legend i {
  display: block;
  width: 16px;
  height: 1px;
  background: var(--text);
}

.paper-legend i.is-soft {
  background: repeating-linear-gradient(90deg, var(--text-muted) 0 3px, transparent 3px 6px);
}

/* Files ------------------------------------------------------------------ */

.paper-files {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.paper-file {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.paper-file__thumb {
  position: relative;
  display: grid;
  height: 78px;
  overflow: hidden;
  border-radius: 4px;
  background: var(--paper-thumb);
  box-shadow: var(--paper-shadow-control);
  color: var(--text-muted);
  place-items: center;
  transition:
    transform 160ms var(--ease-out),
    box-shadow 160ms var(--ease-out);
}

.paper-file:hover .paper-file__thumb {
  box-shadow: var(--paper-shadow-raise);
  transform: translateY(-2px);
}

.paper-file__thumb span {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.1em;
}

.paper-file__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.paper-file__copy strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 500;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.paper-file__copy small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

/* Notes ------------------------------------------------------------------ */

.paper-notes {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.paper-note {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) 12px;
  gap: 10px;
  align-items: center;
  width: 100%;
  padding: 9px 8px;
  border-radius: 3px;
  text-align: left;
  transition: background-color 120ms var(--ease-out);
}

.paper-note:hover {
  background: var(--surface-sunken);
}

.paper-note.is-active {
  background: var(--surface-sunken);
}

.paper-note__date {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.paper-note__copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.paper-note__copy strong {
  overflow: hidden;
  color: var(--text);
  font-size: 12.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.paper-note__copy small {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.05em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.paper-note__arrow,
.paper-module__arrow {
  color: var(--text-faint);
}

/* Modules ---------------------------------------------------------------- */

.paper-modules {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px;
}

.paper-module {
  display: flex;
  gap: 9px;
  align-items: center;
  min-width: 0;
  padding: 8px;
  border-radius: 3px;
  text-align: left;
  transition: background-color 120ms var(--ease-out);
}

.paper-module:hover {
  background: var(--surface-sunken);
}

.paper-module__icon {
  display: grid;
  flex: none;
  width: 26px;
  height: 26px;
  border-radius: 2px;
  background: var(--surface-sunken);
  color: var(--text-soft);
  place-items: center;
}

.paper-module:hover .paper-module__icon {
  background: var(--surface-raised);
}

.paper-module__copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.paper-module__copy strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.05em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.paper-module__copy small {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7.5px;
  letter-spacing: 0.05em;
}

.paper-module__arrow {
  margin-left: auto;
}

/* Empty ------------------------------------------------------------------ */

.paper-empty {
  padding: 18px 8px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  text-align: center;
}

/* Responsive ------------------------------------------------------------- */

@media (max-width: 1280px) {
  .paper-hero-row,
  .paper-split {
    grid-template-columns: minmax(0, 1fr);
  }

  .paper-three {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .paper-three > :last-child {
    grid-column: 1 / -1;
  }
}

@media (max-width: 1120px) {
  .paper-dashboard {
    padding: 14px 14px 26px;
  }

  .paper-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .paper-three {
    grid-template-columns: minmax(0, 1fr);
  }

  .paper-three > :last-child {
    grid-column: auto;
  }

  .paper-bar {
    flex-direction: column;
    gap: 6px;
    align-items: flex-start;
  }

  .paper-hero__copy {
    padding: 22px 22px 20px;
  }

  .paper-hero__figure {
    min-height: 230px;
  }
}
</style>
