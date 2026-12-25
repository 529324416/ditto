import * as pdfjs from 'pdfjs-dist'
import {
  normalizePdfExcerptRect,
  type PdfExcerptRect
} from '@shared/notes-pdf-excerpt'

type Matrix = [number, number, number, number, number, number]

interface PixelSource {
  width: number
  height: number
  channels: 3 | 4
  data: Uint8ClampedArray
}

interface ImageSource {
  pixels(): Promise<PixelSource | null>
}

export interface PdfPageImageRegion {
  /** Page-normalized bounds of the painted image. */
  rect: PdfExcerptRect
  /**
   * True only when the image has visible content inside the selection. A large
   * page-scan / figure image can cover the selection with blank paper; those
   * blank pixels must not reject a text excerpt.
   */
  hasContentIn(selection: PdfExcerptRect): Promise<boolean | null>
}

const MAX_ANALYSIS_EDGE = 4096
const BACKGROUND_LUMINANCE = 215
const BACKGROUND_STDDEV = 12
const BACKGROUND_CHROMA = 24
const PIXEL_SAMPLE_LIMIT = 4_000_000

function readMatrix(value: unknown): Matrix | null {
  if (!Array.isArray(value) || value.length !== 6) return null
  const matrix = value.map((entry) => Number(entry))
  return matrix.every((entry) => Number.isFinite(entry))
    ? (matrix as Matrix)
    : null
}

function multiply(left: Matrix, right: unknown): Matrix {
  const matrix = readMatrix(right)
  if (!matrix) return left
  return pdfjs.Util.transform(left, matrix) as Matrix
}

function unitRect(matrix: Matrix, width: number, height: number): PdfExcerptRect | null {
  if (!width || !height) return null
  const [minX, minY, maxX, maxY] = pdfjs.Util.getAxialAlignedBoundingBox(
    [0, 0, 1, 1],
    matrix
  ) as number[]
  return normalizePdfExcerptRect([
    minX / width,
    minY / height,
    (maxX - minX) / width,
    (maxY - minY) / height
  ])
}

function rectsOverlap(left: PdfExcerptRect, right: PdfExcerptRect): boolean {
  const epsilon = 0.000001
  return (
    left[0] + left[2] > right[0] + epsilon &&
    right[0] + right[2] > left[0] + epsilon &&
    left[1] + left[3] > right[1] + epsilon &&
    right[1] + right[3] > left[1] + epsilon
  )
}

function asUint8ClampedArray(value: unknown): Uint8ClampedArray | null {
  if (value instanceof Uint8ClampedArray) return value
  if (value instanceof ArrayBuffer) return new Uint8ClampedArray(value)
  if (ArrayBuffer.isView(value)) {
    return new Uint8ClampedArray(value.buffer, value.byteOffset, value.byteLength)
  }
  return null
}

function channelsFor(kind: unknown, dataLength: number, width: number, height: number): 3 | 4 | null {
  const numericKind = Number(kind)
  if (numericKind === pdfjs.ImageKind.RGBA_32BPP) return 4
  if (numericKind === pdfjs.ImageKind.RGB_24BPP) return 3
  const pixels = width * height
  if (dataLength >= pixels * 4) return 4
  if (dataLength >= pixels * 3) return 3
  return null
}

function createCanvas(
  width: number,
  height: number
): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')
      if (context) return context
    } catch {
      // Fall through to a DOM canvas.
    }
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas.getContext('2d')
  }
  return null
}

function drawToPixels(image: unknown): PixelSource | null {
  if (!image || typeof image !== 'object') return null
  const record = image as Record<string, unknown>
  const naturalWidth = Number(record.naturalWidth)
  const naturalHeight = Number(record.naturalHeight)
  const sourceWidth = naturalWidth > 0 ? naturalWidth : Number(record.width)
  const sourceHeight = naturalHeight > 0 ? naturalHeight : Number(record.height)
  if (
    !Number.isFinite(sourceWidth) ||
    !Number.isFinite(sourceHeight) ||
    sourceWidth <= 0 ||
    sourceHeight <= 0
  ) {
    return null
  }
  const scale = Math.min(1, MAX_ANALYSIS_EDGE / Math.max(sourceWidth, sourceHeight))
  const canvasWidth = Math.max(1, Math.round(sourceWidth * scale))
  const canvasHeight = Math.max(1, Math.round(sourceHeight * scale))
  const context = createCanvas(canvasWidth, canvasHeight)
  if (!context) return null
  try {
    context.drawImage(image as CanvasImageSource, 0, 0, canvasWidth, canvasHeight)
    const imageData = context.getImageData(0, 0, canvasWidth, canvasHeight)
    return {
      width: imageData.width,
      height: imageData.height,
      channels: 4,
      data: imageData.data
    }
  } catch {
    return null
  }
}

