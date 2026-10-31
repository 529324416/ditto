<script setup lang="ts">
import { computed } from 'vue'
import { GitBranch } from '@lucide/vue'
import { isTodoTask, type TodoTask } from '@renderer/features/todo/model'
import { useTodoStore } from '@renderer/features/todo/store'

const props = withDefaults(
  defineProps<{
    task: TodoTask
    variant?: 'business' | 'scifi'
    disabled?: boolean
  }>(),
  { variant: 'business', disabled: false }
)

const emit = defineEmits<{
  manage: []
}>()

const store = useTodoStore()
const count = computed(
  () => props.task.dependsOn.filter((id) => store.nodeById.value.has(id)).length
)
const openCount = computed(
  () =>
    props.task.dependsOn.filter((id) => {
      const node = store.nodeById.value.get(id)
      return node && isTodoTask(node) && node.status === 'open'
    }).length
)
const label = computed(() =>
  count.value === 0
    ? 'NO PREREQUISITES'
    : `${count.value} PREREQUISITE${count.value === 1 ? '' : 'S'}`
)
const stateLabel = computed(() => {
  if (count.value === 0) return 'OPTIONAL'
  return openCount.value > 0 ? `${openCount.value} OPEN` : 'READY'
})
</script>

<template>
  <div class="dep-summary" :class="[`is-${variant}`, { 'is-disabled': disabled }]">
    <span class="dep-summary__label">
      DEPENDENCIES
      <em :class="{ 'is-waiting': openCount > 0 }">{{ stateLabel }}</em>
    </span>
    <button
      type="button"
      class="dep-summary__trigger"
      :disabled="disabled"
      @click="emit('manage')"
    >
      <GitBranch :size="12" :stroke-width="1.7" aria-hidden="true" />
      <span class="dep-summary__title">{{ label }}</span>
      <span class="dep-summary__action">MANAGE</span>
    </button>
  </div>
</template>

<style scoped>
.dep-summary {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.dep-summary__label {
  display: flex;
  gap: 7px;
  align-items: baseline;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.dep-summary__label em {
  color: var(--text-faint);
  font-size: 7px;
  font-style: normal;
  letter-spacing: 0.04em;
  opacity: 0.75;
}

.dep-summary__label em.is-waiting {
  color: var(--warm);
  opacity: 1;
}

.dep-summary__trigger {
  display: flex;
  gap: 8px;
  align-items: center;
  width: 100%;
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line);
  color: var(--text-muted);
  text-align: left;
}

.dep-summary__trigger:not(:disabled):hover {
  border-color: var(--line-strong);
  color: var(--text);
}

.dep-summary__trigger:disabled {
  opacity: 0.55;
  cursor: default;
}

.dep-summary__title {
  overflow: hidden;
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dep-summary__action {
  margin-left: auto;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.06em;
}

.dep-summary__trigger:not(:disabled):hover .dep-summary__action {
  color: var(--accent);
}

.dep-summary.is-scifi .dep-summary__trigger {
  border-radius: 0;
}
</style>
