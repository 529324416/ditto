<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { Extension, type Editor } from '@tiptap/core'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import { AllSelection, NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Markdown } from '@tiptap/markdown'
import { Placeholder } from '@tiptap/extensions'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import 'katex/dist/katex.min.css'
import {
  Bold,
  BookOpenText,
  Braces,
  Code,
  Copy,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  MessageSquarePlus,
  Minus,
  Paperclip,
  Quote,
  Redo2,
  Sigma,
  SquareFunction,
  Strikethrough,
  Table2,
  Trash2,
  Undo2,
  Video,
  X
} from '@lucide/vue'
import { sanitizeExternalUrl } from '@shared/links'
import { isDittoLink, parseDittoLink } from '@shared/ditto-link'
import { openDittoLinkEverywhere } from '@renderer/tools/ditto-links/open'
import { resolveDittoLink } from '@renderer/tools/ditto-links/registry'
import {
  filesExtension,
  filesRefPath,
  guessFilesMime,
  parseFilesRefPath,
  type FilesEntry
} from '@shared/files'
import { mediaViewerKind } from '@shared/media'
import type { FilesPickerType } from '@renderer/features/files/picker'
import FilePicker from '@renderer/components/FilePicker.vue'
import { openMediaViewer } from '@renderer/stores/media-viewer'
import { pauseInlineVideos } from '@renderer/tools/video-playback'
import { FileImage } from './extensions/FileImage'
import { FileVideo } from './extensions/FileVideo'
import { FilesLink } from './extensions/FilesLink'
import { DittoCard } from './extensions/DittoCard'
import { PdfExcerpt } from './extensions/PdfExcerpt'
import {
  addNoteReference,
  getReferenceEntry,
  NotesReference,
  NotesReferenceList,
  NotesReferenceSync,
  removeNoteReference,
  updateNoteReference
} from './extensions/References'
import { NotesCodeBlock } from './extensions/CodeBlock'
import NotesDittoPicker from './NotesDittoPicker.vue'
import { EditableBlockMath } from './extensions/EditableBlockMath'
import { EditableInlineMath } from './extensions/EditableInlineMath'
import { CompactClipboardText } from './extensions/CompactClipboardText'
import {
  NotesComments,
  commentPluginKey,
  resolveNotesCommentRanges,
  type ResolvedNoteComment
} from './extensions/Comments'
import NotesCommentsRail, { type NotesCommentRailItem } from './NotesCommentsRail.vue'
import {
  NOTES_COMMENT_CONTEXT_CHARS,
  type NotesComment,
  type NotesCommentInput,
  type NotesCommentPatch
} from '@shared/notes-comments'
import { stripEmptyVideoBlocks } from './extensions/fileMarkdown'
import {
  filterNotesSlashItems,
  moveNotesSlashSelection,
  type NotesSlashItem
} from '@renderer/features/notes/slash-menu'
import NotesSlashMenu from './NotesSlashMenu.vue'
import UiInput from '@renderer/ui/UiInput.vue'
import UiButton from '@renderer/ui/UiButton.vue'
import UiSelect from '@renderer/ui/UiSelect.vue'
import { copyNotesMedia } from '@renderer/features/notes/media-clipboard'
import { handleCodeBlockKeyDown } from '@renderer/features/notes/code-block-keys'
import {
  hasClipboardImage,
  hasMediaTransfer,
  insertClipboardImage,
  insertTransferredMedia
} from '@renderer/features/notes/media-transfer'
import {
  applyNotesScroll,
  notesScrollRatio,
  readNotesScroll,
  writeNotesScroll
} from '@renderer/features/notes/scroll-memory'
import {
  findTextRanges,
  stepFindIndex,
  type NotesFindDirection,
  type NotesFindOptions,
  type NotesFindResult
} from '@renderer/features/notes/find'

const props = withDefaults(
  defineProps<{
    modelValue: string
    tabSize: number
    showToolbar?: boolean
    slashMenu?: boolean
    /** Panel hosts focus the editor as soon as a draft is ready. */
    autofocus?: boolean
    /** Workspace-scoped note key used for per-note scroll memory. */
    scrollKey?: string
    /** Markdown annotations for this note. */
    comments?: NotesComment[]
    commentsVisible?: boolean
    commentsEnabled?: boolean
  }>(),
  {
    showToolbar: true,
    slashMenu: true,
    autofocus: false,
    scrollKey: '',
    comments: () => [],
    commentsVisible: false,
    commentsEnabled: false
  }
)
const emit = defineEmits<{
  'update:modelValue': [value: string]
  'add-comment': [input: NotesCommentInput]
  'update-comment': [id: string, patch: NotesCommentPatch]
  'remove-comment': [id: string]
  'comments-visibility': [visible: boolean]
}>()

const commentRanges = ref<ResolvedNoteComment[]>([])
const commentDraft = ref<{ quote: string; prefix: string; suffix: string } | null>(null)
const activeCommentId = ref<string | null>(null)
const commentSelectionReady = ref(false)
const commentAction = ref<{ left: number; top: number; below: boolean } | null>(null)

type MathMode = 'inline' | 'block'

const lastEmitted = ref(stripEmptyVideoBlocks(props.modelValue))
const linkOpen = ref(false)
const linkValue = ref('')
const linkError = ref<string | null>(null)
const linkInput = ref<InstanceType<typeof UiInput> | null>(null)
const editorRoot = ref<HTMLElement | null>(null)
const referenceOpen = ref(false)
const referenceEditingId = ref<number | null>(null)
const referenceTitle = ref('')
const referenceUrl = ref('')
const referenceError = ref<string | null>(null)
const referenceTitleInput = ref<InstanceType<typeof UiInput> | null>(null)
const referenceUrlInput = ref<InstanceType<typeof UiInput> | null>(null)
/** The popover offers "turn into card" only for internal addresses. */
const linkValueIsDitto = computed(() => isDittoLink(linkValue.value.trim()))
watch([referenceTitle, referenceUrl], () => {
  referenceError.value = null
})
type PickerPurpose = 'file' | 'image' | 'video'
const picker = reactive<{
  open: boolean
  purpose: PickerPurpose
  mode: 'file' | 'image'
  type: FilesPickerType
}>({
  open: false,
  purpose: 'file',
  mode: 'file',
  type: 'all'
})

type MediaKind = 'image' | 'video' | 'file'
const mediaMenu = reactive<{
  open: boolean
  x: number
  y: number
  label: string
  kind: MediaKind
  src: string
  pos: number
  size: number
  from: number
  to: number
}>({
  open: false,
  x: 0,
  y: 0,
  label: '',
  kind: 'image',
  src: '',
  pos: 0,
  size: 0,
  from: 0,
  to: 0
})

const slash = reactive({
  open: false,
  from: 0,
  to: 0,
  query: '',
  active: 0,
  left: 0,
  top: 0
})
const slashItems = computed(() => filterNotesSlashItems(slash.query))
/** Opened by the slash menu; inserts a card or an inline link from the index. */
const dittoPickerOpen = ref(false)
const slashMenuOpen = computed(() => props.slashMenu && slash.open)

const EMPTY_EDITOR_DOC = {
  type: 'doc',
  content: [{ type: 'paragraph' }]
}

/**
 * Empty Markdown is not a valid initial editor document: the Markdown extension
 * leaves the empty string in place, Tiptap parses it as empty HTML, and the
 * resulting editor state can keep a stale/empty media atom. Start empty notes
 * from an explicit paragraph instead.
 */
function initialEditorContent(value: string): string | typeof EMPTY_EDITOR_DOC {
  const cleaned = stripEmptyVideoBlocks(value)
  return cleaned.trim() ? cleaned : EMPTY_EDITOR_DOC
}

/**
 * Inline shortcuts on a text selection:
 * - Ctrl/Cmd+E toggles the inline code mark on the selection.
 * - Ctrl/Cmd+Shift+E replaces the selection with an `inlineMath` node whose latex
 *   is the selected text (a surrounding `$...$` pair is stripped).
 * Both edit the ProseMirror transaction directly so they land in the editor
 * undo stack.
 */
