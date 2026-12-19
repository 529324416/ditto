<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { Menu } from '@lucide/vue'

const props = withDefaults(
  defineProps<{
    title?: string
    width?: number
    align?: 'left' | 'right'
  }>(),
  {
    title: 'Menu',
    width: 280,
    align: 'left'
  }
)

const trigger = ref<HTMLButtonElement | null>(null)
const open = ref(false)
const menuStyle = ref<Record<string, string>>({})
let resizeHandler: (() => void) | null = null
let keyHandler: ((event: KeyboardEvent) => void) | null = null

function place(): void {
  const element = trigger.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  const width = props.width
  const preferredLeft = props.align === 'right' ? rect.right - width : rect.left
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, preferredLeft))
  const top = Math.min(window.innerHeight - 96, rect.bottom + 7)
  menuStyle.value = { left: `${left}px`, top: `${top}px`, width: `${width}px` }
}

function close(): void {
  open.value = false
}

function toggle(): void {
  if (open.value) {
    open.value = false
    return
  }
  open.value = true
  place()
}

function detach(): void {
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler)
    resizeHandler = null
  }
  if (keyHandler) {
    window.removeEventListener('keydown', keyHandler)
    keyHandler = null
  }
}

watch(open, (isOpen) => {
  detach()
  if (!isOpen) return
  resizeHandler = () => close()
  keyHandler = (event) => {
    if (event.key === 'Escape') close()
  }
  window.addEventListener('resize', resizeHandler)
  window.addEventListener('keydown', keyHandler)
})

onBeforeUnmount(detach)
</script>

<template>
  <button
    ref="trigger"
    type="button"
    class="notes-icon-button notes-menu-trigger"
    :title="title"
    :aria-label="title"
    aria-haspopup="menu"
    :aria-expanded="open"
    @click.stop="toggle"
  >
    <slot name="trigger">
      <Menu :size="16" :stroke-width="1.7" />
    </slot>
  </button>

  <Teleport to="body">
    <div
      v-if="open"
      class="notes-menu__scrim"
      @click="close"
      @contextmenu.prevent
    />
    <div
      v-if="open"
      class="notes-menu notes-action-menu"
      :style="menuStyle"
      role="menu"
      :aria-label="title"
      @click.stop
    >
      <slot :close="close" />
    </div>
  </Teleport>
</template>
