<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowUpRight,
  Bot,
  Boxes,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  LibraryBig,
  ListChecks,
  Settings as SettingsIcon
} from '@lucide/vue'
import { MODULES, modulePath } from '@renderer/data/modules'
import { useClock } from '@renderer/composables/useClock'
import { hydrateNotesStore, openNote } from '@renderer/features/notes/store'
import { listNotes } from '@renderer/features/notes/repository'
import { useWorkspaceStore } from '@renderer/stores/workspace'
import {
  flattenNotesEntries,
  notesDisplayName,
  notesFileExtension,
  type NotesEntry
} from '@shared/notes'
import {
  isTodoDueToday,
  isTodoOverdue,
  type TodoTask
} from '@renderer/features/todo/model'
import { useTodoBrowseMode } from '@renderer/features/todo/browse-mode'
import { useTodoStore } from '@renderer/features/todo/store'
import { useAppearance } from '@renderer/stores/appearance'

const router = useRouter()
const workspaceStore = useWorkspaceStore()
const { clock } = useClock()
const { state } = useAppearance()
const { setMode } = useTodoBrowseMode()
const { stats, activeProjects, taskNodes, projectById } = useTodoStore()

const recentNotes = ref<NotesEntry[]>([])
const recentLoading = ref(true)
const recentError = ref<string | null>(null)

async function loadRecentNotes(): Promise<void> {
  recentLoading.value = true
  recentError.value = null
  try {
    const tree = await listNotes()
    recentNotes.value = flattenNotesEntries(tree.entries)
      .filter((entry) => entry.kind === 'file')
      .sort((left, right) => right.mtimeMs - left.mtimeMs)
      .slice(0, 5)
  } catch {
    recentNotes.value = []
    recentError.value = 'RECENT NOTES UNAVAILABLE'
  } finally {
    recentLoading.value = false
  }
}

function recentFolder(note: NotesEntry): string {
  const slash = note.path.lastIndexOf('/')
  return slash < 0 ? 'NOTES ROOT' : note.path.slice(0, slash)
}

function recentType(note: NotesEntry): string {
  return notesFileExtension(note.name)?.replace(/^\./, '').toUpperCase() ?? 'FILE'
}

