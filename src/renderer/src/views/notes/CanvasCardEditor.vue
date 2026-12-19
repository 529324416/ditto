<script setup lang="ts">
/**
 * WYSIWYG editor for one canvas text card.
 *
 * It is a deliberately small sibling of `NotesEditor.vue`: the same Markdown
 * schema, the same slash menu and the same media / math nodes, but without the
 * page-level toolbar, outline, link popover or media context menu. The card owns
 * its own lifecycle — the parent mounts it while a text card is being edited in
 * WYSIWYG mode and commits the emitted Markdown on blur / Ctrl+Enter.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import type { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Markdown } from '@tiptap/markdown'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import 'katex/dist/katex.min.css'
import { filesExtension, filesRefPath, parseFilesRefPath, type FilesEntry } from '@shared/files'
import type { FilesPickerType } from '@renderer/features/files/picker'
import FilePicker from '@renderer/components/FilePicker.vue'
import { openMediaViewer } from '@renderer/stores/media-viewer'
import { handleCodeBlockKeyDown } from '@renderer/features/notes/code-block-keys'
import { NotesCodeBlock } from './extensions/CodeBlock'
import { pauseInlineVideos } from '@renderer/tools/video-playback'
import {
  filterNotesSlashItems,
  moveNotesSlashSelection,
  type NotesSlashItem
} from '@renderer/features/notes/slash-menu'
import { FileImage } from './extensions/FileImage'
import { FileVideo } from './extensions/FileVideo'
import { FilesLink } from './extensions/FilesLink'
import { EditableBlockMath } from './extensions/EditableBlockMath'
import { EditableInlineMath } from './extensions/EditableInlineMath'
import { CompactClipboardText } from './extensions/CompactClipboardText'
import { stripEmptyVideoBlocks } from './extensions/fileMarkdown'
import NotesSlashMenu from './NotesSlashMenu.vue'
import {
  hasClipboardImage,
  hasMediaTransfer,
  insertClipboardImage,
  insertTransferredMedia
} from '@renderer/features/notes/media-transfer'

const props = withDefaults(
  defineProps<{
    markdown: string
    tabSize?: number
  }>(),
  { tabSize: 2 }
)

const emit = defineEmits<{
  'update:markdown': [value: string]
  commit: []
  cancel: []
}>()

const EMPTY_EDITOR_DOC = {
  type: 'doc',
  content: [{ type: 'paragraph' }]
}

/** Empty Markdown is not a usable initial document (see NotesEditor). */
function initialEditorContent(value: string): string | typeof EMPTY_EDITOR_DOC {
  const cleaned = stripEmptyVideoBlocks(value)
  return cleaned.trim() ? cleaned : EMPTY_EDITOR_DOC
}

const rootRef = ref<HTMLElement | null>(null)

const slash = reactive({
  open: false,
  from: 0,
  to: 0,
  query: '',
  active: 0,
  left: 0,
  top: 0
})
const slashItems = computed(() =>
  // Canvas cards do not host note-level references or the block Ditto card.
  filterNotesSlashItems(slash.query).filter(
    (item) => item.id !== 'ditto' && item.id !== 'reference'
  )
)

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

let blurTimer: ReturnType<typeof setTimeout> | null = null
/** Only an editor that actually had focus may commit itself on blur. */
let hasFocused = false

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
    instance.chain().focus().insertContent({ type: 'fileImage', attrs: { src, alt: entry.name, title: null } }).run()
  } else if (picker.purpose === 'video') {
    instance.chain().focus().insertContent({ type: 'fileVideo', attrs: { src, title: null } }).run()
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

function insertEmptyMath(mode: 'inline' | 'block'): void {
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
  }
}

/**
 * Blur is the card's commit gesture, but focus temporarily leaves the editor
 * when the slash menu / file picker is used, so those surfaces are excluded.
 */
function scheduleCommit(): void {
  if (!hasFocused) return
  if (blurTimer) clearTimeout(blurTimer)
  blurTimer = setTimeout(() => {
    blurTimer = null
    if (slash.open || picker.open) return
    const active = document.activeElement as HTMLElement | null
    if (active && rootRef.value?.contains(active)) return
    if (active?.closest('.notes-slash, .files-picker')) return
    emit('commit')
  }, 140)
}

function onDocumentMousedown(event: MouseEvent): void {
  if (!slash.open) return
  const target = event.target as HTMLElement | null
  if (target?.closest('.notes-slash')) return
  closeSlash(true)
}