function applyInlineShortcut(view: EditorView, event: KeyboardEvent): boolean {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) {
    return false
  }
  if (event.key.toLowerCase() !== 'e') return false
  const { from, to } = view.state.selection
  if (from === to) return false

  if (event.shiftKey) {
    const type = view.state.schema.nodes.inlineMath
    if (!type) return false
    const raw = view.state.doc.textBetween(from, to, ' ', ' ').trim()
    const latex = raw.replace(/^\$+|\$+$/g, '').trim()
    if (!latex) return false
    const node = type.create({ latex })
    const tr = view.state.tr.replaceSelectionWith(node)
    const after = Math.min(from + node.nodeSize, tr.doc.content.size)
    tr.setSelection(TextSelection.near(tr.doc.resolve(after)))
    view.dispatch(tr.scrollIntoView())
    return true
  }

  const mark = view.state.schema.marks.code
  if (!mark) return false
  const tr = view.state.tr
  if (view.state.doc.rangeHasMark(from, to, mark)) tr.removeMark(from, to, mark)
  else tr.addMark(from, to, mark.create())
  view.dispatch(tr)
  return true
}

interface EditorFindMatch {
  from: number
  to: number
}

interface EditorFindState {
  query: string
  caseSensitive: boolean
  matches: EditorFindMatch[]
  current: number
}

interface EditorTextSegment {
  from: number
  to: number
  text: string
}

const EMPTY_EDITOR_FIND: EditorFindState = {
  query: '',
  caseSensitive: false,
  matches: [],
  current: -1
}

const editorFindKey = new PluginKey<EditorFindState>('notesFind')

function editorPositionAt(run: EditorTextSegment[], offset: number, end: boolean): number | null {
  let cursor = 0
  for (const segment of run) {
    const length = segment.text.length
    if (offset < cursor + length) {
      return segment.from + (offset - cursor) + (end ? 1 : 0)
    }
    cursor += length
  }
  return null
}

/**
 * Matches inside one contiguous run of text nodes (`**bold**` creates adjacent
 * nodes with the same parent). Runs stop at block boundaries and at inline
 * atoms, so a replace can never delete an image or cross a paragraph.
 */
function collectEditorMatches(
  doc: ProseMirrorNode,
  query: string,
  caseSensitive: boolean
): EditorFindMatch[] {
  if (!query) return []
  const runs: EditorTextSegment[][] = []
  let run: EditorTextSegment[] | null = null
  let runParent: ProseMirrorNode | null = null
  doc.descendants((node, pos, parent) => {
    if (!parent) return
    if (!node.isText || !node.text) {
      if (node.isInline) run = null
      return
    }
    const last = run?.[run.length - 1]
    if (!run || runParent !== parent || !last || last.to !== pos) {
      run = []
      runs.push(run)
      runParent = parent
    }
    run.push({ from: pos, to: pos + node.nodeSize, text: node.text })
  })

  const matches: EditorFindMatch[] = []
  for (const textRun of runs) {
    const text = textRun.map((segment) => segment.text).join('')
    for (const range of findTextRanges(text, query, { caseSensitive })) {
      const from = editorPositionAt(textRun, range.start, false)
      const to = editorPositionAt(textRun, range.end - 1, true)
      if (from !== null && to !== null) matches.push({ from, to })
    }
  }
  return matches
}

const editorFindPlugin = new Plugin<EditorFindState>({
  key: editorFindKey,
  state: {
    init: () => EMPTY_EDITOR_FIND,
    apply(transaction, value) {
      const meta = transaction.getMeta(editorFindKey) as EditorFindState | undefined
      if (meta) return meta
      // Positions in the old decorations no longer refer to this document.
      return transaction.docChanged ? EMPTY_EDITOR_FIND : value
    }
  },
  props: {
    decorations(state) {
      const value = editorFindKey.getState(state)
      if (!value?.matches.length) return null
      const decorations = value.matches.map((match, index) =>
        Decoration.inline(match.from, match.to, {
          class: index === value.current ? 'notes-find-match is-current' : 'notes-find-match'
        })
      )
      return DecorationSet.create(state.doc, decorations)
    }
  }
})

const NotesFindExtension = Extension.create({
  name: 'notesFind',
  addProseMirrorPlugins() {
    return [editorFindPlugin]
  }
})

