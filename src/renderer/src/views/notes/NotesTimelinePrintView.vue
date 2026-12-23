<script setup lang="ts">
import { computed } from 'vue'
import {
  TIMELINE_VIEW_SCALE,
  type TimelineDivider,
  type TimelineNodeLayout,
  type TimelinePinLayout,
  type TimelineRegionLayout,
  type TimelineTick
} from '@renderer/features/notes/timeline'
import {
  TIMELINE_PRINT_PAGE,
  type TimelinePrintPage
} from '@renderer/features/notes/timeline-print'

const props = defineProps<{
  pages: TimelinePrintPage[]
  truncated: Record<string, boolean>
}>()

const TICK_HALF = 5 * TIMELINE_VIEW_SCALE
const TICK_LABEL_GAP = 9 * TIMELINE_VIEW_SCALE
const EDGE_EPSILON = 0.01

interface PrintRegionBracket {
  style: Record<string, string>
  caps: Record<string, string>[]
}

interface PrintRegionItem {
  region: TimelineRegionLayout
  bracket: PrintRegionBracket | null
  labelStyle: Record<string, string> | null
}

interface PrintPinItem {
  pin: TimelinePinLayout
  lineStyle: Record<string, string>
  labelStyle: Record<string, string>
}

interface PrintNodeItem {
  node: TimelineNodeLayout
  cardStyle: Record<string, string>
  stemStyle: Record<string, string>
  dotStyle: Record<string, string>
  truncated: boolean
}

interface PrintTickItem extends TimelineTick {
  tickStyle: Record<string, string>
  labelStyle: Record<string, string>
}

interface PrintDividerItem extends TimelineDivider {
  lineStyle: Record<string, string>
  labelStyle: Record<string, string> | null
}

interface PrintPageModel {
  index: number
  pageStyle: Record<string, string>
  canvasStyle: Record<string, string>
  axisStyle: Record<string, string> | null
  ticks: PrintTickItem[]
  dividers: PrintDividerItem[]
  regions: PrintRegionItem[]
  pins: PrintPinItem[]
  nodes: PrintNodeItem[]
}

function px(value: number): string {
  return `${value}px`
}

function pageModel(page: TimelinePrintPage): PrintPageModel {
  const ticks = page.ticks.map((tick) => ({
    ...tick,
    tickStyle: {
      left: px(page.axisX - TICK_HALF),
      top: px(tick.position - page.startAlong)
    },
    labelStyle: {
      left: px(page.axisX + TICK_LABEL_GAP),
      top: px(tick.position - page.startAlong)
    }
  }))
  const dividers = page.dividers.map((divider) => ({
    ...divider,
    lineStyle: {
      left: '0px',
      top: px(divider.position - page.startAlong),
      width: px(page.logicalWidth),
      height: '0px'
    },
    labelStyle: divider.label
      ? {
          left: px(page.logicalWidth - 4),
          top: px(divider.position - page.startAlong)
        }
      : null
  }))
  const regions = page.regions.map((region): PrintRegionItem => {
    const start = Math.min(region.startAlong, region.endAlong)
    const end = Math.max(region.startAlong, region.endAlong)
    const segmentStart = Math.max(start, page.startAlong)
    const segmentEnd = Math.min(end, page.endAlong)
    let bracket: PrintRegionBracket | null = null
    if (segmentEnd - segmentStart > EDGE_EPSILON) {
      const caps: Record<string, string>[] = []
      if (Math.abs(segmentStart - start) < EDGE_EPSILON) {
        caps.push({
          left: px(page.axisX + region.bracketCross),
          top: px(segmentStart - page.startAlong)
        })
      }
      if (Math.abs(segmentEnd - end) < EDGE_EPSILON) {
        caps.push({
          left: px(page.axisX + region.bracketCross),
          top: px(segmentEnd - page.startAlong - 2)
        })
      }
      bracket = {
        style: {
          left: px(page.axisX + region.bracketCross),
          top: px(segmentStart - page.startAlong),
          height: px(segmentEnd - segmentStart)
        },
        caps
      }
    }
    const labelStart = region.labelAlongCenter - region.labelAlongSize / 2
    const labelEnd = region.labelAlongCenter + region.labelAlongSize / 2
    const labelVisible =
      labelEnd > page.startAlong + EDGE_EPSILON &&
      labelStart < page.endAlong - EDGE_EPSILON
    return {
      region,
      bracket,
      labelStyle: labelVisible
        ? {
            left: px(page.axisX + region.labelCrossStart),
            top: px(region.labelAlongCenter - page.startAlong),
            width: px(region.labelCrossSize),
            height: px(region.labelAlongSize)
          }
        : null
    }
  })
  const pins = page.pins.map((pin): PrintPinItem => {
    const anchorY = pin.along - page.startAlong
    const endY = pin.labelAlongCenter - page.startAlong
    const endX = page.axisX - pin.lineDistance
    const dx = endX - page.axisX
    const dy = endY - anchorY
    return {
      pin,
      lineStyle: {
        left: px(page.axisX),
        top: px(anchorY),
        width: px(Math.hypot(dx, dy)),
        transform: `rotate(${(Math.atan2(dy, dx) * 180) / Math.PI}deg)`
      },
      labelStyle: {
        left: px(page.axisX + pin.labelCrossStart),
        top: px(pin.labelAlongCenter - page.startAlong),
        width: px(pin.labelCrossSize),
        height: px(pin.labelAlongSize)
      }
    }
  })
  const nodes = page.nodes.map((node): PrintNodeItem => {
    const cardCenterAlong = node.cardAlongStart + node.cardAlongSize / 2
    const cardCrossEdge =
      node.side === 'negative'
        ? node.cardCrossStart + node.cardCrossSize
        : node.cardCrossStart
    const anchorY = node.along - page.startAlong
    const endY = cardCenterAlong - page.startAlong
    const endX = page.axisX + cardCrossEdge
    const dx = endX - page.axisX
    const dy = endY - anchorY
    return {
      node,
      cardStyle: {
        left: px(page.axisX + node.cardCrossStart),
        top: px(node.cardAlongStart - page.startAlong),
        width: px(node.cardCrossSize)
      },
      stemStyle: {
        left: px(page.axisX),
        top: px(anchorY),
        width: px(Math.hypot(dx, dy)),
        transform: `rotate(${(Math.atan2(dy, dx) * 180) / Math.PI}deg)`
      },
      dotStyle: {
        left: px(page.axisX),
        top: px(anchorY)
      },
      truncated: Boolean(props.truncated[node.node.id])
    }
  })
  return {
    index: page.index,
    pageStyle: {
      width: px(TIMELINE_PRINT_PAGE.width),
      height: px(TIMELINE_PRINT_PAGE.height),
      padding: px(TIMELINE_PRINT_PAGE.padding)
    },
    canvasStyle: {
      width: px(page.logicalWidth),
      height: px(page.logicalHeight),
      transform: `scale(${page.scale})`
    },
    axisStyle:
      page.axisHeight > 0
        ? {
            left: px(page.axisX),
            top: px(page.axisTop),
            width: '2px',
            height: px(page.axisHeight)
          }
        : null,
    ticks,
    dividers,
    regions,
    pins,
    nodes
  }
}

