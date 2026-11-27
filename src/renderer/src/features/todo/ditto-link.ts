/**
 * Tasks provider for Ditto Links.
 *
 * Tasks owns two link kinds. `reveal` navigates the module and hands the target
 * to the mounted view (archived Projects and collapsed groups are handled by
 * `focusProject` / `focusTask`); a deleted Task stays inert.
 */

import { registerDittoLinkProvider } from '@renderer/tools/ditto-links/registry'
import type { DittoLinkCardItem } from '@renderer/tools/ditto-links/registry'
import { ensureModuleRoute } from '@renderer/tools/ditto-links/navigate'
import {
  createDittoIndexEntry,
  registerDittoIndexSource,
  type DittoIndexEntry
} from '@renderer/tools/ditto-links/index'
import { useTodoStore } from './store'
import { isTodoTask, todoPriorityLabel } from './model'
import { revealTodoTarget } from './reveal'

const store = useTodoStore()

function taskTitle(id: string): string | null {
  const node = store.nodeById.value.get(id)
  return node && isTodoTask(node) ? node.title : null
}

registerDittoLinkProvider({
  module: 'tasks',
  kinds: ['task', 'project'],

  title(target) {
    if (target.kind === 'project') {
      return store.projectById.value.get(target.id)?.title ?? target.id
    }
    return taskTitle(target.id) ?? target.id
  },

  meta(target) {
    if (target.kind === 'project') {
      const project = store.projectById.value.get(target.id)
      let total = 0
      let done = 0
      if (project) {
        for (const node of store.state.items) {
          if (!isTodoTask(node) || node.projectId !== project.id) continue
          total += 1
          if (node.status === 'done') done += 1
        }
      }
      return {
        title: project?.title ?? target.id,
        subtitle: project ? `${done}/${total} DONE` : null,
        badge: 'PROJECT',
        status: project ? 'ok' : 'missing',
        thumbnail: null
      }
    }
    const node = store.nodeById.value.get(target.id)
    const task = node && isTodoTask(node) ? node : null
    const project = task ? store.projectById.value.get(task.projectId) : null
    return {
      title: task?.title ?? target.id,
      subtitle: task
        ? [project?.title, todoPriorityLabel(task.priority), task.dueDate].filter(Boolean).join(' · ')
        : null,
      badge: 'TASK',
      status: task ? 'ok' : 'missing',
      thumbnail: null,
      checked: task?.status === 'done'
    }
  },

  /** Card checkbox; the store owns the dependency gate and reopen cascade. */
  toggle(target) {
    return target.kind === 'task' ? store.toggleTask(target.id) : false
  },

  /** Only Tasks are writable; a Project card has no checkbox. */
  writable(target) {
    return target.kind === 'task'
  },

  /** Project card body: its tasks, in document order. */
  cardItems(target) {
    if (target.kind !== 'project') return null
    const items: DittoLinkCardItem[] = []
    for (const node of store.state.items) {
      if (!isTodoTask(node) || node.projectId !== target.id) continue
      items.push({ id: node.id, label: node.title, done: node.status === 'done' })
      if (items.length >= 80) break
    }
    return items
  },

  async reveal(target) {
    // The registry only routes the kinds declared above.
    const kind = target.kind === 'project' ? 'project' : 'task'
    const exists =
      kind === 'project'
        ? store.projectById.value.has(target.id)
        : taskTitle(target.id) !== null
    if (!exists) return false
    await ensureModuleRoute('tasks')
    return revealTodoTarget({ kind, id: target.id })
  }
})

registerDittoIndexSource({
  module: 'tasks',
  list() {
    const entries: DittoIndexEntry[] = []
    for (const project of store.state.projects) {
      const entry = createDittoIndexEntry(
        { module: 'tasks', kind: 'project', id: project.id },
        project.title,
        { subtitle: 'PROJECT', badge: 'PROJECT' }
      )
      if (entry) entries.push(entry)
    }
    for (const node of store.state.items) {
      if (!isTodoTask(node)) continue
      const project = store.projectById.value.get(node.projectId)
      const entry = createDittoIndexEntry(
        { module: 'tasks', kind: 'task', id: node.id },
        node.title,
        { subtitle: project?.title ?? null, badge: 'TASK' }
      )
      if (entry) entries.push(entry)
    }
    return entries
  }
})