function recentTime(note: NotesEntry): string {
  const date = new Date(note.mtimeMs)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

async function openRecentNote(note: NotesEntry): Promise<void> {
  try {
    await hydrateNotesStore()
    if (router.currentRoute.value.path !== '/module/notes') {
      await router.push('/module/notes')
      await nextTick()
    }
    if (!(await openNote(note.path))) await loadRecentNotes()
  } catch {
    recentError.value = 'UNABLE TO OPEN NOTE'
  }
}

onMounted(() => {
  void loadRecentNotes()
})

watch(
  () => workspaceStore.current.value?.id,
  () => {
    void loadRecentNotes()
  }
)

const openTasks = computed(() => {
  const projectIds = new Set(activeProjects.value.map((project) => project.id))
  return taskNodes().filter(
    (task) => task.status === 'open' && projectIds.has(task.projectId)
  )
})

const focusTasks = computed(() =>
  [...openTasks.value]
    .sort(
      (left, right) =>
        taskPriority(left) - taskPriority(right) ||
        (left.dueDate ?? '9999-12-31').localeCompare(right.dueDate ?? '9999-12-31')
    )
    .slice(0, 6)
)

function taskPriority(task: TodoTask): number {
  if (isTodoOverdue(task)) return 0
  if (isTodoDueToday(task)) return 1
  if (task.dueDate) return 2
  return 3
}

function projectTitle(task: TodoTask): string {
  return projectById.value.get(task.projectId)?.title ?? 'No project'
}

function dueText(task: TodoTask): string {
  if (isTodoOverdue(task)) return 'OVERDUE'
  if (isTodoDueToday(task)) return 'TODAY'
  if (task.dueDate) return task.dueDate.slice(5).replace('-', ' / ')
  return 'NO DATE'
}

function dueTone(task: TodoTask): 'accent' | 'primary' | 'muted' {
  if (isTodoOverdue(task)) return 'accent'
  if (isTodoDueToday(task)) return 'primary'
  return 'muted'
}

const surfaces = computed(() => [
  {
    id: 'tasks',
    name: 'Tasks',
    zh: '任务',
    icon: ListChecks,
    to: modulePath('tasks'),
    meta: `${stats.value.open} OPEN / ${stats.value.total} TOTAL`,
    copy: 'Open tasks, groups, projects and the kanban board.',
    state: 'ACTIVE'
  },
  {
    id: 'files',
    name: 'Files',
    zh: '资产库',
    icon: FolderOpen,
    to: modulePath('files'),
    meta: 'ASSET LIBRARY',
    copy: 'Images, video, PDF, references and thumbnails.',
    state: 'LOCAL'
  },
  {
    id: 'ai',
    name: 'AI Console',
    zh: 'AI 连接',
    icon: Bot,
    to: '/tools/ai',
    meta: 'PROVIDERS / STREAM',
    copy: 'Provider health, one-shot prompts and streaming.',
    state: 'READY'
  },
  {
    id: 'icons',
    name: 'Icon Pool',
    zh: '图标池',
    icon: ImageIcon,
    to: '/tools/icons',
    meta: 'SVG LIBRARY',
    copy: 'Shared icons for notes, files and module surfaces.',
    state: 'READY'
  },
  {
    id: 'workers',
    name: 'Worker Hub',
    zh: '后台服务',
    icon: Boxes,
    to: '/workers',
    meta: 'BACKGROUND JOBS',
    copy: 'Schedules, background runs and execution logs.',
    state: 'READY'
  },
  {
    id: 'library',
    name: 'Module Library',
    zh: '模块库',
    icon: LibraryBig,
    to: '/modules',
    meta: 'EXTENSIONS',
    copy: 'Discover and open every installed module surface.',
    state: 'READY'
  }
])

const moduleCards = [
  {
    id: 'settings',
    kicker: 'SYSTEM / SETTINGS',
    title: 'Settings center',
    copy: 'Appearance, commands, data and system.',
    action: 'OPEN SETTINGS',
    icon: SettingsIcon,
    to: '/settings',
    state: 'READY'
  },
  {
    id: 'files',
    kicker: 'FILES / 05',
    title: 'Asset library',
    copy: 'Content-addressed images, video, PDF and references.',
    action: 'OPEN FILES',
    icon: FolderOpen,
    to: modulePath('files'),
    state: 'LOCAL'
  },
  {
    id: 'ai',
    kicker: 'TOOLS / AI',
    title: 'AI Console',
    copy: 'Providers, one-shot prompts and streaming output.',
    action: 'OPEN AI',
    icon: Bot,
    to: '/tools/ai',
    state: 'READY'
  },
  {
    id: 'workers',
    kicker: 'SYSTEM / WORKERS',
    title: 'Worker Hub',
    copy: 'Background services, schedules and run logs.',
    action: 'OPEN WORKERS',
    icon: Boxes,
    to: '/workers',
    state: 'READY'
  }
] as const

const moduleCount = String(MODULES.length).padStart(2, '0')
</script>

<template>
  <section class="studio-dashboard">
    <div class="studio-bar">
      <div class="studio-bar__identity">
        <span class="studio-bar__index">01</span>
        <span class="studio-bar__title">DASHBOARD</span>
        <span class="studio-bar__sep">/</span>
        <span class="studio-bar__sub">STUDIO SURFACES</span>
      </div>
      <div class="studio-bar__status">
        <span class="live-dot" />
        <span>{{ clock.weekday }} {{ clock.date }}</span>
        <span class="studio-bar__sep">/</span>
        <span>{{ clock.time }}</span>
        <span class="studio-bar__sep">/</span>
        <span class="studio-bar__sub">{{ state.themeId }}.{{ state.mode }}</span>
      </div>
    </div>

    <div class="studio-grid">
      <RouterLink
        class="studio-tile studio-tile--tasks"
        :to="modulePath('tasks')"
        aria-label="Open Tasks in Kanban"
        @click="setMode('kanban')"
      >
        <header class="studio-tile__head">
          <span class="studio-tile__kicker">TASKS / TODAY</span>
          <span class="studio-tile__index">01</span>
        </header>

        <div class="task-summary">
          <span class="task-summary__number">{{ stats.open }}</span>
          <span class="task-summary__meta">OPEN / {{ stats.total }} TOTAL</span>
          <span class="task-summary__pills">
            <span class="studio-pill studio-pill--accent">{{ stats.overdue }} OVERDUE</span>
            <span class="studio-pill studio-pill--secondary">{{ stats.completion }}% DONE</span>
          </span>
        </div>

        <ul v-if="focusTasks.length" class="focus-list">
          <li v-for="task in focusTasks" :key="task.id" class="focus-row">
            <span class="focus-row__dot" :class="`is-${dueTone(task)}`" />
            <span class="focus-row__copy">
              <span class="focus-row__title">{{ task.title }}</span>
              <span class="focus-row__meta">{{ projectTitle(task) }}</span>
            </span>
            <span class="focus-row__due" :class="`is-${dueTone(task)}`">
              {{ dueText(task) }}
            </span>
          </li>
        </ul>

        <div v-else class="focus-empty">
          <span>No open tasks in active projects.</span>
          <span>Create one from Tasks → EDIT.</span>
        </div>

        <footer class="studio-tile__foot">
          <span>{{ focusTasks.length }} PRIORITIES</span>
          <span class="studio-tile__action">
            OPEN KANBAN
            <ArrowUpRight :size="12" :stroke-width="1.7" />
          </span>
        </footer>
      </RouterLink>

      <article class="studio-tile studio-tile--modules">
        <header class="studio-tile__head">
          <div class="studio-tile__heading">
            <span class="studio-tile__kicker">STUDIO SURFACES</span>
            <span class="studio-tile__zh">笔记 / 模块</span>
          </div>
          <span class="studio-tile__meta">NOTES + {{ surfaces.length }} MODULES</span>
        </header>

        <section class="notes-panel">
          <RouterLink class="notes-entry" to="/notes">
            <span class="notes-entry__icon">
              <FileText :size="22" :stroke-width="1.6" />
            </span>
            <span class="notes-entry__copy">
              <span class="notes-entry__kicker">NOTES / 03</span>
              <strong>Markdown workspace</strong>
              <span class="notes-entry__text">
                WYSIWYG, SOURCE, Canvas, attachments and global search.
              </span>
              <span class="notes-entry__tags">
                <i>WYSIWYG</i>
                <i>SOURCE</i>
                <i>CANVAS</i>
                <i>SEARCH</i>
              </span>
            </span>
            <span class="notes-entry__state">LOCAL</span>
            <span class="notes-entry__action">
              OPEN NOTES
              <ArrowUpRight :size="13" :stroke-width="1.7" />
            </span>
          </RouterLink>

          <div class="notes-recent">
            <header class="notes-recent__head">
              <span>RECENTLY EDITED</span>
              <span>{{ recentNotes.length }} DOCS</span>
            </header>

            <div v-if="recentLoading" class="notes-recent__status">READING NOTES…</div>
            <div v-else-if="recentError" class="notes-recent__status is-error">
              {{ recentError }}
            </div>
            <ul v-else-if="recentNotes.length" class="notes-recent__list">
              <li v-for="note in recentNotes" :key="note.path">
                <button
                  type="button"
                  class="notes-recent__row"
                  :title="note.path"
                  @click="openRecentNote(note)"
                >
                  <span class="notes-recent__type">{{ recentType(note) }}</span>
                  <span class="notes-recent__copy">
                    <strong>{{ notesDisplayName(note.name) }}</strong>
                    <small>{{ recentFolder(note) }}</small>
                  </span>
                  <span class="notes-recent__time">{{ recentTime(note) }}</span>
                  <ArrowUpRight
                    class="notes-recent__arrow"
                    :size="11"
                    :stroke-width="1.7"
                  />
                </button>
              </li>
            </ul>
            <div v-else class="notes-recent__empty">
              <span>No notes yet.</span>
              <RouterLink to="/notes">OPEN NOTES</RouterLink>
            </div>
          </div>
        </section>

        <div class="module-grid">
          <RouterLink
            v-for="surface in surfaces"
            :key="surface.id"
            class="module-cell"
            :to="surface.to"
          >
            <span class="module-cell__icon">
              <component :is="surface.icon" :size="15" :stroke-width="1.7" />
            </span>
            <span class="module-cell__copy">
              <strong>{{ surface.name }}</strong>
              <small>{{ surface.zh }} / {{ surface.meta }}</small>
              <span class="module-cell__copy-line">{{ surface.copy }}</span>
            </span>
            <span class="module-cell__state">{{ surface.state }}</span>
            <ArrowUpRight class="module-cell__arrow" :size="12" :stroke-width="1.7" />
          </RouterLink>
        </div>
      </article>

      <RouterLink
        v-for="card in moduleCards"
        :key="card.id"
        class="studio-tile module-card"
        :class="`studio-tile--${card.id}`"
        :to="card.to"
      >
        <header class="module-card__head">
          <span class="module-card__icon">
            <component :is="card.icon" :size="15" :stroke-width="1.7" />
          </span>
          <span class="module-card__kicker">{{ card.kicker }}</span>
          <span class="module-card__state">{{ card.state }}</span>
        </header>
        <strong>{{ card.title }}</strong>
        <p>{{ card.copy }}</p>
        <footer class="module-card__foot">
          <span>{{ card.action }}</span>
          <ArrowUpRight :size="12" :stroke-width="1.7" />
        </footer>
      </RouterLink>

      <RouterLink class="studio-tile studio-tile--library" to="/modules">
        <div class="library-main">
          <span class="library-kicker">CUSTOM DASHBOARD / MODULE LIBRARY</span>
          <strong>MAKE THE DESK YOURS.</strong>
          <span class="library-sub">Tasks · Notes · Files · AI · Icons · Workers</span>
        </div>
        <div class="library-side">
          <span class="library-count">{{ moduleCount }} <i>/</i> SURFACES</span>
          <span class="library-action">
            OPEN LIBRARY
            <span class="library-arrow">
              <ArrowUpRight :size="15" :stroke-width="1.5" />
            </span>
          </span>
        </div>
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.studio-dashboard {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  padding: 12px var(--page-pad) var(--page-pad);
  overflow: auto;
  color: var(--text);
}

.studio-bar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  height: 21px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  white-space: nowrap;
}

