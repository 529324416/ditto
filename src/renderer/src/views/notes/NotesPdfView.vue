<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch
} from 'vue'
import { ChevronLeft, ChevronRight, Minus, Plus } from '@lucide/vue'
import * as pdfjs from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { AI_CONTEXT_MAX_PDF_SELECTION_CHARS, type AiPdfSelection } from '@shared/ai-context'
import { pdfAssetBase } from '@renderer/features/notes/pdf-assets'
import {
  removeNotesPdfView,
  updateNotesPdfView
} from '@renderer/features/notes/pdf-view-state'

pdfjs.GlobalWorkerOptions.workerSrc = new URL(workerSrc, import.meta.url).href

const props = defineProps<{
  fileId: string
  title: string
  /** Panel that owns this viewer; used as the AI context key. */
  panelId?: string
  /** True while this panel is the focused Notes panel. */
  focused?: boolean
}>()

type FitMode = 'width' | 'page' | 'custom'

interface PdfReadState {
  scale: number
  fit: FitMode
  page: number
}

const PDF_STATE_PREFIX = 'ditto:notes:pdf:'
const RENDER_MARGIN = 900
const MIN_SCALE = 0.25
const MAX_SCALE = 4
const PAGE_GAP = 18

const scroller = ref<HTMLElement | null>(null)
const pageHosts = ref<Array<HTMLElement | null>>([])
const canvases = ref<Array<HTMLCanvasElement | null>>([])
const doc = shallowRef<pdfjs.PDFDocumentProxy | null>(null)
const sizes = ref<Array<{ width: number; height: number }>>([])
const loading = ref(true)
const error = ref('')
const scale = ref(1)
const fit = ref<FitMode>('width')
const currentPage = ref(1)
const renderedPages = reactive(new Set<number>())

const renderingPages = new Set<number>()
const renderTasks = new Map<number, pdfjs.RenderTask>()
/** Selectable text layer per rendered page (pdf.js owns the positioning). */
const textLayers = new Map<number, { layer: pdfjs.TextLayer; el: HTMLElement }>()
let scrollFrame = 0
let saveTimer: ReturnType<typeof setTimeout> | null = null
let resizeObserver: ResizeObserver | null = null
let restorePage = 1
let disposed = false

const pageCount = computed(() => sizes.value.length)
const percent = computed(() => Math.round(scale.value * 100))
const storageKey = computed(() => `${PDF_STATE_PREFIX}${props.fileId}`)
/** Dev serves `public/pdfjs` over HTTP; the packaged renderer uses its protocol. */
const assetBase = pdfAssetBase

function clampScale(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value))
}

function readState(): PdfReadState {
  try {
    const raw = window.localStorage.getItem(storageKey.value)
    if (!raw) return { scale: 1, fit: 'width', page: 1 }
    const parsed = JSON.parse(raw) as Partial<PdfReadState>
    const nextFit: FitMode =
      parsed.fit === 'page' || parsed.fit === 'custom' ? parsed.fit : 'width'
    return {
      scale: clampScale(typeof parsed.scale === 'number' ? parsed.scale : 1),
      fit: nextFit,
      page: typeof parsed.page === 'number' && parsed.page >= 1 ? Math.floor(parsed.page) : 1
    }
  } catch {
    return { scale: 1, fit: 'width', page: 1 }
  }
}

function writeState(): void {
  try {
    window.localStorage.setItem(
      storageKey.value,
      JSON.stringify({ scale: scale.value, fit: fit.value, page: currentPage.value })
    )
  } catch {
    // Read state is a convenience; storage failures must not break the viewer.
  }
}

function scheduleWriteState(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    writeState()
  }, 250)
}

function setPageHost(index: number, element: unknown): void {
  pageHosts.value[index] = element instanceof HTMLElement ? element : null
}

function setCanvas(index: number, element: unknown): void {
  canvases.value[index] = element instanceof HTMLCanvasElement ? element : null
}

function computeFitScale(): number {
  const element = scroller.value
  const first = sizes.value[0]
  if (!element || !first) return scale.value
  const availableWidth = Math.max(160, element.clientWidth - 48)
  const availableHeight = Math.max(160, element.clientHeight - 48)
  return fit.value === 'page'
    ? Math.min(availableWidth / first.width, availableHeight / first.height)
    : availableWidth / first.width
}

