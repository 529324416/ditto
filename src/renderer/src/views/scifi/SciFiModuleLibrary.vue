<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUpRight, Layers, Plus, Search, X } from '@lucide/vue'
import { MODULES, modulePath } from '@renderer/data/modules'
import { useModuleMetrics } from '@renderer/features/todo/metrics'

const query = ref('')
const metricFor = useModuleMetrics()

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
  <section class="sf-lib">
    <header class="sf-lib__head">
      <div class="sf-lib__identity">
        <div class="sf-lib__kicker">
          <span class="sf-red">// ACCESS POINT</span>
          <span>EXTENSION LAYER / REGISTRY</span>
        </div>
        <h1>MODULE <em>LIBRARY</em></h1>
        <p>
          六个已注册的扩展模块，共享载体层的主题、路由与系统能力。
          选择节点进入工作区，或使用 FILTER 缩小访问范围。
        </p>
      </div>
      <div class="sf-lib__stats">
        <div><span>REGISTERED</span><strong>{{ String(MODULES.length).padStart(2, '0') }}</strong></div>
        <div><span>ACTIVE</span><strong>{{ String(MODULES.length).padStart(2, '0') }}</strong></div>
        <div><span>RESERVED</span><strong>∞</strong></div>
      </div>
    </header>

    <div class="sf-lib__toolbar">
      <label class="sf-search">
        <Search :size="13" :stroke-width="1.5" />
        <input
          v-model="query"
          type="search"
          spellcheck="false"
          placeholder="FILTER MODULES / 搜索模块"
          aria-label="Filter modules"
        />
        <button v-if="query" type="button" aria-label="Clear filter" @click="query = ''">
          <X :size="12" :stroke-width="1.6" />
        </button>
      </label>
      <div class="sf-lib__meta">
        <span>{{ String(filtered.length).padStart(2, '0') }} / {{ String(MODULES.length).padStart(2, '0') }}</span>
        <span class="sf-lib__divider">/</span>
        <span>STATIC REGISTRY</span>
        <span class="sf-lib__badge">V0</span>
      </div>
    </div>

    <template v-if="filtered.length">
      <div class="sf-registry">
        <RouterLink
          v-for="module in filtered"
          :key="module.id"
          class="sf-module"
          :to="modulePath(module.id)"
        >
          <span class="sf-module__corner sf-module__corner--tl" />
          <span class="sf-module__corner sf-module__corner--br" />

          <div class="sf-module__top">
            <span>MODULE / {{ module.index }}</span>
            <span class="sf-module__state"><i /> REGISTERED</span>
          </div>

          <div class="sf-module__body">
            <span class="sf-module__icon">
              <component :is="module.icon" :size="20" :stroke-width="1.25" />
            </span>
            <div class="sf-module__name">
              <h2>{{ module.name }}</h2>
              <span>{{ module.nameZh }}</span>
            </div>
            <span class="sf-module__open">
              <ArrowUpRight :size="14" :stroke-width="1.4" />
            </span>
          </div>

          <p class="sf-module__desc">{{ module.description }}</p>

          <div class="sf-module__tags">
            <span v-for="tag in module.tags" :key="tag">{{ tag }}</span>
          </div>

          <div class="sf-module__foot">
            <span>{{ metricFor(module.id).label }}</span>
            <strong>
              {{ metricFor(module.id).value }}
              <small v-if="metricFor(module.id).unit">{{ metricFor(module.id).unit }}</small>
            </strong>
            <span class="sf-module__access">ACCESS NODE <ArrowUpRight :size="11" :stroke-width="1.5" /></span>
          </div>
        </RouterLink>
      </div>

      <article class="sf-reserved">
        <span class="sf-reserved__index">SLOT / 07</span>
        <span class="sf-reserved__title">NEXT MODULE <em>待添加</em></span>
        <p>扩展层保持开放。新增模块只需要一份 ModuleDefinition，并注册到静态 registry。</p>
        <span class="sf-reserved__path">src/renderer/src/data/modules.ts</span>
        <span class="sf-reserved__state"><Layers :size="11" :stroke-width="1.4" /> RESERVED / CONTRACT READY</span>
        <span class="sf-reserved__plus"><Plus :size="14" :stroke-width="1.4" /></span>
      </article>
    </template>

    <div v-else class="sf-empty">
      <span>NO MATCH / 00</span>
      <h2>NO MODULE FOUND</h2>
      <p>没有匹配的模块。清空筛选以重新扫描 registry。</p>
      <button type="button" @click="query = ''">CLEAR FILTER</button>
    </div>
  </section>
