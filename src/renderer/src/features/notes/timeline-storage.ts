/**
 * Machine-local Timeline view settings (orientation, render mode, interval,
 * divider visibility and divider scale), kept per Workspace and per
 * `.timeline` file. They never enter the file.
 */

import {
  TIMELINE_DIVIDER_SCALES,
  TIMELINE_INTERVALS,
  TIMELINE_ORIENTATIONS,
  TIMELINE_RENDER_MODES,
  type TimelineDividerScale,
  type TimelineInterval,
  type TimelineOrientation,
  type TimelineRenderMode
} from './timeline'

const VIEW_KEY_PREFIX = 'ditto:notes:timeline-view:'

export interface TimelineViewSettings {
  orientation: TimelineOrientation
  renderMode: TimelineRenderMode
  interval: TimelineInterval
  dividers: boolean
  dividerScale: TimelineDividerScale
}

export function defaultTimelineViewSettings(): TimelineViewSettings {
  return {
    orientation: 'horizontal',
    renderMode: 'proportional',
    interval: 'month',
    dividers: false,
    dividerScale: 'month'
  }
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function viewKey(workspaceId: string | null, path: string): string {
  return `${VIEW_KEY_PREFIX}${workspaceId ?? 'local'}:${path}`
}

export function readTimelineViewSettings(
  workspaceId: string | null,
  path: string
): TimelineViewSettings {
  const fallback = defaultTimelineViewSettings()
  const raw = storage()?.getItem(viewKey(workspaceId, path))
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return {
      orientation: (TIMELINE_ORIENTATIONS as readonly string[]).includes(
        String(parsed.orientation)
      )
        ? (parsed.orientation as TimelineOrientation)
        : fallback.orientation,
      renderMode: (TIMELINE_RENDER_MODES as readonly string[]).includes(
        String(parsed.renderMode)
      )
        ? (parsed.renderMode as TimelineRenderMode)
        : fallback.renderMode,
      interval: (TIMELINE_INTERVALS as readonly string[]).includes(String(parsed.interval))
        ? (parsed.interval as TimelineInterval)
        : fallback.interval,
      dividers: typeof parsed.dividers === 'boolean' ? parsed.dividers : fallback.dividers,
      dividerScale: (TIMELINE_DIVIDER_SCALES as readonly string[]).includes(
        String(parsed.dividerScale)
      )
        ? (parsed.dividerScale as TimelineDividerScale)
        : fallback.dividerScale
    }
  } catch {
    return fallback
  }
}

export function writeTimelineViewSettings(
  workspaceId: string | null,
  path: string,
  settings: TimelineViewSettings
): void {
  try {
    storage()?.setItem(viewKey(workspaceId, path), JSON.stringify(settings))
  } catch {
    // Quota / privacy-mode failures only lose the remembered view settings.
  }
}