.studio-bar__identity,
.studio-bar__status {
  display: flex;
  gap: 8px;
  align-items: center;
}

.studio-bar__index {
  color: var(--st-primary);
}

.studio-bar__title {
  color: var(--text-soft);
}

.studio-bar__sep {
  color: var(--line-strong);
}

.studio-bar__sub {
  color: var(--text-faint);
}

.live-dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--st-secondary);
  animation: live-pulse 2.6s ease-in-out infinite;
}

.studio-grid {
  display: grid;
  flex: 1;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-template-rows: minmax(150px, 1fr) minmax(150px, 1fr) 140px 92px;
  gap: var(--gap);
  min-height: 0;
}

.studio-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 14px 15px;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text);
  animation: tile-in 440ms var(--ease-snap) both;
  transition:
    border-color 160ms var(--ease-out),
    background-color 160ms var(--ease-out),
    transform 160ms var(--ease-out);
}

.studio-tile:nth-child(2) {
  animation-delay: 40ms;
}

.studio-tile:nth-child(3) {
  animation-delay: 80ms;
}

.studio-tile:nth-child(4) {
  animation-delay: 120ms;
}

.studio-tile:nth-child(5) {
  animation-delay: 160ms;
}

.studio-tile:nth-child(6) {
  animation-delay: 200ms;
}

