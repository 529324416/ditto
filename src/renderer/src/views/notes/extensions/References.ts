import { type Editor, Extension, mergeAttributes, Node } from '@tiptap/core'
import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
  type Transaction
} from '@tiptap/pm/state'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import {
  normalizeReferenceEntries,
  parseReferenceListSource,
  renderReferenceListMarkdown,
  type NotesReferenceEntry
} from '@renderer/features/notes/references'
import NotesReferenceMarker from '../NotesReferenceMarker.vue'
import NotesReferenceListView from '../NotesReferenceList.vue'

interface ReferenceCitation {
  node: ProseMirrorNode
  pos: number
  id: number
  title: string
  url: string
}

interface ReferenceListPosition {
  node: ProseMirrorNode
  pos: number
}

function readId(value: unknown): number {
  const id = Number(value)
  return Number.isFinite(id) && id > 0 ? Math.trunc(id) : 1
}

function collectCitations(doc: ProseMirrorNode): ReferenceCitation[] {
  const citations: ReferenceCitation[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== 'reference') return true
    citations.push({
      node,
      pos,
      id: readId(node.attrs.id),
      title: String(node.attrs.title ?? ''),
      url: String(node.attrs.url ?? '')
    })
    return false
  })
  return citations
}

function collectReferenceLists(doc: ProseMirrorNode): ReferenceListPosition[] {
  const lists: ReferenceListPosition[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== 'referenceList') return true
    lists.push({ node, pos })
    return false
  })
  return lists
}

function findTopLevelReferenceList(
  doc: ProseMirrorNode
): ReferenceListPosition | null {
  const lists = collectReferenceLists(doc)
  return lists.length ? lists[lists.length - 1] : null
}

function readReferences(doc: ProseMirrorNode): NotesReferenceEntry[] {
  const list = findTopLevelReferenceList(doc)
  if (!list) return []
  return normalizeReferenceEntries(list.node.attrs.references)
}

function nextReferenceId(doc: ProseMirrorNode): number {
  let highest = 0
  for (const citation of collectCitations(doc)) {
    highest = Math.max(highest, citation.id)
  }
  for (const entry of readReferences(doc)) {
    highest = Math.max(highest, entry.id)
  }
  return highest + 1
}

/**
 * Keeps the generated reference list in sync with the inline citations.
 *
 * - citations are numbered by first occurrence in the document;
 * - definitions follow that order and lose entries that are no longer cited;
 * - the generated list is restored at the document tail if a transaction drops
 *   it while citations remain (the title bar is not directly removable);
 * - inline citation metadata is only needed for newly inserted references; the
 *   generated list is the durable source for existing entries.
 */
export const NotesReferenceSync = Extension.create({
  name: 'notesReferenceSync',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('notesReferenceSync'),
        appendTransaction(transactions, oldState, newState) {
          if (!transactions.some((transaction) => transaction.docChanged)) return null
          return syncReferences(oldState.doc, newState)
        }
      })
    ]
  }
})

