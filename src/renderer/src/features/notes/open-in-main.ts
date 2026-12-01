import { nextTick } from 'vue'
import router from '@renderer/router'
import { addPdfReference, hydrateNotesStore, openNote, openPdf } from './store'
import { openNotesSidebar, type NotesSidebarView } from './sidebar/store'

let installed = false
let sidebarInstalled = false

/**
 * The external draft panel asks the main window to open one of its notes.
 * The main window may be on another route, so navigate to Notes first and wait
 * for the store/view to settle before opening the requested path.
 */
export function installNotesOpenHandler(): void {
  if (installed) return
  installed = true
  window.ditto?.notes?.onOpenInMain((path) => {
    void openFromPanel(path)
  })
}

async function openFromPanel(path: string): Promise<void> {
  if (!path) return
  await hydrateNotesStore()
  if (router.currentRoute.value.path !== '/module/notes') {
    await router.push('/module/notes')
    await nextTick()
  }
  await openNote(path)
}

/** Opens a Files-backed PDF in the main window's Notes tabs. */
export async function openPdfInMain(fileId: string, name: string): Promise<boolean> {
  if (!fileId) return false
  await hydrateNotesStore()
  if (router.currentRoute.value.path !== '/module/notes') {
    await router.push('/module/notes')
    await nextTick()
  }
  return openPdf(fileId, name)
}

/**
 * Adds a Files PDF to the Notes file tree as a virtual reference without
 * opening it. Used by Files → `REFERENCE IN NOTES`.
 */
export async function referencePdfInMain(fileId: string, name: string): Promise<boolean> {
  if (!fileId) return false
  await hydrateNotesStore()
  if (router.currentRoute.value.path !== '/module/notes') {
    await router.push('/module/notes')
    await nextTick()
  }
  return Boolean(await addPdfReference(fileId, name, ''))
}

export function installNotesSidebarHandler(): void {
  if (sidebarInstalled) return
  sidebarInstalled = true
  window.ditto?.notes?.onOpenSidebar((view) => {
    void openSidebarFromPanel(view)
  })
}

async function openSidebarFromPanel(view: NotesSidebarView): Promise<void> {
  await hydrateNotesStore()
  if (router.currentRoute.value.path !== '/module/notes') {
    await router.push('/module/notes')
    await nextTick()
  }
  openNotesSidebar(view)
}
