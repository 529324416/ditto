/**
 * Pure Timeline record additions shared by the Notes AI tools and the CLI.
 *
 * Only additions are supported: milestones, regions and time pins are
 * validated with the same limits as the `.timeline` sanitizer, then appended
 * to a new document value. Callers own persistence.
 */

import {
  TIMELINE_IMPORTANCE_LEVELS,
  TIMELINE_MAX_NODES,
  TIMELINE_MAX_PINS,
  TIMELINE_MAX_REGIONS,
  TIMELINE_NODE_DESCRIPTION_MAX,
  TIMELINE_NODE_TITLE_MAX,
  createTimelineId,
  isValidTimelineDate,
  timelineDayNumber,
  type NotesTimelineDocument,
  type TimelineImportance,
  type TimelineNode,
  type TimelinePin,
  type TimelineRegion
} from './notes-timeline'

function requireTitle(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`${label} must be a string.`)
  }
  const title = value.trim()
  if (!title) {
    throw new Error(`${label} must be a non-empty string.`)
  }
  if (title.length > TIMELINE_NODE_TITLE_MAX) {
    throw new Error(`${label} must be at most ${TIMELINE_NODE_TITLE_MAX} characters.`)
  }
  return title
}

function optionalDescription(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    throw new Error('description must be a string.')
  }
  const description = value.trim()
  if (description.length > TIMELINE_NODE_DESCRIPTION_MAX) {
    throw new Error(
      `description must be at most ${TIMELINE_NODE_DESCRIPTION_MAX} characters.`
    )
  }
  return description
}

function requireDate(value: unknown, label: string): string {
  if (typeof value !== 'string' || !isValidTimelineDate(value)) {
    throw new Error(`${label} must be a valid YYYY-MM-DD date.`)
  }
  return value
}

function optionalImportance(value: unknown): TimelineImportance | undefined {
  if (value === undefined || value === null) return undefined
  if (
    typeof value !== 'string' ||
    !(TIMELINE_IMPORTANCE_LEVELS as readonly string[]).includes(value)
  ) {
    throw new Error('importance must be "important" or "secondary".')
  }
  return value as TimelineImportance
}

function nextTimelineId(document: NotesTimelineDocument): string {
  const ids = new Set<string>()
  for (const node of document.nodes) ids.add(node.id)
  for (const region of document.regions) ids.add(region.id)
  for (const pin of document.pins) ids.add(pin.id)
  let id = createTimelineId()
  while (ids.has(id)) id = createTimelineId()
  return id
}

export interface TimelineMilestoneInput {
  date: string
  title: string
  description?: string
  importance?: TimelineImportance | null
}

export function addTimelineMilestone(
  document: NotesTimelineDocument,
  input: TimelineMilestoneInput
): { document: NotesTimelineDocument; node: TimelineNode } {
  if (document.nodes.length >= TIMELINE_MAX_NODES) {
    throw new Error(`A timeline can contain at most ${TIMELINE_MAX_NODES} milestones.`)
  }
  const date = requireDate(input.date, 'date')
  const title = requireTitle(input.title, 'title')
  const description = optionalDescription(input.description)
  const importance = optionalImportance(input.importance)
  const node: TimelineNode = {
    id: nextTimelineId(document),
    date,
    title,
    description
  }
  if (importance) node.importance = importance
  return {
    document: { ...document, nodes: [...document.nodes, node] },
    node
  }
}

export interface TimelineRegionInput {
  start: string
  end: string
  title: string
  description?: string
}

export function addTimelineRegion(
  document: NotesTimelineDocument,
  input: TimelineRegionInput
): { document: NotesTimelineDocument; region: TimelineRegion } {
  if (document.regions.length >= TIMELINE_MAX_REGIONS) {
    throw new Error(`A timeline can contain at most ${TIMELINE_MAX_REGIONS} regions.`)
  }
  const start = requireDate(input.start, 'start')
  const end = requireDate(input.end, 'end')
  if (timelineDayNumber(start) > timelineDayNumber(end)) {
    throw new Error('start must not be after end.')
  }
  const title = requireTitle(input.title, 'title')
  const description = optionalDescription(input.description)
  const region: TimelineRegion = {
    id: nextTimelineId(document),
    start,
    end,
    title,
    description
  }
  return {
    document: { ...document, regions: [...document.regions, region] },
    region
  }
}

export interface TimelineTimepinInput {
  date: string
  title: string
}

export function addTimelineTimepin(
  document: NotesTimelineDocument,
  input: TimelineTimepinInput
): { document: NotesTimelineDocument; pin: TimelinePin } {
  if (document.pins.length >= TIMELINE_MAX_PINS) {
    throw new Error(`A timeline can contain at most ${TIMELINE_MAX_PINS} time pins.`)
  }
  const date = requireDate(input.date, 'date')
  const title = requireTitle(input.title, 'title')
  const pin: TimelinePin = {
    id: nextTimelineId(document),
    date,
    title
  }
  return {
    document: { ...document, pins: [...document.pins, pin] },
    pin
  }
}

