<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  GripVertical,
  Link2,
  X
} from '@lucide/vue'
import { parseDittoLink } from '@shared/ditto-link'
import {
  dittoLinkMeta,
  resolveDittoLink,
  type DittoLinkCardItem,
  type DittoLinkMeta
} from '@renderer/tools/ditto-links/registry'
import { openDittoLinkEverywhere } from '@renderer/tools/ditto-links/open'
import { copyDittoLink } from '@renderer/tools/ditto-links/clipboard'

const props = defineProps(nodeViewProps)

const href = computed(() => String(props.node.attrs.href ?? ''))
const resolved = computed(() => resolveDittoLink(href.value))

const collapsed = ref(false)

/**
 * A panel window (draft) has no providers registered, so an unresolved target
 * still renders as a generic, clickable link card instead of MISSING.
 */
const fallbackMeta = computed<DittoLinkMeta>(() => {
  const target = parseDittoLink(href.value)
  if (!target) {
    return {
      title: href.value,
      subtitle: null,
      badge: 'LINK',
      status: 'missing',
      thumbnail: null
    }
  }
  const segments = target.id.split('/')
  return {
    title: segments[segments.length - 1] || target.id,
    subtitle: null,
    badge: target.kind.toUpperCase(),
    status: 'ok',
    thumbnail: null
  }
})

const meta = computed<DittoLinkMeta>(() => {
  const current = resolved.value
  if (!current) return fallbackMeta.value
  return dittoLinkMeta(current.target, current.provider)
})

const canToggle = computed(() => {
  const current = resolved.value
  return Boolean(current && current.provider.writable?.(current.target))
})

/** Project card body: the Project's tasks, read inside a computed. */
const items = computed<DittoLinkCardItem[]>(() => {
  const current = resolved.value
  if (!current?.provider.cardItems) return []
  try {
    return current.provider.cardItems(current.target) ?? []
  } catch {
    return []
  }
})

const preview = ref<string | null>(null)

watch(
  () => resolved.value,
  async (current) => {
    preview.value = null
    if (!current?.provider.loadPreview) return
    const target = current.target
    const text = await current.provider.loadPreview(target)
    // Drop a late result if the node was re-pointed meanwhile.
    if (resolved.value?.target.id !== target.id) return
    preview.value = text || null
  },
  { immediate: true }
)

const hasDetail = computed(() => Boolean(preview.value) || items.value.length > 0)
const isMissing = computed(() => meta.value.status === 'missing')

function open(): void {
  if (isMissing.value) return
  void openDittoLinkEverywhere(href.value)
}

/** Tasks own the write path; the store enforces the dependency gate. */
function toggle(): void {
  const current = resolved.value
  if (!current?.provider.toggle) return
  current.provider.toggle(current.target)
}

function copy(): void {
  const target = resolved.value?.target ?? parseDittoLink(href.value)
  if (target) void copyDittoLink(target)
}

function cardRange(): { from: number; to: number } | null {
  const pos = props.getPos()
  if (typeof pos !== 'number') return null
  return { from: pos, to: pos + props.node.nodeSize }
}

/** Cards and inline links are two representations of the same address. */
function toLink(): void {
  const range = cardRange()
  if (!range) return
  props.editor
    .chain()
    .focus()
    .insertContentAt(range, {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: meta.value.title,
          marks: [{ type: 'link', attrs: { href: href.value } }]
        }
      ]
    })
    .run()
}

function remove(): void {
  props.deleteNode()
}

/**
 * Reordering: the `↑` / `↓` buttons and pointer dragging share one move
 * transaction (delete + insert), so both are a single undo step.
 */
function dispatchMove(from: number, insert: number): boolean {
  const view = props.editor.view
  const doc = view.state.doc
  const node = doc.nodeAt(from)
  if (!node || node.type.name !== props.node.type.name) return false
  const end = from + node.nodeSize
  if (insert >= from && insert <= end) return false
  let target = insert > end ? insert - node.nodeSize : insert
  target = Math.max(0, Math.min(target, doc.content.size - node.nodeSize))
  const tr = view.state.tr.delete(from, end).insert(target, node)
  view.dispatch(tr.scrollIntoView())
  return true
}

