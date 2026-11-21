import { nextTick } from 'vue'
import router from '@renderer/router'
import { hydrateNotesStore, openNote } from './store'

let installed = false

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
