import { computed, reactive } from 'vue'

const STORAGE_KEY = 'ditto:techwear:backdrop'
const MAX_INPUT_BYTES = 30 * 1024 * 1024
const MAX_STORED_CHARS = 3_500_000
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const ENCODE_ATTEMPTS = [
  { side: 1920, quality: 0.86 },
  { side: 1440, quality: 0.8 },
  { side: 1280, quality: 0.72 }
] as const

export interface TechwearBackdropState {
  dataUrl: string | null
  name: string | null
  error: string
}

interface StoredBackdrop {
  dataUrl: string
  name: string
}

function readStored(): StoredBackdrop | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredBackdrop>
    if (typeof parsed.dataUrl !== 'string' || !parsed.dataUrl.startsWith('data:image/')) {
      return null
    }
    return {
      dataUrl: parsed.dataUrl,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : 'CUSTOM BACKDROP'
    }
  } catch {
    return null
  }
}

const stored = readStored()

export const state = reactive<TechwearBackdropState>({
  dataUrl: stored?.dataUrl ?? null,
  name: stored?.name ?? null,
  error: ''
})

export const hasBackdrop = computed(() => Boolean(state.dataUrl))

export const backdropStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = {}
  if (state.dataUrl) style['--tw-custom-backdrop'] = `url("${state.dataUrl}")`
  return style
})

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result)
      else reject(new Error('BACKDROP READ FAILED'))
    }
    reader.onerror = () => reject(new Error('BACKDROP READ FAILED'))
    reader.readAsDataURL(file)
  })
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('BACKDROP DECODE FAILED'))
    image.src = src
  })
}

/**
 * Screenshots from modern image models are often 2–4K. Downscale and re-encode
 * before hitting localStorage; a 1920px WebP is plenty for a 1440×920 window
 * and avoids both the quota cliff and slow CSS data-URL parsing.
 */
async function encodeBackdrop(
  file: File,
  maxSide: number,
  quality: number
): Promise<string> {
  const raw = await fileToDataUrl(file)
  const image = await loadImage(raw)
  const sourceWidth = image.naturalWidth || image.width
  const sourceHeight = image.naturalHeight || image.height
  if (!sourceWidth || !sourceHeight) throw new Error('BACKDROP DECODE FAILED')

  const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight))
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('BACKDROP ENCODE FAILED')
  context.drawImage(image, 0, 0, width, height)

  let dataUrl = canvas.toDataURL('image/webp', quality)
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality)
  }
  return dataUrl
}

export async function setBackdrop(file: File): Promise<void> {
  state.error = ''
  if (!ALLOWED_TYPES.has(file.type)) {
    state.error = 'USE PNG / JPG / JPEG / WEBP'
    return
  }
  if (file.size > MAX_INPUT_BYTES) {
    state.error = 'IMAGE MUST BE UNDER 30 MB'
    return
  }

  let lastError = ''
  for (const attempt of ENCODE_ATTEMPTS) {
    try {
      const dataUrl = await encodeBackdrop(file, attempt.side, attempt.quality)
      if (dataUrl.length > MAX_STORED_CHARS) {
        lastError = 'IMAGE IS STILL TOO LARGE FOR LOCAL STORAGE'
        continue
      }
      const next: StoredBackdrop = {
        dataUrl,
        name: file.name || 'CUSTOM BACKDROP'
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      state.dataUrl = next.dataUrl
      state.name = next.name
      return
    } catch (error) {
      lastError =
        error instanceof Error && error.message === 'BACKDROP DECODE FAILED'
          ? 'UNSUPPORTED OR DAMAGED IMAGE'
          : 'LOCAL STORAGE IS FULL OR UNAVAILABLE'
    }
  }

  state.error = lastError || 'IMAGE TOO LARGE FOR LOCAL STORAGE'
}

export function clearBackdrop(): void {
  state.error = ''
  state.dataUrl = null
  state.name = null
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // A missing localStorage entry is equivalent to the default backdrop.
  }
}

export function useTechwearBackdrop(): {
  state: typeof state
  hasBackdrop: typeof hasBackdrop
  backdropStyle: typeof backdropStyle
  setBackdrop: typeof setBackdrop
  clearBackdrop: typeof clearBackdrop
} {
  return {
    state,
    hasBackdrop,
    backdropStyle,
    setBackdrop,
    clearBackdrop
  }
}