function clearPage(n: number): void {
  const canvas = canvases.value[n - 1]
  if (canvas) {
    canvas.width = 0
    canvas.height = 0
    canvas.style.width = ''
    canvas.style.height = ''
  }
  const textLayer = textLayers.get(n)
  if (textLayer) {
    textLayers.delete(n)
    try {
      textLayer.layer.cancel()
    } catch {
      // Already finished.
    }
    textLayer.el.remove()
  }
  renderedPages.delete(n)
}

function resetRendered(): void {
  for (const task of renderTasks.values()) {
    try {
      task.cancel()
    } catch {
      // Already finished.
    }
  }
  renderTasks.clear()
  renderingPages.clear()
  for (const page of [...renderedPages]) clearPage(page)
  for (const [number, layer] of textLayers) {
    try {
      layer.layer.cancel()
    } catch {
      // Already finished.
    }
    layer.el.remove()
    textLayers.delete(number)
  }
}

function applyFit(customScale?: number): void {
  if (fit.value === 'custom' && customScale) {
    scale.value = clampScale(customScale)
  } else {
    scale.value = clampScale(computeFitScale())
  }
  resetRendered()
  void nextTick(() => updateVisible())
}

/**
 * Builds the selectable text layer over a rendered page. The layer is created
 * imperatively (never through Vue) because pdf.js needs the real page viewport
 * and rewrites the container's size and `--scale-factor`.
 */
function createTextLayer(n: number, page: pdfjs.PDFPageProxy): void {
  // The layer must sit exactly over the canvas, so it lives in the sheet wrapper
  // that is sized by the canvas rather than in the centred page row.
  const host = canvases.value[n - 1]?.parentElement ?? pageHosts.value[n - 1]
  if (!host) return
  const previous = textLayers.get(n)
  if (previous) {
    textLayers.delete(n)
    try {
      previous.layer.cancel()
    } catch {
      // Already finished.
    }
    previous.el.remove()
  }

  const viewport = page.getViewport({ scale: scale.value })
  const el = document.createElement('div')
  el.className = 'notes-pdf-text-layer'
  el.dataset.page = String(n)
  el.style.setProperty('--scale-factor', String(viewport.scale))
  host.appendChild(el)

  let layer: pdfjs.TextLayer
  try {
    layer = new pdfjs.TextLayer({
      textContentSource: page.streamTextContent(),
      container: el,
      viewport
    })
  } catch {
    el.remove()
    return
  }
  textLayers.set(n, { layer, el })
  void layer.render().catch(() => {
    el.remove()
    textLayers.delete(n)
  })
}

async function renderPage(n: number): Promise<void> {
  const pdf = doc.value
  const canvas = canvases.value[n - 1]
  if (!pdf || !canvas || renderedPages.has(n) || renderingPages.has(n)) return
  renderingPages.add(n)
  try {
    const page = await pdf.getPage(n)
    if (disposed) return
    const viewport = page.getViewport({ scale: scale.value })
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.max(1, Math.floor(viewport.width * dpr))
    canvas.height = Math.max(1, Math.floor(viewport.height * dpr))
    canvas.style.width = `${Math.floor(viewport.width)}px`
    canvas.style.height = `${Math.floor(viewport.height)}px`
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    const task = page.render({ canvasContext: context, viewport })
    renderTasks.set(n, task)
    await task.promise
    renderedPages.add(n)
    createTextLayer(n, page)
  } catch (renderError) {
    const name = (renderError as { name?: string } | null)?.name
    if (name !== 'RenderingCancelledException') {
      console.warn('[ditto] PDF page render failed', renderError)
    }
  } finally {
    renderingPages.delete(n)
    renderTasks.delete(n)
  }
}

function pageAtScroll(): number {
  const element = scroller.value
  if (!element || !pageHosts.value.length) return 1
  const probe = element.scrollTop + element.clientHeight * 0.4
  let page = 1
  pageHosts.value.forEach((host, index) => {
    if (host && host.offsetTop <= probe) page = index + 1
  })
  return Math.min(Math.max(1, page), sizes.value.length || 1)
}