function readPixels(image: unknown): PixelSource | null {
  if (!image || typeof image !== 'object') return null
  const record = image as Record<string, unknown>
  if (record.bitmap) return drawToPixels(record.bitmap)
  if (typeof ImageData !== 'undefined' && image instanceof ImageData) {
    return {
      width: image.width,
      height: image.height,
      channels: 4,
      data: image.data
    }
  }
  const data = asUint8ClampedArray(record.data)
  const width = Math.round(Number(record.width))
  const height = Math.round(Number(record.height))
  if (data && width > 0 && height > 0) {
    const channels = channelsFor(record.kind, data.length, width, height)
    if (channels) return { width, height, channels, data }
    return null
  }
  return drawToPixels(image)
}

async function readPageObject(
  page: pdfjs.PDFPageProxy,
  objectId: string
): Promise<unknown | null> {
  const stores = [page.objs, page.commonObjs]
  for (const store of stores) {
    if (!store.has(objectId)) continue
    try {
      return store.get(objectId)
    } catch {
      // The object is still resolving; wait for the callback below.
    }
  }
  return await new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve(null)
    }, 3000)
    const finish = (value: unknown): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value ?? null)
    }
    for (const store of stores) {
      try {
        store.get(objectId, (value: unknown) => finish(value))
      } catch {
        // Keep the other store's callback alive.
      }
    }
  })
}

function createImageSource(load: () => Promise<unknown | null>): ImageSource {
  let pixels: Promise<PixelSource | null> | null = null
  return {
    pixels() {
      if (!pixels) {
        pixels = Promise.resolve()
          .then(load)
          .then((image) => (image ? readPixels(image) : null))
          .catch(() => null)
      }
      return pixels
    }
  }
}

function samplePixels(
  pixels: PixelSource,
  minU: number,
  minV: number,
  maxU: number,
  maxV: number
): boolean {
  const x0 = Math.max(0, Math.floor(minU * pixels.width))
  const y0 = Math.max(0, Math.floor(minV * pixels.height))
  const x1 = Math.min(pixels.width, Math.ceil(maxU * pixels.width))
  const y1 = Math.min(pixels.height, Math.ceil(maxV * pixels.height))
  if (x1 <= x0 || y1 <= y0) return false
  const area = (x1 - x0) * (y1 - y0)
  const step =
    area > PIXEL_SAMPLE_LIMIT ? Math.ceil(Math.sqrt(area / PIXEL_SAMPLE_LIMIT)) : 1
  let count = 0
  let luminanceSum = 0
  let luminanceSquares = 0
  let chromaSum = 0
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const offset = (y * pixels.width + x) * pixels.channels
      const red = pixels.data[offset] ?? 0
      const green = pixels.data[offset + 1] ?? 0
      const blue = pixels.data[offset + 2] ?? 0
      const alpha = pixels.channels === 4 ? pixels.data[offset + 3] ?? 0 : 255
      if (alpha <= 8) continue
      const luminance = 0.299 * red + 0.587 * green + 0.114 * blue
      luminanceSum += luminance
      luminanceSquares += luminance * luminance
      chromaSum += Math.max(red, green, blue) - Math.min(red, green, blue)
      count += 1
    }
  }
  if (!count) return false
  const mean = luminanceSum / count
  const variance = Math.max(0, luminanceSquares / count - mean * mean)
  const stddev = Math.sqrt(variance)
  const meanChroma = chromaSum / count
  const background =
    mean >= BACKGROUND_LUMINANCE &&
    stddev <= BACKGROUND_STDDEV &&
    meanChroma <= BACKGROUND_CHROMA
  return !background
}

async function imageRegionHasContent(
  selection: PdfExcerptRect,
  placement: Matrix,
  pageWidth: number,
  pageHeight: number,
  source: ImageSource
): Promise<boolean | null> {
  const inverse = pdfjs.Util.inverseTransform(placement) as number[]
  if (inverse.length !== 6 || !inverse.every(Number.isFinite)) return null
  const x = selection[0] * pageWidth
  const y = selection[1] * pageHeight
  const width = selection[2] * pageWidth
  const height = selection[3] * pageHeight
  const corners: Array<[number, number]> = [
    [x, y],
    [x + width, y],
    [x, y + height],
    [x + width, y + height]
  ]
  let minU = Number.POSITIVE_INFINITY
  let minV = Number.POSITIVE_INFINITY
  let maxU = Number.NEGATIVE_INFINITY
  let maxV = Number.NEGATIVE_INFINITY
  for (const corner of corners) {
    const [u, v] = pdfjs.Util.applyTransform(corner, inverse)
    minU = Math.min(minU, u)
    minV = Math.min(minV, v)
    maxU = Math.max(maxU, u)
    maxV = Math.max(maxV, v)
  }
  const clippedMinU = Math.max(0, minU)
  const clippedMinV = Math.max(0, minV)
  const clippedMaxU = Math.min(1, maxU)
  const clippedMaxV = Math.min(1, maxV)
  if (clippedMaxU <= clippedMinU || clippedMaxV <= clippedMinV) return false
  const pixels = await source.pixels()
  if (!pixels) return null
  return samplePixels(pixels, clippedMinU, clippedMinV, clippedMaxU, clippedMaxV)
}