const editor = useEditor({
  content: initialEditorContent(props.modelValue),
  contentType: 'markdown',
  // The default block serializer adds a separator before every nested block,
  // turning a tight list into `A\n\n\n\nB`. `CompactClipboardText` replaces it.
  enableCoreExtensions: { clipboardTextSerializer: false },
  extensions: [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      codeBlock: false,
      link: false,
      // The generated reference list is the final block. Without this the
      // generic trailing-node plugin keeps inserting an empty paragraph after
      // it, while NotesReferenceSync moves the list back to the tail, looping
      // forever on every document update.
      trailingNode: { notAfter: ['referenceList'] }
    }),
    FilesLink.configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      markdownLinks: true,
      HTMLAttributes: { rel: 'noopener noreferrer nofollow' },
      isAllowedUri: (url, ctx) =>
        (/^https?:\/\//i.test(url) ||
          url.startsWith('files/ref/') ||
          isDittoLink(url)) &&
        (url.startsWith('files/ref/') || isDittoLink(url) || ctx.defaultValidate(url))
    }),
    NotesCodeBlock.configure({
      enableTabIndentation: true,
      tabSize: props.tabSize
    }),
    Markdown.configure({ indentation: { style: 'space', size: 2 } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    Placeholder.configure({ placeholder: 'Start writing…' }),
    EditableBlockMath.configure({
      katexOptions: { throwOnError: false, strict: 'ignore', trust: false }
    }),
    EditableInlineMath.configure({
      katexOptions: { throwOnError: false, strict: 'ignore', trust: false }
    }),
    FileImage,
    FileVideo,
    DittoCard,
    PdfExcerpt,
    NotesReference,
    NotesReferenceList,
    FilesLink,
    CompactClipboardText,
    NotesComments,
    NotesFindExtension,
    NotesReferenceSync
  ],
  editorProps: {
    attributes: {
      class: 'notes-prose',
      spellcheck: 'false'
    },
    handleDOMEvents: {
      mousedown: (view, event) => {
        const target = event.target as HTMLElement | null
        if (!target) return false
        if (target.closest('[data-media-viewer]')) {
          // Keep ProseMirror from moving the caret / starting a node drag when
          // the user presses the in-content expand button or the native
          // fullscreen hotspot.
          event.preventDefault()
          return true
        }
        if (event.detail >= 2 && target.closest('.notes-media')) {
          // The second press of a media double-click must not run ProseMirror's
          // leaf-selection path; the dblclick handler opens the viewer instead.
          event.preventDefault()
          return true
        }
        // Chromium/ProseMirror can leave a table cell click on the previously
        // focused cell. Resolve the click position ourselves, then let the
        // normal ProseMirror mouse flow continue.
        if (event.button === 0 && !event.shiftKey && target.closest('.notes-prose table td, .notes-prose table th')) {
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })
          if (pos) {
            const selection = TextSelection.near(view.state.doc.resolve(pos.pos))
            view.dispatch(view.state.tr.setSelection(selection).setMeta('pointer', true))
            view.focus()
          }
        }
        return false
      },
      copy: (view, event) => {
        const selection = view.state.selection
        if (!(selection instanceof NodeSelection)) return false
        const type = selection.node.type.name
        if (type !== 'fileImage' && type !== 'fileVideo') return false
        // The default serialization puts a `ditto-file://` URL on the clipboard,
        // which no external app can read. Write the real media instead.
        event.preventDefault()
        void copyNotesMedia(
          String(selection.node.attrs.src ?? ''),
          type === 'fileVideo' ? 'video' : 'image'
        )
        return true
      },
      dragover: (_view, event) => {
        if (!hasMediaTransfer(event.dataTransfer)) return false
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
        return true
      },
      drop: (view, event) => {
        if (!hasMediaTransfer(event.dataTransfer)) return false
        event.preventDefault()
        event.stopPropagation()
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos
        const instance = editor.value
        if (instance) void insertTransferredMedia(instance, event.dataTransfer, position)
        return true
      },
      paste: (_view, event) => {
        // A bare Ditto Link pastes as a titled link, not as raw text.
        const pastedLink = event.clipboardData?.getData('text/plain')?.trim() ?? ''
        if (isDittoLink(pastedLink)) {
          event.preventDefault()
          insertDittoLink(pastedLink)
          return true
        }
        if (hasClipboardImage(event.clipboardData)) {
          event.preventDefault()
          event.stopPropagation()
          const instance = editor.value
          if (instance) void insertClipboardImage(instance)
          return true
        }
        if (!hasMediaTransfer(event.clipboardData)) return false
        event.preventDefault()
        event.stopPropagation()
        const instance = editor.value
        if (instance) void insertTransferredMedia(instance, event.clipboardData)
        return true
      }
    },
    handleClick: (_view, _pos, event) => {
      const target = event.target as HTMLElement | null
      const anchor = target?.closest('a')
      if (!anchor) return false
      const href = anchor.getAttribute('href') ?? ''
      if (!href) return false
      event.preventDefault()
      const fileId = parseFilesRefPath(href)
      if (fileId) {
        const ext = filesExtension(href)
        if (mediaViewerKind(guessFilesMime(ext), ext)) {
          openMediaViewer({ fileId, ext })
        } else {
          void window.ditto?.files?.open(fileId)
        }
        return true
      }
      if (isDittoLink(href)) {
        void openDittoLinkEverywhere(href)
        return true
      }
      if (!/^https?:\/\//i.test(href)) return false
      void window.ditto?.shell.openExternal(href)
      return true
    },
    handleKeyDown: (view, event) => {
      if (applyInlineShortcut(view, event)) {
        event.preventDefault()
        return true
      }
      if (props.slashMenu && slash.open && !event.isComposing) {
        if (event.key === 'Escape') {
          event.preventDefault()
          // Keep the typed `/query` as normal text; Esc only closes the menu.
          closeSlash(false)
          return true
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const delta = event.key === 'ArrowDown' ? 1 : -1
          slash.active = moveNotesSlashSelection(slash.active, delta, slashItems.value.length)
          positionSlashMenu()
          return true
        }
        if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
          const item = slashItems.value[slash.active]
          if (!item) {
            // Nothing matched: keep the typed `/query` as ordinary text, close
            // the menu and swallow this Enter so the cursor stays put.
            event.preventDefault()
            closeSlash(false)
            return true
          }
          event.preventDefault()
          applySlashItem(item)
          return true
        }
      }

      const slashSelection = view.state.selection
      const allSelected = slashSelection instanceof AllSelection
      const topLevelNodeSelected =
        slashSelection instanceof NodeSelection &&
        slashSelection.$from.parent.type.name === 'doc'
      if (
        event.key === '/' &&
        props.slashMenu &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.isComposing &&
        (slashSelection.empty || allSelected || topLevelNodeSelected) &&
        slashSelection.$from.parent.type.name !== 'codeBlock'
      ) {
        event.preventDefault()
        // Select-all + Backspace can leave an AllSelection or a top-level node
        // selection; typing `/` replaces it with a fresh paragraph that starts
        // the menu instead of silently typing a literal slash.
        if (allSelected || topLevelNodeSelected) {
          const paragraph = view.state.schema.nodes.paragraph
          if (!paragraph) return false
          const tr = view.state.tr
          tr.replaceSelectionWith(paragraph.create(null, view.state.schema.text('/')))
          const from = slashSelection.from + 1
          tr.setSelection(TextSelection.create(tr.doc, from + 1))
          view.dispatch(tr.scrollIntoView())
          openSlash(from)
          return true
        }
        const from = view.state.selection.from
        view.dispatch(view.state.tr.insertText('/').scrollIntoView())
        openSlash(from)
        return true
      }

      const selectedBlock = view.state.selection
      if (
        event.key === 'Enter' &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.isComposing &&
        selectedBlock instanceof NodeSelection &&
        (selectedBlock.node.type.name === 'fileImage' ||
          selectedBlock.node.type.name === 'fileVideo' ||
          selectedBlock.node.type.name === 'blockMath')
      ) {
        // A selected block-level atom must always grow downward. ProseMirror's
        // default Enter can insert the paragraph before the atom depending on
        // the surrounding document, which puts the caret above the block.
        const selection = selectedBlock
        const paragraph = view.state.schema.nodes.paragraph
        if (!paragraph) return false
        event.preventDefault()
        const nodeAfter = view.state.doc.nodeAt(selection.to)
        const tr = view.state.tr
        if (nodeAfter?.type.name === 'paragraph' && nodeAfter.content.size === 0) {
          tr.setSelection(TextSelection.create(tr.doc, selection.to + 1))
        } else {
          tr.insert(selection.to, paragraph.create())
          tr.setSelection(TextSelection.create(tr.doc, selection.to + 1))
        }
        view.dispatch(tr.scrollIntoView())
        return true
      }

      return handleCodeBlockKeyDown(view, event, props.tabSize)
    }
  },
  onCreate: ({ editor: instance }) => {
    const cleaned = stripEmptyVideoBlocks(props.modelValue)
    if (cleaned !== props.modelValue) emit('update:modelValue', cleaned)
    if (props.autofocus) instance.commands.focus('end')
    syncCommentDecorations(instance)
    refreshCommentRanges(instance)
    refreshCommentSelection(instance)
  },
  onUpdate: ({ editor: instance }) => {
    const markdown = instance.getMarkdown()
    lastEmitted.value = markdown
    emit('update:modelValue', markdown)
    refreshSlash(instance)
    refreshCommentRanges(instance)
    refreshCommentSelection(instance)
  },
  onSelectionUpdate: ({ editor: instance }) => {
    refreshCommentSelection()
    if (!slash.open) return
    const { selection } = instance.state
    if (!selection.empty || selection.from < slash.from) closeSlash(true)
  }
})

const commentRailItems = computed<NotesCommentRailItem[]>(() => {
  const byId = new Map(commentRanges.value.map((entry) => [entry.comment.id, entry]))
  return props.comments
    .map((comment) => {
      const resolved = byId.get(comment.id)
      return {
        comment,
        range: resolved ? { from: resolved.from, to: resolved.to } : null
      }
    })
    .sort((a, b) => {
      const aFrom = a.range?.from ?? Number.MAX_SAFE_INTEGER
      const bFrom = b.range?.from ?? Number.MAX_SAFE_INTEGER
      if (aFrom !== bFrom) return aFrom - bFrom
      return a.comment.createdAt - b.comment.createdAt
    })
})

function refreshCommentRanges(target?: Editor | null): void {
  const instance = target ?? editor.value
  commentRanges.value = instance
    ? resolveNotesCommentRanges(instance.state.doc, props.comments)
    : []
}

function syncCommentDecorations(target?: Editor | null): void {
  const instance = target ?? editor.value
  if (!instance) return
  const visibleComments =
    props.commentsEnabled && props.commentsVisible ? props.comments : []
  instance.view.dispatch(instance.state.tr.setMeta(commentPluginKey, visibleComments))
  refreshCommentRanges()
}

function refreshCommentSelection(target?: Editor | null): void {
  const instance = target ?? editor.value
  if (!instance) {
    commentSelectionReady.value = false
    commentAction.value = null
    return
  }
  const { selection, doc } = instance.state
  commentSelectionReady.value =
    !selection.empty &&
    doc.textBetween(selection.from, selection.to, '\n').trim().length > 0
  refreshCommentAction(instance)
}