function updateVisible(): void {
  const element = scroller.value
  if (!element || !sizes.value.length) return
  const top = element.scrollTop
  const bottom = top + element.clientHeight
  pageHosts.value.forEach((host, index) => {
    if (!host) return
    const hostTop = host.offsetTop
    const hostBottom = hostTop + host.offsetHeight
    if (hostBottom >= top - RENDER_MARGIN && hostTop <= bottom + RENDER_MARGIN) {
      void renderPage(index + 1)
    }
  })
  const nextPage = pageAtScroll()
  if (nextPage !== currentPage.value) {
    currentPage.value = nextPage
    scheduleWriteState()
  }
  // Free bitmaps far outside the viewport so a long PDF cannot grow unbounded.
  for (const page of [...renderedPages]) {
    if (Math.abs(page - nextPage) > 4) clearPage(page)
  }
}

function onScroll(): void {
  if (scrollFrame) return
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0
    updateVisible()
  })
}

function goToPage(n: number, smooth = true): void {
  const element = scroller.value
  const host = pageHosts.value[n - 1]
  if (!element || !host) return
  element.scrollTo({ top: Math.max(0, host.offsetTop - 12), behavior: smooth ? 'smooth' : 'auto' })
  currentPage.value = n
  scheduleWriteState()
  void nextTick(() => updateVisible())
}

function prevPage(): void {
  goToPage(Math.max(1, currentPage.value - 1))
}

function nextPage(): void {
  goToPage(Math.min(pageCount.value || 1, currentPage.value + 1))
}

function zoomBy(factor: number): void {
  fit.value = 'custom'
  scale.value = clampScale(scale.value * factor)
  resetRendered()
  writeState()
  void nextTick(() => updateVisible())
}

function setFit(mode: FitMode): void {
  fit.value = mode
  applyFit()
  writeState()
}

function cleanupDocument(): void {
  for (const task of renderTasks.values()) {
    try {
      task.cancel()
    } catch {
      // Already finished.
    }
  }
  renderTasks.clear()
  renderingPages.clear()
  renderedPages.clear()
  for (const layer of textLayers.values()) {
    try {
      layer.layer.cancel()
    } catch {
      // Already finished.
    }
    layer.el.remove()
  }
  textLayers.clear()
  const previous = doc.value
  doc.value = null
  if (previous) void previous.destroy().catch(() => undefined)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  cleanupDocument()
  pageHosts.value = []
  canvases.value = []
  sizes.value = []
  const state = readState()
  restorePage = state.page
  fit.value = state.fit
  try {
    const task = pdfjs.getDocument({
      url: `ditto-file://asset/${props.fileId}`,
      cMapUrl: `${assetBase()}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${assetBase()}standard_fonts/`
    })
    const pdf = await task.promise
    if (disposed) {
      void pdf.destroy().catch(() => undefined)
      return
    }
    doc.value = pdf
    const collected: Array<{ width: number; height: number }> = []
    for (let index = 1; index <= pdf.numPages; index += 1) {
      const page = await pdf.getPage(index)
      const viewport = page.getViewport({ scale: 1 })
      collected.push({ width: viewport.width, height: viewport.height })
    }
    if (disposed) return
    sizes.value = collected
    loading.value = false
    await nextTick()
    applyFit(state.fit === 'custom' ? state.scale : undefined)
    await nextTick()
    goToPage(Math.min(Math.max(1, restorePage), Math.max(1, pdf.numPages)), false)
    updateVisible()
  } catch (loadError) {
    loading.value = false
    error.value =
      loadError instanceof Error ? loadError.message : 'Could not load this PDF.'
  }
}

/* AI context: current page + selected text ---------------------------------- */

const contextPanelId = computed(() => props.panelId ?? '')

function pageOfNode(node: Node | null): number | null {
  if (!node) return null
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
  const host = element?.closest('.notes-pdf__page')
  if (!host) return null
  const value = Number(host.getAttribute('data-page'))
  return Number.isFinite(value) && value > 0 ? value : null
}

function currentSelection(): AiPdfSelection | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const element = scroller.value
  if (!element) return null
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) {
    return null
  }
  const text = selection.toString().replace(/\s+/g, ' ').trim()
  if (!text) return null
  const start = pageOfNode(range.startContainer)
  const end = pageOfNode(range.endContainer) ?? start
  if (!start) return null
  const pageEnd = Math.max(start, end ?? start)
  return {
    text: text.slice(0, AI_CONTEXT_MAX_PDF_SELECTION_CHARS),
    page: Math.min(start, pageEnd),
    pageEnd
  }
}