.studio-tile:nth-child(7) {
  animation-delay: 240ms;
}

.studio-tile:hover {
  border-color: color-mix(in srgb, var(--st-primary) 38%, var(--line));
}

a.studio-tile:hover {
  background: var(--surface-hover);
  transform: translateY(-1px);
}

.studio-tile__head {
  position: relative;
  z-index: 2;
  display: flex;
  flex: 0 0 auto;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
  min-height: 22px;
}

.studio-tile__heading {
  display: flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}

.studio-tile__kicker {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.13em;
  line-height: 1.4;
  white-space: nowrap;
}

.studio-tile__zh {
  color: var(--text-faint);
  font-size: 9px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.studio-tile__index,
.studio-tile__meta {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.studio-tile__foot {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.studio-tile__action {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--st-primary);
  white-space: nowrap;
}

.studio-tile--tasks {
  grid-column: 1 / 5;
  grid-row: 1 / 3;
  gap: 6px;
}

.task-summary {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  padding: 4px 0 6px;
  border-bottom: 1px solid var(--line-soft);
}

.task-summary__number {
  font-family: var(--font-display);
  font-size: clamp(42px, 4vw, 58px);
  font-weight: 500;
  letter-spacing: -0.055em;
  line-height: 0.9;
}

.task-summary__meta {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.task-summary__pills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-left: auto;
}

.studio-pill {
  padding: 2px 6px;
  border-radius: 2px;
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.studio-pill--accent {
  background: var(--st-accent-soft);
  color: var(--st-accent);
}

.studio-pill--secondary {
  background: var(--st-secondary-soft);
  color: var(--st-secondary);
}

.focus-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
}

.focus-row {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: 7px minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
  min-width: 0;
  padding: 8px 0;
  border-bottom: 1px solid var(--line-soft);
}

.focus-row:last-child {
  border-bottom: 0;
}

.focus-row__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-faint);
}