function refreshCommentAction(target?: Editor | null): void {
  const instance = target ?? editor.value
  const root = editorRoot.value
  if (
    !instance ||
    !root ||
    !props.commentsEnabled ||
    !commentSelectionReady.value ||
    commentDraft.value
  ) {
    commentAction.value = null
    return
  }
  const { selection } = instance.state
  const start = instance.view.coordsAtPos(selection.from)
  const end = instance.view.coordsAtPos(selection.to, -1)
  const rootRect = root.getBoundingClientRect()
  const right = Math.max(start.right, end.right)
  const top = Math.min(start.top, end.top)
  const bottom = Math.max(start.bottom, end.bottom)
  const above = top - 10 - rootRect.top
  const below = above < 8
  const left = Math.min(Math.max(right, rootRect.left + 112), rootRect.right - 8)
  commentAction.value = {
    left: left - rootRect.left,
    top: (below ? bottom + 10 : top - 10) - rootRect.top,
    below
  }
}

function onCommentViewportChange(): void {
  refreshCommentAction()
}

function startCommentDraft(): void {
  const instance = editor.value
  if (!instance || !commentSelectionReady.value) return
  const { selection, doc } = instance.state
  const quote = doc.textBetween(selection.from, selection.to, '\n')
  if (!quote.trim()) return
  commentDraft.value = {
    quote,
    prefix: doc.textBetween(0, selection.from, '\n').slice(-NOTES_COMMENT_CONTEXT_CHARS),
    suffix: doc.textBetween(selection.to, doc.content.size, '\n').slice(0, NOTES_COMMENT_CONTEXT_CHARS)
  }
  activeCommentId.value = null
  commentAction.value = null
  emit('comments-visibility', true)
}

function cancelCommentDraft(): void {
  commentDraft.value = null
  void nextTick(() => refreshCommentAction())
}

function submitCommentDraft(body: string): void {
  const draft = commentDraft.value
  const text = body.trim()
  if (!draft || !text) return
  emit('add-comment', {
    quote: draft.quote,
    prefix: draft.prefix,
    suffix: draft.suffix,
    body: text
  })
  commentDraft.value = null
  void nextTick(() => refreshCommentAction())
}

function updateComment(id: string, patch: NotesCommentPatch): void {
  emit('update-comment', id, patch)
}

function removeComment(id: string): void {
  emit('remove-comment', id)
  if (activeCommentId.value === id) activeCommentId.value = null
}

function locateComment(id: string): void {
  const instance = editor.value
  const entry = commentRanges.value.find((item) => item.comment.id === id)
  activeCommentId.value = id
  if (!instance || !entry) return
  instance
    .chain()
    .focus()
    .setTextSelection({ from: entry.from, to: entry.to })
    .scrollIntoView()
    .run()
}

watch(
  () => props.comments,
  () => {
    syncCommentDecorations()
  },
  { deep: true }
)

watch(
  () => props.commentsVisible,
  () => {
    syncCommentDecorations()
  }
)

watch(
  () => props.commentsEnabled,
  () => {
    refreshCommentAction()
  }
)

/**
 * Display text for a Ditto Link: the live title of the target, falling back to
 * the id so a stale link still pastes as something readable.
 */
function dittoLinkLabel(href: string): string {
  const target = parseDittoLink(href)
  if (!target) return href
  const resolved = resolveDittoLink(href)
  if (resolved) {
    try {
      const title = resolved.provider.title(resolved.target)
      if (title) return title
    } catch {
      // Fall back to the id below.
    }
  }
  // A panel window (draft) has no providers registered; its label still has to
  // read better than a full address.
  const segments = target.id.split('/')
  return segments[segments.length - 1] || target.id
}

/** Inserts the link at the caret as a normal Markdown link with the live title. */
function insertDittoLink(href: string): void {
  const instance = editor.value
  if (!instance) return
  instance
    .chain()
    .focus()
    .insertContent({
      type: 'text',
      text: dittoLinkLabel(href),
      marks: [{ type: 'link', attrs: { href } }]
    })
    .run()
}

/** Picker result: a block card or an inline link at the caret. */
function insertDittoEntry(payload: { href: string; asCard: boolean }): void {
  dittoPickerOpen.value = false
  const instance = editor.value
  if (!instance) return
  if (payload.asCard) {
    instance
      .chain()
      .focus()
      .insertContent({ type: 'dittoCard', attrs: { href: payload.href } })
      .run()
    return
  }
  insertDittoLink(payload.href)
}

watch(
  () => props.tabSize,
  (size) => {
    const extension = editor.value?.extensionManager.extensions.find(
      (item) => item.name === 'codeBlock'
    )
    if (extension) extension.options.tabSize = size
  }
)

const headingValue = computed(() => {  const instance = editor.value
  if (!instance) return '0'
  if (instance.isActive('heading', { level: 1 })) return '1'
  if (instance.isActive('heading', { level: 2 })) return '2'
  if (instance.isActive('heading', { level: 3 })) return '3'
  return '0'
})

const inTable = computed(() => Boolean(editor.value?.isActive('table')))

function run(command: (chain: ReturnType<NonNullable<typeof editor.value>['chain']>) => unknown): void {
  const instance = editor.value
  if (!instance) return
  command(instance.chain().focus())
}

function setBlock(value: string): void {
  const instance = editor.value
  if (!instance) return
  if (value === '0') {
    instance.chain().focus().setParagraph().run()
    return
  }
  const level = Number(value) as 1 | 2 | 3
  instance.chain().focus().setHeading({ level }).run()
}

function onReferenceEvent(event: Event): void {
  const detail = (event as CustomEvent<{ id?: unknown }>).detail
  const id = Number(detail?.id)
  if (!Number.isFinite(id) || id < 1) return
  openReferenceDialog(Math.trunc(id))
}

function closeReference(): void {
  referenceOpen.value = false
  referenceEditingId.value = null
  referenceError.value = null
}

function openReferenceDialog(id?: number): void {
  const instance = editor.value
  if (!instance) return
  closeLink()
  referenceError.value = null
  if (typeof id === 'number') {
    const entry = getReferenceEntry(instance, id)
    if (!entry) return
    referenceEditingId.value = id
    referenceTitle.value = entry.title
    referenceUrl.value = entry.url
  } else {
    referenceEditingId.value = null
    referenceTitle.value = ''
    referenceUrl.value = ''
  }
  referenceOpen.value = true
  void nextTick(() => {
    referenceTitleInput.value?.focus()
    referenceTitleInput.value?.select()
  })
}

function applyReference(): void {
  const instance = editor.value
  if (!instance) return
  const title = referenceTitle.value.replace(/\s+/g, ' ').trim()
  const url = sanitizeExternalUrl(referenceUrl.value)
  if (!title) {
    referenceError.value = 'Reference title is required.'
    return
  }
  if (!url) {
    referenceError.value = 'Only absolute http(s) links are supported.'
    return
  }
  const editingId = referenceEditingId.value
  const saved =
    editingId === null
      ? addNoteReference(instance, title, url)
      : updateNoteReference(instance, editingId, title, url)
  if (!saved) {
    referenceError.value =
      editingId === null
        ? 'Place the cursor in a paragraph to insert a reference.'
        : 'The reference has already been removed.'
    return
  }
  closeReference()
  void nextTick(() => instance.commands.focus())
}

function deleteReference(): void {
  const instance = editor.value
  const id = referenceEditingId.value
  if (!instance || id === null) return
  if (!removeNoteReference(instance, id)) {
    referenceError.value = 'The reference has already been removed.'
    return
  }
  closeReference()
  void nextTick(() => instance.commands.focus())
}

function openLink(): void {
  const instance = editor.value
  if (!instance) return
  closeReference()
  linkOpen.value = true
  linkError.value = null
  linkValue.value = (instance.getAttributes('link').href as string | undefined) ?? ''
  requestAnimationFrame(() => {
    linkInput.value?.focus()
    linkInput.value?.select()
  })
}

function closeLink(): void {
  linkOpen.value = false
  linkError.value = null
}

function applyLink(): void {
  const instance = editor.value
  if (!instance) return
  const url = sanitizeExternalUrl(linkValue.value)
  if (!url) {
    linkError.value = 'Only absolute http(s) URLs are supported.'
    return
  }
  const { from, to } = instance.state.selection
  if (from === to) {
    instance
      .chain()
      .focus()
      .insertContent({
        type: 'text',
        text: url,
        marks: [{ type: 'link', attrs: { href: url } }]
      })
      .run()
  } else {
    instance.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  }
  closeLink()
}