export interface TimelineMilestonePatch {
  date?: string
  title?: string
  description?: string
  /** `none` (or null) clears an existing emphasis level. */
  importance?: TimelineImportance | 'none' | null
}

export function updateTimelineMilestone(
  document: NotesTimelineDocument,
  id: string,
  patch: TimelineMilestonePatch
): { document: NotesTimelineDocument; node: TimelineNode } {
  const index = document.nodes.findIndex((node) => node.id === id)
  if (index < 0) throw new Error(`Milestone not found: ${id}`)
  if (
    patch.date === undefined &&
    patch.title === undefined &&
    patch.description === undefined &&
    patch.importance === undefined
  ) {
    throw new Error('Provide at least one field to update.')
  }
  const existing = document.nodes[index]
  const node: TimelineNode = { ...existing }
  if (patch.date !== undefined) node.date = requireDate(patch.date, 'date')
  if (patch.title !== undefined) node.title = requireTitle(patch.title, 'title')
  if (patch.description !== undefined) {
    node.description = optionalDescription(patch.description)
  }
  if (patch.importance !== undefined) {
    if (patch.importance === null || patch.importance === 'none') {
      delete node.importance
    } else {
      node.importance = optionalImportance(patch.importance)
    }
  }
  const nodes = [...document.nodes]
  nodes[index] = node
  return { document: { ...document, nodes }, node }
}

export interface TimelineRegionPatch {
  start?: string
  end?: string
  title?: string
  description?: string
}

export function updateTimelineRegion(
  document: NotesTimelineDocument,
  id: string,
  patch: TimelineRegionPatch
): { document: NotesTimelineDocument; region: TimelineRegion } {
  const index = document.regions.findIndex((region) => region.id === id)
  if (index < 0) throw new Error(`Region not found: ${id}`)
  if (
    patch.start === undefined &&
    patch.end === undefined &&
    patch.title === undefined &&
    patch.description === undefined
  ) {
    throw new Error('Provide at least one field to update.')
  }
  const existing = document.regions[index]
  const region: TimelineRegion = { ...existing }
  if (patch.start !== undefined) region.start = requireDate(patch.start, 'start')
  if (patch.end !== undefined) region.end = requireDate(patch.end, 'end')
  if (timelineDayNumber(region.start) > timelineDayNumber(region.end)) {
    throw new Error('start must not be after end.')
  }
  if (patch.title !== undefined) region.title = requireTitle(patch.title, 'title')
  if (patch.description !== undefined) {
    region.description = optionalDescription(patch.description)
  }
  const regions = [...document.regions]
  regions[index] = region
  return { document: { ...document, regions }, region }
}

export interface TimelineTimepinPatch {
  date?: string
  title?: string
}

export function updateTimelineTimepin(
  document: NotesTimelineDocument,
  id: string,
  patch: TimelineTimepinPatch
): { document: NotesTimelineDocument; pin: TimelinePin } {
  const index = document.pins.findIndex((pin) => pin.id === id)
  if (index < 0) throw new Error(`Timepin not found: ${id}`)
  if (patch.date === undefined && patch.title === undefined) {
    throw new Error('Provide at least one field to update.')
  }
  const existing = document.pins[index]
  const pin: TimelinePin = { ...existing }
  if (patch.date !== undefined) pin.date = requireDate(patch.date, 'date')
  if (patch.title !== undefined) pin.title = requireTitle(patch.title, 'title')
  const pins = [...document.pins]
  pins[index] = pin
  return { document: { ...document, pins }, pin }
}

function requireRecordIndex<T extends { id: string }>(
  records: readonly T[],
  id: string,
  label: string
): number {
  const index = records.findIndex((record) => record.id === id)
  if (index < 0) throw new Error(`${label} not found: ${id}`)
  return index
}

export function removeTimelineMilestone(
  document: NotesTimelineDocument,
  id: string
): { document: NotesTimelineDocument; node: TimelineNode } {
  const index = requireRecordIndex(document.nodes, id, 'Milestone')
  const node = document.nodes[index]
  return {
    document: {
      ...document,
      nodes: document.nodes.filter((_, at) => at !== index)
    },
    node
  }
}

export function removeTimelineRegion(
  document: NotesTimelineDocument,
  id: string
): { document: NotesTimelineDocument; region: TimelineRegion } {
  const index = requireRecordIndex(document.regions, id, 'Region')
  const region = document.regions[index]
  return {
    document: {
      ...document,
      regions: document.regions.filter((_, at) => at !== index)
    },
    region
  }
}

export function removeTimelineTimepin(
  document: NotesTimelineDocument,
  id: string
): { document: NotesTimelineDocument; pin: TimelinePin } {
  const index = requireRecordIndex(document.pins, id, 'Timepin')
  const pin = document.pins[index]
  return {
    document: {
      ...document,
      pins: document.pins.filter((_, at) => at !== index)
    },
    pin
  }
}