.focus-row__dot.is-primary {
  background: var(--st-primary);
  box-shadow: 0 0 0 4px var(--st-primary-soft);
}

.focus-row__dot.is-accent {
  background: var(--st-accent);
  box-shadow: 0 0 0 4px var(--st-accent-soft);
}

.focus-row__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.focus-row__title {
  overflow: hidden;
  color: var(--text);
  font-size: 11px;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.focus-row__meta {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.focus-row__due {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.focus-row__due.is-primary {
  color: var(--st-primary);
}

.focus-row__due.is-accent {
  color: var(--st-accent);
}

.focus-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  justify-content: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
}

.studio-tile--modules {
  display: grid;
  grid-column: 5 / 13;
  grid-row: 1 / 3;
  grid-template-rows: auto minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px;
}

.module-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(2, minmax(0, 1fr));
  gap: 7px;
  min-height: 0;
}

.module-cell {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) auto;
  grid-template-rows: auto 1fr;
  gap: 1px 8px;
  align-items: center;
  min-width: 0;
  padding: 7px 9px;
  border: 1px solid var(--line-soft);
  border-radius: 12px;
  background: var(--surface-raised);
  color: var(--text-soft);
  transition:
    border-color 150ms var(--ease-out),
    background-color 150ms var(--ease-out);
}

.module-cell:hover {
  border-color: color-mix(in srgb, var(--st-primary) 42%, var(--line));
  background: var(--surface-hover);
}

.module-cell__icon {
  display: grid;
  grid-row: 1 / 3;
  width: 32px;
  height: 32px;
  border-radius: 6px;
  background: var(--st-primary-soft);
  color: var(--st-primary);
  place-items: center;
}

.module-cell__copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.module-cell__copy strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: -0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-cell__copy small {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-cell__copy-line {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 9px;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-cell__state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.module-cell__arrow {
  align-self: end;
  justify-self: end;
  color: var(--text-faint);
}

.module-cell:hover .module-cell__arrow {
  color: var(--st-primary);
}

.notes-panel {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 8px;
  min-height: 0;
}

.notes-entry {
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr) auto auto;
  gap: 12px;
  align-items: center;
  min-width: 0;
  min-height: 0;
  padding: 12px 14px;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--st-primary) 34%, var(--line));
  border-radius: 12px;
  background:
    linear-gradient(
      115deg,
      color-mix(in srgb, var(--st-primary) 12%, transparent),
      transparent 62%
    ),
    var(--surface-raised);
  color: var(--text);
  transition:
    border-color 160ms var(--ease-out),
    background-color 160ms var(--ease-out);
}