/**
 * Collects every painted image XObject / inline image with its placement and a
 * lazy pixel source. The operator list is walked with its save / restore / form
 * transform stack so repeated images and images inside Form XObjects keep their
 * position.
 *
 * Stencil image masks are intentionally not included: PDF engines also use them
 * for Type3 glyphs and formula glyphs, so treating every mask as a picture would
 * reject ordinary text selections. Annotations are disabled in the operator
 * list; an annotation image is not part of the page text selection.
 *
 * The region check later samples the image pixels under the selection. A large
 * page-scan / figure image can cover a text selection with blank paper; only
 * overlapping non-background pixels count as an image. This keeps text excerpts
 * working on scanned books while still rejecting real figures and photos.
 */
export async function collectPdfPageImageRegions(
  page: pdfjs.PDFPageProxy
): Promise<PdfPageImageRegion[]> {
  const viewport = page.getViewport({ scale: 1 })
  const pageWidth = viewport.width
  const pageHeight = viewport.height
  const initial = readMatrix(viewport.transform)
  if (!initial || !pageWidth || !pageHeight) return []

  const operatorList = await page.getOperatorList({
    annotationMode: pdfjs.AnnotationMode.DISABLE
  })
  const { fnArray, argsArray } = operatorList
  const { OPS } = pdfjs
  const regions: PdfPageImageRegion[] = []
  const stack: Matrix[] = []
  const objectSources = new Map<string, ImageSource>()
  const dataSources = new WeakMap<object, ImageSource>()
  let ctm = initial

  const push = (): void => {
    stack.push(ctm)
  }
  const pop = (): void => {
    ctm = stack.pop() ?? ctm
  }
  const objectSource = (value: unknown): ImageSource => {
    if (typeof value === 'string') {
      const existing = objectSources.get(value)
      if (existing) return existing
      const source = createImageSource(() => readPageObject(page, value))
      objectSources.set(value, source)
      return source
    }
    return dataSource(value)
  }
  const dataSource = (value: unknown): ImageSource => {
    if (value && typeof value === 'object') {
      const existing = dataSources.get(value)
      if (existing) return existing
      const source = createImageSource(() => Promise.resolve(value))
      dataSources.set(value, source)
      return source
    }
    return createImageSource(() => Promise.resolve(value))
  }
  const addRegion = (matrix: Matrix, source: ImageSource): void => {
    const rect = unitRect(matrix, pageWidth, pageHeight)
    if (!rect) return
    const placement: Matrix = [...matrix] as Matrix
    regions.push({
      rect,
      async hasContentIn(selection) {
        if (!rectsOverlap(selection, rect)) return false
        return await imageRegionHasContent(
          selection,
          placement,
          pageWidth,
          pageHeight,
          source
        )
      }
    })
  }
  const repeatPositions = (value: unknown): number[] => {
    if (Array.isArray(value)) return value.map((entry) => Number(entry))
    if (ArrayBuffer.isView(value)) {
      return Array.from(value as unknown as ArrayLike<number>, (entry) => Number(entry))
    }
    return []
  }

  for (let index = 0; index < fnArray.length; index += 1) {
    const fn = fnArray[index]
    const args = (argsArray[index] ?? []) as unknown[]

    if (fn === OPS.save) {
      push()
      continue
    }
    if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd || fn === OPS.endGroup) {
      pop()
      continue
    }
    if (fn === OPS.transform) {
      ctm = multiply(ctm, args)
      continue
    }
    if (fn === OPS.paintFormXObjectBegin) {
      push()
      ctm = multiply(ctm, args[0])
      continue
    }
    if (fn === OPS.beginGroup) {
      // Group content keeps the outer transform; group.matrix only shapes the
      // group's clip box, which is irrelevant to an approximate image bound.
      push()
      continue
    }
    if (fn === OPS.paintImageXObject) {
      addRegion(ctm, objectSource(args[0]))
      continue
    }
    if (fn === OPS.paintInlineImageXObject) {
      addRegion(ctm, dataSource(args[0]))
      continue
    }
    if (fn === OPS.paintImageXObjectRepeat) {
      const source = objectSource(args[0])
      const scaleX = Number(args[1])
      const scaleY = Number(args[2])
      const positions = repeatPositions(args[3])
      if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) continue
      for (let position = 0; position + 1 < positions.length; position += 2) {
        const x = positions[position]
        const y = positions[position + 1]
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue
        addRegion(multiply(ctm, [scaleX, 0, 0, scaleY, x, y]), source)
      }
      continue
    }
    if (fn === OPS.paintInlineImageXObjectGroup) {
      const source = dataSource(args[0])
      const map = Array.isArray(args[1]) ? args[1] : []
      for (const entry of map) {
        if (!entry || typeof entry !== 'object') continue
        const transform = (entry as { transform?: unknown }).transform
        const matrix = readMatrix(transform)
        if (matrix) addRegion(multiply(ctm, matrix), source)
      }
    }
  }

  return regions
}
