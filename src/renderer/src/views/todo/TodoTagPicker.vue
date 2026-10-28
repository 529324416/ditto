<script setup lang="ts">
import type { TodoTag } from '@renderer/features/todo/model'
import AppIcon from '@renderer/components/AppIcon.vue'

const props = withDefaults(
  defineProps<{
    modelValue: readonly string[]
    options: readonly TodoTag[]
    readonly?: boolean
    single?: boolean
    variant?: 'business' | 'scifi'
  }>(),
  { readonly: false, single: false, variant: 'business' }
)

const emit = defineEmits<{
  'update:modelValue': [ids: string[]]
}>()

function toggle(tag: TodoTag): void {
  if (props.readonly) return
  const selected = props.modelValue.includes(tag.id)
  if (props.single) {
    // Single-tag projects replace the current tag; clicking the active one clears it.
    emit('update:modelValue', selected ? [] : [tag.id])
    return
  }
  emit(
    'update:modelValue',
    selected
      ? props.modelValue.filter((id) => id !== tag.id)
      : [...props.modelValue, tag.id]
  )
}
</script>

<template>
  <div class="tag-picker" :class="`is-${variant}`">
    <button
      v-for="tag in options"
      :key="tag.id"
      type="button"
      class="tag-pill"
      :class="{ 'is-active': modelValue.includes(tag.id) }"
      :style="{ '--tag-color': tag.color }"
      :aria-pressed="modelValue.includes(tag.id)"
      :disabled="readonly"
      @click="toggle(tag)"
    >
      <AppIcon :id="tag.iconId" :size="12" />
      <span>{{ tag.title }}</span>
    </button>
    <span v-if="options.length === 0" class="tag-picker__empty">NO TAGS IN THIS TEMPLATE</span>
  </div>
</template>

<style scoped>
.tag-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  align-items: center;
}

.tag-pill {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  min-height: 24px;
  padding: 2px 8px;
  border: 1px solid var(--line);
  background: transparent;
  color: var(--text-muted);
  font-family: var(--font-body);
  font-size: 11px;
  line-height: 1;
  transition: border-color 100ms ease, background 100ms ease, color 100ms ease;
}

.tag-pill:not(:disabled):hover {
  border-color: var(--tag-color);
  color: var(--text-soft);
}

.tag-pill.is-active {
  border-color: color-mix(in srgb, var(--tag-color) 55%, transparent);
  background: color-mix(in srgb, var(--tag-color) 16%, transparent);
  color: var(--tag-color);
}

.tag-pill:disabled {
  cursor: default;
}

.tag-picker.is-scifi .tag-pill {
  min-height: 22px;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.02em;
}

.tag-picker__empty {
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}
</style>