.notes-entry:hover {
  border-color: var(--st-primary);
  background:
    linear-gradient(
      115deg,
      color-mix(in srgb, var(--st-primary) 18%, transparent),
      transparent 68%
    ),
    var(--surface-hover);
}

.notes-entry__icon {
  display: grid;
  width: 44px;
  height: 44px;
  border-radius: 6px;
  background: var(--st-primary-soft);
  color: var(--st-primary);
  place-items: center;
}

.notes-entry__copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.notes-entry__kicker {
  color: var(--st-primary);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.09em;
}

.notes-entry__copy strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 500;
  letter-spacing: -0.03em;
  line-height: 1.05;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notes-entry__text {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notes-entry__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 3px;
}

.notes-entry__tags i {
  padding: 2px 6px;
  border-radius: 2px;
  background: var(--surface-sunken);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6.5px;
  font-style: normal;
  letter-spacing: 0.04em;
}

.notes-entry__state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.05em;
}

.notes-entry__action {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--st-primary);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
  white-space: nowrap;
}

.notes-recent {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 8px 10px;
  overflow: hidden;
  border: 1px solid var(--line-soft);
  border-radius: 12px;
  background: var(--surface-raised);
  transition: border-color 160ms var(--ease-out);
}

.notes-recent:hover {
  border-color: color-mix(in srgb, var(--st-primary) 32%, var(--line));
}

.notes-recent__head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  padding: 0 2px 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.09em;
}

.notes-recent__head span:last-child {
  color: var(--line-strong);
}

.notes-recent__list {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
}

.notes-recent__row {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) auto 12px;
  gap: 7px;
  align-items: center;
  width: 100%;
  min-width: 0;
  padding: 5px 2px;
  border-bottom: 1px solid var(--line-soft);
  border-radius: 2px;
  color: var(--text-soft);
  text-align: left;
  transition:
    background-color 130ms var(--ease-out),
    color 130ms var(--ease-out);
}

.notes-recent__row:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.notes-recent__type {
  display: grid;
  min-width: 0;
  height: 20px;
  padding: 0 3px;
  overflow: hidden;
  border-radius: 2px;
  background: var(--st-primary-soft);
  color: var(--st-primary);
  font-family: var(--font-mono);
  font-size: 6.5px;
  letter-spacing: 0.02em;
  place-items: center;
  text-overflow: ellipsis;
}

