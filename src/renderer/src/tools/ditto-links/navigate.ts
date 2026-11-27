/**
 * Module routing for Ditto Link providers.
 *
 * Kept apart from `open.ts` so the Notes editor (and other link-rendering
 * surfaces) can import the opener without pulling the router and every view
 * into the module graph.
 */

import router from '@renderer/router'
import { modulePath } from '@shared/modules'

/** Navigates to the module unless the route is already there. */
export async function ensureModuleRoute(module: string): Promise<void> {
  const route = router.currentRoute.value
  if (route.name === 'module' && route.params.id === module) return
  await router.push(modulePath(module))
}