function syncReferences(
  oldDoc: ProseMirrorNode,
  newState: EditorState
): Transaction | null {
  const citations = collectCitations(newState.doc)
  const lists = collectReferenceLists(newState.doc)

  if (!citations.length) {
    if (!lists.length) return null
    const tr = newState.tr
    for (const list of lists.slice().reverse()) {
      tr.delete(list.pos, list.pos + list.node.nodeSize)
    }
    if (!tr.doc.childCount) {
      tr.insert(0, newState.schema.nodes.paragraph.create())
    }
    return tr
  }

  const currentList = lists.length ? lists[lists.length - 1] : null
  const previousLists = collectReferenceLists(oldDoc)
  const previousList = previousLists.length
    ? previousLists[previousLists.length - 1]
    : null
  const currentEntries = normalizeReferenceEntries(
    currentList?.node.attrs.references ?? []
  )
  const previousEntries = normalizeReferenceEntries(
    previousList?.node.attrs.references ?? []
  )
  const currentById = new Map(currentEntries.map((entry) => [entry.id, entry]))
  const previousById = new Map(previousEntries.map((entry) => [entry.id, entry]))

  const order: number[] = []
  const seen = new Set<number>()
  const metadata = new Map<number, { title: string; url: string }>()
  for (const citation of citations) {
    if (seen.has(citation.id)) continue
    seen.add(citation.id)
    const listed = currentById.get(citation.id) ?? previousById.get(citation.id)
    metadata.set(citation.id, {
      title: listed?.title || citation.title || `Reference ${citation.id}`,
      url: listed?.url || citation.url || ''
    })
    order.push(citation.id)
  }

  const desired = order.map((oldId, index) => ({
    id: index + 1,
    ...metadata.get(oldId)!
  }))
  const idMap = new Map(order.map((oldId, index) => [oldId, index + 1]))
  const listAtTail =
    lists.length === 1 &&
    lists[0].pos + lists[0].node.nodeSize === newState.doc.content.size
  const listMatches =
    listAtTail &&
    JSON.stringify(normalizeReferenceEntries(lists[0].node.attrs.references)) ===
      JSON.stringify(desired)
  const citationsMatch = citations.every((citation) => {
    const next = idMap.get(citation.id)
    return next !== undefined && next === citation.id
  })
  if (listMatches && citationsMatch) return null

  const tr = newState.tr
  for (const citation of citations) {
    const next = idMap.get(citation.id)
    if (next === undefined || next === citation.id) continue
    tr.setNodeMarkup(citation.pos, undefined, {
      ...citation.node.attrs,
      id: next
    })
  }
  for (const list of lists.slice().reverse()) {
    tr.delete(list.pos, list.pos + list.node.nodeSize)
  }
  tr.insert(
    tr.doc.content.size,
    newState.schema.nodes.referenceList.create({ references: desired })
  )
  return tr
}

export const NotesReference = Node.create({
  name: 'reference',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,
  priority: 1300,

  addAttributes() {
    return {
      id: { default: 1 },
      title: { default: '' },
      url: { default: '' }
    }
  },

  parseHTML() {
    return [
      {
        tag: 'sup[data-reference-id]',
        getAttrs: (element) => ({
          id: readId(element.getAttribute('data-reference-id')),
          title: element.getAttribute('data-reference-title') ?? '',
          url: element.getAttribute('data-reference-url') ?? ''
        })
      }
    ]
  },

  renderHTML({ node }) {
    const id = readId(node.attrs.id)
    return [
      'sup',
      mergeAttributes(this.options.HTMLAttributes, {
        class: 'notes-reference-citation',
        'data-reference-id': String(id),
        'data-reference-title': String(node.attrs.title ?? ''),
        'data-reference-url': String(node.attrs.url ?? '')
      }),
      `[${id}]`
    ]
  },

  parseMarkdown(token) {
    if (token.type !== 'reference') return []
    return {
      type: 'reference',
      attrs: { id: readId(token.id), title: '', url: '' }
    }
  },

  renderMarkdown(node) {
    return `[^${readId(node.attrs?.id)}]`
  },

  renderText({ node }) {
    return `[${readId(node.attrs?.id)}]`
  },

  markdownTokenName: 'reference',

  markdownTokenizer: {
    name: 'reference',
    level: 'inline',
    start(src: string) {
      return src.indexOf('[^')
    },
    tokenize(src: string) {
      const match = /^\[\^(\d+)\]/.exec(src)
      if (!match) return undefined
      return { type: 'reference', raw: match[0], id: Number(match[1]) }
    }
  },

  addNodeView() {
    return VueNodeViewRenderer(NotesReferenceMarker)
  }
})

