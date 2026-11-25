import { ref } from 'vue'

export const commandPaletteOpen = ref(false)

/**
 * Renderer-only immersive mode. Notes enters it for the current Markdown note;
 * the carrier hides its title bar and status bar while it is active. This is
 * session state, never persisted to the Workspace or localStorage.
 */
export const zenMode = ref(false)

export function exitZenMode(): void {
  zenMode.value = false
}

export function toggleZenMode(): void {
  zenMode.value = !zenMode.value
}

export function openCommandPalette(): void {
  commandPaletteOpen.value = true
}

export function closeCommandPalette(): void {
  commandPaletteOpen.value = false
}

export function toggleCommandPalette(): void {
  commandPaletteOpen.value = !commandPaletteOpen.value
}
