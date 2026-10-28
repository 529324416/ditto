<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import AppIcon from '@renderer/components/AppIcon.vue'
import IconLibraryPanel from '@renderer/components/IconLibraryPanel.vue'
import IconPicker from '@renderer/components/IconPicker.vue'
import { ensureIconsLoaded, useIconPool } from '@renderer/stores/icons'

const pool = useIconPool()
const previewId = ref<string | null>(null)

const builtinCount = computed(() => pool.metas.filter((meta) => meta.source === 'builtin').length)
const userCount = computed(() => pool.metas.filter((meta) => meta.source === 'user').length)
const previewMeta = computed(
  () => pool.metas.find((meta) => meta.id === previewId.value) ?? null
)

watch(
  () => pool.metas,
  () => {
    if (previewId.value && pool.metas.some((meta) => meta.id === previewId.value)) return
    previewId.value = pool.metas.find((meta) => meta.source === 'user')?.id ?? null
  },
  { immediate: true }
)

onMounted(() => {
  void ensureIconsLoaded()
})
</script>

<template>
  <section class="icon-pool-page">
    <div class="icon-pool-page__inner">
      <header class="icon-pool-page__head">
        <div class="icon-pool-page__kicker">
          <span class="icon-pool-page__index">01</span>
          <span>TOOL LAYER</span>
          <span class="icon-pool-page__sep">/</span>
          <span class="icon-pool-page__muted">ICONS</span>
        </div>
        <div class="icon-pool-page__row">
          <div class="icon-pool-page__copy">
            <h1>图标池<span>ICON POOL</span></h1>
            <p>
              A read-only Lucide catalog plus your own SVG icons. Uploaded files are validated and
              stored under <code>userData/icons</code>; every module references them by id through
              the same tool contract.
            </p>
          </div>
          <div class="icon-pool-page__stats">
            <div class="icon-pool-page__stat">
              <span>BUILT-IN</span>
              <strong>{{ builtinCount }}</strong>
            </div>
            <div class="icon-pool-page__stat">
              <span>USER</span>
              <strong>{{ userCount }}</strong>
            </div>
          </div>
        </div>
      </header>

      <IconLibraryPanel @select="previewId = $event" />

      <section class="icon-pool-page__preview">
        <div class="icon-pool-page__preview-head">
          <span class="icon-pool-page__label">PREVIEW</span>
          <IconPicker v-model="previewId" label="Preview icon" placeholder="Pick an icon" />
        </div>

        <template v-if="previewMeta">
          <div class="icon-pool-page__preview-row">
            <AppIcon v-for="size in [12, 16, 24, 32]" :key="size" :id="previewMeta.id" :size="size" />
          </div>
          <div class="icon-pool-page__preview-row">
            <AppIcon :id="previewMeta.id" :size="24" color="var(--text)" />
            <AppIcon :id="previewMeta.id" :size="24" color="var(--accent)" />
            <AppIcon :id="previewMeta.id" :size="24" color="var(--danger)" />
          </div>
        </template>

        <span class="icon-pool-page__hint">
          Size and color are applied with CSS. Single-colour SVGs are normalized to
          <code>currentColor</code> so they follow the tag/theme color; multi-colour icons keep
          their own palette.
        </span>
      </section>

      <footer class="icon-pool-page__foot">
        <span>TOOL LAYER / ICONS · LOCAL ONLY</span>
        <span>OPEN VIA CTRL K → ICON POOL</span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.icon-pool-page {
  width: 100%;
  height: 100%;
  padding: 22px var(--page-pad) 40px;
  overflow-y: auto;
}

.icon-pool-page__inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(1180px, 100%);
  margin: 0 auto;
}

.icon-pool-page__kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
  color: var(--text-faint);
}

.icon-pool-page__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.icon-pool-page__sep {
  color: var(--line-strong);
}

.icon-pool-page__muted {
  color: var(--text-faint);
}

.icon-pool-page__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.icon-pool-page__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.icon-pool-page h1 {
  display: flex;
  gap: 10px;
  align-items: baseline;
  margin: 0;
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--text);
}

.icon-pool-page h1 span {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.14em;
  color: var(--text-faint);
}

.icon-pool-page p {
  max-width: 74ch;
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}

.icon-pool-page code {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-soft);
}

.icon-pool-page__stats {
  display: flex;
  gap: 22px;
  align-items: flex-end;
  flex: 0 0 auto;
}

.icon-pool-page__stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
}

.icon-pool-page__stat span {
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.icon-pool-page__stat strong {
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 500;
  line-height: 1;
  color: var(--text-soft);
}

.icon-pool-page__foot {
  display: flex;
  justify-content: space-between;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.icon-pool-page__preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--line);
  background: var(--surface);
}

.icon-pool-page__preview-head {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
}

.icon-pool-page__label {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  color: var(--text-faint);
}

.icon-pool-page__preview-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
  color: var(--text);
}

.icon-pool-page__hint {
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1.5;
  color: var(--text-faint);
}

.icon-pool-page__hint code {
  font-family: var(--font-mono);
  color: var(--text-soft);
}

@media (max-width: 900px) {
  .icon-pool-page__row {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
