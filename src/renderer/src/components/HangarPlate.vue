<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

type PlateTone = 'paper' | 'ink'
type PlateTag = 'div' | 'section' | 'article' | 'aside' | 'header' | 'footer' | 'button'

const props = withDefaults(
  defineProps<{
    tag?: PlateTag
    /** Clockwise from top-left: TL, TR, BR, BL. 0 produces a normal 6px fillet. */
    cuts?: number[]
    /**
     * Mid-edge routing events. `at` is the fixed pixel center measured from
     * the start of that side; `width` and `depth` are fixed pixels too.
     */
    features?: Array<{
      side: string
      type: string
      at: number
      width: number
      depth: number
    }>
    tone?: PlateTone
    elevation?: 1 | 2 | 3
  }>(),
  {
    tag: 'div',
    cuts: () => [24, 24, 24, 24],
    features: () => [],
    tone: 'paper',
    elevation: 2
  }
)

/** Every rounded break uses this exact radius, with no per-corner variation. */
const ROUND_RADIUS = 6

const SHADOW_PAD = 84
let plateCounter = 0

const root = ref<HTMLElement | null>(null)
const size = ref({ w: 0, h: 0 })
const filterId = `hangar-plate-shadow-${(plateCounter += 1)}`
let observer: ResizeObserver | null = null

function measure(): void {
  const element = root.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  const w = Math.max(1, Math.round(rect.width * 100) / 100)
  const h = Math.max(1, Math.round(rect.height * 100) / 100)
  if (w !== size.value.w || h !== size.value.h) size.value = { w, h }
}

