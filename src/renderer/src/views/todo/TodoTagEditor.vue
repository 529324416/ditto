<script setup lang="ts">
import { computed } from 'vue'
import type { TodoTag } from '@renderer/features/todo/model'
import { findTag } from '@renderer/features/todo/tag-templates'
import { useTodoStore } from '@renderer/features/todo/store'
import TodoTagPicker from './TodoTagPicker.vue'

const props = withDefaults(
  defineProps<{
    taskId: string
    variant?: 'business' | 'scifi'
  }>(),
  { variant: 'business' }
)

const store = useTodoStore()

const task = computed(() => store.nodeById.value.get(props.taskId) ?? null)
const taskTagIds = computed(() =>
  task.value && task.value.type === 'task' ? task.value.tagIds : []
)
const template = computed(() => store.activeProjectTagTemplate.value)
const options = computed<TodoTag[]>(() => {
  const base = template.value?.items ?? []
  const known = new Set(base.map((tag) => tag.id))
  const extra = taskTagIds.value
    .map((id) => findTag(store.tagTemplates.value, id))
    .filter((tag): tag is TodoTag => Boolean(tag && !known.has(tag.id)))
  return [...base, ...extra]
})
const readonly = computed(
  () =>
    store.activeProjectArchived.value ||
    Boolean(task.value && (task.value.type !== 'task' || task.value.status === 'done'))
)
const single = computed(() =>
  Boolean(task.value ? store.projectById.value.get(task.value.projectId)?.tagSingle : false)
)

function update(ids: string[]): void {
  if (task.value) store.setTaskTags(task.value.id, ids)
}
</script>

<template>
  <div class="tag-editor">
    <div class="tag-editor__head">
      <span>TAGS</span>
      <em>
        {{ template ? template.name : 'NO TEMPLATE' }}
        <template v-if="single"> · SINGLE</template>
      </em>
    </div>
    <TodoTagPicker
      :model-value="taskTagIds"
      :options="options"
      :readonly="readonly"
      :single="single"
      :variant="variant"
      @update:model-value="update"
    />
    <p v-if="!template" class="tag-editor__hint">
      Assign a tag template to this project in the project editor.
    </p>
  </div>
</template>

<style scoped>
.tag-editor {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.tag-editor__head {
  display: flex;
  gap: 8px;
  align-items: baseline;
  justify-content: space-between;
  color: var(--text-faint);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.tag-editor__head em {
  font-size: 7px;
  font-style: normal;
  opacity: 0.7;
}

.tag-editor__hint {
  margin: 0;
  color: var(--text-faint);
  font-size: 11px;
  line-height: 1.5;
}
</style>
