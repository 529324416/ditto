<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component } from 'vue'
import {
  ArrowUpRight,
  Bot,
  Boxes,
  Command,
  Cpu,
  Crosshair,
  Download,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  LibraryBig,
  Moon,
  Palette,
  Pencil,
  Printer,
  Save,
  Scan,
  Search,
  Server,
  MessageSquare,
  Settings,
  Shield,
  Sun,
  Terminal,
  Trash2
} from '@lucide/vue'
import { state } from '@renderer/stores/appearance'
import { closeCommandPalette, commandPaletteOpen } from '@renderer/stores/ui'
import {
  availableCommands,
  commandBindingLabel,
  commandMetaText,
  PALETTE_GROUP_ORDER,
  runCommand
} from '@renderer/tools/commands'

interface PaletteCommand {
  id: string
  label: string
  meta: string
  group: 'GO' | 'MODULES' | 'TOOLS' | 'THEMES' | 'APPEARANCE'
  icon: Component
  keywords: string
  run: () => void
}

const ICONS: Record<string, Component> = {
  'layout-grid': LayoutGrid,
  library: LibraryBig,
  settings: Settings,
  workers: Boxes,
  image: ImageIcon,
  ai: Bot,
  search: Search,
  server: Server,
  message: MessageSquare,
  command: Command,
  window: LayoutGrid,
  'sun-moon': Sun,
  sun: Sun,
  moon: Moon,
  module: Boxes,
  save: Save,
  'notes-new': FileText,
  'notes-folder': FolderPlus,
  'notes-rename': Pencil,
  'notes-zen': Crosshair,
  'notes-pdf': Download,
  'notes-draft': FileText,
  'notes-draft-new': FileText,
  'notes-panel': FileText,
  'files-new-folder': FolderPlus,
  'files-rename': Pencil,
  'files-delete': Trash2,
  business: Palette,
  scifi: Scan,
  hangar: Shield,
  'retro-futurism': Palette,
  techwear: Shield,
  studio: LayoutDashboard
}

function iconFor(name: string | undefined): Component {
  return (name && ICONS[name]) || Command
}

const query = ref('')
const activeIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)

const commands = computed<PaletteCommand[]>(() => {
  const mapped = availableCommands.value.map((definition) => ({
    id: definition.id,
    label: definition.title,
    meta: [commandMetaText(definition), commandBindingLabel(definition)]
      .filter(Boolean)
      .join(' · '),
    group: definition.group,
    icon: iconFor(definition.icon),
    keywords: definition.keywords.join(' '),
    run: () => {
      void runCommand(definition.id, 'palette')
    }
  }))
  // Definitions are registered by area; sort by the palette's group order while
  // keeping the declared order inside each group.
  return mapped.sort(
    (left, right) =>
      PALETTE_GROUP_ORDER.indexOf(left.group) - PALETTE_GROUP_ORDER.indexOf(right.group)
  )
})

const filtered = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return commands.value
  return commands.value.filter((command) =>
    `${command.label} ${command.meta} ${command.keywords}`.toLowerCase().includes(term)
  )
})

const activeCommand = computed(() => filtered.value[activeIndex.value])

function groupVisible(index: number): boolean {
  if (index === 0) return true
  return filtered.value[index].group !== filtered.value[index - 1].group
}

function close(): void {
  closeCommandPalette()
}

function select(command: PaletteCommand | undefined): void {
  if (!command) return
  command.run()
  close()
}

function move(delta: number): void {
  const length = filtered.value.length
  if (!length) return
  activeIndex.value = (activeIndex.value + delta + length) % length
  void nextTick(() => {
    document
      .getElementById(`palette-item-${activeIndex.value}`)
      ?.scrollIntoView({ block: 'nearest' })
  })
}

function onInputKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    select(activeCommand.value)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

watch(commandPaletteOpen, (open) => {
  if (!open) return
  query.value = ''
  activeIndex.value = 0
  void nextTick(() => inputRef.value?.focus())
})

watch(query, () => {
  activeIndex.value = 0
})

watch(filtered, () => {
  if (activeIndex.value >= filtered.value.length) activeIndex.value = 0
})
</script>