/** Swaps the card with the previous / next top-level block. */
function moveBy(delta: -1 | 1): void {
  const view = props.editor.view
  const doc = view.state.doc
  const from = props.getPos()
  if (typeof from !== 'number') return
  const index = doc.resolve(from).index(0)
  const neighbour = index + delta
  if (neighbour < 0 || neighbour >= doc.childCount) return
  let start = 0
  for (let i = 0; i < neighbour; i += 1) start += doc.child(i).nodeSize
  const insert = delta < 0 ? start : start + doc.child(neighbour).nodeSize
  dispatchMove(from, insert)
}

const dragging = ref(false)

interface DragState {
  pointerId: number
  from: number
  startX: number
  startY: number
  started: boolean
  dropAt: number | null
  grip: HTMLElement
}

let dragState: DragState | null = null
let indicator: HTMLDivElement | null = null

function ensureIndicator(): HTMLDivElement {
  if (!indicator) {
    indicator = document.createElement('div')
    indicator.className = 'notes-ditto-drop-line'
    document.body.appendChild(indicator)
  }
  return indicator
}

function hideIndicator(): void {
  if (indicator) indicator.style.display = 'none'
}

/**
 * Snaps the pointer to the nearest top-level boundary. `coordsAtPos` uses the
 * editor's own layout mapping, which avoids the DOM-rect drift that made the
 * first drop implementation land one block early.
 */
function snapDrop(y: number): number {
  const view = props.editor.view
  const doc = view.state.doc
  if (doc.childCount === 0) return 0
  const candidates: { pos: number; y: number }[] = []
  let position = 0
  doc.forEach((node) => {
    candidates.push({ pos: position, y: view.coordsAtPos(position).top })
    position += node.nodeSize
  })
  candidates.push({ pos: doc.content.size, y: view.coordsAtPos(doc.content.size).bottom })
  let best = candidates[0]
  for (const candidate of candidates) {
    if (Math.abs(candidate.y - y) < Math.abs(best.y - y)) best = candidate
  }
  return best.pos
}

function positionIndicator(insert: number): void {
  const view = props.editor.view
  const size = view.state.doc.content.size
  const coords = view.coordsAtPos(Math.max(0, Math.min(insert, size)))
  const rect = view.dom.getBoundingClientRect()
  const line = ensureIndicator()
  line.style.display = 'block'
  line.style.left = `${rect.left}px`
  line.style.width = `${rect.width}px`
  line.style.top = `${coords.top}px`
}

function beginDrag(event: PointerEvent): void {
  if (event.button !== 0) return
  const from = props.getPos()
  if (typeof from !== 'number') return
  const grip = event.currentTarget as HTMLElement
  dragState = {
    pointerId: event.pointerId,
    from,
    startX: event.clientX,
    startY: event.clientY,
    started: false,
    dropAt: null,
    grip
  }
  try {
    grip.setPointerCapture(event.pointerId)
  } catch {
    // Best effort; window listeners still receive the moves.
  }
  window.addEventListener('pointermove', onDragMove, true)
  window.addEventListener('pointerup', onDragEnd, true)
  window.addEventListener('pointercancel', onDragEnd, true)
  window.addEventListener('keydown', onDragKeydown, true)
}

function onDragMove(event: PointerEvent): void {
  if (!dragState || event.pointerId !== dragState.pointerId) return
  event.preventDefault()
  if (!dragState.started) {
    const distance = Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY)
    if (distance < 4) return
    dragState.started = true
    dragging.value = true
    document.body.classList.add('notes-ditto-card-dragging')
  }
  const insert = snapDrop(event.clientY)
  dragState.dropAt = insert
  positionIndicator(insert)
}

function onDragKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  event.preventDefault()
  if (dragState) dragState.dropAt = null
  endDrag()
}

function onDragEnd(event: PointerEvent): void {
  if (!dragState || event.pointerId !== dragState.pointerId) return
  endDrag()
}

function endDrag(): void {
  const state = dragState
  dragState = null
  window.removeEventListener('pointermove', onDragMove, true)
  window.removeEventListener('pointerup', onDragEnd, true)
  window.removeEventListener('pointercancel', onDragEnd, true)
  window.removeEventListener('keydown', onDragKeydown, true)
  hideIndicator()
  document.body.classList.remove('notes-ditto-card-dragging')
  dragging.value = false
  if (state) {
    try {
      state.grip.releasePointerCapture(state.pointerId)
    } catch {
      // Already released.
    }
  }
  if (!state?.started || state.dropAt === null) return
  dispatchMove(state.from, state.dropAt)
}

