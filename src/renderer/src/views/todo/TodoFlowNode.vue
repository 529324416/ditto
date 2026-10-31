<script setup lang="ts">
import { computed } from 'vue'
import type { TodoTask } from '@renderer/features/todo/model'
import {
  FLOW_NODE_WIDTH,
  type FlowPoint
} from '@renderer/features/todo/flow'
import HangarPlate from '@renderer/components/HangarPlate.vue'
import TodoFlowNodeBody from './TodoFlowNodeBody.vue'

const props = defineProps<{
  task: TodoTask
  position: FlowPoint
  height: number
  variant: 'business' | 'scifi'
  groupPath: string
  inputCount: number
  outputCount: number
  isHangar: boolean
  selected: boolean
}>()

const emit = defineEmits<{
  'drag-start': [event: PointerEvent]
  'connect-start': [event: PointerEvent, port: 'input' | 'output']
  select: []
  contextmenu: [event: MouseEvent]
}>()

const nodeStyle = computed(() => ({
  left: `${props.position.x}px`,
  top: `${props.position.y}px`,
  width: `${FLOW_NODE_WIDTH}px`,
  height: `${props.height}px`
}))

const hangarFeatures = computed(() => [
  {
    side: 'left',
    type: 'notch',
    at: props.height / 2,
    width: 38,
    depth: 9
  },
  {
    side: 'right',
    type: 'trapezoid',
    at: props.height / 2,
    width: 38,
    depth: 9
  }
])
</script>

<template>
  <HangarPlate
    v-if="isHangar"
    class="flow-node flow-node--hangar"
    :class="{
      'is-milestone': task.isMilestone,
      'is-done': task.status === 'done',
      'is-fixed': task.fixed,
      'is-selected': selected
    }"
    :style="nodeStyle"
    :cuts="[22, 0, 22, 0]"
    :features="hangarFeatures"
    :tone="task.isMilestone ? 'ink' : 'paper'"
    :elevation="2"
    :data-flow-node-id="task.id"
    @pointerdown="emit('drag-start', $event)"
    @click.stop="emit('select')"
    @contextmenu="emit('contextmenu', $event)"
  >
    <TodoFlowNodeBody
      :task="task"
      :variant="variant"
      :group-path="groupPath"
      :input-count="inputCount"
      :output-count="outputCount"
      :selected="selected"
      is-hangar
      @connect-start="(event, port) => emit('connect-start', event, port)"
    />
  </HangarPlate>

  <article
    v-else
    class="flow-node"
    :class="[
      `is-${variant}`,
      {
        'is-milestone': task.isMilestone,
        'is-done': task.status === 'done',
        'is-fixed': task.fixed,
        'is-selected': selected
      }
    ]"
    :style="nodeStyle"
    :data-flow-node-id="task.id"
    @pointerdown="emit('drag-start', $event)"
    @click.stop="emit('select')"
    @contextmenu="emit('contextmenu', $event)"
  >
    <TodoFlowNodeBody
      :task="task"
      :variant="variant"
      :group-path="groupPath"
      :input-count="inputCount"
      :output-count="outputCount"
      :selected="selected"
      @connect-start="(event, port) => emit('connect-start', event, port)"
    />
  </article>
</template>

<style scoped>
.flow-node {
  position: absolute;
  z-index: 2;
  cursor: grab;
}

.flow-node:not(.flow-node--hangar) {
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-popover);
}

.flow-node:not(.flow-node--hangar):active {
  cursor: grabbing;
}

.flow-node.is-fixed {
  cursor: default;
}

.flow-node.is-selected:not(.flow-node--hangar) {
  box-shadow:
    0 0 0 2px var(--accent),
    var(--shadow-popover);
}

.flow-node.is-scifi.is-selected:not(.flow-node--hangar) {
  box-shadow:
    0 0 0 2px var(--accent),
    0 0 20px color-mix(in srgb, var(--accent) 24%, transparent);
}

.flow-node.is-scifi {
  border-radius: 0;
}

.flow-node.is-done {
  opacity: 0.8;
}

.flow-node.is-milestone:not(.flow-node--hangar) {
  border-color: color-mix(in srgb, var(--accent) 56%, var(--line-strong));
  background:
    linear-gradient(
      180deg,
      color-mix(in srgb, var(--accent) 8%, transparent),
      transparent 42%
    ),
    var(--surface);
  box-shadow:
    inset 0 3px 0 var(--accent),
    var(--shadow-popover);
}

.flow-node.is-scifi.is-milestone:not(.flow-node--hangar) {
  border-color: var(--accent);
  box-shadow:
    inset 0 3px 0 var(--accent),
    0 0 18px color-mix(in srgb, var(--accent) 20%, transparent);
}

.flow-node--hangar {
  isolation: isolate;
  --hp-stroke: transparent;
}

.flow-node--hangar.is-selected {
  --hp-fill: color-mix(in srgb, var(--hg-accent) 8%, var(--hg-paper));
}

.flow-node--hangar.is-selected.is-milestone {
  --hp-fill: color-mix(in srgb, var(--hg-accent) 24%, var(--hg-ink));
}

.flow-node--hangar :deep(.flow-node__body) {
  position: relative;
  z-index: 1;
}
</style>
