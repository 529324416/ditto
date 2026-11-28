import { reactive } from 'vue'

export type NotesSidebarView = 'ai'

export interface NotesSidebarState {
  open: boolean
  width: number
  activeView: NotesSidebarView
}

const STORAGE_KEY = 'ditto:notes:sidebar'
const MIN_WIDTH = 320
const MAX_WIDTH = 760
const DEFAULT_WIDTH = 380

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function clampWidth(value: unknown): number {
  const width = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : DEFAULT_WIDTH
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width))
}

function readState(): NotesSidebarState {
  try {
    const raw = storage()?.getItem(STORAGE_KEY)
    if (!raw) return { open: false, width: DEFAULT_WIDTH, activeView: 'ai' }
    const parsed = JSON.parse(raw) as Record<string, unknown>
    return {
      open: parsed.open === true,
      width: clampWidth(parsed.width),
      activeView: 'ai'
    }
  } catch {
    return { open: false, width: DEFAULT_WIDTH, activeView: 'ai' }
  }
}

function persist(): void {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(sidebarState))
  } catch {
    // Preferences are best-effort in preview / private modes.
  }
}

export const sidebarState = reactive<NotesSidebarState>(readState())

export function openNotesSidebar(view: NotesSidebarView = 'ai'): void {
  sidebarState.open = true
  sidebarState.activeView = view
  persist()
}

export function closeNotesSidebar(): void {
  sidebarState.open = false
  persist()
}

export function toggleNotesSidebar(): void {
  if (sidebarState.open) closeNotesSidebar()
  else openNotesSidebar()
}

export function setNotesSidebarWidth(width: number): void {
  sidebarState.width = clampWidth(width)
  persist()
}

export { DEFAULT_WIDTH as NOTES_SIDEBAR_DEFAULT_WIDTH, MIN_WIDTH as NOTES_SIDEBAR_MIN_WIDTH, MAX_WIDTH as NOTES_SIDEBAR_MAX_WIDTH }