const pageModels = computed(() => props.pages.map(pageModel))
</script>

<template>
  <div class="notes-timeline-print" aria-hidden="true">
    <div
      v-for="page in pageModels"
      :key="page.index"
      class="notes-timeline-print__page"
      :style="page.pageStyle"
    >
      <div
        class="notes-timeline__canvas is-vertical notes-timeline-print__canvas"
        :style="page.canvasStyle"
      >
        <div
          v-if="page.axisStyle"
          class="notes-timeline__axis"
          :style="page.axisStyle"
        />

        <span
          v-for="tick in page.ticks"
          :key="`tick-${tick.day}`"
          class="notes-timeline__tick"
          :style="tick.tickStyle"
        />
        <span
          v-for="tick in page.ticks"
          :key="`label-${tick.day}`"
          class="notes-timeline__tick-label"
          :style="tick.labelStyle"
        >
          {{ tick.label }}
        </span>

        <template v-for="divider in page.dividers" :key="`divider-${divider.day}`">
          <span class="notes-timeline__divider" :style="divider.lineStyle" />
          <span
            v-if="divider.label && divider.labelStyle"
            class="notes-timeline__divider-label"
            :style="divider.labelStyle"
          >
            {{ divider.label }}
          </span>
        </template>

        <template v-for="item in page.regions" :key="`region-${item.region.region.id}`">
          <template v-if="item.bracket">
            <div
              class="notes-timeline-print__region-bracket"
              :style="item.bracket.style"
            />
            <span
              v-for="(cap, capIndex) in item.bracket.caps"
              :key="capIndex"
              class="notes-timeline-print__region-cap"
              :style="cap"
            />
          </template>
          <div
            v-if="item.labelStyle"
            class="notes-timeline__region"
            :style="item.labelStyle"
          >
            <strong class="notes-timeline__region-title">
              {{ item.region.region.title || 'UNTITLED REGION' }}
            </strong>
            <p
              v-if="item.region.region.description"
              class="notes-timeline__region-desc"
            >
              {{ item.region.region.description }}
            </p>
          </div>
        </template>

        <template v-for="item in page.pins" :key="`pin-${item.pin.pin.id}`">
          <span class="notes-timeline__pin-line" :style="item.lineStyle" />
          <div class="notes-timeline__pin" :style="item.labelStyle">
            <span class="notes-timeline__pin-title">
              {{ item.pin.pin.title || 'UNTITLED TIMEPIN' }}
            </span>
          </div>
        </template>

        <template v-for="item in page.nodes" :key="item.node.node.id">
          <span class="notes-timeline__stem" :style="item.stemStyle" />
          <span
            class="notes-timeline__dot"
            :class="item.node.node.importance ? `is-${item.node.node.importance}` : ''"
            :style="item.dotStyle"
          />
          <article
            class="notes-timeline__card"
            :class="[
              `is-${item.node.side}`,
              item.node.node.importance ? `is-${item.node.node.importance}` : '',
              item.truncated ? 'is-truncated' : ''
            ]"
            :style="item.cardStyle"
          >
            <header class="notes-timeline__card-head">
              <span>{{ item.node.node.date }}</span>
              <span
                v-if="item.node.node.importance"
                class="notes-timeline__card-importance"
                :class="`is-${item.node.node.importance}`"
              >
                {{
                  item.node.node.importance === 'important'
                    ? 'IMPORTANT'
                    : 'SECONDARY'
                }}
              </span>
              <span v-else>MILESTONE</span>
            </header>
            <h3 class="notes-timeline__card-title">
              {{ item.node.node.title || 'UNTITLED MILESTONE' }}
            </h3>
            <p
              v-if="item.node.node.description"
              class="notes-timeline__card-desc"
            >
              {{ item.node.node.description }}
            </p>
          </article>
        </template>
      </div>
    </div>
  </div>
</template>
