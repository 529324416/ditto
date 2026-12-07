import { defineAsyncComponent, type Component } from 'vue'
import type { ModuleId } from '@shared/modules'
import type { ThemeId } from '@shared/theme'
import TodoBusinessView from '@renderer/views/todo/TodoBusinessView.vue'
import TodoSciFiView from '@renderer/views/todo/TodoSciFiView.vue'

/**
 * Notes pulls in the Markdown editor stack (Tiptap + CodeMirror), so it is
 * loaded on demand instead of being part of the initial renderer bundle.
 */
const NotesView = defineAsyncComponent(() => import('@renderer/views/notes/NotesView.vue'))

/**
 * Files owns a content-addressed library page; it is loaded on demand so the
 * module stays out of the initial renderer chunk.
 */
const FilesView = defineAsyncComponent(() => import('@renderer/views/files/FilesView.vue'))

/** Scripts pulls CodeMirror + the Python language mode, so it stays lazy. */
const ScriptsView = defineAsyncComponent(() => import('@renderer/views/scripts/ScriptsView.vue'))

/**
 * Module feature view contract.
 *
 * A module can provide a complete page for a theme. If no view exists for the
 * current theme, the normal module shell / shared placeholder is used instead.
 */
export interface ModuleFeature {
  views: Partial<Record<ThemeId, Component>>
}

const MODULE_FEATURES: Partial<Record<ModuleId, ModuleFeature>> = {
  tasks: {
    views: {
      business: TodoBusinessView,
      scifi: TodoSciFiView,
      // Hangar and Retro-Futurism reuse the Business Tasks page under their
      // own token contracts instead of maintaining a third task workflow.
      hangar: TodoBusinessView,
      'retro-futurism': TodoBusinessView,
      techwear: TodoBusinessView,
      studio: TodoBusinessView,
      echo: TodoBusinessView,
      paper: TodoBusinessView
    }
  },
  notes: {
    views: {
      business: NotesView,
      scifi: NotesView,
      hangar: NotesView,
      'retro-futurism': NotesView,
      techwear: NotesView,
      studio: NotesView,
      echo: NotesView,
      paper: NotesView
    }
  },
  files: {
    views: {
      business: FilesView,
      scifi: FilesView,
      hangar: FilesView,
      'retro-futurism': FilesView,
      techwear: FilesView,
      studio: FilesView,
      echo: FilesView,
      paper: FilesView
    }
  },
  scripts: {
    views: {
      business: ScriptsView,
      scifi: ScriptsView,
      hangar: ScriptsView,
      'retro-futurism': ScriptsView,
      techwear: ScriptsView,
      studio: ScriptsView,
      echo: ScriptsView,
      paper: ScriptsView
    }
  }
}

export function moduleFeaturePage(moduleId: string, themeId: ThemeId): Component | undefined {
  const feature = MODULE_FEATURES[moduleId as ModuleId]
  return feature?.views[themeId]
}
