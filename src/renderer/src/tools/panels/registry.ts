import type { Component } from 'vue'

/**
 * A panel is a compact top-level window registered by a module. The generic
 * panel tool owns window chrome (drag, pin, close, bounds); the definition only
 * supplies the title and the content component.
 */
export interface PanelDefinition {
  id: string
  title: string
  component: Component
  preferredWidth?: number
  preferredHeight?: number
  minWidth?: number
  minHeight?: number
}

const panels = new Map<string, PanelDefinition>()

export function registerPanel(definition: PanelDefinition): void {
  panels.set(definition.id, definition)
}

export function findPanel(id: string): PanelDefinition | undefined {
  return panels.get(id)
}

export function listPanels(): PanelDefinition[] {
  return [...panels.values()]
}