.notes-recent__copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.notes-recent__copy strong {
  overflow: hidden;
  color: var(--text);
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notes-recent__copy small {
  overflow: hidden;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notes-recent__time {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  white-space: nowrap;
}

.notes-recent__arrow {
  color: var(--text-faint);
}

.notes-recent__row:hover .notes-recent__arrow {
  color: var(--st-primary);
}

.notes-recent__status,
.notes-recent__empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 3px;
  justify-content: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
}

.notes-recent__status.is-error {
  color: var(--st-accent);
}

.notes-recent__empty a {
  color: var(--st-primary);
  font-size: 8px;
  letter-spacing: 0.04em;
}

.studio-tile--settings {
  grid-column: 1 / 4;
  grid-row: 3 / 4;
}

.studio-tile--files {
  grid-column: 4 / 7;
  grid-row: 3 / 4;
}

.studio-tile--ai {
  grid-column: 7 / 10;
  grid-row: 3 / 4;
}

.studio-tile--workers {
  grid-column: 10 / 13;
  grid-row: 3 / 4;
}

.module-card {
  gap: 4px;
  padding: 12px 13px;
}

.module-card__head {
  display: flex;
  flex: 0 0 auto;
  gap: 0;
  align-items: center;
  justify-content: flex-start;
  min-height: 30px;
}

.module-card__icon {
  display: grid;
  width: 30px;
  height: 30px;
  margin-right: 8px;
  border-radius: 6px;
  background: var(--st-secondary-soft);
  color: var(--st-secondary);
  place-items: center;
}

.studio-tile--ai .module-card__icon {
  background: var(--st-primary-soft);
  color: var(--st-primary);
}

.studio-tile--workers .module-card__icon {
  background: var(--st-accent-soft);
  color: var(--st-accent);
}

.studio-tile--settings .module-card__icon {
  background: var(--surface-sunken);
  color: var(--text-muted);
}

.module-card__kicker {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.module-card__state {
  margin-left: auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
}

.module-card > strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 500;
  letter-spacing: -0.025em;
  line-height: 1.05;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.module-card > p {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  margin: 0;
  color: var(--text-muted);
  font-size: 9px;
  line-height: 1.4;
}

.module-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding-top: 6px;
  border-top: 1px solid var(--line-soft);
  color: var(--st-primary);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.studio-tile--library {
  display: flex;
  grid-column: 1 / 13;
  grid-row: 4 / 5;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 0 20px;
  border-color: color-mix(in srgb, var(--st-primary) 38%, var(--line));
  background: var(--st-primary-soft);
  color: var(--text);
}

.studio-tile--library:hover {
  border-color: var(--st-primary);
  background: color-mix(in srgb, var(--st-primary) 16%, var(--surface));
}

.library-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.library-kicker {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.12em;
}

.studio-tile--library .library-main strong {
  overflow: hidden;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(20px, 2.1vw, 28px);
  font-weight: 500;
  letter-spacing: -0.035em;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.library-sub {
  color: var(--text-muted);
  font-size: 9px;
}

.library-side {
  display: flex;
  flex: 0 0 auto;
  gap: 24px;
  align-items: center;
}

.library-count {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.07em;
  white-space: nowrap;
}

.library-count i {
  font-style: normal;
  opacity: 0.5;
}

.library-action {
  display: flex;
  gap: 10px;
  align-items: center;
  color: var(--st-primary);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.library-arrow {
  display: grid;
  width: 30px;
  height: 30px;
  border: 1px solid color-mix(in srgb, var(--st-primary) 48%, var(--line));
  border-radius: 6px;
  place-items: center;
  transition:
    background-color 150ms var(--ease-out),
    color 150ms var(--ease-out),
    transform 180ms var(--ease-snap);
}

.studio-tile--library:hover .library-arrow {
  background: var(--st-primary);
  color: var(--on-primary);
  transform: translate(2px, -2px);
}

@keyframes tile-in {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes live-pulse {
  0%,
  100% {
    opacity: 1;
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--st-secondary) 25%, transparent);
  }
  50% {
    opacity: 0.6;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--st-secondary) 0%, transparent);
  }
}

@media (max-width: 1180px) {
  .studio-dashboard {
    gap: 8px;
  }

  .studio-tile {
    padding: 11px 12px;
  }

  .studio-tile__kicker {
    font-size: 7px;
  }

  .task-summary__number {
    font-size: 42px;
  }

  .focus-row {
    padding: 6px 0;
  }

  .module-grid {
    gap: 6px;
  }

  .module-cell {
    grid-template-columns: 30px minmax(0, 1fr);
    gap: 1px 7px;
    padding: 7px;
  }

  .module-cell__icon {
    width: 30px;
    height: 30px;
  }

  .module-cell__state,
  .module-cell__arrow,
  .module-cell__copy-line {
    display: none;
  }

  .notes-panel {
    gap: 6px;
  }

  .notes-entry {
    grid-template-columns: 38px minmax(0, 1fr) auto;
    gap: 10px;
    padding: 10px 12px;
  }

  .notes-entry__icon {
    width: 38px;
    height: 38px;
  }

  .notes-entry__copy strong {
    font-size: 17px;
  }

  .notes-entry__state,
  .notes-entry__tags {
    display: none;
  }

  .module-card {
    gap: 4px;
  }

  .module-card > strong {
    font-size: 15px;
  }

  .module-card > p {
    font-size: 9px;
  }

  .studio-tile--library {
    padding: 0 14px;
  }

  .library-side {
    gap: 14px;
  }
}
</style>
