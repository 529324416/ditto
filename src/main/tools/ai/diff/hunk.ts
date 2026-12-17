/**
 * Line-level diff primitives.
 *
 * Ported from Lucy's `src/utils/diff/hunk.ts`; it only depends on `diff` and
 * has no Obsidian or Ditto import, so the behaviour can stay identical.
 */

import type { Change } from 'diff'

/** Default total context lines (before + after combines to this budget). */
export const DEFAULT_CONTEXT_LENGTH = 48
export const MIN_CONTEXT_LENGTH = 32
export const MAX_CONTEXT_LENGTH = 128

export type HunkContext = {
  /** 1-based line of `before[0]` in the new version. */
  beforeStart: number
  before: string[]
  /** 1-based line of `after[0]` in the new version. */
  afterStart: number
  after: string[]
}

export type Hunk = {
  type: 'add' | 'remove' | 'replace'
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  content: string
  context?: HunkContext
  /** Canvas only: the text/list node this hunk belongs to. */
  nodeId?: string
}

function changeLines(value: string): string[] {
  if (value.length === 0) return []
  const lines = value.split('\n')
  if (value.endsWith('\n')) lines.pop()
  return lines
}

function renderLines(value: string, prefix: '-' | '+'): string {
  return changeLines(value)
    .map((line) => (line.length === 0 ? prefix : `${prefix} ${line}`))
    .join('\n')
}

export function toHunks(changes: Change[]): Hunk[] {
  const hunks: Hunk[] = []
  let oldLine = 1
  let newLine = 1

  for (let index = 0; index < changes.length; index += 1) {
    const change = changes[index]!
    const lineCount = changeLines(change.value).length

    if (!change.added && !change.removed) {
      oldLine += lineCount
      newLine += lineCount
      continue
    }

    const next = changes[index + 1]
    if (change.removed && next?.added) {
      const nextLines = changeLines(next.value).length
      hunks.push({
        type: 'replace',
        oldStart: oldLine,
        oldLines: lineCount,
        newStart: newLine,
        newLines: nextLines,
        content: `${renderLines(change.value, '-')}\n${renderLines(next.value, '+')}`
      })
      oldLine += lineCount
      newLine += nextLines
      index += 1
    } else if (change.removed) {
      hunks.push({
        type: 'remove',
        oldStart: oldLine,
        oldLines: lineCount,
        newStart: newLine,
        newLines: 0,
        content: renderLines(change.value, '-')
      })
      oldLine += lineCount
    } else {
      hunks.push({
        type: 'add',
        oldStart: oldLine,
        oldLines: 0,
        newStart: newLine,
        newLines: lineCount,
        content: renderLines(change.value, '+')
      })
      newLine += lineCount
    }
  }
  return hunks
}

export function splitLines(text: string): string[] {
  const lines = text.split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/**
 * Text usually does not end with a newline. Add a virtual trailing newline so
 * "append a line" or "only trailing newline changed" is not reported as
 * "last line replaced".
 */
export function withTrailingNewline(text: string): string {
  if (text.length === 0) return ''
  return text.endsWith('\n') ? text : `${text}\n`
}

function contextCut(prev: Hunk, next: Hunk): number {
  const prevEnd = prev.newStart - 1 + prev.newLines
  const nextStart = next.newStart - 1
  const gap = nextStart - prevEnd
  if (gap <= 0) return nextStart
  return prevEnd + Math.floor(gap / 2)
}

/**
 * Attach context from the new version. The budget is split between before and
 * after; surplus goes to `before` first. Context never crosses file/hunk
 * boundaries and is never duplicated between adjacent hunks.
 */
export function attachContext(
  hunks: Hunk[],
  lines: string[],
  contextLength: number
): void {
  if (hunks.length === 0 || !Number.isFinite(contextLength)) return

  const budget = Math.min(
    MAX_CONTEXT_LENGTH,
    Math.max(MIN_CONTEXT_LENGTH, Math.floor(contextLength))
  )

  for (let index = 0; index < hunks.length; index += 1) {
    const hunk = hunks[index]!
    const startIdx = hunk.newStart - 1
    const afterStartIdx = startIdx + hunk.newLines

    const beforeLow = index === 0 ? 0 : contextCut(hunks[index - 1]!, hunk)
    const afterHigh =
      index === hunks.length - 1 ? lines.length : contextCut(hunk, hunks[index + 1]!)

    const beforeAvail = Math.max(0, startIdx - beforeLow)
    const afterAvail = Math.max(0, afterHigh - afterStartIdx)

    let afterTake = Math.min(afterAvail, Math.floor(budget / 2))
    let beforeTake = Math.min(beforeAvail, budget - afterTake)
    afterTake = Math.min(afterAvail, budget - beforeTake)

    hunk.context = {
      beforeStart: startIdx - beforeTake + 1,
      before: lines.slice(startIdx - beforeTake, startIdx),
      afterStart: afterStartIdx + 1,
      after: lines.slice(afterStartIdx, afterStartIdx + afterTake)
    }
  }
}
