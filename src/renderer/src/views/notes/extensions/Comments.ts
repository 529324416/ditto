import { Extension } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { NotesComment } from '@shared/notes-comments'

export interface NotesTextIndex {
  text: string
  /** ProseMirror position of every character in `text`. */
  positions: number[]
}

export interface ResolvedNoteComment {
  comment: NotesComment
  from: number
  to: number
  /** One inline decoration range per contiguous text run. */
  ranges: Array<{ from: number; to: number }>
}

/**
 * Mirrors `doc.textBetween(0, size, '\n')` while keeping a position per
 * character. Text blocks after the first contribute the block separator, so a
 * quote spanning paragraphs can be located and decorated without storing
 * unstable ProseMirror positions in the sidecar.
 */
export function buildNotesTextIndex(doc: ProseMirrorNode): NotesTextIndex {
  const chars: string[] = []
  const positions: number[] = []
  let firstTextblock = true
  doc.descendants((node, pos) => {
    if (node.isText) {
      const text = node.text ?? ''
      for (let index = 0; index < text.length; index += 1) {
        chars.push(text[index]!)
        positions.push(pos + index)
      }
      return
    }
    if (node.isBlock && node.isTextblock) {
      if (!firstTextblock) {
        chars.push('\n')
        positions.push(pos)
      }
      firstTextblock = false
    }
  })
  return { text: chars.join(''), positions }
}

function commonSuffixLength(a: string, b: string): number {
  let count = 0
  const max = Math.min(a.length, b.length)
  while (count < max && a[a.length - 1 - count] === b[b.length - 1 - count]) count += 1
  return count
}

function commonPrefixLength(a: string, b: string): number {
  let count = 0
  const max = Math.min(a.length, b.length)
  while (count < max && a[count] === b[count]) count += 1
  return count
}

function matchRanges(
  positions: number[],
  start: number,
  length: number
): Array<{ from: number; to: number }> {
  const ranges: Array<{ from: number; to: number }> = []
  let rangeStart = -1
  let rangeEnd = -1
  for (let offset = start; offset < start + length; offset += 1) {
    const position = positions[offset]
    if (position === undefined) continue
    if (rangeStart < 0) {
      rangeStart = position
      rangeEnd = position + 1
    } else if (position <= rangeEnd) {
      rangeEnd = Math.max(rangeEnd, position + 1)
    } else {
      ranges.push({ from: rangeStart, to: rangeEnd })
      rangeStart = position
      rangeEnd = position + 1
    }
  }
  if (rangeStart >= 0) ranges.push({ from: rangeStart, to: rangeEnd })
  return ranges
}

export function resolveNotesCommentRanges(
  doc: ProseMirrorNode,
  comments: readonly NotesComment[]
): ResolvedNoteComment[] {
  if (!comments.length) return []
  const index = buildNotesTextIndex(doc)
  const result: ResolvedNoteComment[] = []
  for (const comment of comments) {
    if (!comment.quote.trim()) continue
    let bestStart = -1
    let bestScore = -1
    let from = 0
    while (from <= index.text.length) {
      const start = index.text.indexOf(comment.quote, from)
      if (start < 0) break
      const before = index.text.slice(Math.max(0, start - comment.prefix.length), start)
      const afterEnd = start + comment.quote.length
      const after = index.text.slice(afterEnd, afterEnd + comment.suffix.length)
      const score =
        commonSuffixLength(before, comment.prefix) +
        commonPrefixLength(after, comment.suffix)
      if (score > bestScore) {
        bestScore = score
        bestStart = start
      }
      from = start + Math.max(1, comment.quote.length)
    }
    if (bestStart < 0) continue
    const ranges = matchRanges(index.positions, bestStart, comment.quote.length)
    if (!ranges.length) continue
    result.push({
      comment,
      from: ranges[0]!.from,
      to: ranges[ranges.length - 1]!.to,
      ranges
    })
  }
  return result
}

interface CommentsPluginState {
  comments: NotesComment[]
  decorations: DecorationSet
}

export const commentPluginKey = new PluginKey<CommentsPluginState>('notesComments')

function buildDecorations(doc: ProseMirrorNode, comments: NotesComment[]): DecorationSet {
  const decorations: Decoration[] = []
  for (const resolved of resolveNotesCommentRanges(doc, comments)) {
    for (const range of resolved.ranges) {
      decorations.push(
        Decoration.inline(range.from, range.to, {
          class: resolved.comment.resolved
            ? 'notes-comment-anchor is-resolved'
            : 'notes-comment-anchor',
          'data-comment-id': resolved.comment.id
        })
      )
    }
  }
  return DecorationSet.create(doc, decorations)
}

export const NotesComments = Extension.create({
  name: 'notesComments',
  addProseMirrorPlugins() {
    return [
      new Plugin<CommentsPluginState>({
        key: commentPluginKey,
        state: {
          init: () => ({ comments: [], decorations: DecorationSet.empty }),
          apply(transaction, previous, _oldState, newState) {
            const nextComments = transaction.getMeta(commentPluginKey) as
              | NotesComment[]
              | undefined
            if (!transaction.docChanged && !nextComments) return previous
            const comments = nextComments ?? previous.comments
            return {
              comments,
              decorations: buildDecorations(newState.doc, comments)
            }
          }
        },
        props: {
          decorations(state) {
            return commentPluginKey.getState(state)?.decorations ?? null
          }
        }
      })
    ]
  }
})