onMounted(() => {
  measure()
  if (typeof ResizeObserver === 'undefined' || !root.value) return
  observer = new ResizeObserver(measure)
  observer.observe(root.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

const path = computed(() =>
  buildPlatePath(size.value.w, size.value.h, props.cuts, props.features)
)

const shadow = computed(() => {
  if (props.elevation === 1) {
    return {
      contactBlur: 1.5,
      contactOffset: 2,
      contactOpacity: 0.1,
      softBlur: 9,
      softOffset: 12,
      softOpacity: 0.1
    }
  }
  if (props.elevation === 3) {
    return {
      contactBlur: 3,
      contactOffset: 4,
      contactOpacity: 0.13,
      softBlur: 26,
      softOffset: 34,
      softOpacity: 0.2
    }
  }
  return {
    contactBlur: 2.5,
    contactOffset: 3,
    contactOpacity: 0.12,
    softBlur: 18,
    softOffset: 24,
    softOpacity: 0.16
  }
})

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function format(value: number): string {
  return String(Math.round(value * 100) / 100)
}

type SideName = 'top' | 'right' | 'bottom' | 'left'

/**
 * A panel path made of a chamfered rectangle plus optional mid-edge routing.
 *
 * Every vertex is softened with a short quadratic using a shared *tangent
 * length*. This is deliberately not a literal `border-radius`: the reference
 * has blunt diagonal cuts whose obtuse vertices are rounded, and edge breaks
 * are rounded the same way. A single tangent length keeps all of those joins
 * visually consistent.
 */
function buildPlatePath(
  width: number,
  height: number,
  cornerCuts: number[],
  features: Array<{ side: string; type: string; at: number; width: number; depth: number }> | undefined
): string {
  if (width < 4 || height < 4) return ''

  const cuts = [0, 1, 2, 3].map((index) =>
    Math.max(0, Number(cornerCuts[index] ?? 24))
  )

  // Keep two adjacent cuts from overlapping on the same edge.
  const maxX = width - 2
  const maxY = height - 2
  const sums = [cuts[0] + cuts[1], cuts[1] + cuts[2], cuts[2] + cuts[3], cuts[3] + cuts[0]]
  const limits = [maxX, maxY, maxX, maxY]
  let scale = 1
  for (let index = 0; index < 4; index += 1) {
    if (sums[index] > limits[index]) scale = Math.min(scale, (limits[index] - 0.5) / sums[index])
  }
  const c = cuts.map((value) => Math.max(0, value * scale))

  // Clockwise vertices: top-left, top-right, right-top, right-bottom,
  // bottom-right, bottom-left, left-bottom, left-top.
  const vertices: Array<[number, number]> = [
    [c[0], 0],
    [width - c[1], 0],
    [width, c[1]],
    [width, height - c[2]],
    [width - c[2], height],
    [c[3], height],
    [0, height - c[3]],
    [0, c[0]]
  ]

  const sideNames: SideName[] = ['top', 'right', 'bottom', 'left']
  const points: Array<[number, number]> = [vertices[0]]

  for (let sideIndex = 0; sideIndex < 4; sideIndex += 1) {
    const start = vertices[sideIndex * 2]
    const end = vertices[sideIndex * 2 + 1]
    const side = sideNames[sideIndex]
    const sideFeatures = (features ?? []).filter((feature) => feature.side === side)
    points.push(...edgeRoutingPoints(start, end, sideFeatures))
    points.push(end)
    if (sideIndex < 3) points.push(vertices[(sideIndex * 2 + 2) % 8])
  }

  return roundedPath(points)
}

/**
 * Turn the mid-edge events into points between two corner vertices.
 * Positive depth is outward from the panel; notch is always inward.
 */
function edgeRoutingPoints(
  start: [number, number],
  end: [number, number],
  features: Array<{ type: string; at: number; width: number; depth: number }>
): Array<[number, number]> {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const length = Math.hypot(dx, dy)
  if (length < 4 || features.length === 0) return []

  const ux = dx / length
  const uy = dy / length
  // Outward normal for a clockwise polygon.
  const ox = uy
  const oy = -ux
  const result: Array<[number, number]> = []
  const sorted = [...features].sort((a, b) => a.at - b.at)
  let cursor = 12

  for (const feature of sorted) {
    const width = Math.max(8, Number(feature.width) || 0)
    if (length < width + 24) continue
    // `at` is a fixed pixel center from the start of the side, not a percentage.
    let s0 = clamp((Number(feature.at) || 0) - width / 2, 12, length - width - 12)
    s0 = Math.max(s0, cursor)
    if (s0 + width > length - 12) continue
    const s1 = s0 + width
    const rawDepth = Number(feature.depth) || 0
    const absDepth = Math.abs(rawDepth) || 6
    let local: Array<[number, number]>

    // Both approved edge routes use 120° side walls (60° from the edge).
    const bevel = Math.min(width * 0.4, absDepth / Math.tan(Math.PI / 3))
    if (feature.type === 'trapezoid') {
      local = [
        [s0, 0],
        [s0 + bevel, absDepth],
        [s1 - bevel, absDepth],
        [s1, 0]
      ]
    } else if (feature.type === 'notch') {
      local = [
        [s0, 0],
        [s0 + bevel, -absDepth],
        [s1 - bevel, -absDepth],
        [s1, 0]
      ]
    } else {
      continue
    }

    for (const [along, offset] of local) {
      result.push([
        start[0] + ux * along + ox * offset,
        start[1] + uy * along + oy * offset
      ])
    }
    cursor = s1 + 6
  }

  return result
}

/**
 * Smooth a closed polygon with a quadratic at every vertex.
 *
 * The tangent length is derived from an exact 6px fillet radius and the
 * vertex's interior angle, then capped per adjacent edge. This keeps large
 * chamfer vertices from producing the oversized curves that a fixed tangent
 * length created.
 */
function roundedPath(rawPoints: Array<[number, number]>): string {
  const points: Array<[number, number]> = []
  for (const point of rawPoints) {
    const previous = points[points.length - 1]
    if (!previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 0.05) {
      points.push(point)
    }
  }
  if (
    points.length > 2 &&
    Math.hypot(points[0][0] - points[points.length - 1][0], points[0][1] - points[points.length - 1][1]) <
      0.05
  ) {
    points.pop()
  }
  if (points.length < 3) return ''

  const result = points.map((vertex, index) => {
    const previous = points[(index + points.length - 1) % points.length]
    const next = points[(index + 1) % points.length]
    const inLength = Math.hypot(previous[0] - vertex[0], previous[1] - vertex[1])
    const outLength = Math.hypot(next[0] - vertex[0], next[1] - vertex[1])
    const inDir: [number, number] = [
      (previous[0] - vertex[0]) / (inLength || 1),
      (previous[1] - vertex[1]) / (inLength || 1)
    ]
    const outDir: [number, number] = [
      (next[0] - vertex[0]) / (outLength || 1),
      (next[1] - vertex[1]) / (outLength || 1)
    ]
    const dot = clamp(inDir[0] * outDir[0] + inDir[1] * outDir[1], -1, 1)
    const interiorAngle = Math.acos(dot)
    const tangentHalf = Math.tan(interiorAngle / 2)
    const radiusTangent = tangentHalf > 0.0001 ? ROUND_RADIUS / tangentHalf : 0
    const tangent = Math.min(Math.max(0, radiusTangent), inLength * 0.45, outLength * 0.45)
    return {
      vertex,
      tangentIn: [
        vertex[0] + inDir[0] * tangent,
        vertex[1] + inDir[1] * tangent
      ] as [number, number],
      tangentOut: [
        vertex[0] + outDir[0] * tangent,
        vertex[1] + outDir[1] * tangent
      ] as [number, number]
    }
  })

  const segments: string[] = [
    `M ${format(result[0].tangentOut[0])} ${format(result[0].tangentOut[1])}`
  ]
  for (let index = 1; index < result.length; index += 1) {
    const point = result[index]
    segments.push(
      `L ${format(point.tangentIn[0])} ${format(point.tangentIn[1])}`,
      `Q ${format(point.vertex[0])} ${format(point.vertex[1])} ${format(point.tangentOut[0])} ${format(point.tangentOut[1])}`
    )
  }
  segments.push(
    `L ${format(result[0].tangentIn[0])} ${format(result[0].tangentIn[1])}`,
    `Q ${format(result[0].vertex[0])} ${format(result[0].vertex[1])} ${format(result[0].tangentOut[0])} ${format(result[0].tangentOut[1])}`,
    'Z'
  )
  return segments.join(' ')
}
</script>

<template>
  <component
    :is="tag"
    ref="root"
    class="hangar-plate"
    :data-tone="tone"
    :data-elevation="elevation"
  >
    <svg
      class="hangar-plate__shape"
      :viewBox="`${-SHADOW_PAD} ${-SHADOW_PAD} ${Math.max(size.w, 1) + SHADOW_PAD * 2} ${Math.max(size.h, 1) + SHADOW_PAD * 2}`"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter
          :id="filterId"
          x="-100%"
          y="-100%"
          width="300%"
          height="300%"
          color-interpolation-filters="sRGB"
        >
          <feGaussianBlur in="SourceAlpha" :stdDeviation="shadow.contactBlur" result="contact-blur" />
          <feOffset in="contact-blur" :dy="shadow.contactOffset" result="contact-offset" />
          <feFlood
            flood-color="#1a1a21"
            :flood-opacity="shadow.contactOpacity"
            result="contact-color"
          />
          <feComposite in="contact-color" in2="contact-offset" operator="in" result="contact" />

          <feGaussianBlur in="SourceAlpha" :stdDeviation="shadow.softBlur" result="soft-blur" />
          <feOffset in="soft-blur" :dy="shadow.softOffset" result="soft-offset" />
          <feFlood flood-color="#1a1a21" :flood-opacity="shadow.softOpacity" result="soft-color" />
          <feComposite in="soft-color" in2="soft-offset" operator="in" result="soft" />

          <feMerge>
            <feMergeNode in="contact" />
            <feMergeNode in="soft" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <path
        v-if="path"
        class="hangar-plate__path"
        :d="path"
        :filter="`url(#${filterId})`"
        stroke-width="1"
        stroke-linejoin="round"
      />
    </svg>
    <slot />
  </component>
</template>

<style scoped>
.hangar-plate {
  isolation: isolate;
  min-width: 0;
  min-height: 0;
  background: transparent;
}

/* Low specificity so a parent can position the plate absolutely (spec bar,
 * stage footer, art module) without fighting component-scoped styles. */
:where(.hangar-plate) {
  position: relative;
}

.hangar-plate__shape {
  position: absolute;
  inset: calc(-1 * 84px);
  z-index: -1;
  width: calc(100% + 168px);
  height: calc(100% + 168px);
  overflow: visible;
  pointer-events: none;
}

.hangar-plate[data-tone='paper'] .hangar-plate__path {
  fill: var(--hp-fill, var(--hg-paper));
  stroke: var(--hp-stroke, rgb(var(--hg-ink-rgb) / 13%));
}

.hangar-plate[data-tone='ink'] .hangar-plate__path {
  fill: var(--hp-fill, var(--hg-ink));
  stroke: var(--hp-stroke, rgb(var(--hg-plate-rgb) / 16%));
}


</style>
