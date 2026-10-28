import { reactive } from 'vue'
import type { IconImportResult, IconLibraryTool, IconMeta } from '@shared/icons'

interface IconPoolState {
  metas: IconMeta[]
  loaded: boolean
  loading: boolean
  error: string | null
  /** Bumped whenever cached SVGs or metadata change, so components re-render. */
  version: number
}

const state = reactive<IconPoolState>({
  metas: [],
  loaded: false,
  loading: false,
  error: null,
  version: 0
})

const svgs = new Map<string, string>()
const pending = new Map<string, Promise<string | null>>()

function bridge(): IconLibraryTool {
  if (!window.ditto?.icons) throw new Error('Icon library bridge is unavailable')
  return window.ditto.icons
}

export function useIconPool(): IconPoolState {
  return state
}

export function iconSvg(id: string): string | undefined {
  return svgs.get(id)
}

export async function ensureIconsLoaded(force = false): Promise<void> {
  if (state.loading) return
  if (state.loaded && !force) return
  state.loading = true
  try {
    state.metas = await bridge().list()
    state.loaded = true
    state.error = null
    state.version += 1
  } catch (error) {
    state.error = error instanceof Error ? error.message : 'Could not load the icon library'
  } finally {
    state.loading = false
  }
}

export async function ensureIcon(id: string | null | undefined): Promise<string | null> {
  if (!id) return null
  const cached = svgs.get(id)
  if (cached) return cached
  const inflight = pending.get(id)
  if (inflight) return inflight

  const request = (async (): Promise<string | null> => {
    try {
      const svg = await bridge().read(id)
      if (svg) {
        svgs.set(id, svg)
        state.version += 1
      }
      return svg
    } catch {
      return null
    } finally {
      pending.delete(id)
    }
  })()
  pending.set(id, request)
  return request
}

export async function ensureIcons(ids: readonly string[]): Promise<void> {
  const missing = [...new Set(ids)].filter((id) => !svgs.has(id) && !pending.has(id))
  if (missing.length === 0) return

  let request: Promise<Record<string, string>>
  try {
    request = bridge()
      .readMany(missing)
      .then((fetched) => {
        for (const [id, svg] of Object.entries(fetched)) {
          if (svg) svgs.set(id, svg)
        }
        state.version += 1
        return fetched
      })
      .catch(() => ({}) as Record<string, string>)
  } catch {
    return
  }

  // Share the batch with components that ask for a single id, so a grid of
  // icons does not turn into one IPC round-trip per icon.
  for (const id of missing) {
    const entry = request
      .then((fetched) => fetched[id] ?? null)
      .finally(() => pending.delete(id))
    pending.set(id, entry)
  }
  await request
}

function mergeMeta(meta: IconMeta): void {
  const index = state.metas.findIndex((candidate) => candidate.id === meta.id)
  if (index >= 0) state.metas[index] = meta
  else state.metas.push(meta)
  state.version += 1
}

export async function importIconFile(): Promise<IconImportResult> {
  const result = await bridge().importFile()
  if (result.meta) mergeMeta(result.meta)
  return result
}

export async function importIconSvg(svg: string, name?: string): Promise<IconImportResult> {
  const result = await bridge().importSvg(svg, name)
  if (result.meta) mergeMeta(result.meta)
  return result
}

export async function renameIcon(id: string, name: string): Promise<IconImportResult> {
  const result = await bridge().rename(id, name)
  if (result.meta) mergeMeta(result.meta)
  return result
}

export async function removeIcon(id: string): Promise<boolean> {
  const removed = await bridge().remove(id)
  if (removed) {
    state.metas = state.metas.filter((meta) => meta.id !== id)
    svgs.delete(id)
    state.version += 1
  }
  return removed
}
