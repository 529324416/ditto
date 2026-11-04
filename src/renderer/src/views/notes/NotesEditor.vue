<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { Mathematics } from '@tiptap/extension-mathematics'
import { Markdown } from '@tiptap/markdown'
import { Placeholder } from '@tiptap/extensions'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { common, createLowlight } from 'lowlight'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import 'katex/dist/katex.min.css'
import {
  Bold,
  Braces,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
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
import { filesRefPath, parseFilesRefPath, type FilesEntry } from '@shared/files'
import type { FilesPickerType } from '@renderer/features/files/picker'
import FilePicker from '@renderer/components/FilePicker.vue'
import { FileImage } from './extensions/FileImage'
import { FileVideo } from './extensions/FileVideo'
import { FilesLink } from './extensions/FilesLink'
import { stripEmptyVideoBlocks } from './extensions/fileMarkdown'

const props = defineProps<{ modelValue: string; tabSize: number }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const lowlight = createLowlight(common)

type MathMode = 'inline' | 'block'

const lastEmitted = ref(stripEmptyVideoBlocks(props.modelValue))
const linkOpen = ref(false)
const linkValue = ref('')
const linkError = ref<string | null>(null)
const linkInput = ref<HTMLInputElement | null>(null)
const mathOpen = ref(false)
const mathMode = ref<MathMode>('inline')
const mathValue = ref('')
const mathError = ref<string | null>(null)
const mathPos = ref<number | null>(null)
const mathInput = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)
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
  pos: 0,
  size: 0,
  from: 0,
  to: 0
})