function removeLink(): void {
  const instance = editor.value
  if (!instance) return
  instance.chain().focus().extendMarkRange('link').unsetLink().run()
  closeLink()
}

/**
 * Turns the link under the popover into a block card. The link text is removed
 * and the card is inserted at its place.
 */
function linkToCard(): void {
  const instance = editor.value
  if (!instance) return
  const href = linkValue.value.trim()
  if (!isDittoLink(href)) return
  instance
    .chain()
    .focus()
    .extendMarkRange('link')
    .deleteSelection()
    .insertContent({ type: 'dittoCard', attrs: { href } })
    .run()
  closeLink()
}

function openPicker(purpose: PickerPurpose): void {
  picker.open = true
  picker.purpose = purpose
  picker.mode = purpose === 'image' ? 'image' : 'file'
  picker.type = purpose === 'video' ? 'video' : 'all'
}

function insertPicked(entry: FilesEntry): void {
  const instance = editor.value
  if (!instance) return
  const src = filesRefPath(entry)
  if (picker.purpose === 'image') {
    instance
      .chain()
      .focus()
      .insertContent({
        type: 'fileImage',
        attrs: { src, alt: entry.name, title: null }
      })
      .run()
  } else if (picker.purpose === 'video') {
    instance
      .chain()
      .focus()
      .insertContent({ type: 'fileVideo', attrs: { src, title: null } })
      .run()
  } else {
    instance
      .chain()
      .focus()
      .insertContent({
        type: 'text',
        text: entry.name,
        marks: [{ type: 'link', attrs: { href: src } }]
      })
      .run()
  }
  picker.open = false
}

function insertEmptyMath(mode: MathMode): void {
  const instance = editor.value
  if (!instance) return
  instance
    .chain()
    .focus()
    .insertContent({
      type: mode === 'inline' ? 'inlineMath' : 'blockMath',
      attrs: { latex: '\\text{}' }
    })
    .run()
}

function positionSlashMenu(): void {
  const instance = editor.value
  if (!instance || !slash.open) return
  const position = Math.min(slash.from + 1, instance.state.doc.content.size)
  const coords = instance.view.coordsAtPos(position)
  const width = 300
  const estimatedHeight = 360
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, coords.left - 4))
  let top = coords.bottom + 8
  if (top + estimatedHeight > window.innerHeight - 12) {
    top = Math.max(12, coords.top - estimatedHeight - 8)
  }
  slash.left = left
  slash.top = top
}

function openSlash(from: number): void {
  slash.open = true
  slash.from = from
  slash.to = from + 1
  slash.query = ''
  slash.active = 0
  void nextTick(positionSlashMenu)
}

function closeSlash(removeTrigger: boolean): void {
  if (!slash.open) return
  const instance = editor.value
  const from = slash.from
  const to = slash.to
  slash.open = false
  slash.query = ''
  slash.active = 0
  if (!removeTrigger || !instance) return
  const doc = instance.state.doc
  const safeFrom = Math.max(0, Math.min(from, doc.content.size))
  const safeTo = Math.max(safeFrom, Math.min(to, doc.content.size))
  if (safeTo <= safeFrom) return
  const trigger = doc.textBetween(safeFrom, safeTo, '\n', '\n')
  if (!trigger.startsWith('/')) return
  instance.chain().focus().deleteRange({ from: safeFrom, to: safeTo }).run()
}

function refreshSlash(instance: Editor): void {
  if (!slash.open) return
  const { selection, doc } = instance.state
  if (!selection.empty) {
    closeSlash(true)
    return
  }
  const cursor = selection.from
  if (cursor <= slash.from || cursor > doc.content.size) {
    closeSlash(true)
    return
  }
  const raw = doc.textBetween(slash.from, cursor, '\n', '\n')
  if (!raw.startsWith('/') || raw.includes('\n') || raw.length > 60) {
    closeSlash(raw.startsWith('/'))
    return
  }
  const query = raw.slice(1)
  if (query !== slash.query) slash.active = 0
  slash.query = query
  slash.to = cursor
  positionSlashMenu()
}

function applySlashItem(item: NotesSlashItem): void {
  const instance = editor.value
  if (!instance) return
  const doc = instance.state.doc
  const from = Math.max(0, Math.min(slash.from, doc.content.size))
  const to = Math.max(from, Math.min(slash.to, doc.content.size))
  slash.open = false
  slash.query = ''
  slash.active = 0

  instance.chain().focus().deleteRange({ from, to }).run()

  if (item.id === 'text') {
    instance.chain().focus().setParagraph().run()
  } else if (item.id.startsWith('header')) {
    const level = Number(item.id.slice('header'.length)) as 1 | 2 | 3 | 4
    instance.chain().focus().setHeading({ level }).run()
  } else if (item.id === 'bullet') {
    instance.chain().focus().toggleBulletList().run()
  } else if (item.id === 'ordered') {
    instance.chain().focus().toggleOrderedList().run()
  } else if (item.id === 'task') {
    instance.chain().focus().toggleTaskList().run()
  } else if (item.id === 'quote') {
    instance.chain().focus().toggleBlockquote().run()
  } else if (item.id === 'code') {
    instance.chain().focus().toggleCodeBlock().run()
  } else if (item.id === 'reference') {
    openReferenceDialog()
  } else if (item.id === 'table') {
    instance.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
  } else if (item.id === 'divider') {
    instance.chain().focus().setHorizontalRule().run()
  } else if (item.id === 'image') {
    openPicker('image')
  } else if (item.id === 'video') {
    openPicker('video')
  } else if (item.id === 'file') {
    openPicker('file')
  } else if (item.id === 'math-inline') {
    insertEmptyMath('inline')
  } else if (item.id === 'math-block') {
    insertEmptyMath('block')
  } else if (item.id === 'ditto') {
    dittoPickerOpen.value = true
  }
}

function onDocumentMousedown(event: MouseEvent): void {
  if (!slash.open) return
  const target = event.target as HTMLElement | null
  if (target?.closest('.notes-slash')) return
  closeSlash(true)
}

const scrollEl = ref<HTMLElement | null>(null)
let scrollSaveTimer: ReturnType<typeof setTimeout> | null = null
let scrollRestoreFrame = 0

function saveScrollPosition(): void {
  if (!props.scrollKey) return
  const ratio = notesScrollRatio(scrollEl.value)
  if (ratio !== null) writeNotesScroll(props.scrollKey, ratio)
}

function scheduleScrollSave(): void {
  if (scrollSaveTimer) clearTimeout(scrollSaveTimer)
  scrollSaveTimer = setTimeout(saveScrollPosition, 120)
}

function restoreScrollPosition(): void {
  if (!props.scrollKey) return
  const ratio = readNotesScroll(props.scrollKey)
  if (ratio === null) return
  cancelAnimationFrame(scrollRestoreFrame)
  scrollRestoreFrame = requestAnimationFrame(() => {
    scrollRestoreFrame = requestAnimationFrame(() => {
      applyNotesScroll(scrollEl.value, ratio)
    })
  })
}

function onWindowScroll(): void {
  if (slash.open) positionSlashMenu()
}

watch(
  () => props.slashMenu,
  (enabled) => {
    if (!enabled) closeSlash(true)
  }
)

onMounted(() => {
  document.addEventListener('mousedown', onDocumentMousedown)
  editorRoot.value?.addEventListener('ditto-reference', onReferenceEvent)
  window.addEventListener('resize', positionSlashMenu)
  window.addEventListener('scroll', onWindowScroll, true)
  window.addEventListener('resize', onCommentViewportChange)
  scrollEl.value?.addEventListener('scroll', scheduleScrollSave, { passive: true })
  scrollEl.value?.addEventListener('scroll', onCommentViewportChange, { passive: true })
  void nextTick(() => restoreScrollPosition())
})