export const NotesReferenceList = Node.create({
  name: 'referenceList',
  group: 'block',
  atom: true,
  selectable: false,
  draggable: false,
  isolating: true,
  priority: 1290,

  addAttributes() {
    return {
      references: { default: [] }
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-reference-list]',
        getAttrs: (element) => ({
          references: normalizeReferenceEntries(
            (() => {
              const raw = element.getAttribute('data-references')
              if (!raw) return []
              try {
                return JSON.parse(raw) as unknown
              } catch {
                return []
              }
            })()
          )
        })
      }
    ]
  },

  renderHTML({ node }) {
    const references = normalizeReferenceEntries(node.attrs.references)
    return [
      'div',
      mergeAttributes(this.options.HTMLAttributes, {
        class: 'notes-references',
        'data-reference-list': '',
        'data-references': JSON.stringify(references)
      }),
      ['div', { class: 'notes-references__head' }, '参考'],
      [
        'ol',
        { class: 'notes-references__list' },
        ...references.map((entry) => [
          'li',
          { class: 'notes-references__item' },
          ['span', { class: 'notes-references__number' }, `${entry.id}.`],
          ['span', { class: 'notes-references__body' }, entry.title]
        ])
      ]
    ]
  },

  parseMarkdown(token) {
    if (token.type !== 'referenceList') return []
    const parsed = Array.isArray(token.references)
      ? token.references
      : parseReferenceListSource(String(token.raw ?? ''))?.references ?? []
    return {
      type: 'referenceList',
      attrs: { references: normalizeReferenceEntries(parsed) }
    }
  },

  renderMarkdown(node) {
    return renderReferenceListMarkdown(
      normalizeReferenceEntries(node.attrs?.references)
    )
  },

  markdownTokenName: 'referenceList',

  markdownTokenizer: {
    name: 'referenceList',
    level: 'block',
    start(src: string) {
      const match = /(?:^|\n)## 参考[ \t]*(?:\r?\n|$)/.exec(src)
      if (!match) return -1
      return match.index + (match[0].startsWith('\n') ? 1 : 0)
    },
    tokenize(src: string) {
      const parsed = parseReferenceListSource(src)
      if (!parsed) return undefined
      return {
        type: 'referenceList',
        raw: parsed.raw,
        references: parsed.references
      }
    }
  },

  addNodeView() {
    return VueNodeViewRenderer(NotesReferenceListView)
  }
})

export function getReferenceEntry(
  editor: Editor,
  id: number
): NotesReferenceEntry | null {
  const entry = readReferences(editor.state.doc).find((item) => item.id === id)
  if (entry) return entry
  const citation = collectCitations(editor.state.doc).find((item) => item.id === id)
  if (!citation) return null
  return { id: citation.id, title: citation.title, url: citation.url }
}

export function addNoteReference(
  editor: Editor,
  title: string,
  url: string
): boolean {
  const state = editor.state
  const nodeType = state.schema.nodes.reference
  if (!nodeType) return false
  const start = state.selection.empty
    ? state.selection.from
    : state.selection.to
  const selection = TextSelection.near(state.doc.resolve(start))
  if (
    !selection.$from.parent.canReplaceWith(
      selection.$from.index(),
      selection.$from.index(),
      nodeType
    )
  ) {
    return false
  }
  const node = nodeType.create({
    id: nextReferenceId(state.doc),
    title,
    url
  })
  const tr = state.tr.insert(selection.from, node)
  tr.setSelection(
    TextSelection.near(tr.doc.resolve(selection.from + node.nodeSize), 1)
  )
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  return true
}

export function updateNoteReference(
  editor: Editor,
  id: number,
  title: string,
  url: string
): boolean {
  const state = editor.state
  const citations = collectCitations(state.doc).filter(
    (citation) => citation.id === id
  )
  const list = findTopLevelReferenceList(state.doc)
  if (!citations.length && !list) return false
  const tr = state.tr
  for (const citation of citations) {
    tr.setNodeMarkup(citation.pos, undefined, {
      ...citation.node.attrs,
      title,
      url
    })
  }
  if (list) {
    const entries = normalizeReferenceEntries(list.node.attrs.references)
    const exists = entries.some((entry) => entry.id === id)
    const next = exists
      ? entries.map((entry) =>
          entry.id === id ? { ...entry, title, url } : entry
        )
      : [...entries, { id, title, url }]
    tr.setNodeMarkup(list.pos, undefined, { references: next })
  }
  if (!tr.docChanged) return false
  editor.view.dispatch(tr)
  editor.view.focus()
  return true
}

export function removeNoteReference(editor: Editor, id: number): boolean {
  const state = editor.state
  const citations = collectCitations(state.doc).filter(
    (citation) => citation.id === id
  )
  if (!citations.length) return false
  const tr = state.tr
  for (const citation of citations.slice().reverse()) {
    tr.delete(citation.pos, citation.pos + citation.node.nodeSize)
  }
  editor.view.dispatch(tr)
  editor.view.focus()
  return true
}