onBeforeUnmount(() => {
  if (dragState) endDrag()
  indicator?.remove()
  indicator = null
})
</script>

<template>
  <NodeViewWrapper
    class="notes-ditto-card"
    :class="[`is-${meta.status}`, { 'is-selected': selected, 'is-dragging': dragging }]"
    :data-kind="resolved?.target.kind ?? 'link'"
    contenteditable="false"
  >
    <div class="notes-ditto-card__head">
      <span
        class="notes-ditto-card__grip"
        title="拖动以移动"
        aria-hidden="true"
        @pointerdown.stop.prevent="beginDrag"
      >
        <GripVertical :size="13" :stroke-width="1.8" />
      </span>

      <button
        v-if="canToggle"
        type="button"
        class="notes-ditto-card__check"
        :data-checked="meta.checked ? 'true' : 'false'"
        :aria-label="meta.checked ? 'Mark as open' : 'Mark as done'"
        title="Toggle completion"
        @mousedown.stop.prevent
        @click.stop="toggle"
      >
        <Check v-if="meta.checked" :size="11" :stroke-width="2.8" />
      </button>

      <img v-if="meta.thumbnail" class="notes-ditto-card__thumb" :src="meta.thumbnail" alt="" />

      <button
        type="button"
        class="notes-ditto-card__body"
        :disabled="isMissing"
        :title="isMissing ? 'The target no longer exists' : 'Open'"
        @mousedown.stop.prevent
        @click.stop="open"
      >
        <span class="notes-ditto-card__line">
          <span class="notes-ditto-card__badge">{{ meta.badge }}</span>
          <span class="notes-ditto-card__title">{{ meta.title }}</span>
        </span>
        <span v-if="meta.subtitle" class="notes-ditto-card__meta">{{ meta.subtitle }}</span>
        <span v-else-if="isMissing" class="notes-ditto-card__meta">{{ href }}</span>
      </button>

      <span class="notes-ditto-card__actions">
        <button
          type="button"
          class="notes-ditto-card__action"
          title="Move up"
          aria-label="Move up"
          @mousedown.stop.prevent
          @click.stop="moveBy(-1)"
        >
          <ArrowUp :size="12" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-ditto-card__action"
          title="Move down"
          aria-label="Move down"
          @mousedown.stop.prevent
          @click.stop="moveBy(1)"
        >
          <ArrowDown :size="12" :stroke-width="1.8" />
        </button>
        <button
          v-if="hasDetail"
          type="button"
          class="notes-ditto-card__action"
          :title="collapsed ? 'Expand' : 'Collapse'"
          :aria-label="collapsed ? 'Expand' : 'Collapse'"
          :aria-expanded="!collapsed"
          @mousedown.stop.prevent
          @click.stop="collapsed = !collapsed"
        >
          <ChevronDown v-if="collapsed" :size="12" :stroke-width="1.8" />
          <ChevronUp v-else :size="12" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-ditto-card__action"
          title="Open"
          aria-label="Open"
          :disabled="isMissing"
          @mousedown.stop.prevent
          @click.stop="open"
        >
          <ExternalLink :size="12" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-ditto-card__action"
          title="Copy link"
          aria-label="Copy link"
          :disabled="isMissing"
          @mousedown.stop.prevent
          @click.stop="copy"
        >
          <Copy :size="12" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-ditto-card__action"
          title="Turn into link"
          aria-label="Turn into link"
          @mousedown.stop.prevent
          @click.stop="toLink"
        >
          <Link2 :size="12" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-ditto-card__action"
          title="Remove card"
          aria-label="Remove card"
          @mousedown.stop.prevent
          @click.stop="remove"
        >
          <X :size="12" :stroke-width="1.8" />
        </button>
      </span>
    </div>

    <div v-if="hasDetail && !collapsed" class="notes-ditto-card__detail">
      <p v-if="preview" class="notes-ditto-card__preview">{{ preview }}</p>
      <ul v-else-if="items.length" class="notes-ditto-card__tasks">
        <li
          v-for="item in items"
          :key="item.id"
          class="notes-ditto-card__task"
          :data-done="item.done ? 'true' : undefined"
        >
          <span class="notes-ditto-card__task-dot" aria-hidden="true" />
          <span class="notes-ditto-card__task-label">{{ item.label }}</span>
        </li>
      </ul>
    </div>
  </NodeViewWrapper>
</template>