onBeforeUnmount(() => {
  saveScrollPosition()
  if (scrollSaveTimer) clearTimeout(scrollSaveTimer)
  scrollSaveTimer = null
  cancelAnimationFrame(scrollRestoreFrame)
  scrollEl.value?.removeEventListener('scroll', scheduleScrollSave)
  scrollEl.value?.removeEventListener('scroll', onCommentViewportChange)
  document.removeEventListener('mousedown', onDocumentMousedown)
  editorRoot.value?.removeEventListener('ditto-reference', onReferenceEvent)
  window.removeEventListener('resize', positionSlashMenu)
  window.removeEventListener('resize', onCommentViewportChange)
  window.removeEventListener('scroll', onWindowScroll, true)
})

function onEditorClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const commentAnchor = target?.closest<HTMLElement>('[data-comment-id]')
  if (commentAnchor) {
    activeCommentId.value = commentAnchor.getAttribute('data-comment-id')
    return
  }
  const button = target?.closest<HTMLElement>(
    '.notes-media__expand, .notes-media__fullscreen-hotspot'
  )
  if (!button) return
  event.preventDefault()
  const host = button.closest<HTMLElement>('[data-file-ref]')
  const ref = host?.getAttribute('data-file-ref') ?? ''
  const fileId = parseFilesRefPath(ref)
  if (!fileId) return
  pauseInlineVideos(host)
  openMediaViewer({ fileId, ext: filesExtension(ref) })
}

function onEditorDoubleClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (!target || target.closest('[data-media-viewer]')) return
  const host = target.closest<HTMLElement>('.notes-media[data-file-ref]')
  if (!host) return
  const ref = host.getAttribute('data-file-ref') ?? ''
  const fileId = parseFilesRefPath(ref)
  if (!fileId) return
  event.preventDefault()
  pauseInlineVideos(host)
  openMediaViewer({ fileId, ext: filesExtension(ref) })
}

function onEditorContextMenu(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (!target) return
  if (target.closest('[data-media-viewer]')) return
  const media = target.closest<HTMLElement>(
    '.notes-media, video.notes-file-video, img.notes-file-image, a.notes-file-link'
  )
  if (!media) return
  const instance = editor.value
  if (!instance) return
  const view = instance.view
  event.preventDefault()
  if (media.matches('a.notes-file-link')) {
    const from = view.posAtDOM(media, 0)
    let to = view.posAtDOM(media, media.childNodes.length)
    if (to <= from) to = from + (media.textContent?.length ?? 0)
    if (to <= from) return
    mediaMenu.kind = 'file'
    mediaMenu.from = from
    mediaMenu.to = to
    mediaMenu.label = media.textContent?.trim() || 'FILE'
  } else {
    const host = media.closest<HTMLElement>('.notes-media') ?? media
    let pos = view.posAtDOM(host, 0)
    let node = view.state.doc.nodeAt(pos)
    if (!node || (node.type.name !== 'fileImage' && node.type.name !== 'fileVideo')) {
      pos = Math.max(0, pos - 1)
      node = view.state.doc.nodeAt(pos)
    }
    if (!node || (node.type.name !== 'fileImage' && node.type.name !== 'fileVideo')) return
    mediaMenu.kind = node.type.name === 'fileVideo' ? 'video' : 'image'
    mediaMenu.src = String(node.attrs.src ?? '')
    mediaMenu.pos = pos
    mediaMenu.size = node.nodeSize
    mediaMenu.label =
      node.type.name === 'fileVideo'
        ? 'VIDEO'
        : String(node.attrs.alt || 'IMAGE')
  }
  mediaMenu.x = Math.min(event.clientX, Math.max(8, window.innerWidth - 240))
  mediaMenu.y = Math.min(event.clientY, Math.max(8, window.innerHeight - 120))
  mediaMenu.open = true
}

function copyMenuMedia(): void {
  if (mediaMenu.kind === 'file') return
  const kind = mediaMenu.kind === 'video' ? 'video' : 'image'
  mediaMenu.open = false
  void copyNotesMedia(mediaMenu.src, kind)
}

function deleteMedia(): void {
  const instance = editor.value
  if (!instance) return
  if (mediaMenu.kind === 'file') {
    if (mediaMenu.to > mediaMenu.from) {
      instance.view.dispatch(instance.state.tr.delete(mediaMenu.from, mediaMenu.to))
    }
  } else {
    const node = instance.state.doc.nodeAt(mediaMenu.pos)
    if (node && (node.type.name === 'fileImage' || node.type.name === 'fileVideo')) {
      instance.view.dispatch(
        instance.state.tr.delete(mediaMenu.pos, mediaMenu.pos + node.nodeSize)
      )
    }
  }
  instance.view.focus()
  mediaMenu.open = false
}

function insertTable(): void {
  const instance = editor.value
  if (!instance) return
  instance.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
}

watch(
  () => props.modelValue,
  (value) => {
    const instance = editor.value
    if (!instance) return
    // The parent echoes every emitted draft back as a prop. Compare the raw
    // value first: running the empty-video cleanup / newline collapse here
    // would mutate legitimate table markdown and force a setContent on every
    // keystroke, moving the caret to the end of the document.
    if (value === lastEmitted.value) return
    const cleaned = stripEmptyVideoBlocks(value)
    if (cleaned === lastEmitted.value) return
    if (referenceOpen.value) closeReference()
    // A remote draft (the other pane on the same document, or a disk reload)
    // replaces the whole document; keep this view's own scroll position.
    const scroller = instance.view.dom.closest<HTMLElement>('.notes-editor__scroll')
    const previousScroll = scroller?.scrollTop ?? 0
    if (cleaned.trim()) {
      instance.commands.setContent(cleaned, { contentType: 'markdown', emitUpdate: false })
    } else {
      instance.commands.setContent(EMPTY_EDITOR_DOC, { emitUpdate: false })
    }
    if (scroller) {
      void nextTick(() => {
        scroller.scrollTop = previousScroll
      })
    }
    lastEmitted.value = cleaned
    if (cleaned !== value) emit('update:modelValue', cleaned)
    if (props.autofocus) void nextTick(() => instance.commands.focus('end'))
  }
)

function focusEditor(position: 'end' | 'keep' = 'end'): void {
  if (!editor.value) return
  if (position === 'end') {
    editor.value.commands.focus('end')
    return
  }
  editor.value.commands.focus()
  // The find bar can focus the editor after moving its internal selection
  // while the editor did not own the DOM selection; reveal that selection now.
  editor.value.view.dispatch(editor.value.state.tr.scrollIntoView())
}

/**
 * Applies one exact Markdown replacement through the editor's own transaction,
 * so the change is part of the Tiptap undo stack (Ctrl/Cmd+Z restores it).
 */
function applyMarkdownReplacement(
  oldText: string,
  newText: string
): { ok: boolean; content?: string; error?: string } {
  const instance = editor.value
  if (!instance) return { ok: false, error: 'The editor is not ready.' }
  if (!oldText) return { ok: false, error: 'The old text is empty.' }

  const current = instance.getMarkdown()
  const index = current.indexOf(oldText)
  if (index < 0) return { ok: false, error: 'The old text is no longer in the note.' }

  const updated = current.slice(0, index) + newText + current.slice(index + oldText.length)
  lastEmitted.value = updated
  if (updated.trim()) {
    instance.commands.setContent(updated, { contentType: 'markdown', emitUpdate: false })
  } else {
    instance.commands.setContent(EMPTY_EDITOR_DOC, { emitUpdate: false })
  }
  const normalized = instance.getMarkdown()
  lastEmitted.value = normalized
  emit('update:modelValue', normalized)
  return { ok: true, content: normalized }
}

/** Insert Markdown at the current selection; the transaction stays undoable. */
function applyMarkdownInsert(text: string): { ok: boolean; content?: string; error?: string } {
  const instance = editor.value
  if (!instance) return { ok: false, error: 'The editor is not ready.' }
  if (!text) return { ok: false, error: 'The inserted text is empty.' }
  instance.commands.insertContentAt(instance.state.selection.from, text, {
    contentType: 'markdown'
  })
  const normalized = instance.getMarkdown()
  lastEmitted.value = normalized
  emit('update:modelValue', normalized)
  return { ok: true, content: normalized }
}

