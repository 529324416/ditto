<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowUpRight,
  Bot,
  Boxes,
  Cpu,
  Crosshair,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LibraryBig,
  Moon,
  Palette,
  Printer,
  Scan,
  Search,
  Settings,
  Shield,
  Sun,
  Terminal
} from '@lucide/vue'
import { AVAILABLE_THEMES } from '@shared/theme'
import { MODULES } from '@renderer/data/modules'
import { activeTheme, isLight, setMode, setTheme, state } from '@renderer/stores/appearance'
import { closeCommandPalette, commandPaletteOpen } from '@renderer/stores/ui'

interface PaletteCommand {
  id: string
  label: string
  meta: string
  group: 'GO' | 'MODULES' | 'TOOLS' | 'THEMES' | 'APPEARANCE'
  icon: Component
  keywords: string
  run: () => void
}

const themeIcons: Record<string, Component> = {
  business: Palette,
  industrial: Cpu,
  terminal: Terminal,
  blackline: Crosshair,
  thermal: Printer,
  glass: Layers,
  scifi: Scan,
  hangar: Shield
}

const router = useRouter()
const query = ref('')
const activeIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)

const commands = computed<PaletteCommand[]>(() => {
  const navigate: PaletteCommand[] = [
    {
      id: 'nav-dashboard',
      label: 'Dashboard',
      meta: 'OVERVIEW',
      group: 'GO',
      icon: LayoutGrid,
      keywords: 'home overview dashboard 总览',
      run: () => void router.push('/')
    },
    {
      id: 'nav-modules',
      label: 'Module Library',
      meta: '06 INSTALLED',
      group: 'GO',
      icon: LibraryBig,
      keywords: 'modules extensions library 模块 扩展',
      run: () => void router.push('/modules')
    },
    {
      id: 'nav-settings',
      label: 'Settings',
      meta: 'APPEARANCE / SYSTEM',
      group: 'GO',
      icon: Settings,
      keywords: 'settings preferences config 设置 偏好',
      run: () => void router.push('/settings')
    },
    {
      id: 'system-workers',
      label: 'Worker Hub',
      meta: 'SYSTEM / WORKERS',
      group: 'GO',
      icon: Boxes,
      keywords: 'worker hub background service todo brief 后台 服务 工作者',
      run: () => void router.push('/workers')
    }
  ]

  const tools: PaletteCommand[] = [
    {
      id: 'tools-icons',
      label: 'Icon Pool',
      meta: 'TOOL LAYER / ICONS',
      group: 'TOOLS',
      icon: ImageIcon,
      keywords: 'icons icon pool svg upload library 图标 图标池',
      run: () => void router.push('/tools/icons')
    },
    {
      id: 'tools-ai',
      label: 'AI Console',
      meta: 'TOOL LAYER / AI',
      group: 'TOOLS',
      icon: Bot,
      keywords: 'ai llm provider ollama deepseek openai model api key 模型 工具 提供商',
      run: () => void router.push('/tools/ai')
    }
  ]

  const modules: PaletteCommand[] = MODULES.map((module) => ({
    id: `module-${module.id}`,
    label: `${module.name} — ${module.nameZh}`,
    meta: `MODULE ${module.index}`,
    group: 'MODULES',
    icon: module.icon,
    keywords: `${module.name} ${module.nameZh} ${module.tags.join(' ')}`,
    run: () => void router.push(`/module/${module.id}`)
  }))

  const themes: PaletteCommand[] = AVAILABLE_THEMES.map((theme) => ({
    id: `theme-${theme.id}`,
    label: `${theme.label} theme`,
    meta:
      theme.id === state.themeId
        ? 'CURRENT THEME'
        : theme.modes.length === 1
          ? theme.modes[0] === 'light'
            ? 'LIGHT ONLY'
            : 'DARK ONLY'
          : 'DARK / LIGHT',
    group: 'THEMES',
    icon: themeIcons[theme.id] ?? Palette,
    keywords: `theme skin ${theme.label} ${theme.caption} 主题 皮肤`,
    run: () => setTheme(theme.id, { x: window.innerWidth / 2, y: window.innerHeight / 2 })
  }))

  const appearance: PaletteCommand[] = []

  if (activeTheme.value.modes.includes('light')) {
    appearance.push({
      id: 'mode-light',
      label: 'Switch to light mode',
      meta: isLight.value ? 'CURRENT MODE' : `${state.themeId.toUpperCase()}.LIGHT`,
      group: 'APPEARANCE',
      icon: Sun,
      keywords: 'light theme appearance 明亮 白',
      run: () => setMode('light', { x: window.innerWidth / 2, y: window.innerHeight / 2 })
    })
  }

  if (activeTheme.value.modes.includes('dark')) {
    appearance.push({
      id: 'mode-dark',
      label: 'Switch to dark mode',
      meta: !isLight.value ? 'CURRENT MODE' : `${state.themeId.toUpperCase()}.DARK`,
      group: 'APPEARANCE',
      icon: Moon,
      keywords: 'dark theme appearance 黑暗 夜间',
      run: () => setMode('dark', { x: window.innerWidth / 2, y: window.innerHeight / 2 })
    })
  }

  return [...navigate, ...modules, ...tools, ...themes, ...appearance]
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
