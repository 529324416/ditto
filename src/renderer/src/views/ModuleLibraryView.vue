<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUpRight, Layers, Plus, Search, X } from '@lucide/vue'
import { MODULES, modulePath } from '@renderer/data/modules'
import { useModuleMetrics } from '@renderer/features/todo/metrics'
import { useAppearance } from '@renderer/stores/appearance'
import { themePage } from '@renderer/themes/experiences'

const query = ref('')
const { state } = useAppearance()
const metricFor = useModuleMetrics()
const libraryPage = computed(() => themePage(state.themeId, 'library'))

const filtered = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return MODULES
  return MODULES.filter((module) =>
    `${module.name} ${module.nameZh} ${module.description} ${module.tags.join(' ')} ${module.id}`
      .toLowerCase()
      .includes(term)
  )
})
</script>

<template>
  <component :is="libraryPage" v-if="libraryPage" :key="state.themeId" />
  <section v-else class="library-view">
    <header class="page-head">
      <div class="page-head__main">
        <div class="kicker">
          <span class="kicker__index">02</span>
          <span>MODULE LIBRARY</span>
          <span class="kicker__sep">/</span>
          <span class="kicker__muted">EXTENSION LAYER</span>
        </div>
        <h1>扩展模块<span>MODULES</span></h1>
        <p>
          每个模块都是独立的功能单元，共享载体层提供的界面语言、主题与系统能力。
          当前版本只实现外壳与模块契约，功能 UI 将逐个填充。
        </p>
      </div>
      <div class="page-stats">
        <div class="stat">
          <span>INSTALLED</span>
          <strong>06</strong>
        </div>
        <div class="stat">
          <span>ACTIVE</span>
          <strong>06</strong>
        </div>
        <div class="stat">
          <span>RESERVED</span>
          <strong>∞</strong>
        </div>
      </div>
    </header>

    <div class="toolbar">
      <label class="search">
        <Search :size="14" :stroke-width="1.6" />
        <input
          v-model="query"
          type="search"
          spellcheck="false"
          placeholder="Filter modules / 搜索模块"
          aria-label="Filter modules"
        />
        <button
          v-if="query"
          type="button"
          class="search__clear"
          aria-label="Clear filter"
          @click="query = ''"
        >
          <X :size="12" :stroke-width="1.6" />
        </button>
      </label>
      <div class="toolbar__meta">
        <span>{{ String(filtered.length).padStart(2, '0') }} / {{ String(MODULES.length).padStart(2, '0') }}</span>
        <span class="toolbar__sep">/</span>
        <span>STATIC REGISTRY</span>
        <span class="toolbar__badge">V0</span>
      </div>
    </div>

    <template v-if="filtered.length">
      <div class="module-grid">
        <RouterLink
          v-for="module in filtered"
          :key="module.id"
          class="module-card"
          :to="modulePath(module.id)"
        >
          <div class="module-card__head">
            <span class="module-card__index">MODULE / {{ module.index }}</span>
            <span class="module-card__state">
              <i />
              REGISTERED
            </span>
          </div>

          <div class="module-card__icon">
            <component :is="module.icon" :size="20" :stroke-width="1.35" />
          </div>

          <div class="module-card__title-row">
            <h2>{{ module.name }}</h2>
            <span>{{ module.nameZh }}</span>
          </div>

          <p class="module-card__description">{{ module.description }}</p>

          <div class="module-card__tags">
            <span v-for="tag in module.tags" :key="tag">{{ tag }}</span>
          </div>

          <div class="module-card__foot">
            <div class="module-card__metric">
              <span>{{ metricFor(module.id).label }}</span>
              <strong>
                {{ metricFor(module.id).value }}
                <small v-if="metricFor(module.id).unit">{{ metricFor(module.id).unit }}</small>
              </strong>
            </div>
            <span class="module-card__open">
              OPEN
              <ArrowUpRight :size="14" :stroke-width="1.5" />
            </span>
          </div>
        </RouterLink>
      </div>

      <article class="reserved-slot">
        <div class="reserved-slot__identity">
          <span class="reserved-slot__index">SLOT / 07</span>
          <span class="reserved-slot__title">Next module <span>待添加</span></span>
        </div>
        <p class="reserved-slot__copy">
          扩展层保持开放。新增模块只需要一份 ModuleDefinition，并注册到静态 registry。
        </p>
        <span class="reserved-slot__path">src/renderer/src/data/modules.ts</span>
        <span class="reserved-slot__state">
          <Layers :size="10" :stroke-width="1.5" />
          RESERVED / CONTRACT READY
        </span>
        <span class="reserved-slot__plus" aria-hidden="true">
          <Plus :size="14" :stroke-width="1.3" />
        </span>
      </article>
    </template>

    <div v-else class="empty">
      <span class="empty__code">NO MATCH / 00</span>
      <h2>没有匹配的模块。</h2>
      <p>换一个关键词，或清空筛选回到全部模块。</p>
      <button type="button" @click="query = ''">CLEAR FILTER</button>
    </div>
  </section>
</template>

<style scoped>
.library-view {
  display: flex;
  flex-direction: column;
  gap: 18px;
  height: 100%;
  min-height: 0;
  padding: 22px var(--page-pad) 18px;
  overflow: auto;
}

.page-head {
  display: flex;
  gap: 32px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--line);
}

.page-head__main {
  max-width: 650px;
}

.kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.13em;
}

.kicker__index {
  color: var(--accent);
}

.kicker__sep {
  color: var(--line-strong);
}

.kicker__muted {
  color: var(--text-faint);
}

