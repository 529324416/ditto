import type { NotesEditorMode } from '@shared/notes'
import {
  NOTES_COLLECTION_DEFAULT_MODE,
  sanitizeNotesCollectionMode,
  sanitizeNotesCollectionRails,
  sanitizeNotesCollectionSource,
  type NotesCollectionMode,
  type NotesCollectionSource
} from './collection-model'

/**
 * One panel inside a saved Notes view. A Markdown / Canvas panel stores its
 * Notes-relative path; a PDF panel stores its Files blob id (the PDF itself is
 * never copied). `mode` only applies to Markdown panels.
 */
export interface NotesViewTemplatePanel {
  path?: string
  fileId?: string
  mode?: NotesEditorMode | null
  collection?: NotesCollectionSource
  collectionMode?: NotesCollectionMode
  collectionRails?: string[]
}

/**
 * A named Notes layout: which documents are open in which panel, the focused
 * panel, panel widths, Zen and the AI sidebar. Scroll positions and PDF pages
 * are intentionally not part of the snapshot — both already resume per
 * document, so saving them here would drag the reader back in time.
 *
 * Templates are machine-local UI state, per Workspace, and never enter the
 * Workspace documents, `.ditto`, exports or cloud sync.
 */
export interface NotesViewTemplate {
  id: string
  title: string
  panels: NotesViewTemplatePanel[]
  active: number
  /** Relative panel widths; empty means "equal widths". */
  weights: number[]
  zen: boolean
  sidebarOpen: boolean
  createdAt: number
  updatedAt: number
}

const KEY_PREFIX = 'ditto:notes:view-templates:'
const VERSION = 1
const DEFAULT_WORKSPACE = 'default'
const EDITOR_MODES: readonly NotesEditorMode[] = ['wysiwyg', 'source']

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function workspaceKey(workspaceId: string): string {
  return `${KEY_PREFIX}${workspaceId || DEFAULT_WORKSPACE}`
}

function sanitizePanel(value: unknown): NotesViewTemplatePanel | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const collection = sanitizeNotesCollectionSource(record.collection) ?? undefined
  const collectionMode = sanitizeNotesCollectionMode(record.collectionMode)
  const collectionRails = sanitizeNotesCollectionRails(record.collectionRails)
  const extra = {
    ...(collection ? { collection } : {}),
    ...(collectionMode !== NOTES_COLLECTION_DEFAULT_MODE ? { collectionMode } : {}),
    ...(collectionRails.length ? { collectionRails } : {})
  }
  if (typeof record.fileId === 'string' && record.fileId.trim()) {
    return { fileId: record.fileId.trim(), mode: null, ...extra }
  }
  if (typeof record.path === 'string' && record.path.trim()) {
    const mode =
      typeof record.mode === 'string' && EDITOR_MODES.includes(record.mode as NotesEditorMode)
        ? (record.mode as NotesEditorMode)
        : null
    return { path: record.path.trim(), mode, ...extra }
  }
  return null
}

function sanitizeWeights(value: unknown, count: number): number[] {
  if (!Array.isArray(value) || value.length !== count) return []
  const weights = value.filter(
    (item): item is number => typeof item === 'number' && Number.isFinite(item) && item > 0
  )
  return weights.length === count ? weights : []
}

function sanitizeTemplate(value: unknown, index: number): NotesViewTemplate | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const panels = Array.isArray(record.panels)
    ? record.panels
        .map(sanitizePanel)
        .filter((panel): panel is NotesViewTemplatePanel => panel !== null)
    : []
  if (!panels.length) return null

  const title =
    typeof record.title === 'string' && record.title.trim() ? record.title.trim() : 'Untitled view'
  const activeRaw =
    typeof record.active === 'number' && Number.isFinite(record.active) ? Math.floor(record.active) : 0
  const createdAt =
    typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
      ? record.createdAt
      : Date.now()
  const updatedAt =
    typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt)
      ? record.updatedAt
      : createdAt
  const id =
    typeof record.id === 'string' && record.id
      ? record.id
      : `restored-${index}-${createdAt.toString(36)}`

  return {
    id,
    title,
    panels,
    active: Math.min(Math.max(0, activeRaw), panels.length - 1),
    weights: sanitizeWeights(record.weights, panels.length),
    zen: record.zen === true,
    sidebarOpen: record.sidebarOpen === true,
    createdAt,
    updatedAt
  }
}

/** Reads the saved views for one Workspace; corrupt / old data degrades to none. */
export function readViewTemplates(workspaceId: string): NotesViewTemplate[] {
  const raw = storage()?.getItem(workspaceKey(workspaceId))
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (parsed.version !== VERSION || !Array.isArray(parsed.templates)) return []
    return parsed.templates
      .map(sanitizeTemplate)
      .filter((template): template is NotesViewTemplate => template !== null)
  } catch {
    return []
  }
}

/** Persists the saved views. Returns false when localStorage is unavailable. */
export function writeViewTemplates(
  workspaceId: string,
  templates: readonly NotesViewTemplate[]
): boolean {
  try {
    storage()?.setItem(workspaceKey(workspaceId), JSON.stringify({ version: VERSION, templates }))
    return true
  } catch {
    return false
  }
}

export function createViewTemplateId(): string {
  return `view-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * Keeps saved views pointing at a note after it is renamed or moved, mirroring
 * the `expanded` / outline remap the store already performs.
 */
export function remapViewTemplatePaths(
  workspaceId: string,
  oldPath: string,
  newPath: string
): void {
  if (!oldPath || !newPath || oldPath === newPath) return
  const templates = readViewTemplates(workspaceId)
  if (!templates.length) return
  let changed = false
  const remap = (path: string): string => {
    if (path === oldPath) return newPath
    if (path.startsWith(`${oldPath}/`)) return `${newPath}${path.slice(oldPath.length)}`
    return path
  }
  const remapCollection = (
    collection: NotesCollectionSource | undefined
  ): NotesCollectionSource | undefined => {
    if (!collection || collection.kind !== 'folder') return collection
    const next = remap(collection.path)
    if (next === collection.path) return collection
    changed = true
    return { kind: 'folder', path: next }
  }
  const next = templates.map((template) => ({
    ...template,
    panels: template.panels.map((panel) => {
      const collection = remapCollection(panel.collection)
      const collectionRails = panel.collectionRails?.map(remap)
      const railsChanged =
        collectionRails?.some((path, index) => path !== panel.collectionRails?.[index]) ?? false
      let nextPanel = panel
      if (panel.path) {
        const mappedPath = remap(panel.path)
        if (mappedPath !== panel.path) {
          changed = true
          nextPanel = { ...nextPanel, path: mappedPath }
        }
      }
      if (collection !== panel.collection) nextPanel = { ...nextPanel, collection }
      if (railsChanged && collectionRails) {
        changed = true
        nextPanel = { ...nextPanel, collectionRails }
      }
      return nextPanel
    })
  }))
  if (changed) writeViewTemplates(workspaceId, next)
}
