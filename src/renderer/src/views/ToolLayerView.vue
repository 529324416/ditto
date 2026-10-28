<script setup lang="ts">
import IconLibraryPanel from '@renderer/components/IconLibraryPanel.vue'
</script>

<template>
  <section class="tools-view">
    <div class="tools-inner">
      <header class="tools-head">
        <div class="tools-kicker">
          <span class="tools-kicker__index">01</span>
          <span>TOOL LAYER</span>
          <span class="tools-kicker__sep">/</span>
          <span class="tools-kicker__muted">SHARED CAPABILITIES</span>
        </div>
        <div class="tools-head__row">
          <div class="tools-head__copy">
            <h1>工具层<span>TOOLS</span></h1>
            <p>
              Modul-agnostic local capabilities. The icon pool is the first one: a read-only
              Lucide catalog plus your own SVG icons, exposed to every module through the same
              contract.
            </p>
          </div>
          <div class="tools-stats">
            <div class="tools-stat">
              <span>TOOLS</span>
              <strong>01</strong>
            </div>
            <div class="tools-stat">
              <span>MODULES</span>
              <strong>06</strong>
            </div>
          </div>
        </div>
      </header>

      <IconLibraryPanel />

      <footer class="tools-foot">
        <span>TOOL LAYER / LOCAL ONLY</span>
        <span>OPEN VIA CTRL K → ICON POOL</span>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.tools-view {
  min-height: 100%;
  padding: 22px var(--page-pad) 32px;
}

.tools-inner {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(1180px, 100%);
  margin: 0 auto;
}

.tools-kicker {
  display: flex;
  gap: 8px;
  align-items: center;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
  color: var(--text-faint);
}

.tools-kicker__index {
  padding: 1px 4px;
  border: 1px solid var(--line);
  color: var(--accent);
}

.tools-kicker__sep {
  color: var(--line-strong);
}

.tools-kicker__muted {
  color: var(--text-faint);
}

.tools-head__row {
  display: flex;
  gap: 24px;
  align-items: flex-end;
  justify-content: space-between;
}

.tools-head__copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.tools-head h1 {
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

.tools-head h1 span {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.14em;
  color: var(--text-faint);
}

.tools-head p {
  max-width: 72ch;
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-muted);
}

.tools-stats {
  display: flex;
  gap: 22px;
  align-items: flex-end;
  flex: 0 0 auto;
}

.tools-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
}

.tools-stat span {
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

.tools-stat strong {
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 500;
  line-height: 1;
  color: var(--text-soft);
}

.tools-foot {
  display: flex;
  justify-content: space-between;
  padding-top: 10px;
  border-top: 1px solid var(--line-soft);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.1em;
  color: var(--text-faint);
}

@media (max-width: 900px) {
  .tools-head__row {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
