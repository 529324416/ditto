import { BrowserWindow } from 'electron'

/** A hung decode must not block the rest of the thumbnail scan. */
const RENDER_TIMEOUT_MS = 20_000

const PNG_DATA_URL_PREFIX = 'data:image/png;base64,'

/**
 * Preview script executed inside the hidden window. It is kept as a string so
 * the main-process bundle does not need DOM typings; it only touches DOM APIs
 * when it actually runs in the renderer.
 */
const RENDER_SCRIPT = `(async (args) => {
  const draw = (source, width, height) => {
    const scale = Math.min(1, args.maxSize / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('2d canvas unavailable')
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  }

  if (args.kind === 'image') {
    const image = new Image()
    // The ditto-file protocol answers with Access-Control-Allow-Origin, so an
    // anonymous CORS load keeps the canvas origin-clean and toDataURL() usable.
    image.crossOrigin = 'anonymous'
    image.decoding = 'sync'
    await new Promise((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('image decode failed'))
      image.src = args.url
    })
    if (!image.naturalWidth || !image.naturalHeight) {
      throw new Error('image has no pixels')
    }
    return draw(image, image.naturalWidth, image.naturalHeight)
  }

  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = args.url
  await new Promise((resolve, reject) => {
    video.onloadeddata = () => resolve()
    video.onerror = () => reject(new Error('video decode failed'))
  })
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error('video has no pixels')
  }
  return draw(video, video.videoWidth, video.videoHeight)
})`

interface ThumbnailRequest {
  url: string
  kind: 'image' | 'video'
  maxSize: number
}

/**
 * Electron serializes a renderer-side exception as a plain object, which
 * `console.warn(…, error)` prints as `{}`. Keep the useful fields readable.
 */
function describeThumbnailError(error: unknown): string {
  if (error instanceof Error) return error.stack ?? error.message
  if (error && typeof error === 'object') {
    const record = error as { name?: unknown; message?: unknown }
    if (typeof record.message === 'string') {
      return `${typeof record.name === 'string' ? record.name : 'Error'}: ${record.message}`
    }
    try {
      return JSON.stringify(error)
    } catch {
      return String(error)
    }
  }
  return String(error)
}

/**
 * Renders raster previews for formats that `nativeImage` and the OS thumbnail
 * provider do not handle reliably: WebP / GIF / AVIF images and the first frame
 * of a video. Chromium already ships every decoder Ditto needs, so the store
 * keeps using the same `createThumbnail` contract and this helper only swaps the
 * decode engine.
 *
 * A single hidden window is reused for every file. Renders are serialized
 * because the scan itself is serialized and a shared window cannot decode two
 * media documents at once.
 */
export class FilesThumbnailer {
  private window: BrowserWindow | null = null
  private ready: Promise<void> | null = null
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly maxSize: number,
    private readonly fileUrl: (fileId: string) => string
  ) {}

  render(fileId: string, kind: 'image' | 'video'): Promise<Buffer | null> {
    const task = this.queue.then(() => this.renderFile(fileId, kind))
    this.queue = task.then(
      () => undefined,
      () => undefined
    )
    return task
  }

  dispose(): void {
    this.closeWindow()
  }

  private async renderFile(fileId: string, kind: 'image' | 'video'): Promise<Buffer | null> {
    try {
      const window = await this.ensureWindow()
      const request: ThumbnailRequest = {
        url: this.fileUrl(fileId),
        kind,
        maxSize: this.maxSize
      }
      const result = await this.evaluate(window, `${RENDER_SCRIPT}(${JSON.stringify(request)})`)
      if (typeof result !== 'string' || !result.startsWith(PNG_DATA_URL_PREFIX)) return null
      const buffer = Buffer.from(result.slice(PNG_DATA_URL_PREFIX.length), 'base64')
      return buffer.byteLength > 0 ? buffer : null
    } catch (error) {
      console.warn(`[ditto] thumbnail renderer failed: ${describeThumbnailError(error)}`)
      this.closeWindow()
      return null
    }
  }

  private evaluate(window: BrowserWindow, script: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('thumbnail render timed out')),
        RENDER_TIMEOUT_MS
      )
      window.webContents
        .executeJavaScript(script, true)
        .then(resolve, reject)
        .finally(() => clearTimeout(timer))
    })
  }

  private async ensureWindow(): Promise<BrowserWindow> {
    if (this.window && !this.window.isDestroyed() && this.ready) {
      await this.ready
      return this.window
    }
    const window = new BrowserWindow({
      show: false,
      width: 480,
      height: 480,
      webPreferences: {
        backgroundThrottling: false,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })
    window.webContents.setAudioMuted(true)
    this.window = window
    this.ready = window.loadURL('about:blank').then(() => undefined)
    window.on('closed', () => {
      if (this.window === window) {
        this.window = null
        this.ready = null
      }
    })
    window.webContents.on('render-process-gone', () => {
      if (this.window === window) this.closeWindow()
    })
    await this.ready
    return window
  }

  private closeWindow(): void {
    const window = this.window
    this.window = null
    this.ready = null
    if (window && !window.isDestroyed()) window.destroy()
  }
}