/** Replaces the whole Markdown document after checking the expected content. */
function applyMarkdownContent(
  expected: string,
  text: string
): { ok: boolean; content?: string; error?: string } {
  const instance = editor.value
  if (!instance) return { ok: false, error: 'The editor is not ready.' }
  const current = instance.getMarkdown()
  if (current !== expected) {
    return { ok: false, error: 'The note changed since it was read; read it again before editing.' }
  }
  if (text.trim()) {
    instance.commands.setContent(text, { contentType: 'markdown', emitUpdate: false })
  } else {
    instance.commands.setContent(EMPTY_EDITOR_DOC, { emitUpdate: false })
  }
  const normalized = instance.getMarkdown()
  lastEmitted.value = normalized
  emit('update:modelValue', normalized)
  return { ok: true, content: normalized }
}

/* ----- find / replace ---------------------------------------------------- */

let findState: EditorFindState = EMPTY_EDITOR_FIND

function applyEditorFind(next: EditorFindState, scrollTo?: EditorFindMatch): NotesFindResult {
  const instance = editor.value
  findState = next
  if (!instance) return { total: next.matches.length, index: next.current }
  const transaction = instance.state.tr.setMeta(editorFindKey, next)
  if (scrollTo) {
    transaction.setSelection(TextSelection.create(transaction.doc, scrollTo.from, scrollTo.to))
    transaction.scrollIntoView()
  }
  instance.view.dispatch(transaction)
  return { total: next.matches.length, index: next.current }
}

function find(
  query: string,
  options: NotesFindOptions,
  direction: NotesFindDirection
): NotesFindResult {
  const instance = editor.value
  if (!instance) return { total: 0, index: -1 }
  if (!query) {
    clearFind()
    return { total: 0, index: -1 }
  }
  const matches = collectEditorMatches(instance.state.doc, query, options.caseSensitive)
  const sameQuery =
    findState.query === query && findState.caseSensitive === options.caseSensitive
  const index = stepFindIndex(findState.current, matches.length, sameQuery ? direction : 'first')
  if (index < 0) {
    clearFind()
    return { total: 0, index: -1 }
  }
  return applyEditorFind(
    { query, caseSensitive: options.caseSensitive, matches, current: index },
    matches[index]
  )
}

function replace(
  query: string,
  replacement: string,
  options: NotesFindOptions
): NotesFindResult & { replaced: boolean } {
  const instance = editor.value
  if (!instance || !query) return { total: 0, index: -1, replaced: false }
  let matches = collectEditorMatches(instance.state.doc, query, options.caseSensitive)
  if (!matches.length) {
    clearFind()
    return { total: 0, index: -1, replaced: false }
  }
  const sameQuery =
    findState.query === query && findState.caseSensitive === options.caseSensitive
  const index = sameQuery ? Math.min(Math.max(findState.current, 0), matches.length - 1) : 0
  const target = matches[index]
  instance.view.dispatch(
    instance.state.tr.insertText(replacement, target.from, target.to).scrollIntoView()
  )
  matches = collectEditorMatches(instance.state.doc, query, options.caseSensitive)
  const nextIndex = matches.length ? Math.min(index, matches.length - 1) : -1
  const result = applyEditorFind(
    {
      query,
      caseSensitive: options.caseSensitive,
      matches,
      current: nextIndex
    },
    nextIndex >= 0 ? matches[nextIndex] : undefined
  )
  return { ...result, replaced: true }
}

function replaceAll(
  query: string,
  replacement: string,
  options: NotesFindOptions
): { replaced: number } {
  const instance = editor.value
  if (!instance || !query) return { replaced: 0 }
  const matches = collectEditorMatches(instance.state.doc, query, options.caseSensitive)
  if (!matches.length) return { replaced: 0 }
  let transaction = instance.state.tr
  // Replace from the end so earlier positions stay valid.
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index]
    transaction = transaction.insertText(replacement, match.from, match.to)
  }
  instance.view.dispatch(transaction.scrollIntoView())
  clearFind()
  return { replaced: matches.length }
}

function clearFind(): void {
  applyEditorFind(EMPTY_EDITOR_FIND)
}

defineExpose({
  focusEditor,
  applyMarkdownReplacement,
  applyMarkdownInsert,
  applyMarkdownContent,
  find,
  replace,
  replaceAll,
  clearFind
})
</script>

