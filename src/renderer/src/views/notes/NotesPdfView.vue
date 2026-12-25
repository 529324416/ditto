<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  watch,
  type CSSProperties
} from 'vue'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListTree,
  Minus,
  Plus,
  TextQuote,
  X
} from '@lucide/vue'
import * as pdfjs from 'pdfjs-dist'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { AI_CONTEXT_MAX_PDF_SELECTION_CHARS, type AiPdfSelection } from '@shared/ai-context'
import { pdfAssetBase } from '@renderer/features/notes/pdf-assets'
import {
  normalizePdfExcerptRect,
  normalizePdfExcerptText,
  sanitizePdfExcerptData,
  type PdfExcerptData,
  type PdfExcerptPage,
  type PdfExcerptRect
} from '@shared/notes-pdf-excerpt'
import {
  removeNotesPdfView,
  updateNotesPdfView
} from '@renderer/features/notes/pdf-view-state'
import {
  collectPdfPageImageRegions,
  type PdfPageImageRegion
} from '@renderer/features/notes/pdf-images'
import { notesPanels, panelDocument } from '@renderer/features/notes/store'
import { notify } from '@renderer/stores/notices'
import { openExternalUrl } from '@renderer/tools/external'
import UiButton from '@renderer/ui/UiButton.vue'

pdfjs.GlobalWorkerOptions.workerSrc = new URL(workerSrc, import.meta.url).href

const props = defineProps<{
  fileId: string
  title: string
  /** Panel that owns this viewer; used as the AI context key. */
  panelId?: string
  /** True while this panel is the focused Notes panel. */
  focused?: boolean
}>()

