/**
 * Ditto Link registry — what a link means, per module.
 *
 * The shared parser only validates the address shape. Everything that needs
 * module knowledge (which `kind`s exist, the human title, card metadata, what
 * a click does, whether the card can write) is supplied by a provider the
 * module registers while it boots. A link whose module has no provider — or
 * whose kind the provider does not claim — is inert: it renders as MISSING and
 * never navigates.
 *
 * This module stays free of Vue and of every store so the registry can be
 * imported by any surface (Notes editor, AI chat, future panels) and unit
 * tested on plain Node. Providers live next to their module.
 */

import {
  parseDittoLink,
  type DittoLinkModule,
  type DittoLinkTarget
} from '@shared/ditto-link'

export type DittoLinkStatus = 'ok' | 'missing'

export interface DittoLinkMeta {
  title: string
  subtitle: string | null
  badge: string | null
  status: DittoLinkStatus
  /** Renderer-safe preview URL (`ditto-thumb://…`); null when the kind has none. */
  thumbnail: string | null
  /** Card-only completion state for writable targets (Tasks today). */
  checked?: boolean
}

/** One row of a card body list (Tasks: a Project's tasks). */
export interface DittoLinkCardItem {
  id: string
  label: string
  done: boolean
}

export interface DittoLinkProvider {
  readonly module: DittoLinkModule
  /** Kinds this provider claims; anything else resolves to MISSING. */
  readonly kinds: readonly string[]
  /** Live title — used for the clipboard HTML and for the card header. */
  title(target: DittoLinkTarget): string
  /** Card body; `status: 'missing'` when the target is gone. */
  meta(target: DittoLinkTarget): DittoLinkMeta
  /**
   * Navigates the current window to the target and returns whether it landed.
   * The caller owns window activation; cross-window jumps go through the main
   * process bridge (Phase 1) before reaching here.
   */
  reveal(target: DittoLinkTarget): Promise<boolean>
  /**
   * Optional write action for card mode. Only the Tasks provider implements it
   * today (toggle completion, with the store's dependency gate).
   */
  toggle?(target: DittoLinkTarget): boolean
  /** Whether the card should show the checkbox for this target. */
  writable?(target: DittoLinkTarget): boolean
  /** Synchronous card body list; read inside a computed so it stays reactive. */
  cardItems?(target: DittoLinkTarget): DittoLinkCardItem[] | null
  /** Async card body text (Notes: the first characters of the document). */
  loadPreview?(target: DittoLinkTarget): Promise<string | null>
}

const providers = new Map<DittoLinkModule, DittoLinkProvider>()

export function registerDittoLinkProvider(provider: DittoLinkProvider): void {
  providers.set(provider.module, provider)
}

export function getDittoLinkProvider(module: string): DittoLinkProvider | null {
  return providers.get(module as DittoLinkModule) ?? null
}

export function getDittoLinkProviders(): DittoLinkProvider[] {
  return [...providers.values()]
}

/** Test / hot-reload hook; the app registers providers once at boot. */
export function resetDittoLinkProviders(): void {
  providers.clear()
}

/**
 * Resolves a stored link to its target and provider. Returns null for invalid
 * addresses, unknown modules and kinds the module does not own.
 */
export function resolveDittoLink(
  value: string | null | undefined
): { target: DittoLinkTarget; provider: DittoLinkProvider } | null {
  const target = parseDittoLink(value)
  if (!target) return null
  const provider = getDittoLinkProvider(target.module)
  if (!provider || !provider.kinds.includes(target.kind)) return null
  return { target, provider }
}

export function dittoLinkMeta(
  target: DittoLinkTarget,
  provider: DittoLinkProvider | null
): DittoLinkMeta {
  if (!provider) {
    return {
      title: target.id,
      subtitle: null,
      badge: target.kind.toUpperCase(),
      status: 'missing',
      thumbnail: null
    }
  }
  return provider.meta(target)
}

/**
 * Opens a link in the current window. Never throws: a broken link is a normal
 * state (deleted task, imported note, unsupported kind), not an error.
 */
export async function openDittoLink(value: string | null | undefined): Promise<boolean> {
  const resolved = resolveDittoLink(value)
  if (!resolved) return false
  try {
    return await resolved.provider.reveal(resolved.target)
  } catch (error) {
    console.warn('[ditto-link] reveal failed', error)
    return false
  }
}