<template>
  <div
    ref="editorRoot"
    class="notes-editor"
    :class="{ 'has-comments': commentsEnabled && commentsVisible }"
    @click="onEditorClick"
    @dblclick="onEditorDoubleClick"
    @contextmenu="onEditorContextMenu"
  >
    <div v-if="showToolbar" class="notes-toolbar" role="toolbar" aria-label="Markdown formatting">
      <div class="notes-toolbar__group">
        <UiSelect
          class="notes-toolbar__select"
          size="sm"
          tone="sunken"
          :value="headingValue"
          aria-label="Block style"
          @change="setBlock(($event.target as HTMLSelectElement).value)"
        >
          <option value="0">Paragraph</option>
          <option value="1">Heading 1</option>
          <option value="2">Heading 2</option>
          <option value="3">Heading 3</option>
        </UiSelect>
      </div>

      <div class="notes-toolbar__group">
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('bold') }"
          title="Bold (Ctrl+B)"
          @click="run((chain) => chain.toggleBold().run())"
        >
          <Bold :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('italic') }"
          title="Italic (Ctrl+I)"
          @click="run((chain) => chain.toggleItalic().run())"
        >
          <Italic :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('strike') }"
          title="Strikethrough"
          @click="run((chain) => chain.toggleStrike().run())"
        >
          <Strikethrough :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('code') }"
          title="Inline code"
          @click="run((chain) => chain.toggleCode().run())"
        >
          <Code :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('link') }"
          title="Link"
          @click="openLink"
        >
          <Link2 :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          title="Insert image from Files"
          @click="openPicker('image')"
        >
          <ImageIcon :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          title="Insert video from Files"
          @click="openPicker('video')"
        >
          <Video :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          title="Insert file from Files"
          @click="openPicker('file')"
        >
          <Paperclip :size="16" :stroke-width="1.8" />
        </button>
      </div>

      <div class="notes-toolbar__group">
        <button type="button" class="notes-tool" title="Heading 1" @click="setBlock('1')">
          <Heading1 :size="16" :stroke-width="1.8" />
        </button>
        <button type="button" class="notes-tool" title="Heading 2" @click="setBlock('2')">
          <Heading2 :size="16" :stroke-width="1.8" />
        </button>
        <button type="button" class="notes-tool" title="Heading 3" @click="setBlock('3')">
          <Heading3 :size="16" :stroke-width="1.8" />
        </button>
      </div>

      <div class="notes-toolbar__group">
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('bulletList') }"
          title="Bullet list"
          @click="run((chain) => chain.toggleBulletList().run())"
        >
          <List :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('orderedList') }"
          title="Numbered list"
          @click="run((chain) => chain.toggleOrderedList().run())"
        >
          <ListOrdered :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('taskList') }"
          title="Task list"
          @click="run((chain) => chain.toggleTaskList().run())"
        >
          <ListChecks :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('blockquote') }"
          title="Quote"
          @click="run((chain) => chain.toggleBlockquote().run())"
        >
          <Quote :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': editor?.isActive('codeBlock') }"
          title="Code block"
          @click="run((chain) => chain.toggleCodeBlock().run())"
        >
          <Braces :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          title="Insert reference"
          aria-label="Insert reference"
          @click="openReferenceDialog()"
        >
          <BookOpenText :size="16" :stroke-width="1.8" />
        </button>
      </div>

      <div v-if="commentsEnabled" class="notes-toolbar__group">
        <button
          type="button"
          class="notes-tool"
          :class="{ 'is-active': commentsVisible }"
          :disabled="!commentSelectionReady"
          title="Add a comment to the selected text"
          aria-label="Add comment"
          @click="startCommentDraft"
        >
          <MessageSquarePlus :size="16" :stroke-width="1.8" />
        </button>
      </div>

      <div class="notes-toolbar__group">
        <button type="button" class="notes-tool" title="Insert table" @click="insertTable">
          <Table2 :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          title="Divider"
          @click="run((chain) => chain.setHorizontalRule().run())"
        >
          <Minus :size="16" :stroke-width="1.8" />
        </button>
      </div>

      <div class="notes-toolbar__group">
        <button
          type="button"
          class="notes-tool"
          title="Inline math"
          @click="insertEmptyMath('inline')"
        >
          <Sigma :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          title="Block math"
          @click="insertEmptyMath('block')"
        >
          <SquareFunction :size="16" :stroke-width="1.8" />
        </button>
      </div>

      <div v-if="inTable" class="notes-toolbar__group notes-toolbar__group--table">
        <button type="button" class="notes-tool notes-tool--text" @click="run((chain) => chain.addRowAfter().run())">
          +ROW
        </button>
        <button type="button" class="notes-tool notes-tool--text" @click="run((chain) => chain.addColumnAfter().run())">
          +COL
        </button>
        <button type="button" class="notes-tool notes-tool--text" @click="run((chain) => chain.deleteRow().run())">
          -ROW
        </button>
        <button type="button" class="notes-tool notes-tool--text" @click="run((chain) => chain.deleteColumn().run())">
          -COL
        </button>
        <button type="button" class="notes-tool notes-tool--text" @click="run((chain) => chain.deleteTable().run())">
          DEL
        </button>
      </div>

      <div class="notes-toolbar__group notes-toolbar__group--end">
        <button
          type="button"
          class="notes-tool"
          title="Undo (Ctrl+Z)"
          :disabled="!editor?.can().undo()"
          @click="run((chain) => chain.undo().run())"
        >
          <Undo2 :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          title="Redo (Ctrl+Shift+Z)"
          :disabled="!editor?.can().redo()"
          @click="run((chain) => chain.redo().run())"
        >
          <Redo2 :size="16" :stroke-width="1.8" />
        </button>
      </div>
    </div>

    <UiButton
      v-if="commentAction"
      class="notes-selection-comment"
      :class="{ 'is-below': commentAction.below }"
      size="xs"
      :style="{ left: `${commentAction.left}px`, top: `${commentAction.top}px` }"
      title="Add a comment to the selected text"
      @mousedown.prevent
      @click.stop="startCommentDraft"
    >
      <MessageSquarePlus :size="13" :stroke-width="1.8" />
      COMMENT
    </UiButton>

    <div v-if="linkOpen" class="notes-link-popover">
      <div class="notes-link-popover__head">
        <span>LINK</span>
        <button type="button" class="notes-tool" title="Close" @click="closeLink">
          <X :size="15" :stroke-width="1.8" />
        </button>
      </div>
      <UiInput
        ref="linkInput"
        v-model="linkValue"
        class="notes-link-popover__input"
        size="sm"
        tone="sunken"
        :focus-ring="false"
        mono
        type="text"
        placeholder="https://example.com"
        @keydown.enter.prevent="applyLink"
        @keydown.esc.prevent="closeLink"
      />
      <p v-if="linkError" class="notes-link-popover__error">{{ linkError }}</p>
      <div class="notes-link-popover__actions">
        <button
          v-if="editor?.isActive('link') && linkValueIsDitto"
          type="button"
          class="notes-link-popover__button"
          @click="linkToCard"
        >
          TO CARD
        </button>
        <button
          v-if="editor?.isActive('link')"
          type="button"
          class="notes-link-popover__button"
          @click="removeLink"
        >
          REMOVE
        </button>
        <button type="button" class="notes-link-popover__button is-primary" @click="applyLink">
          APPLY
        </button>
      </div>
    </div>

    <div v-if="referenceOpen" class="notes-link-popover notes-reference-popover">
      <div class="notes-link-popover__head">
        <span>REFERENCE</span>
        <button
          type="button"
          class="notes-tool"
          title="Close"
          aria-label="Close reference editor"
          @click="closeReference"
        >
          <X :size="15" :stroke-width="1.8" />
        </button>
      </div>
      <div class="notes-reference-popover__fields">
        <label class="notes-reference-popover__field">
          <span>TITLE</span>
          <UiInput
            ref="referenceTitleInput"
            v-model="referenceTitle"
            class="notes-link-popover__input"
            size="sm"
            tone="sunken"
            :focus-ring="false"
            type="text"
            placeholder="Reference title"
            @keydown.enter.prevent="applyReference"
            @keydown.esc.prevent="closeReference"
          />
        </label>
        <label class="notes-reference-popover__field">
          <span>URL</span>
          <UiInput
            ref="referenceUrlInput"
            v-model="referenceUrl"
            class="notes-link-popover__input"
            size="sm"
            tone="sunken"
            :focus-ring="false"
            mono
            type="text"
            placeholder="https://example.com"
            @keydown.enter.prevent="applyReference"
            @keydown.esc.prevent="closeReference"
          />
        </label>
      </div>
      <p v-if="referenceError" class="notes-link-popover__error">{{ referenceError }}</p>
      <div class="notes-link-popover__actions">
        <button
          v-if="referenceEditingId !== null"
          type="button"
          class="notes-link-popover__button notes-reference-popover__delete"
          @click="deleteReference"
        >
          DELETE
        </button>
        <button
          type="button"
          class="notes-link-popover__button"
          @click="closeReference"
        >
          CANCEL
        </button>
        <button
          type="button"
          class="notes-link-popover__button is-primary"
          @click="applyReference"
        >
          {{ referenceEditingId === null ? 'ADD' : 'SAVE' }}
        </button>
      </div>
    </div>

    <div class="notes-editor__body">
      <div ref="scrollEl" class="notes-editor__scroll">
        <EditorContent class="notes-editor__content" :editor="editor" />
        <div class="notes-editor__tail" aria-hidden="true"></div>
      </div>
      <NotesCommentsRail
        v-if="commentsEnabled && commentsVisible"
        :items="commentRailItems"
        :draft="commentDraft"
        :active-id="activeCommentId"
        @add-comment="submitCommentDraft"
        @cancel-draft="cancelCommentDraft"
        @update-comment="updateComment"
        @remove-comment="removeComment"
        @locate-comment="locateComment"
      />
    </div>

    <FilePicker
      :open="picker.open"
      :mode="picker.mode"
      :initial-type="picker.type"
      :lock-type="picker.purpose === 'video'"
      :title="
        picker.purpose === 'image'
          ? 'Insert an image'
          : picker.purpose === 'video'
            ? 'Insert a video'
            : 'Insert a file'
      "
      empty-label="ADD FILES IN THE FILES MODULE FIRST"
      @select="insertPicked"
      @close="picker.open = false"
    />

    <Teleport to="body">
      <div
        v-if="mediaMenu.open"
        class="notes-menu__scrim"
        @click="mediaMenu.open = false"
        @contextmenu.prevent
      />
      <div
        v-if="mediaMenu.open"
        class="notes-menu"
        :style="{ left: `${mediaMenu.x}px`, top: `${mediaMenu.y}px` }"
        role="menu"
        @click.stop
      >
        <div class="notes-menu__head">
          <span>{{ mediaMenu.label }}</span>
        </div>
        <button
          v-if="mediaMenu.kind !== 'file'"
          type="button"
          class="notes-menu__item"
          @click="copyMenuMedia"
        >
          <Copy :size="14" :stroke-width="1.7" />
          COPY
        </button>
        <button type="button" class="notes-menu__item is-danger" @click="deleteMedia">
          <Trash2 :size="14" :stroke-width="1.7" />
          DELETE
        </button>
      </div>
    </Teleport>

    <NotesSlashMenu
      :open="slashMenuOpen"
      :query="slash.query"
      :items="slashItems"
      :active-index="slash.active"
      :left="slash.left"
      :top="slash.top"
      @select="applySlashItem"
      @hover="slash.active = $event"
      @close="closeSlash(true)"
    />

    <NotesDittoPicker
      :open="dittoPickerOpen"
      @close="dittoPickerOpen = false"
      @insert="insertDittoEntry"
    />
  </div>
</template>