h1 {
  display: flex;
  gap: 14px;
  align-items: baseline;
  margin: 15px 0 10px;
  font-family: var(--font-display);
  font-size: clamp(34px, 4vw, 54px);
  font-weight: 400;
  letter-spacing: -0.05em;
  line-height: 0.95;
}

h1 span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 400;
  letter-spacing: 0.15em;
}

.page-head__main p {
  max-width: 540px;
  margin: 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.8;
}

.page-stats {
  display: flex;
  flex: 0 0 auto;
  gap: 0;
  padding-bottom: 3px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 86px;
  padding: 0 16px;
  border-left: 1px solid var(--line);
}

.stat:first-child {
  border-left: 0;
}

.stat span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.11em;
}

.stat strong {
  font-family: var(--font-display);
  font-size: 25px;
  font-weight: 400;
  letter-spacing: -0.04em;
  line-height: 1;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}

.search {
  display: flex;
  flex: 1;
  gap: 9px;
  align-items: center;
  max-width: 420px;
  height: 35px;
  padding: 0 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--text-muted);
  transition: border-color 160ms var(--ease-out);
}

.search:focus-within {
  border-color: var(--line-strong);
}

.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-size: 12px;
}

.search input::placeholder {
  color: var(--text-faint);
}

.search input::-webkit-search-cancel-button {
  display: none;
}

.search__clear {
  display: grid;
  width: 18px;
  height: 18px;
  color: var(--text-faint);
  place-items: center;
}

.search__clear:hover {
  color: var(--text);
}

.toolbar__meta {
  display: flex;
  gap: 7px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.toolbar__sep {
  color: var(--line-strong);
}

.toolbar__badge {
  padding: 2px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
  line-height: 1;
}

.module-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--gap);
}

.module-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 252px;
  padding: 15px;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--surface);
  animation: card-in 480ms var(--ease-snap) both;
  transition:
    border-color 180ms var(--ease-out),
    background-color 180ms var(--ease-out),
    transform 200ms var(--ease-out);
}

.module-card::before {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 1px;
  background: var(--accent);
  content: '';
  transition: width 260ms var(--ease-snap);
}

.module-card:hover {
  border-color: var(--line-strong);
  background: var(--surface-hover);
  transform: translateY(-2px);
}

.module-card:hover::before {
  width: 100%;
}

.module-card:nth-child(2) {
  animation-delay: 40ms;
}

.module-card:nth-child(3) {
  animation-delay: 80ms;
}

.module-card:nth-child(4) {
  animation-delay: 120ms;
}

.module-card:nth-child(5) {
  animation-delay: 160ms;
}

.module-card:nth-child(6) {
  animation-delay: 200ms;
}

.module-card:nth-child(7) {
  animation-delay: 240ms;
}

.module-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.module-card__state {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-muted);
}

.module-card__state i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--success);
}

.module-card__icon {
  display: grid;
  width: 37px;
  height: 37px;
  margin: 22px 0 15px;
  border: 1px solid var(--line-strong);
  color: var(--accent);
  place-items: center;
}

.module-card__title-row {
  display: flex;
  gap: 8px;
  align-items: baseline;
}

h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 20px;
  font-weight: 500;
  letter-spacing: -0.025em;
  line-height: 1.1;
}

.module-card__title-row > span {
  color: var(--text-faint);
  font-size: 10px;
}

.module-card__description {
  flex: 1;
  margin: 9px 0 13px;
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.65;
}

.module-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 13px;
}

.module-card__tags span {
  padding: 2px 5px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.module-card__foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding-top: 11px;
  border-top: 1px solid var(--line-soft);
}

.module-card__metric {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.module-card__metric span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.module-card__metric strong {
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 400;
  letter-spacing: -0.03em;
  line-height: 1;
}

.module-card__metric small {
  margin-left: 2px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 7px;
}

.module-card__open {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
  transition: transform 160ms var(--ease-out);
}

.module-card:hover .module-card__open {
  transform: translate(1px, -1px);
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-height: 300px;
  border: 1px dashed var(--line-strong);
  text-align: center;
}

.empty__code {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
}

.empty h2 {
  margin: 14px 0 4px;
  font-size: 24px;
}

.empty p {
  margin: 0 0 18px;
  color: var(--text-muted);
  font-size: 12px;
}

.empty button {
  padding: 7px 11px;
  border: 1px solid var(--line-strong);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  transition:
    background-color 160ms var(--ease-out),
    color 160ms var(--ease-out);
}

.empty button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.reserved-slot {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: center;
  min-height: 62px;
  padding: 10px 14px;
  border: 1px dashed var(--line-strong);
  background: color-mix(in srgb, var(--surface) 55%, transparent);
}

.reserved-slot__identity {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 154px;
}

.reserved-slot__index {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.reserved-slot__title {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 500;
  letter-spacing: -0.01em;
}

.reserved-slot__title span {
  margin-left: 4px;
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 9px;
  font-weight: 400;
}

.reserved-slot__copy {
  flex: 1;
  min-width: 240px;
  margin: 0;
  color: var(--text-muted);
  font-size: 10px;
  line-height: 1.65;
}

.reserved-slot__path {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.02em;
}

.reserved-slot__state {
  display: flex;
  gap: 5px;
  align-items: center;
  padding-left: 16px;
  border-left: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.07em;
  white-space: nowrap;
}

.reserved-slot__plus {
  display: grid;
  width: 28px;
  height: 28px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  place-items: center;
}

@keyframes card-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 1180px) {
  .page-stats {
    display: none;
  }

  .page-head__main {
    max-width: 100%;
  }

  .module-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 820px) {
  .module-grid {
    grid-template-columns: 1fr;
  }

  .reserved-slot__state,
  .reserved-slot__path {
    display: none;
  }
}
</style>
