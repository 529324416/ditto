import type { TodoBrowseMode } from './model'

/**
 * Pending reveal for the Tasks module.
 *
 * `focusTask` / `focusProject` live inside the mounted Tasks view, so a jump
 * from another module (or from a link inside a note) records the request first
 * and lets the view consume it once it mounts. When the view is already
 * mounted the handler runs immediately, so a second jump does not wait.
 */
export type TodoRevealRequest =
  | { kind: 'task'; id: string; mode?: TodoBrowseMode }
  | { kind: 'project'; id: string; mode?: TodoBrowseMode }

type TodoRevealHandler = (request: TodoRevealRequest) => Promise<boolean>

let pending: TodoRevealRequest | null = null
let handler: TodoRevealHandler | null = null

export function setTodoRevealHandler(next: TodoRevealHandler): void {
  handler = next
  if (!pending) return
  const request = pending
  pending = null
  void next(request)
}

export function clearTodoRevealHandler(next: TodoRevealHandler): void {
  if (handler === next) handler = null
}

/**
 * Returns true when the request was handled or queued for the next mount. A
 * mounted view that cannot find the target (deleted Task) reports false.
 */
export async function revealTodoTarget(request: TodoRevealRequest): Promise<boolean> {
  if (!handler) {
    pending = request
    return true
  }
  return handler(request)
}
