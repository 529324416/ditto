import type {
  TimelineDivider,
  TimelineLayout,
  TimelineNodeLayout,
  TimelinePinLayout,
  TimelineRegionLayout,
  TimelineTick
} from './timeline'

/**
 * A4 portrait printable box, kept below the real print content area so a page
 * never overflows into a blank trailing page. The main process prints this at
 * A4 with the same margins as Markdown export.
 */
export const TIMELINE_PRINT_PAGE = {
  width: 650,
  height: 950,
  padding: 12,
  contentWidth: 626,
  contentHeight: 926,
  crossPadding: 28,
  alongPadding: 40
} as const

export const TIMELINE_PRINT_MAX_PAGES = 200

export interface TimelinePrintPage {
  index: number
  startAlong: number
  endAlong: number
  logicalWidth: number
  logicalHeight: number
  scale: number
  axisX: number
  axisTop: number
  axisHeight: number
  nodes: TimelineNodeLayout[]
  regions: TimelineRegionLayout[]
  pins: TimelinePinLayout[]
  ticks: TimelineTick[]
  dividers: TimelineDivider[]
}

interface AlongSpan {
  start: number
  end: number
}

const TICK_LABEL_CHAR_WIDTH = 6.5
const EPSILON = 0.5

function tickLabelHalfLength(label: string): number {
  return (label.length * TICK_LABEL_CHAR_WIDTH) / 2
}

function regionLabelSpan(region: TimelineRegionLayout): AlongSpan {
  return {
    start: region.labelAlongCenter - region.labelAlongSize / 2,
    end: region.labelAlongCenter + region.labelAlongSize / 2
  }
}

function pinSpan(pin: TimelinePinLayout): AlongSpan {
  const labelStart = pin.labelAlongCenter - pin.labelAlongSize / 2
  const labelEnd = pin.labelAlongCenter + pin.labelAlongSize / 2
  return {
    start: Math.min(pin.along, labelStart),
    end: Math.max(pin.along, labelEnd)
  }
}

/**
 * Turn a vertical Timeline layout into fixed-size A4 print pages. The live
 * canvas is intentionally not printed: its absolute layout depends on the
 * viewport and its scroll container only contains the visible slice.
 */
export function buildTimelinePrintPages(
  layout: TimelineLayout | null
): TimelinePrintPage[] {
  if (!layout || layout.orientation !== 'vertical') return []

  const {
    contentWidth,
    contentHeight,
    crossPadding,
    alongPadding
  } = TIMELINE_PRINT_PAGE

  // Cards keep their measured width in a vertical timeline; only dense side
  // lanes can widen the result. Scale the whole drawing down to fit the page
  // rather than losing columns.
  const crossNeeded =
    layout.negativeExtent + layout.positiveExtent + crossPadding * 2
  const scale = Math.min(1, contentWidth / Math.max(1, crossNeeded))
  const logicalWidth = contentWidth / scale
  const logicalHeight = contentHeight / scale
  const axisX = (logicalWidth - crossNeeded) / 2 + crossPadding + layout.negativeExtent

  const keepTogether: AlongSpan[] = []
  let minAlong = 0
  let maxAlong = layout.axisLength

  for (const node of layout.nodes) {
    const span = {
      start: node.cardAlongStart,
      end: node.cardAlongStart + node.cardAlongSize
    }
    keepTogether.push(span)
    minAlong = Math.min(minAlong, span.start)
    maxAlong = Math.max(maxAlong, span.end)
  }

  for (const region of layout.regions) {
    const label = regionLabelSpan(region)
    keepTogether.push(label)
    minAlong = Math.min(minAlong, region.startAlong, region.endAlong, label.start)
    maxAlong = Math.max(maxAlong, region.startAlong, region.endAlong, label.end)
  }

  for (const pin of layout.pins) {
    const span = pinSpan(pin)
    keepTogether.push(span)
    minAlong = Math.min(minAlong, span.start)
    maxAlong = Math.max(maxAlong, span.end)
  }

  for (const tick of layout.ticks) {
    if (!tick.label) continue
    const half = tickLabelHalfLength(tick.label)
    const span = {
      start: tick.position - half,
      end: tick.position + half
    }
    keepTogether.push(span)
    minAlong = Math.min(minAlong, span.start)
    maxAlong = Math.max(maxAlong, span.end)
  }

  for (const divider of layout.dividers) {
    minAlong = Math.min(minAlong, divider.position)
    maxAlong = Math.max(maxAlong, divider.position)
    if (divider.label) {
      const span = { start: divider.position - 8, end: divider.position + 8 }
      keepTogether.push(span)
      minAlong = Math.min(minAlong, span.start)
      maxAlong = Math.max(maxAlong, span.end)
    }
  }

  const globalStart = minAlong - alongPadding
  const globalEnd = maxAlong + alongPadding
  const pages: TimelinePrintPage[] = []
  let pageStart = globalStart

  while (pageStart < globalEnd - EPSILON) {
    let pageEnd = Math.min(globalEnd, pageStart + logicalHeight)

    if (pageEnd < globalEnd - EPSILON) {
      let breakAt = pageEnd
      for (const span of keepTogether) {
        if (span.start <= pageStart + EPSILON) continue
        if (span.start >= pageEnd) continue
        if (span.end <= pageEnd) continue
        breakAt = Math.min(breakAt, span.start)
      }
      if (breakAt > pageStart + EPSILON) pageEnd = breakAt
    }

    if (pageEnd <= pageStart + EPSILON) {
      pageEnd = Math.min(globalEnd, pageStart + logicalHeight)
    }

    const axisStart = Math.max(0, pageStart)
    const axisEnd = Math.min(layout.axisLength, pageEnd)
    const before = pageStart
    const after = pageEnd

    pages.push({
      index: pages.length,
      startAlong: pageStart,
      endAlong: pageEnd,
      logicalWidth,
      logicalHeight,
      scale,
      axisX,
      axisTop: Math.max(0, axisStart - pageStart),
      axisHeight:
        axisEnd > axisStart ? Math.min(pageEnd, axisEnd) - axisStart : 0,
      nodes: layout.nodes.filter((node) => {
        const end = node.cardAlongStart + node.cardAlongSize
        return node.cardAlongStart < after && end > before
      }),
      regions: layout.regions.filter((region) => {
        const label = regionLabelSpan(region)
        const bracketStart = Math.min(region.startAlong, region.endAlong)
        const bracketEnd = Math.max(region.startAlong, region.endAlong)
        return (
          (bracketStart < after && bracketEnd > before) ||
          (label.start < after && label.end > before)
        )
      }),
      pins: layout.pins.filter((pin) => {
        const span = pinSpan(pin)
        return span.start < after && span.end > before
      }),
      ticks: layout.ticks.filter(
        (tick) =>
          tick.position >= pageStart && tick.position < pageEnd
      ),
      dividers: layout.dividers.filter(
        (divider) =>
          divider.position >= pageStart && divider.position < pageEnd
      )
    })

    if (pages.length > TIMELINE_PRINT_MAX_PAGES) return pages
    pageStart = pageEnd
  }

  return pages
}
