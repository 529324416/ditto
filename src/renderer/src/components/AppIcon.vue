<script setup lang="ts">
import { computed, watch } from 'vue'
import { ensureIcon, iconSvg, useIconPool } from '@renderer/stores/icons'

const props = withDefaults(
  defineProps<{
    id?: string | null
    size?: number
    color?: string
    title?: string
  }>(),
  { id: null, size: 14, title: '' }
)

const pool = useIconPool()

const FALLBACK_ICON =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" ` +
  `stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
  `<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/>` +
  `<circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/></svg>`

/**
 * Ids inside an icon must not collide with the page or with another icon, so
 * every reference is scoped by the icon id before the SVG is injected.
 */
function scopeReferences(svg: string, scope: string): string {
  if (!scope) return svg
  return svg
    .replace(/\bid="([\w.:-]+)"/g, (_match, id: string) => `id="${scope}${id}"`)
    .replace(/url\(#([\w.:-]+)\)/g, (_match, id: string) => `url(#${scope}${id})`)
    .replace(
      /(xlink:)?href="#([\w.:-]+)"/g,
      (_match, prefix: string | undefined, id: string) => `${prefix ?? ''}href="#${scope}${id}"`
    )
}

watch(
  () => [props.id, pool.version] as const,
  ([id]) => {
    if (id && !iconSvg(id)) void ensureIcon(id)
  },
  { immediate: true }
)

const html = computed(() => {
  // Track the pool version: `iconSvg` reads a plain Map, so a late-arriving
  // SVG must invalidate this computed explicitly (otherwise the fallback would
  // be rendered forever).
  void pool.version
  const base = (props.id ? iconSvg(props.id) : undefined) ?? FALLBACK_ICON
  const scope = props.id ? `${props.id.replace(/[^a-z0-9-]/gi, '-')}--` : ''
  return scopeReferences(base, scope)
})

const style = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  ...(props.color ? { color: props.color } : {})
}))
</script>

<template>
  <span
    class="app-icon"
    :style="style"
    :role="title ? 'img' : undefined"
    :aria-label="title || undefined"
    :aria-hidden="title ? undefined : 'true'"
    :title="title || undefined"
    v-html="html"
  />
</template>

<style scoped>
.app-icon {
  display: inline-grid;
  flex: 0 0 auto;
  place-items: center;
  line-height: 0;
  vertical-align: middle;
}

.app-icon :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