let publishTimer: ReturnType<typeof setTimeout> | null = null
let selectionInsideViewer = false

/** Reports the current page and the highlighted text to the AI context. */
function publishViewState(): void {
  const panelId = contextPanelId.value
  if (!panelId || !sizes.value.length) return
  updateNotesPdfView(panelId, {
    fileId: props.fileId,
    title: props.title,
    page: currentPage.value,
    pageCount: sizes.value.length,
    focused: props.focused === true,
    selection: currentSelection()
  })
}

function schedulePublish(delay: number): void {
  if (publishTimer) clearTimeout(publishTimer)
  publishTimer = setTimeout(() => {
    publishTimer = null
    publishViewState()
  }, delay)
}

function onSelectionChange(): void {
  const selection = window.getSelection()
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  const element = scroller.value
  const inside = Boolean(
    range &&
      element &&
      !selection?.isCollapsed &&
      element.contains(range.startContainer) &&
      element.contains(range.endContainer)
  )
  // Ignore typing elsewhere, but publish once when a PDF selection is cleared.
  if (!inside && !selectionInsideViewer) return
  selectionInsideViewer = inside
  schedulePublish(180)
}

watch(currentPage, () => publishViewState())
watch(pageCount, () => publishViewState())
watch(() => props.focused, () => publishViewState())

onMounted(() => {
  void load()
  document.addEventListener('selectionchange', onSelectionChange)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (fit.value !== 'custom') applyFit()
      else updateVisible()
    })
    if (scroller.value) resizeObserver.observe(scroller.value)
  }
})

onBeforeUnmount(() => {
  disposed = true
  if (scrollFrame) cancelAnimationFrame(scrollFrame)
  if (saveTimer) clearTimeout(saveTimer)
  if (publishTimer) clearTimeout(publishTimer)
  publishTimer = null
  document.removeEventListener('selectionchange', onSelectionChange)
  resizeObserver?.disconnect()
  resizeObserver = null
  removeNotesPdfView(contextPanelId.value)
  cleanupDocument()
})
</script>

<template>
  <div class="notes-pdf">
    <div class="notes-pdf__bar">
      <button type="button" title="Previous page" :disabled="currentPage <= 1" @click="prevPage">
        <ChevronLeft :size="13" :stroke-width="1.8" />
      </button>
      <span class="notes-pdf__count">{{ currentPage }} / {{ pageCount }}</span>
      <button
        type="button"
        title="Next page"
        :disabled="currentPage >= pageCount"
        @click="nextPage"
      >
        <ChevronRight :size="13" :stroke-width="1.8" />
      </button>
      <span class="notes-pdf__title">{{ title }}</span>
      <button type="button" title="Zoom out" @click="zoomBy(1 / 1.15)">
        <Minus :size="13" :stroke-width="1.8" />
      </button>
      <span class="notes-pdf__zoom">{{ percent }}%</span>
      <button type="button" title="Zoom in" @click="zoomBy(1.15)">
        <Plus :size="13" :stroke-width="1.8" />
      </button>
      <button
        type="button"
        class="notes-pdf__fit"
        :class="{ 'is-active': fit === 'width' }"
        :aria-pressed="fit === 'width'"
        title="Fit page width"
        @click="setFit('width')"
      >
        FIT W
      </button>
      <button
        type="button"
        class="notes-pdf__fit"
        :class="{ 'is-active': fit === 'page' }"
        :aria-pressed="fit === 'page'"
        title="Fit whole page"
        @click="setFit('page')"
      >
        FIT P
      </button>
    </div>

    <div ref="scroller" class="notes-pdf__scroll" @scroll="onScroll">
      <div v-if="loading" class="notes-pdf__state">
        <span class="notes-pdf__pulse" />
        LOADING PDF…
      </div>
      <div v-else-if="error" class="notes-pdf__state is-error">{{ error }}</div>
      <div v-else class="notes-pdf__pages">
        <div
          v-for="(size, index) in sizes"
          :key="index"
          class="notes-pdf__page"
          :data-page="index + 1"
          :style="{ height: `${Math.max(40, Math.round(size.height * scale))}px` }"
          :ref="(element) => setPageHost(index, element)"
        >
          <div class="notes-pdf__sheet">
            <canvas :ref="(element) => setCanvas(index, element)" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
