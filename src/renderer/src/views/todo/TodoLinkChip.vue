<script setup lang="ts">
import { computed } from 'vue'
import { ExternalLink } from '@lucide/vue'
import { externalUrlHost } from '@shared/links'
import { openExternalUrl } from '@renderer/tools/external'

const props = defineProps<{
  url: string
  variant: 'business' | 'scifi'
}>()

const label = computed(() => externalUrlHost(props.url))

async function open(): Promise<void> {
  await openExternalUrl(props.url)
}
</script>

<template>
  <button
    type="button"
    class="todo-link-chip"
    :class="`is-${variant}`"
    :title="url"
    :aria-label="`Open external link ${label} in browser`"
    @click.stop="open"
  >
    <ExternalLink :size="9" :stroke-width="1.7" />
    <span>{{ label }}</span>
  </button>
</template>

<style scoped>
.todo-link-chip {
  display: inline-flex;
  flex: 0 1 auto;
  gap: 3px;
  align-items: center;
  max-width: 128px;
  height: 17px;
  padding: 0 5px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.03em;
  line-height: 1;
  white-space: nowrap;
  transition:
    border-color 130ms var(--ease-out),
    color 130ms var(--ease-out);
}

.todo-link-chip span {
  overflow: hidden;
  text-overflow: ellipsis;
}

.todo-link-chip:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  color: var(--accent);
}

.todo-link-chip.is-scifi {
  height: 15px;
  padding: 0 4px;
  border-radius: 0;
  font-size: 6px;
  letter-spacing: 0.04em;
}

.todo-link-chip.is-scifi:hover {
  border-color: var(--accent);
}
</style>