<template>
  <Teleport to="body">
    <Transition name="palette">
      <div
        v-if="commandPaletteOpen"
        class="palette-backdrop"
        @mousedown.self="close"
      >
        <section
          class="palette"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <div class="palette__meta">
            <span>DITTO / COMMAND</span>
            <span>{{ String(filtered.length).padStart(2, '0') }} RESULTS</span>
            <span>LOCAL ONLY</span>
          </div>

          <div class="palette__search">
            <Search :size="17" :stroke-width="1.5" />
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              spellcheck="false"
              autocomplete="off"
              placeholder="Search commands, modules, appearance…"
              aria-label="Search commands"
              :aria-activedescendant="
                activeCommand ? `palette-item-${activeIndex}` : undefined
              "
              @keydown="onInputKeydown"
            />
            <kbd>ESC</kbd>
          </div>

          <div class="palette__list" role="listbox" aria-label="Available commands">
            <template v-if="filtered.length">
              <template v-for="(command, index) in filtered" :key="command.id">
                <div v-if="groupVisible(index)" class="palette__group">
                  {{ command.group }}
                </div>
                <button
                  :id="`palette-item-${index}`"
                  type="button"
                  class="palette__item"
                  :class="{ 'is-active': index === activeIndex }"
                  role="option"
                  :aria-selected="index === activeIndex"
                  @mouseenter="activeIndex = index"
                  @click="select(command)"
                >
                  <span class="palette__icon">
                    <component :is="command.icon" :size="14" :stroke-width="1.5" />
                  </span>
                  <span class="palette__label">{{ command.label }}</span>
                  <span class="palette__command-meta">{{ command.meta }}</span>
                  <ArrowUpRight :size="12" class="palette__arrow" :stroke-width="1.5" />
                </button>
              </template>
            </template>
            <div v-else class="palette__empty">
              <span>NO MATCHING COMMAND</span>
              <span>Try “theme”, “notes” or “settings”.</span>
            </div>
          </div>

          <div class="palette__foot">
            <span class="palette__hints">
              <span><kbd>↑</kbd><kbd>↓</kbd> NAVIGATE</span>
              <span><kbd>↵</kbd> EXECUTE</span>
              <span><kbd>ESC</kbd> CLOSE</span>
            </span>
            <span class="palette__brand">
              <component :is="state.mode === 'dark' ? Moon : Sun" :size="10" :stroke-width="1.6" />
              {{ state.themeId.toUpperCase() }}.{{ state.mode.toUpperCase() }}
            </span>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.palette-backdrop {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 12vh 24px 24px;
  background: var(--overlay);
  backdrop-filter: blur(5px);
}

.palette {
  width: min(640px, 100%);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface-raised);
  box-shadow: var(--shadow-popover);
  overflow: hidden;
}

.palette__meta {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  height: 30px;
  padding: 0 13px;
  border-bottom: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.13em;
}

.palette__meta span:first-child {
  color: var(--text-muted);
}

.palette__search {
  display: flex;
  gap: 11px;
  align-items: center;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line);
  color: var(--text-muted);
}

.palette__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 16px;
  letter-spacing: -0.01em;
}

.palette__search input::placeholder {
  color: var(--text-faint);
}

.palette__search kbd,
.palette__foot kbd {
  padding: 2px 4px;
  border: 1px solid var(--line);
  border-radius: 1px;
  background: var(--surface-sunken);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  line-height: 1.2;
}

.palette__list {
  max-height: 47vh;
  padding: 7px;
  overflow-y: auto;
}

.palette__group {
  padding: 10px 9px 6px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.16em;
}

.palette__item {
  display: flex;
  gap: 11px;
  align-items: center;
  width: 100%;
  min-height: 38px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 1px;
  color: var(--text-soft);
  text-align: left;
  transition:
    background-color 120ms var(--ease-out),
    border-color 120ms var(--ease-out),
    color 120ms var(--ease-out);
}

.palette__item.is-active {
  border-color: var(--line);
  background: var(--accent-soft);
  color: var(--text);
}

.palette__icon {
  display: grid;
  width: 24px;
  height: 24px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  place-items: center;
}

.palette__item.is-active .palette__icon {
  border-color: var(--line-strong);
  color: var(--accent);
}

.palette__label {
  flex: 1;
  overflow: hidden;
  font-size: 13px;
  letter-spacing: 0.005em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.palette__command-meta {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.palette__arrow {
  color: var(--text-faint);
  opacity: 0;
  transition:
    opacity 120ms var(--ease-out),
    transform 160ms var(--ease-out);
}

.palette__item.is-active .palette__arrow {
  opacity: 1;
  transform: translate(1px, -1px);
}

.palette__empty {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
  padding: 34px 16px 38px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  text-align: center;
}

.palette__empty span:last-child {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 12px;
  letter-spacing: 0;
}

.palette__foot {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  height: 34px;
  padding: 0 13px;
  border-top: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.palette__hints {
  display: flex;
  gap: 13px;
  align-items: center;
}

.palette__hints span {
  display: flex;
  gap: 4px;
  align-items: center;
}

.palette__brand {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--accent);
}

.palette-enter-active,
.palette-leave-active {
  transition: opacity 140ms var(--ease-out);
}

.palette-enter-active .palette,
.palette-leave-active .palette {
  transition: transform 190ms var(--ease-snap);
}

.palette-enter-from,
.palette-leave-to {
  opacity: 0;
}

.palette-enter-from .palette,
.palette-leave-to .palette {
  transform: translateY(-8px) scale(0.99);
}
</style>