</template>

<style scoped>
.sf-lib {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
  min-height: 0;
  padding: 16px 18px 18px;
  overflow: auto;
  color: var(--text);
}

.sf-lib__head {
  display: flex;
  gap: 30px;
  align-items: flex-end;
  justify-content: space-between;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.sf-lib__identity {
  max-width: 680px;
}

.sf-lib__kicker {
  display: flex;
  gap: 12px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.sf-red {
  color: var(--accent);
}

.sf-lib h1 {
  margin: 13px 0 9px;
  color: transparent;
  font-family: var(--font-display);
  font-size: clamp(36px, 4.6vw, 64px);
  font-weight: 400;
  letter-spacing: 0.01em;
  line-height: 0.94;
  -webkit-text-stroke: 1px color-mix(in srgb, var(--text) 92%, transparent);
}

.sf-lib h1 em {
  color: var(--text);
  font-style: normal;
  -webkit-text-stroke: 0;
}

.sf-lib__identity p {
  max-width: 550px;
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  line-height: 1.7;
}

.sf-lib__stats {
  display: flex;
  flex: 0 0 auto;
  padding-bottom: 3px;
}

.sf-lib__stats div {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 78px;
  padding: 0 14px;
  border-left: 1px solid var(--line);
}

.sf-lib__stats div:first-child {
  border-left: 0;
}

.sf-lib__stats span {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.08em;
}

.sf-lib__stats strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 400;
  line-height: 1;
}

.sf-lib__toolbar {
  display: flex;
  gap: 14px;
  align-items: center;
  justify-content: space-between;
}

.sf-search {
  display: flex;
  flex: 1;
  gap: 8px;
  align-items: center;
  max-width: 430px;
  height: 33px;
  padding: 0 10px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--text-faint);
  clip-path: polygon(5px 0, 100% 0, calc(100% - 5px) 100%, 0 100%);
  transition: border-color 140ms linear;
}

.sf-search:focus-within {
  border-color: var(--accent);
}

.sf-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.sf-search input::placeholder {
  color: var(--text-faint);
}

.sf-search input::-webkit-search-cancel-button {
  display: none;
}

.sf-search button {
  display: grid;
  width: 17px;
  height: 17px;
  color: var(--text-faint);
  place-items: center;
}

.sf-lib__meta {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.06em;
}

.sf-lib__divider {
  color: var(--line-strong);
}

.sf-lib__badge {
  padding: 2px 5px;
  border: 1px solid var(--line);
  color: var(--accent);
  line-height: 1;
}

.sf-registry {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.sf-module {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 156px;
  padding: 13px 14px 11px;
  border: 1px solid var(--line);
  background: var(--surface);
  clip-path: polygon(
    0 0,
    calc(100% - 10px) 0,
    100% 10px,
    100% 100%,
    10px 100%,
    0 calc(100% - 10px)
  );
  color: var(--text);
  transition:
    border-color 140ms linear,
    background-color 140ms linear,
    transform 160ms var(--ease-out);
}

.sf-module::before {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 1px;
  background: var(--accent);
  content: '';
  transition: width 220ms var(--ease-out);
}

.sf-module:hover {
  border-color: var(--line-strong);
  background: var(--surface-hover);
  transform: translateX(2px);
}

.sf-module:hover::before {
  width: 100%;
}

.sf-module__corner {
  position: absolute;
  width: 8px;
  height: 8px;
  border-color: var(--text-faint);
  border-style: solid;
  opacity: 0.55;
}

.sf-module__corner--tl {
  top: 6px;
  left: 6px;
  border-width: 1px 0 0 1px;
}

.sf-module__corner--br {
  right: 6px;
  bottom: 6px;
  border-width: 0 1px 1px 0;
}

.sf-module__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.07em;
}

