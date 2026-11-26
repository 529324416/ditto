import { computed, reactive } from 'vue'
import type {
  ScriptDraft,
  ScriptEntryState,
  ScriptImportCheck,
  ScriptRunOutcome,
  ScriptRunRecord,
  ScriptsState
} from '@shared/scripts'

export const NEW_SCRIPT_TEMPLATE = `"""Describe this script in one line.

Runs with the Ditto Python environment; print to stdout to see output here.
"""


def main() -> None:
    print("hello from Ditto")


if __name__ == "__main__":
    main()
`

export interface ScriptsUiState {
  entries: ScriptEntryState[]
  selectedId: string | null
  content: string
  linkedPath: string | null
  entryExists: boolean
  loaded: boolean
  busy: string
  runs: ScriptRunRecord[]
  imports: ScriptImportCheck | null
  reviewOpen: boolean
}

const state = reactive<ScriptsUiState>({
  entries: [],
  selectedId: null,
  content: '',
  linkedPath: null,
  entryExists: false,
  loaded: false,
  busy: '',
  runs: [],
  imports: null,
  reviewOpen: false
})

export const selectedEntry = computed<ScriptEntryState | null>(
  () => state.entries.find((entry) => entry.script.id === state.selectedId) ?? null
)

const listeners = new Set<() => void>()

/** Fired after the catalog changes, so the command provider can rebuild. */
export function onScriptsChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notifyChanged(): void {
  for (const listener of listeners) {
    try {
      listener()
    } catch (error) {
      console.warn('[ditto] scripts listener failed', error)
    }
  }
}

export function useScripts(): ScriptsUiState {
  return state
}

export function makeScriptId(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `s-${hex}`
}

function apply(next: ScriptsState): void {
  state.entries = next.entries
  if (state.selectedId && !next.entries.some((entry) => entry.script.id === state.selectedId)) {
    state.selectedId = next.entries[0]?.script.id ?? null
  }
  if (!state.selectedId && next.entries.length) state.selectedId = next.entries[0]?.script.id ?? null
  notifyChanged()
}

export async function loadScripts(): Promise<void> {
  const bridge = window.ditto?.scripts
  if (!bridge) return
  apply(await bridge.state())
  state.loaded = true
  if (state.selectedId) await selectScript(state.selectedId)
}

export async function selectScript(id: string): Promise<void> {
  const bridge = window.ditto?.scripts
  if (!bridge) return
  state.selectedId = id
  state.reviewOpen = false
  state.imports = null
  const entry = await bridge.read(id)
  state.content = entry.content
  state.linkedPath = entry.path
  state.entryExists = entry.exists
  state.runs = await bridge.runs(id)
}

export async function refreshScripts(): Promise<void> {
  const bridge = window.ditto?.scripts
  if (!bridge) return
  apply(await bridge.state())
}

/** Workspace switch / cloud pull: reload the catalog, keep the open editor. */
export async function reloadScripts(): Promise<void> {
  await refreshScripts()
  if (state.selectedId) await selectScript(state.selectedId)
}

export async function saveScript(draft: ScriptDraft): Promise<boolean> {
  const bridge = window.ditto?.scripts
  if (!bridge) return false
  state.busy = 'SAVING'
  try {
    apply(await bridge.save(draft))
    if (draft.id) await selectScript(draft.id)
    return true
  } finally {
    state.busy = ''
  }
}

export async function createScript(): Promise<string | null> {
  const id = makeScriptId()
  const ok = await saveScript({
    id,
    name: 'Untitled script',
    description: '',
    mode: 'managed',
    entry: 'main.py',
    content: NEW_SCRIPT_TEMPLATE
  })
  return ok ? id : null
}

export async function importScript(): Promise<void> {
  const bridge = window.ditto?.scripts
  if (!bridge) return
  const next = await bridge.importFile()
  apply(next)
  const created = next.entries[next.entries.length - 1]
  if (created) await selectScript(created.script.id)
}

export async function linkScript(id?: string): Promise<void> {
  const bridge = window.ditto?.scripts
  if (!bridge) return
  const next = await bridge.linkFile(id)
  apply(next)
  if (id) await selectScript(id)
  else {
    const created = next.entries[next.entries.length - 1]
    if (created) await selectScript(created.script.id)
  }
}

export async function unlinkScript(id: string): Promise<void> {
  const bridge = window.ditto?.scripts
  if (!bridge) return
  apply(await bridge.unlink(id))
  await selectScript(id)
}

export async function approveScript(id: string): Promise<void> {
  const bridge = window.ditto?.scripts
  if (!bridge) return
  apply(await bridge.approve(id))
  state.reviewOpen = false
}

export async function removeScript(id: string): Promise<void> {
  const bridge = window.ditto?.scripts
  if (!bridge) return
  apply(await bridge.remove(id))
  state.selectedId = null
  state.content = ''
  state.runs = []
  const next = state.entries[0]
  if (next) await selectScript(next.script.id)
}

export async function runScript(id: string): Promise<ScriptRunOutcome | null> {
  const bridge = window.ditto?.scripts
  if (!bridge) return null
  const target = state.entries.find((entry) => entry.script.id === id)
  if (target) target.running = true
  state.busy = 'RUNNING'
  try {
    const outcome = await bridge.run(id)
    await refreshScripts()
    state.runs = await bridge.runs(id)
    return outcome
  } finally {
    state.busy = ''
    if (target) target.running = false
  }
}

export async function cancelScript(id: string): Promise<void> {
  await window.ditto?.scripts.cancel(id)
  await refreshScripts()
}

export async function checkScriptImports(id: string): Promise<void> {
  const bridge = window.ditto?.scripts
  if (!bridge) return
  state.imports = await bridge.checkImports(id)
}

export function setBusy(label: string): void {
  state.busy = label
}
