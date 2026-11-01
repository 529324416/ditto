<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    tone?: 'glass' | 'ink'
    detail?: 'signature' | 'plain'
  }>(),
  {
    tone: 'glass',
    detail: 'plain'
  }
)

const root = ref<HTMLElement | null>(null)
const width = ref(1080)
const height = ref(600)
const clipId = `tw-panel-${Math.random().toString(36).slice(2, 9)}`
const shadowId = `tw-panel-shadow-${Math.random().toString(36).slice(2, 9)}`
let observer: ResizeObserver | null = null

/**
 * The approved 1080×600 plate, kept as a reference silhouette. It is scaled to
 * the measured box so every Dashboard panel shares the same chamfer / tab
 * vocabulary. The right tab is long along the vertical edge and shallow across
 * it; the top tab is low and wide.
 */
const SIGNATURE_PATH =
  'M 98 40 H 520 Q 524 40 527 36 L 536 28 Q 539 24 544 24 H 632 Q 637 24 640 28 L 649 36 Q 652 40 656 40 H 1037 Q 1040 40 1040 43 V 247 Q 1040 250 1043 253 L 1053 263 Q 1056 266 1056 270 V 326 Q 1056 330 1053 333 L 1043 343 Q 1040 346 1040 349 V 502 Q 1040 507 1036 511 L 986 557 Q 982 560 977 560 H 450 Q 445 560 441 557 L 432 549 Q 429 546 424 546 H 320 Q 315 546 312 549 L 303 557 Q 299 560 294 560 H 43 Q 40 560 40 557 V 98 Q 40 93 44 89 L 89 44 Q 93 40 98 40 Z'

function scalePath(d: string, sx: number, sy: number): string {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+/g) ?? []
  const out: string[] = []
  let command = ''
  let index = 0
  const read = (): number => Number(tokens[index++])
  const num = (value: number): string => (Math.round(value * 100) / 100).toString()

  while (index < tokens.length) {
    const token = tokens[index]
    if (/[a-zA-Z]/.test(token)) {
      command = token
      out.push(token)
      index += 1
      continue
    }
    if (command === 'M' || command === 'L') {
      out.push(num(read() * sx), num(read() * sy))
    } else if (command === 'Q') {
      out.push(
        num(read() * sx),
        num(read() * sy),
        num(read() * sx),
        num(read() * sy)
      )
    } else if (command === 'H') {
      out.push(num(read() * sx))
    } else if (command === 'V') {
      out.push(num(read() * sy))
    } else {
      index += 1
    }
  }
  return out.join(' ')
}

function plainPath(w: number, h: number): string {
  const cut = Math.max(8, Math.min(32, Math.min(w, h) * 0.07))
  const c = Math.min(cut, w / 2 - 6, h / 2 - 6)
  const r = 3
  return [
    `M ${c} 0`,
    `H ${w - r}`,
    `Q ${w} 0 ${w} ${r}`,
    `V ${h - c + r}`,
    `Q ${w} ${h - c} ${w - r} ${h - c + r}`,
    `L ${w - c + r} ${h - r}`,
    `Q ${w - c} ${h} ${w - c - r} ${h}`,
    `H ${r}`,
    `Q 0 ${h} 0 ${h - r}`,
    `V ${c - r}`,
    `Q 0 ${c} ${r} ${c - r}`,
    `L ${c - r} ${r}`,
    `Q ${c} 0 ${c} 0`,
    'Z'
  ].join(' ')
}

const path = computed(() => {
  const w = Math.max(1, width.value)
  const h = Math.max(1, height.value)
  if (props.detail === 'signature') {
    return scalePath(SIGNATURE_PATH, w / 1080, h / 600)
  }
  return plainPath(w, h)
})

onMounted(() => {
  if (!root.value) return
  const measure = (): void => {
    if (!root.value) return
    width.value = Math.max(1, Math.round(root.value.clientWidth))
    height.value = Math.max(1, Math.round(root.value.clientHeight))
  }
  measure()
  observer = new ResizeObserver(measure)
  observer.observe(root.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <div ref="root" class="tw-panel" :class="[`is-${props.tone}`]">
    <svg
      class="tw-panel__shadow"
      :viewBox="`0 0 ${width} ${height}`"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <filter :id="shadowId" x="-20%" y="-30%" width="140%" height="170%">
          <feDropShadow
            dx="0"
            dy="24"
            stdDeviation="22"
            flood-color="#000000"
            flood-opacity="0.62"
          />
        </filter>
      </defs>
      <path
        :d="path"
        fill="none"
        stroke="rgba(0, 0, 0, 0.6)"
        stroke-width="26"
        stroke-linejoin="round"
        :filter="`url(#${shadowId})`"
      />
    </svg>

    <div class="tw-panel__glass" :style="{ clipPath: `url(#${clipId})` }">
      <slot />
    </div>

    <svg
      class="tw-panel__frame"
      :viewBox="`0 0 ${width} ${height}`"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <clipPath :id="clipId" clipPathUnits="userSpaceOnUse">
          <path :d="path" />
        </clipPath>
      </defs>
      <path
        :d="path"
        fill="none"
        stroke="rgba(255, 255, 255, 0.3)"
        stroke-width="1"
        vector-effect="non-scaling-stroke"
      />
      <path
        :d="path"
        fill="none"
        stroke="rgba(255, 255, 255, 0.06)"
        stroke-width="1"
        transform="translate(8 8) scale(0.985)"
        vector-effect="non-scaling-stroke"
      />
    </svg>

    <span class="tw-panel__tick tw-panel__tick--a" aria-hidden="true" />
    <span class="tw-panel__tick tw-panel__tick--b" aria-hidden="true" />
  </div>
</template>

<style scoped>
.tw-panel {
  position: relative;
  min-width: 0;
  min-height: 0;
}

.tw-panel__shadow,
.tw-panel__frame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.tw-panel__shadow {
  z-index: 0;
}

.tw-panel__frame {
  z-index: 4;
}

.tw-panel__glass {
  position: absolute;
  inset: 0;
  z-index: 1;
  overflow: hidden;
  background: rgba(15, 15, 15, 0.52);
  backdrop-filter: blur(18px) saturate(100%);
  -webkit-backdrop-filter: blur(18px) saturate(100%);
}

.tw-panel.is-ink .tw-panel__glass {
  background: rgba(8, 10, 9, 0.55);
}

.tw-panel__tick {
  position: absolute;
  z-index: 3;
  width: 30px;
  height: 1px;
  background: rgba(255, 255, 255, 0.38);
  pointer-events: none;
}

.tw-panel__tick--a {
  top: 18px;
  left: 32px;
}

.tw-panel__tick--b {
  right: 72px;
  bottom: 18px;
}
</style>