const emit = defineEmits<{
  excerpt: [data: PdfExcerptData]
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
const root = ref<HTMLElement | null>(null)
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
const excerptAction = ref<{ left: number; top: number; below: boolean } | null>(null)
const excerptBusy = ref(false)
const focusMarks = ref<Record<number, PdfExcerptRect>>({})
const markdownTargetAvailable = computed(() =>
  notesPanels.value.some((panel) => panelDocument(panel)?.kind === 'markdown')
)
let excerptCandidate: PdfExcerptData | null = null
let excerptActionTimer: ReturnType<typeof setTimeout> | null = null
let pendingExcerptFocus: PdfExcerptData | null = null
let lastExcerptAt = 0
const imageRegionCache = new Map<number, PdfPageImageRegion[]>()

interface PdfOutlineItem {
  key: string
  title: string
  page: number | null
  url: string | null
  depth: number
  children: PdfOutlineItem[]
}

interface PdfOutlineRow {
  item: PdfOutlineItem
  hasChildren: boolean
  expanded: boolean
}

const outline = ref<PdfOutlineItem[]>([])
const nativeOutline = ref<PdfOutlineItem[]>([])
const outlineExpanded = reactive(new Set<string>())
const outlineOpen = ref(false)
const outlineLoading = ref(false)
const outlineError = ref('')
const outlineBody = ref<HTMLElement | null>(null)
const docPages = ref(0)
const outlineScanning = ref(false)
const outlineBuilt = ref(false)
const outlineNote = ref('')

const MAX_OUTLINE_ITEMS = 2000
const MAX_OUTLINE_DEPTH = 12
/** Heading scans are immutable per Files blob; keep a few for panel remounts. */
const SYNTHETIC_OUTLINE_CACHE_LIMIT = 3
const syntheticOutlineCache = new Map<string, PdfOutlineItem[]>()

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

function countOutlineItems(items: readonly PdfOutlineItem[]): number {
  let count = 0
  for (const item of items) count += 1 + countOutlineItems(item.children)
  return count
}

function maxOutlinePage(items: readonly PdfOutlineItem[]): number {
  let max = 0
  for (const item of items) {
    if (item.page !== null) max = Math.max(max, item.page)
    max = Math.max(max, maxOutlinePage(item.children))
  }
  return max
}

const outlineCount = computed(() => countOutlineItems(outline.value))

/** A native outline that does not reach most of the document is incomplete. */
const outlineNeedsScan = computed(() => {
  if (docPages.value <= 40) return false
  if (countOutlineItems(nativeOutline.value) === 0) return true
  return maxOutlinePage(nativeOutline.value) < docPages.value * 0.5
})

const outlineRows = computed<PdfOutlineRow[]>(() => {
  const rows: PdfOutlineRow[] = []
  const walk = (items: readonly PdfOutlineItem[]): void => {
    for (const item of items) {
      const expanded = outlineExpanded.has(item.key)
      rows.push({ item, hasChildren: item.children.length > 0, expanded })
      if (expanded && item.children.length) walk(item.children)
    }
  }
  walk(outline.value)
  return rows
})

const outlineFlat = computed<Array<{ key: string; page: number | null }>>(() => {
  const flat: Array<{ key: string; page: number | null }> = []
  const walk = (items: readonly PdfOutlineItem[]): void => {
    for (const item of items) {
      flat.push({ key: item.key, page: item.page })
      if (item.children.length) walk(item.children)
    }
  }
  walk(outline.value)
  return flat
})

/** Last outline entry at or before the current page; highlights the section. */
const activeOutlineKey = computed(() => {
  let active = ''
  for (const entry of outlineFlat.value) {
    if (entry.page !== null && entry.page <= currentPage.value) active = entry.key
  }
  return active
})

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

interface PdfScrollAnchor {
  page: number
  ratio: number
}

/**
 * The page currently under the reader's scroll probe, plus how far down that
 * page the probe sits. Re-fitting the page width/height changes every page's
 * pixel height; keeping this anchor stops the reader from jumping several pages
 * when a panel or window is resized.
 */
function captureScrollAnchor(): PdfScrollAnchor | null {
  const element = scroller.value
  if (!element || !pageHosts.value.length) return null
  const probe = element.scrollTop + element.clientHeight * 0.4
  let page = 1
  let host: HTMLElement | null = null
  pageHosts.value.forEach((candidate, index) => {
    if (candidate && candidate.offsetTop <= probe) {
      page = index + 1
      host = candidate
    }
  })
  if (!host) return null
  const anchorHost = host as HTMLElement
  const ratio =
    anchorHost.offsetHeight > 0
      ? Math.min(1, Math.max(0, (probe - anchorHost.offsetTop) / anchorHost.offsetHeight))
      : 0
  return { page, ratio }
}

function restoreScrollAnchor(anchor: PdfScrollAnchor | null): void {
  const element = scroller.value
  if (!element || !anchor) return
  const host = pageHosts.value[anchor.page - 1]
  if (!host) return
  const probe = host.offsetTop + host.offsetHeight * anchor.ratio
  element.scrollTop = Math.max(0, probe - element.clientHeight * 0.4)
}

function applyFit(customScale?: number, preserveAnchor = true): void {
  const anchor = preserveAnchor ? captureScrollAnchor() : null
  if (fit.value === 'custom' && customScale) {
    scale.value = clampScale(customScale)
  } else {
    scale.value = clampScale(computeFitScale())
  }
  resetRendered()
  void nextTick(() => {
    restoreScrollAnchor(anchor)
    updateVisible()
  })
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
    refreshExcerptAction()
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

/* Outline -------------------------------------------------------------------- */

async function outlinePageFromDest(
  pdf: pdfjs.PDFDocumentProxy,
  dest: unknown
): Promise<number | null> {
  let resolved: unknown = dest
  if (typeof resolved === 'string') {
    try {
      resolved = await pdf.getDestination(resolved)
    } catch {
      return null
    }
  }
  if (!Array.isArray(resolved) || resolved.length === 0) return null
  const first = resolved[0] as unknown
  try {
    // Some destinations use a zero-based page number instead of a reference.
    if (typeof first === 'number' && Number.isFinite(first)) {
      return Math.max(1, Math.floor(first) + 1)
    }
    const index = await pdf.getPageIndex(
      first as Parameters<pdfjs.PDFDocumentProxy['getPageIndex']>[0]
    )
    return Math.max(1, index + 1)
  } catch {
    return null
  }
}

type RawOutlineNode = {
  title?: unknown
  dest?: unknown
  url?: unknown
  items?: unknown
}

async function readOutline(pdf: pdfjs.PDFDocumentProxy): Promise<PdfOutlineItem[]> {
  const raw = await pdf.getOutline()
  if (!raw) return []
  let count = 0
  const walk = async (
    nodes: ReadonlyArray<RawOutlineNode>,
    depth: number,
    prefix: string
  ): Promise<PdfOutlineItem[]> => {
    const items: PdfOutlineItem[] = []
    for (let index = 0; index < nodes.length; index += 1) {
      if (count >= MAX_OUTLINE_ITEMS) break
      const node = nodes[index]
      if (!node) continue
      count += 1
      const key = prefix ? `${prefix}.${index}` : String(index)
      const title =
        typeof node.title === 'string' && node.title.trim() ? node.title.trim() : 'Untitled'
      const page = node.dest ? await outlinePageFromDest(pdf, node.dest) : null
      const url = typeof node.url === 'string' && node.url ? node.url : null
      const children =
        depth < MAX_OUTLINE_DEPTH && Array.isArray(node.items)
          ? await walk(node.items as RawOutlineNode[], depth + 1, key)
          : []
      items.push({ key, title, page, url, depth, children })
    }
    return items
  }
  return walk(raw as RawOutlineNode[], 0, '')
}

async function loadOutline(pdf: pdfjs.PDFDocumentProxy): Promise<void> {
  outline.value = []
  nativeOutline.value = []
  outlineExpanded.clear()
  outlineError.value = ''
  outlineLoading.value = true
  outlineScanning.value = false
  outlineBuilt.value = false
  outlineNote.value = ''
  try {
    const items = await readOutline(pdf)
    if (disposed || doc.value !== pdf) return
    nativeOutline.value = items
    outline.value = items
  } catch {
    if (disposed || doc.value !== pdf) return
    outlineError.value = 'COULD NOT READ THE OUTLINE'
  } finally {
    if (!disposed && doc.value === pdf) {
      outlineLoading.value = false
      maybeBuildSyntheticOutline()
    }
  }
}

/**
 * Fallback for PDFs whose own bookmark tree stops early (common in translated /
 * rebuilt documents): scan page text for large-font numbered headings and build
 * a section tree. Only runs when the native outline is clearly incomplete.
 */
async function readSyntheticOutline(
  pdf: pdfjs.PDFDocumentProxy
): Promise<PdfOutlineItem[]> {
  const lines: Array<{ page: number; height: number; text: string }> = []
  const heights = new Map<string, number>()
  const bodyHeights = new Map<string, number>()
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    if (disposed) return []
    const page = await pdf.getPage(pageNumber)
    const content = await page.getTextContent()
    const groups = new Map<
      number,
      { y: number; items: Array<{ str: string; x: number; height: number }> }
    >()
    for (const item of content.items) {
      if (!('str' in item) || typeof item.str !== 'string') continue
      if (!Array.isArray(item.transform)) continue
      const key = Math.round(item.transform[5] / 3)
      const group =
        groups.get(key) ??
        ({
          y: item.transform[5],
          items: [] as Array<{ str: string; x: number; height: number }>
        })
      group.items.push({
        str: item.str,
        x: item.transform[4],
        height: item.height ?? 0
      })
      groups.set(key, group)
    }
    for (const group of groups.values()) {
      const sorted = group.items.sort((a, b) => a.x - b.x)
      const text = sorted
        .map((item) => item.str)
        .join('')
        .replace(/\s+/g, ' ')
        .trim()
      if (!text) continue
      const height = Math.max(...sorted.map((item) => item.height))
      lines.push({ page: pageNumber, height, text })
      const bucket = height.toFixed(1)
      heights.set(bucket, (heights.get(bucket) ?? 0) + 1)
      // Long lines are body text; their mode is a safer base size than every
      // annotation / equation fragment on the page.
      if (text.length >= 16) {
        bodyHeights.set(bucket, (bodyHeights.get(bucket) ?? 0) + 1)
      }
    }
  }
  if (!lines.length) return []

  const bodyBucket =
    [...bodyHeights.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ??
    [...heights.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  const bodyHeight = Number(bodyBucket ?? 10)
  const threshold = bodyHeight * 1.12 + 0.5
  const entries: Array<{ page: number; number: string; title: string }> = []
  const seen = new Set<string>()
  for (const line of lines) {
    if (line.height < threshold || line.text.length > 120) continue
    const match = line.text.match(/^(\d+(?:\.\d+){0,3})[.\s]/)
    if (!match?.[1]) continue
    if (Number(match[1].split('.')[0]) > 100) continue
    const dedupe = `${line.page}|${line.text}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)
    entries.push({ page: line.page, number: match[1], title: line.text })
    if (entries.length >= MAX_OUTLINE_ITEMS) break
  }
  if (!entries.length) return []

  interface DraftNode {
    title: string
    page: number
    parts: number[]
    children: DraftNode[]
  }
  const roots: DraftNode[] = []
  const byPath = new Map<string, DraftNode>()
  const ensure = (parts: number[], page: number): DraftNode => {
    let list = roots
    let path = ''
    let node: DraftNode | null = null
    for (let index = 0; index < parts.length; index += 1) {
      path = path ? `${path}.${parts[index]}` : String(parts[index])
      let next = byPath.get(path)
      if (!next) {
        next = {
          title: index === 0 ? `第 ${parts[0]} 章` : path,
          page,
          parts: parts.slice(0, index + 1),
          children: []
        }
        byPath.set(path, next)
        list.push(next)
      }
      node = next
      list = next.children
    }
    return node as DraftNode
  }
  for (const entry of entries) {
    const parts = entry.number.split('.').map(Number)
    if (!parts.length || parts.some((part) => !Number.isFinite(part))) continue
    const node = ensure(parts, entry.page)
    node.title = entry.title
    node.page = entry.page
  }

  const toItems = (nodes: readonly DraftNode[], depth: number): PdfOutlineItem[] =>
    nodes
      .slice()
      .sort((a, b) => {
        for (let index = 0; index < Math.max(a.parts.length, b.parts.length); index += 1) {
          const diff = (a.parts[index] ?? 0) - (b.parts[index] ?? 0)
          if (diff !== 0) return diff
        }
        return 0
      })
      .map((node) => ({
        key: `auto:${node.parts.join('.')}`,
        title: node.title,
        page: node.page,
        url: null,
        depth,
        children: toItems(node.children, depth + 1)
      }))
  return toItems(roots, 0)
}

/** Keep the native bookmarks, append synthetic chapter roots they do not cover. */
function mergeOutline(
  native: readonly PdfOutlineItem[],
  synthetic: readonly PdfOutlineItem[]
): { items: PdfOutlineItem[]; added: number } {
  if (!synthetic.length) return { items: [...native], added: 0 }
  const nativePages: number[] = []
  const collect = (items: readonly PdfOutlineItem[]): void => {
    for (const item of items) {
      if (item.page !== null) nativePages.push(item.page)
      collect(item.children)
    }
  }
  collect(native)
  const added: PdfOutlineItem[] = []
  for (let index = 0; index < synthetic.length; index += 1) {
    const chapter = synthetic[index]
    if (!chapter) continue
    const start = chapter.page ?? 0
    const next = synthetic[index + 1]?.page ?? Number.POSITIVE_INFINITY
    if (!nativePages.some((page) => page >= start && page < next)) added.push(chapter)
  }
  return { items: [...native, ...added], added: added.length }
}

async function buildSyntheticOutline(): Promise<void> {
  const pdf = doc.value
  if (!pdf || outlineScanning.value || outlineBuilt.value) return
  outlineScanning.value = true
  outlineNote.value = ''
  try {
    let synthetic = syntheticOutlineCache.get(props.fileId)
    if (!synthetic) {
      synthetic = await readSyntheticOutline(pdf)
      if (disposed || doc.value !== pdf) return
      syntheticOutlineCache.set(props.fileId, synthetic)
      while (syntheticOutlineCache.size > SYNTHETIC_OUTLINE_CACHE_LIMIT) {
        const oldest = syntheticOutlineCache.keys().next().value
        if (!oldest) break
        syntheticOutlineCache.delete(oldest)
      }
    }
    if (disposed || doc.value !== pdf) return
    outlineBuilt.value = true
    const merged = mergeOutline(nativeOutline.value, synthetic)
    outline.value = merged.items
    if (merged.added > 0) {
      outlineNote.value =
        'PDF BOOKMARKS ARE INCOMPLETE — LATER CHAPTERS BUILT FROM PAGE HEADINGS'
    }
  } catch {
    if (disposed || doc.value !== pdf) return
    outlineBuilt.value = true
    outlineNote.value = 'COULD NOT BUILD SECTIONS FROM PAGE HEADINGS'
  } finally {
    if (!disposed && doc.value === pdf) outlineScanning.value = false
  }
}

function maybeBuildSyntheticOutline(): void {
  if (outlineLoading.value) return
  if (!outlineOpen.value || outlineBuilt.value || outlineScanning.value) return
  if (!outlineNeedsScan.value || !doc.value) return
  void buildSyntheticOutline()
}

function outlineAncestors(key: string): string[] {
  const parts = key.split('.')
  const ancestors: string[] = []
  for (let length = 1; length < parts.length; length += 1) {
    ancestors.push(parts.slice(0, length).join('.'))
  }
  return ancestors
}

function toggleOutline(key: string): void {
  if (outlineExpanded.has(key)) outlineExpanded.delete(key)
  else outlineExpanded.add(key)
}

function activateOutline(item: PdfOutlineItem): void {
  for (const key of outlineAncestors(item.key)) outlineExpanded.add(key)
  if (item.page !== null) {
    goToPage(item.page)
    return
  }
  if (item.url) {
    void openExternalUrl(item.url)
    return
  }
  if (item.children.length) toggleOutline(item.key)
}

function zoomBy(factor: number): void {
  const anchor = captureScrollAnchor()
  fit.value = 'custom'
  scale.value = clampScale(scale.value * factor)
  resetRendered()
  writeState()
  void nextTick(() => {
    restoreScrollAnchor(anchor)
    updateVisible()
  })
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
  imageRegionCache.clear()
  focusMarks.value = {}
  const previous = doc.value
  doc.value = null
  if (previous) void previous.destroy().catch(() => undefined)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  outline.value = []
  nativeOutline.value = []
  outlineExpanded.clear()
  outlineError.value = ''
  outlineLoading.value = false
  outlineScanning.value = false
  outlineBuilt.value = false
  outlineNote.value = ''
  docPages.value = 0
  excerptAction.value = null
  excerptCandidate = null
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
    docPages.value = pdf.numPages
    void loadOutline(pdf)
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
    applyFit(state.fit === 'custom' ? state.scale : undefined, false)
    await nextTick()
    goToPage(Math.min(Math.max(1, restorePage), Math.max(1, pdf.numPages)), false)
    updateVisible()
    const pendingFocus = pendingExcerptFocus
    pendingExcerptFocus = null
    if (pendingFocus && !disposed) {
      await nextTick()
      applyExcerptFocus(pendingFocus)
    }
  } catch (loadError) {
    loading.value = false
    pendingExcerptFocus = null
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

/* PDF excerpt creation ------------------------------------------------------ */

function selectionPageRects(range: Range): PdfExcerptPage[] {
  const clientRects = Array.from(range.getClientRects()).filter(
    (rect) => rect.width > 0.5 && rect.height > 0.5
  )
  if (!clientRects.length) return []
  const pages: PdfExcerptPage[] = []
  for (let index = 0; index < canvases.value.length; index += 1) {
    const sheet = canvases.value[index]?.parentElement
    if (!sheet) continue
    const sheetRect = sheet.getBoundingClientRect()
    if (sheetRect.width <= 0 || sheetRect.height <= 0) continue
    let minLeft = Number.POSITIVE_INFINITY
    let minTop = Number.POSITIVE_INFINITY
    let maxRight = Number.NEGATIVE_INFINITY
    let maxBottom = Number.NEGATIVE_INFINITY
    for (const rect of clientRects) {
      const left = Math.max(rect.left, sheetRect.left)
      const top = Math.max(rect.top, sheetRect.top)
      const right = Math.min(rect.right, sheetRect.right)
      const bottom = Math.min(rect.bottom, sheetRect.bottom)
      if (right - left < 0.5 || bottom - top < 0.5) continue
      minLeft = Math.min(minLeft, left)
      minTop = Math.min(minTop, top)
      maxRight = Math.max(maxRight, right)
      maxBottom = Math.max(maxBottom, bottom)
    }
    if (!Number.isFinite(minLeft)) continue
    const normalized = normalizePdfExcerptRect([
      (minLeft - sheetRect.left) / sheetRect.width,
      (minTop - sheetRect.top) / sheetRect.height,
      (maxRight - minLeft) / sheetRect.width,
      (maxBottom - minTop) / sheetRect.height
    ])
    if (normalized) pages.push({ page: index + 1, rect: normalized })
  }
  return pages
}

function captureExcerptSelection(): PdfExcerptData | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const element = scroller.value
  if (!element) return null
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) {
    return null
  }
  const text = normalizePdfExcerptText(selection.toString())
  if (!text) return null
  const pages = selectionPageRects(range)
  if (!pages.length) return null
  return sanitizePdfExcerptData({
    fileId: props.fileId,
    title: props.title,
    pages,
    text
  })
}

/**
 * The region check samples the image pixels under the selection, so a page
 * scan or a figure image with a blank paper margin does not reject a text
 * excerpt. Only overlapping non-background image content counts.
 */
async function excerptHasImages(data: PdfExcerptData): Promise<boolean | null> {
  const pdf = doc.value
  if (!pdf) return null
  for (const entry of data.pages) {
    let regions = imageRegionCache.get(entry.page)
    if (!regions) {
      try {
        const page = await pdf.getPage(entry.page)
        regions = await collectPdfPageImageRegions(page)
      } catch (inspectError) {
        console.warn('[ditto] PDF excerpt image inspection failed', inspectError)
        return null
      }
      imageRegionCache.set(entry.page, regions)
    }
    for (const region of regions) {
      const hasContent = await region.hasContentIn(entry.rect)
      if (hasContent === null) return null
      if (hasContent) return true
    }
  }
  return false
}

function refreshExcerptAction(): void {
  excerptAction.value = null
  if (
    !markdownTargetAvailable.value ||
    !selectionInsideViewer ||
    loading.value ||
    error.value ||
    outlineOpen.value
  ) {
    return
  }
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return
  const range = selection.getRangeAt(0)
  const element = scroller.value
  const rootElement = root.value
  if (!element || !rootElement) return
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) {
    return
  }
  if (!selection.toString().trim()) return
  const rects = Array.from(range.getClientRects()).filter(
    (rect) => rect.width > 0.5 && rect.height > 0.5
  )
  const anchor = rects.length ? rects[rects.length - 1] : range.getBoundingClientRect()
  if (anchor.width <= 0 || anchor.height <= 0) return
  const rootRect = rootElement.getBoundingClientRect()
  const above = anchor.top - 10 - rootRect.top
  const below = above < 84
  const left = Math.min(Math.max(anchor.right, rootRect.left + 112), rootRect.right - 8)
  excerptAction.value = {
    left: left - rootRect.left,
    top: (below ? anchor.bottom + 10 : anchor.top - 10) - rootRect.top,
    below
  }
}

function scheduleExcerptAction(delay = 120): void {
  if (excerptActionTimer) clearTimeout(excerptActionTimer)
  excerptActionTimer = setTimeout(() => {
    excerptActionTimer = null
    refreshExcerptAction()
  }, delay)
}

/** Captured on mousedown so the selection survives the action's click. */
function beginExcerptSelection(): void {
  excerptCandidate = captureExcerptSelection()
}

async function createExcerpt(): Promise<void> {
  if (excerptBusy.value || Date.now() - lastExcerptAt < 350) return
  const data = excerptCandidate ?? captureExcerptSelection()
  excerptCandidate = null
  if (!data) return
  excerptBusy.value = true
  try {
    const hasImages = await excerptHasImages(data)
    if (hasImages === null) {
      notify({
        level: 'warning',
        title: 'PDF EXCERPT FAILED',
        message: 'Could not inspect the selected PDF content.',
        source: 'NOTES'
      })
      return
    }
    if (hasImages) {
      notify({
        level: 'warning',
        title: 'PDF EXCERPT FAILED',
        message: 'The selection includes an image. Only text and formulas can be excerpted.',
        source: 'NOTES'
      })
      return
    }
    lastExcerptAt = Date.now()
    emit('excerpt', data)
  } finally {
    excerptBusy.value = false
  }
}

function focusMarkStyle(rect: PdfExcerptRect): CSSProperties {
  return {
    left: `${rect[0] * 100}%`,
    top: `${rect[1] * 100}%`,
    width: `${rect[2] * 100}%`,
    height: `${rect[3] * 100}%`
  }
}

function applyExcerptFocus(data: PdfExcerptData): boolean {
  const pdf = doc.value
  if (!pdf || !sizes.value.length) return false
  const pages = data.pages.filter(
    (entry) => entry.page >= 1 && entry.page <= sizes.value.length
  )
  if (!pages.length) return false
  const marks: Record<number, PdfExcerptRect> = {}
  for (const entry of pages) marks[entry.page] = entry.rect
  focusMarks.value = marks
  outlineOpen.value = false
  const first = pages[0]
  const element = scroller.value
  const host = pageHosts.value[first.page - 1]
  if (!element || !host) return false
  const targetTop =
    host.offsetTop + first.rect[1] * host.offsetHeight - element.clientHeight * 0.25
  element.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' })
  currentPage.value = first.page
  scheduleWriteState()
  void nextTick(() => updateVisible())
  return true
}

async function focusExcerpt(data: PdfExcerptData): Promise<boolean> {
  const clean = sanitizePdfExcerptData(data)
  if (!clean) return false
  if (error.value) return false
  if (loading.value || !doc.value || !sizes.value.length) {
    pendingExcerptFocus = clean
    return true
  }
  await nextTick()
  return applyExcerptFocus(clean)
}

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
  if (!inside && !selectionInsideViewer) {
    if (excerptAction.value) scheduleExcerptAction(0)
    return
  }
  selectionInsideViewer = inside
  schedulePublish(180)
  scheduleExcerptAction(120)
}

watch(currentPage, () => publishViewState())
watch(pageCount, () => publishViewState())
watch(() => props.focused, () => publishViewState())

function scrollActiveOutlineIntoView(): void {
  const key = activeOutlineKey.value
  if (!key) return
  void nextTick(() => {
    const target = outlineBody.value?.querySelector<HTMLElement>(
      `[data-outline-key="${key}"]`
    )
    target?.scrollIntoView({ block: 'nearest' })
  })
}

watch(activeOutlineKey, () => {
  if (outlineOpen.value) scrollActiveOutlineIntoView()
})
watch(outlineOpen, (open) => {
  if (!open) return
  maybeBuildSyntheticOutline()
  scrollActiveOutlineIntoView()
})
watch(markdownTargetAvailable, () => scheduleExcerptAction(0))
watch(outlineOpen, () => scheduleExcerptAction(0))

onMounted(() => {
  void load()
  document.addEventListener('selectionchange', onSelectionChange)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (fit.value !== 'custom') applyFit()
      else updateVisible()
      scheduleExcerptAction(60)
    })
    if (scroller.value) resizeObserver.observe(scroller.value)
  }
})

onBeforeUnmount(() => {
  disposed = true
  if (scrollFrame) cancelAnimationFrame(scrollFrame)
  if (saveTimer) clearTimeout(saveTimer)
  if (publishTimer) clearTimeout(publishTimer)
  if (excerptActionTimer) clearTimeout(excerptActionTimer)
  publishTimer = null
  excerptActionTimer = null
  excerptCandidate = null
  document.removeEventListener('selectionchange', onSelectionChange)
  resizeObserver?.disconnect()
  resizeObserver = null
  removeNotesPdfView(contextPanelId.value)
  cleanupDocument()
})

defineExpose({ focusExcerpt })
</script>

<template>
  <div ref="root" class="notes-pdf">
    <div class="notes-pdf__bar">
      <button
        type="button"
        class="notes-pdf__outline-open"
        :class="{ 'is-active': outlineOpen }"
        :aria-expanded="outlineOpen"
        aria-label="Table of contents"
        title="Table of contents"
        @click="outlineOpen = !outlineOpen"
      >
        <ListTree :size="13" :stroke-width="1.8" />
      </button>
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

    <button
      v-if="outlineOpen"
      type="button"
      class="notes-pdf__scrim"
      aria-label="Close outline"
      @click="outlineOpen = false"
    />
    <aside v-if="outlineOpen" class="notes-outline notes-pdf__outline" aria-label="PDF outline">
      <header class="notes-outline__head">
        <div class="notes-outline__title">
          OUTLINE
          <small>{{ outlineCount }}</small>
        </div>
        <button
          type="button"
          class="notes-pdf__outline-close"
          title="Close outline"
          aria-label="Close outline"
          @click="outlineOpen = false"
        >
          <X :size="13" :stroke-width="1.8" />
        </button>
      </header>
      <div ref="outlineBody" class="notes-outline__body">
        <p v-if="outlineLoading || loading" class="notes-pdf__outline-state">
          LOADING OUTLINE…
        </p>
        <p v-else-if="outlineError" class="notes-pdf__outline-state is-error">
          {{ outlineError }}
        </p>
        <template v-else>
          <p v-if="outlineScanning" class="notes-pdf__outline-state">
            SCANNING PAGE HEADINGS…
          </p>
          <p v-else-if="outlineNote" class="notes-pdf__outline-note">{{ outlineNote }}</p>
          <p
            v-if="outlineRows.length === 0 && !outlineScanning"
            class="notes-outline__empty"
          >
            NO OUTLINE IN THIS PDF
          </p>
          <template v-else-if="outlineRows.length > 0">
            <div
              v-for="row in outlineRows"
            :key="row.item.key"
            class="notes-pdf__outline-row"
            :style="{ paddingLeft: `${row.item.depth * 14}px` }"
          >
            <button
              v-if="row.hasChildren"
              type="button"
              class="notes-pdf__outline-toggle"
              :aria-expanded="row.expanded"
              :title="row.expanded ? 'Collapse' : 'Expand'"
              @click="toggleOutline(row.item.key)"
            >
              <ChevronDown v-if="row.expanded" :size="12" :stroke-width="1.8" />
              <ChevronRight v-else :size="12" :stroke-width="1.8" />
            </button>
            <span v-else class="notes-pdf__outline-spacer" />
            <button
              type="button"
              class="notes-outline__item notes-pdf__outline-item"
              :class="{ 'is-active': activeOutlineKey === row.item.key }"
              :data-outline-key="row.item.key"
              :title="row.item.title"
              @click="activateOutline(row.item)"
            >
              <span class="notes-outline__text">{{ row.item.title }}</span>
              <span v-if="row.item.page" class="notes-pdf__outline-page">
                p.{{ row.item.page }}
              </span>
            </button>
          </div>
          </template>
        </template>
      </div>
    </aside>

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
            <div
              v-if="focusMarks[index + 1]"
              class="notes-pdf__focus-marks"
              aria-hidden="true"
            >
              <div
                class="notes-pdf__focus-mark"
                :style="focusMarkStyle(focusMarks[index + 1])"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <UiButton
      v-if="excerptAction && !outlineOpen && !loading && !error"
      class="notes-pdf__excerpt-action"
      :class="{ 'is-below': excerptAction.below }"
      :style="{ left: `${excerptAction.left}px`, top: `${excerptAction.top}px` }"
      size="xs"
      :disabled="excerptBusy"
      :aria-busy="excerptBusy"
      aria-label="Create PDF excerpt in Markdown"
      title="Create PDF excerpt in Markdown"
      @mousedown.prevent="beginExcerptSelection"
      @click.stop="createExcerpt"
    >
      <TextQuote :size="13" :stroke-width="1.8" />
      EXCERPT
    </UiButton>
  </div>
</template>