/** The in-card EXPAND button / native video fullscreen hotspot open the viewer. */
function onEditorClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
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

function onWindowScroll(): void {
  if (slash.open) positionSlashMenu()
}

onMounted(() => {
  document.addEventListener('mousedown', onDocumentMousedown)
  window.addEventListener('resize', positionSlashMenu)
  window.addEventListener('scroll', onWindowScroll, true)
})

onBeforeUnmount(() => {
  if (blurTimer) clearTimeout(blurTimer)
  document.removeEventListener('mousedown', onDocumentMousedown)
  window.removeEventListener('resize', positionSlashMenu)
  window.removeEventListener('scroll', onWindowScroll, true)
})

const editor = useEditor({
  content: initialEditorContent(props.markdown),
  contentType: 'markdown',
  enableCoreExtensions: { clipboardTextSerializer: false },
  extensions: [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      codeBlock: false,
      link: false
    }),
    FilesLink.configure({
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      markdownLinks: true,
      HTMLAttributes: { rel: 'noopener noreferrer nofollow' },
      isAllowedUri: (url, ctx) =>
        (/^https?:\/\//i.test(url) || url.startsWith('files/ref/')) &&
        (url.startsWith('files/ref/') || ctx.defaultValidate(url))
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
    EditableBlockMath.configure({
      katexOptions: { throwOnError: false, strict: 'ignore', trust: false }
    }),
    EditableInlineMath.configure({
      katexOptions: { throwOnError: false, strict: 'ignore', trust: false }
    }),
    FileImage,
    FileVideo,
    CompactClipboardText
  ],
  editorProps: {
    attributes: {
      class: 'notes-canvas__prose',
      spellcheck: 'false'
    },
    handleDOMEvents: {
      dragover: (_view, event) => {
        if (!hasMediaTransfer(event.dataTransfer)) return false
        event.preventDefault()
        event.stopPropagation()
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
    handleKeyDown: (view, event) => {
      if (slash.open && !event.isComposing) {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          // Keep the typed `/query` as normal text; Esc only closes the menu.
          closeSlash(false)
          return true
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          event.stopPropagation()
          const delta = event.key === 'ArrowDown' ? 1 : -1
          slash.active = moveNotesSlashSelection(
            slash.active,
            delta,
            slashItems.value.length
          )
          positionSlashMenu()
          return true
        }
        if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault()
          const item = slashItems.value[slash.active]
          if (item) applySlashItem(item)
          return true
        }
      }

      if (
        event.key === '/' &&
        !event.shiftKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.isComposing &&
        view.state.selection.empty &&
        view.state.selection.$from.parent.type.name !== 'codeBlock'
      ) {
        event.preventDefault()
        const from = view.state.selection.from
        view.dispatch(view.state.tr.insertText('/').scrollIntoView())
        openSlash(from)
        return true
      }

      // Esc leaves the card editor and discards the draft; the canvas window
      // handler must not also clear the selection.
      if (event.key === 'Escape' && !slash.open) {
        event.preventDefault()
        event.stopPropagation()
        emit('cancel')
        return true
      }

      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        event.stopPropagation()
        emit('commit')
        return true
      }

      return handleCodeBlockKeyDown(view, event, props.tabSize)
    }
  },
  onCreate: ({ editor: instance }) => {
    instance.commands.focus('end')
    // Deliberately no `update:markdown` here: an untouched card must not be
    // rewritten just because its Markdown was parsed and serialized again.
  },
  onUpdate: ({ editor: instance }) => {
    emit('update:markdown', instance.getMarkdown())
    refreshSlash(instance)
  },
  onBlur: () => scheduleCommit(),
  onFocus: () => {
    hasFocused = true
  },
  onSelectionUpdate: ({ editor: instance }) => {
    if (!slash.open) return
    const { selection } = instance.state
    if (!selection.empty || selection.from < slash.from) closeSlash(true)
  }
})
</script>

<template>
  <div
    ref="rootRef"
    class="notes-canvas__node-body is-rich notes-canvas__card-editor"
    @click="onEditorClick"
  >
    <EditorContent class="notes-canvas__card-editor-content" :editor="editor" />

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

    <NotesSlashMenu
      :open="slash.open"
      :query="slash.query"
      :items="slashItems"
      :active-index="slash.active"
      :left="slash.left"
      :top="slash.top"
      @select="applySlashItem"
      @hover="slash.active = $event"
      @close="closeSlash(true)"
    />
  </div>
</template>