const editor = useEditor({
  content: stripEmptyVideoBlocks(props.modelValue),
  contentType: 'markdown',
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
    CodeBlockLowlight.configure({
      lowlight,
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
    Mathematics.configure({
      katexOptions: { throwOnError: false, strict: 'ignore', trust: false },
      inlineOptions: {
        onClick: (node, pos) => openMath('inline', node, pos)
      },
      blockOptions: {
        onClick: (node, pos) => openMath('block', node, pos)
      }
    }),
    FileImage,
    FileVideo,
    FilesLink
  ],
  editorProps: {
    attributes: {
      class: 'notes-prose',
      spellcheck: 'false'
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
        void window.ditto?.files?.open(fileId)
        return true
      }
      if (!/^https?:\/\//i.test(href)) return false
      void window.ditto?.shell.openExternal(href)
      return true
    },
    handleKeyDown: (view, event) => {
      if (
        event.key !== 'Enter' ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.isComposing
      ) {
        return false
      }
      const { selection } = view.state
      if (!selection.empty) return false
      const { $from } = selection
      if ($from.parent.type.name !== 'codeBlock') return false
      const text = $from.parent.textContent
      const lineStart = text.lastIndexOf('\n', Math.max(0, $from.parentOffset - 1)) + 1
      const indent = text.slice(lineStart).match(/^[ \t]*/)?.[0] ?? ''
      if (!indent) return false
      event.preventDefault()
      view.dispatch(view.state.tr.insertText(`\n${indent}`).scrollIntoView())
      return true
    }
  },
  onCreate: () => {
    const cleaned = stripEmptyVideoBlocks(props.modelValue)
    if (cleaned !== props.modelValue) emit('update:modelValue', cleaned)
  },
  onUpdate: ({ editor: instance }) => {
    const markdown = instance.getMarkdown()
    lastEmitted.value = markdown
    emit('update:modelValue', markdown)
  }
})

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
const inCodeBlock = computed(() => Boolean(editor.value?.isActive('codeBlock')))
const codeLanguage = computed(() => {
  const instance = editor.value
  if (!instance?.isActive('codeBlock')) return ''
  return (instance.getAttributes('codeBlock').language as string | undefined) ?? ''
})
const codeLanguageOptions = computed(() => {
  const languages = new Set(lowlight.listLanguages())
  if (codeLanguage.value) languages.add(codeLanguage.value)
  return [
    { id: '', label: 'PLAIN' },
    ...[...languages]
      .sort((a, b) => a.localeCompare(b))
      .map((id) => ({ id, label: id.toUpperCase() }))
  ]
})

function setCodeLanguage(event: Event): void {
  const instance = editor.value
  if (!instance) return
  const language = (event.target as HTMLSelectElement).value
  instance
    .chain()
    .focus()
    .updateAttributes('codeBlock', { language: language || null })
    .run()
}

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

function openLink(): void {
  const instance = editor.value
  if (!instance) return
  mathOpen.value = false
  mathError.value = null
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

function onEditorContextMenu(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (!target) return
  const media = target.closest<HTMLElement>(
    'video.notes-file-video, img.notes-file-image, a.notes-file-link'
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
    let pos = view.posAtDOM(media, 0)
    let node = view.state.doc.nodeAt(pos)
    if (!node || (node.type.name !== 'fileImage' && node.type.name !== 'fileVideo')) {
      pos = Math.max(0, pos - 1)
      node = view.state.doc.nodeAt(pos)
    }
    if (!node || (node.type.name !== 'fileImage' && node.type.name !== 'fileVideo')) return
    mediaMenu.kind = node.type.name === 'fileVideo' ? 'video' : 'image'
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

function focusMathInput(): void {
  requestAnimationFrame(() => {
    mathInput.value?.focus()
    mathInput.value?.select()
  })
}

function openMathInsert(mode: MathMode): void {
  const instance = editor.value
  if (!instance) return
  linkOpen.value = false
  linkError.value = null
  mathMode.value = mode
  mathValue.value = ''
  mathPos.value = null
  mathError.value = null
  mathOpen.value = true
  focusMathInput()
}

function openMath(mode: MathMode, node: ProseMirrorNode, pos: number): void {
  linkOpen.value = false
  linkError.value = null
  mathMode.value = mode
  mathValue.value = (node.attrs.latex as string | undefined) ?? ''
  mathPos.value = pos
  mathError.value = null
  mathOpen.value = true
  focusMathInput()
}

function closeMath(): void {
  mathOpen.value = false
  mathError.value = null
}

function applyMath(): void {
  const instance = editor.value
  if (!instance) return
  const latex = mathValue.value.trim()
  if (!latex) {
    mathError.value = 'Enter a LaTeX expression.'
    return
  }
  const position = mathPos.value
  if (position !== null) {
    if (mathMode.value === 'inline') {
      instance.chain().focus().updateInlineMath({ latex, pos: position }).run()
    } else {
      instance.chain().focus().updateBlockMath({ latex, pos: position }).run()
    }
  } else if (mathMode.value === 'inline') {
    instance.chain().focus().insertInlineMath({ latex }).run()
  } else {
    instance.chain().focus().insertBlockMath({ latex }).run()
  }
  closeMath()
}

function removeMath(): void {
  const instance = editor.value
  if (!instance || mathPos.value === null) {
    closeMath()
    return
  }
  const position = mathPos.value
  if (mathMode.value === 'inline') {
    instance.chain().focus().deleteInlineMath({ pos: position }).run()
  } else {
    instance.chain().focus().deleteBlockMath({ pos: position }).run()
  }
  closeMath()
}

watch(
  () => props.modelValue,
  (value) => {
    const instance = editor.value
    if (!instance) return
    const cleaned = stripEmptyVideoBlocks(value)
    if (cleaned === lastEmitted.value) return
    if (cleaned === instance.getMarkdown()) {
      lastEmitted.value = cleaned
      return
    }
    instance.commands.setContent(cleaned, { contentType: 'markdown', emitUpdate: false })
    lastEmitted.value = cleaned
    if (cleaned !== value) emit('update:modelValue', cleaned)
  }
)
</script>

<template>
  <div class="notes-editor" @contextmenu="onEditorContextMenu">
    <div class="notes-toolbar" role="toolbar" aria-label="Markdown formatting">
      <div class="notes-toolbar__group">
        <select
          class="notes-toolbar__select"
          :value="headingValue"
          aria-label="Block style"
          @change="setBlock(($event.target as HTMLSelectElement).value)"
        >
          <option value="0">Paragraph</option>
          <option value="1">Heading 1</option>
          <option value="2">Heading 2</option>
          <option value="3">Heading 3</option>
        </select>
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
          @click="openMathInsert('inline')"
        >
          <Sigma :size="16" :stroke-width="1.8" />
        </button>
        <button
          type="button"
          class="notes-tool"
          title="Block math"
          @click="openMathInsert('block')"
        >
          <SquareFunction :size="16" :stroke-width="1.8" />
        </button>
      </div>

      <div v-if="inCodeBlock" class="notes-toolbar__group notes-toolbar__group--language">
        <span class="notes-toolbar__label">LANG</span>
        <select
          class="notes-code-language"
          :value="codeLanguage"
          aria-label="Code block language"
          @change="setCodeLanguage"
        >
          <option
            v-for="language in codeLanguageOptions"
            :key="language.id"
            :value="language.id"
          >
            {{ language.label }}
          </option>
        </select>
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

    <div v-if="linkOpen" class="notes-link-popover">
      <div class="notes-link-popover__head">
        <span>LINK</span>
        <button type="button" class="notes-tool" title="Close" @click="closeLink">
          <X :size="15" :stroke-width="1.8" />
        </button>
      </div>
      <input
        ref="linkInput"
        v-model="linkValue"
        class="notes-link-popover__input"
        type="text"
        placeholder="https://example.com"
        @keydown.enter.prevent="applyLink"
        @keydown.esc.prevent="closeLink"
      />
      <p v-if="linkError" class="notes-link-popover__error">{{ linkError }}</p>
      <div class="notes-link-popover__actions">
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

    <div v-if="mathOpen" class="notes-link-popover notes-link-popover--math">
      <div class="notes-link-popover__head">
        <span>MATH / {{ mathMode.toUpperCase() }}</span>
        <button type="button" class="notes-tool" title="Close" @click="closeMath">
          <X :size="15" :stroke-width="1.8" />
        </button>
      </div>
      <textarea
        v-if="mathMode === 'block'"
        ref="mathInput"
        v-model="mathValue"
        class="notes-link-popover__input notes-link-popover__textarea"
        rows="5"
        spellcheck="false"
        placeholder="\\int_0^1 x^2\\,dx = \\frac{1}{3}"
        @keydown.ctrl.enter.prevent="applyMath"
        @keydown.meta.enter.prevent="applyMath"
        @keydown.esc.prevent="closeMath"
      />
      <input
        v-else
        ref="mathInput"
        v-model="mathValue"
        class="notes-link-popover__input"
        type="text"
        spellcheck="false"
        placeholder="E = mc^2"
        @keydown.enter.prevent="applyMath"
        @keydown.esc.prevent="closeMath"
      />
      <p v-if="mathError" class="notes-link-popover__error">{{ mathError }}</p>
      <div class="notes-link-popover__actions">
        <button
          v-if="mathPos !== null"
          type="button"
          class="notes-link-popover__button"
          @click="removeMath"
        >
          REMOVE
        </button>
        <button type="button" class="notes-link-popover__button is-primary" @click="applyMath">
          APPLY
        </button>
      </div>
    </div>

    <div class="notes-editor__scroll">
      <EditorContent class="notes-editor__content" :editor="editor" />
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
        <button type="button" class="notes-menu__item is-danger" @click="deleteMedia">
          <Trash2 :size="14" :stroke-width="1.7" />
          DELETE
        </button>
      </div>
    </Teleport>
  </div>
</template>