.sf-module__state {
  display: flex;
  gap: 5px;
  align-items: center;
  color: var(--text-muted);
}

.sf-module__state i {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--text-soft);
}

.sf-module__body {
  display: flex;
  gap: 10px;
  align-items: center;
  margin: 16px 0 10px;
}

.sf-module__icon {
  display: grid;
  width: 35px;
  height: 35px;
  border: 1px solid var(--line-strong);
  color: var(--text-soft);
  place-items: center;
}

.sf-module__name {
  display: flex;
  gap: 8px;
  align-items: baseline;
  min-width: 0;
}

.sf-module h2 {
  overflow: hidden;
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 400;
  letter-spacing: -0.015em;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sf-module__name > span {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 9px;
  white-space: nowrap;
}

.sf-module__open {
  display: grid;
  width: 25px;
  height: 25px;
  margin-left: auto;
  border: 1px solid var(--line);
  color: var(--text-muted);
  place-items: center;
  transition:
    border-color 140ms linear,
    color 140ms linear;
}

.sf-module:hover .sf-module__open {
  border-color: var(--accent);
  color: var(--accent);
}

.sf-module__desc {
  flex: 1;
  margin: 0 0 9px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
  line-height: 1.6;
}

.sf-module__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 9px;
}

.sf-module__tags span {
  padding: 2px 5px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 5px;
  letter-spacing: 0.07em;
}

.sf-module__foot {
  display: flex;
  gap: 7px;
  align-items: baseline;
  padding-top: 8px;
  border-top: 1px solid var(--line-soft);
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.sf-module__foot strong {
  margin-left: auto;
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 400;
  line-height: 1;
}

.sf-module__foot small {
  margin-left: 2px;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
}

.sf-module__access {
  display: flex;
  gap: 4px;
  align-items: center;
  color: var(--text-faint);
}

.sf-reserved {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
  min-height: 54px;
  padding: 9px 13px;
  border: 1px dashed var(--line-strong);
  background: color-mix(in srgb, var(--surface) 62%, transparent);
}

.sf-reserved__index,
.sf-reserved__path,
.sf-reserved__state {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 6px;
  letter-spacing: 0.05em;
}

.sf-reserved__title {
  color: var(--text-soft);
  font-family: var(--font-display);
  font-size: 12px;
  letter-spacing: 0.02em;
}

.sf-reserved__title em {
  color: var(--text-faint);
  font-family: var(--font-body);
  font-size: 9px;
  font-style: normal;
}

.sf-reserved p {
  flex: 1;
  min-width: 220px;
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 9px;
}

.sf-reserved__state {
  display: flex;
  gap: 5px;
  align-items: center;
  padding-left: 13px;
  border-left: 1px solid var(--line);
  white-space: nowrap;
}

.sf-reserved__plus {
  display: grid;
  width: 25px;
  height: 25px;
  border: 1px solid var(--line);
  color: var(--text-faint);
  place-items: center;
}

.sf-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 280px;
  border: 1px dashed var(--line-strong);
  text-align: center;
}

.sf-empty > span {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.1em;
}

.sf-empty h2 {
  margin: 12px 0 5px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 400;
}

.sf-empty p {
  margin: 0 0 15px;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 10px;
}

.sf-empty button {
  padding: 7px 10px;
  border: 1px solid var(--line-strong);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.08em;
}

.sf-empty button:hover {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

@media (max-width: 1080px) {
  .sf-lib__stats {
    display: none;
  }

  .sf-lib__identity {
    max-width: 100%;
  }

  .sf-registry {
    grid-template-columns: 1fr;
  }

  .sf-module {
    min-height: 154px;
  }
}
</style>
