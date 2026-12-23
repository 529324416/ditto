/**
 * Ditto Timeline document diff.
 *
 * Timeline records (milestones, regions and time pins) are aligned by their
 * shared id namespace. Additions / removals and changed fields are reported in
 * `structural`; Timeline files are read-only for AI, so no line-level content
 * hunks are produced.
 */

import type {
  NotesTimelineDocument,
  TimelineNode,
  TimelinePin,
  TimelineRegion
} from '../../../../shared/notes-timeline'

export type TimelineStructuralChange = {
  kind:
    | 'milestone_added'
    | 'milestone_removed'
    | 'milestone_updated'
    | 'region_added'
    | 'region_removed'
    | 'region_updated'
    | 'timepin_added'
    | 'timepin_removed'
    | 'timepin_updated'
  id: string
  /** Changed fields for `*_updated` entries. */
  fields?: string[]
}

export type TimelineDiff = {
  changes: []
  structural: TimelineStructuralChange[]
}

type TimelineCollection = 'milestone' | 'region' | 'timepin'

function stableValue(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableValue(record[key])}`)
    .join(',')}}`
}

function changedFields(
  oldRecord: Record<string, unknown>,
  newRecord: Record<string, unknown>
): string[] {
  const fields = new Set([...Object.keys(oldRecord), ...Object.keys(newRecord)])
  fields.delete('id')
  const result: string[] = []
  for (const field of [...fields].sort()) {
    if (
      stableValue(oldRecord[field]) ===
      stableValue(newRecord[field])
    ) {
      continue
    }
    result.push(field)
  }
  return result
}

function diffCollection<T extends { id: string }>(
  collection: TimelineCollection,
  oldRecords: readonly T[],
  newRecords: readonly T[],
  structural: TimelineStructuralChange[]
): void {
  const oldById = new Map(oldRecords.map((record) => [record.id, record]))
  const newById = new Map(newRecords.map((record) => [record.id, record]))

  for (const record of newRecords) {
    const oldRecord = oldById.get(record.id)
    if (!oldRecord) {
      structural.push({
        kind: `${collection}_added` as TimelineStructuralChange['kind'],
        id: record.id
      })
      continue
    }
    const fields = changedFields(
      oldRecord as unknown as Record<string, unknown>,
      record as unknown as Record<string, unknown>
    )
    if (fields.length > 0) {
      structural.push({
        kind: `${collection}_updated` as TimelineStructuralChange['kind'],
        id: record.id,
        fields
      })
    }
  }

  for (const oldRecord of oldRecords) {
    if (newById.has(oldRecord.id)) continue
    structural.push({
      kind: `${collection}_removed` as TimelineStructuralChange['kind'],
      id: oldRecord.id
    })
  }
}

/** Compare two sanitized Timeline documents. */
export function diffTimeline(
  oldDocument: NotesTimelineDocument,
  newDocument: NotesTimelineDocument
): TimelineDiff {
  const structural: TimelineStructuralChange[] = []
  diffCollection<TimelineNode>(
    'milestone',
    oldDocument.nodes,
    newDocument.nodes,
    structural
  )
  diffCollection<TimelineRegion>(
    'region',
    oldDocument.regions,
    newDocument.regions,
    structural
  )
  diffCollection<TimelinePin>(
    'timepin',
    oldDocument.pins,
    newDocument.pins,
    structural
  )
  return { changes: [], structural }
}
