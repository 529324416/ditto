<script setup lang="ts">
import PanelShell from '@renderer/tools/panels/PanelShell.vue'

defineProps<{
  embedded?: boolean
  panelId?: string
  title: string
  subtitle?: string
  footerGrow?: boolean
}>()

defineEmits<{ close: [] }>()
</script>

<template>
  <PanelShell
    v-if="!embedded"
    :panel-id="panelId ?? ''"
    :title="title"
    :subtitle="subtitle"
    :footer-grow="footerGrow"
    @close="$emit('close')"
  >
    <template #identity>
      <slot name="identity" />
    </template>
    <template #actions>
      <slot name="actions" />
    </template>
    <slot />
    <template #footer>
      <slot name="footer" />
    </template>
  </PanelShell>

  <section v-else class="ai-chat-shell">
    <header class="ai-chat-shell__head">
      <div class="ai-chat-shell__identity">
        <slot name="identity" />
      </div>
      <div class="ai-chat-shell__actions">
        <slot name="actions" />
      </div>
    </header>
    <div class="ai-chat-shell__body">
      <slot />
    </div>
    <footer class="ai-chat-shell__foot">
      <slot name="footer" />
    </footer>
  </section>
</template>

<style scoped>
.ai-chat-shell {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;
  background: var(--surface);
}

.ai-chat-shell__head {
  display: flex;
  flex: 0 0 auto;
  gap: 8px;
  align-items: center;
  min-height: 36px;
  padding: 0 8px;
  border-bottom: 1px solid var(--line);
}

.ai-chat-shell__identity {
  display: flex;
  flex: 1;
  min-width: 0;
}

.ai-chat-shell__actions {
  display: flex;
  flex: 0 0 auto;
  gap: 4px;
  align-items: center;
}

.ai-chat-shell__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.ai-chat-shell__foot {
  flex: 0 0 auto;
}
</style>
