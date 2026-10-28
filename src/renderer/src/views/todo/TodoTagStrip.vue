<script setup lang="ts">
import { computed } from 'vue'
import type { TodoTag } from '@renderer/features/todo/model'
import AppIcon from '@renderer/components/AppIcon.vue'

const props = withDefaults(
  defineProps<{
    tags: readonly TodoTag[]
    max?: number
  }>(),
  { max: 3 }
)

const visible = computed(() => props.tags.slice(0, props.max))
const overflow = computed(() => Math.max(0, props.tags.length - props.max))
</script>

<template>
  <span class="tag-strip">
    <span
      v-for="tag in visible"
      :key="tag.id"
      class="tag-strip__item"
      :style="{ '--tag-color': tag.color }"
      :title="tag.title"
    >
      <AppIcon :id="tag.iconId" :size="10" />
      <span class="tag-strip__title">{{ tag.title }}</span>
    </span>
    <span v-if="overflow > 0" class="tag-strip__more" :title="`${overflow} more tags`">
      +{{ overflow }}
    </span>
  </span>
</template>

<style scoped>
.tag-strip {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 5px;
  align-items: center;
  max-width: 100%;
  overflow: hidden;
}

.tag-strip__item {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 4px;
  align-items: center;
  height: 19px;
  padding: 0 6px;
  border: 1px solid color-mix(in srgb, var(--tag-color) 45%, transparent);
  background: color-mix(in srgb, var(--tag-color) 10%, transparent);
  color: var(--tag-color);
  font-family: var(--font-mono);
  font-size: 9px;
  line-height: 1;
  white-space: nowrap;
}

.tag-strip__title {
  max-width: 86px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tag-strip__more {
  flex: 0 0 auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
}
</style>
