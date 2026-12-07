import type { Component } from 'vue'
import type { ThemeId } from '@shared/theme'
import BusinessDashboard from '@renderer/views/dashboards/BusinessDashboard.vue'
import HangarDashboard from '@renderer/views/dashboards/HangarDashboard.vue'
import RetroFuturismDashboard from '@renderer/views/dashboards/RetroFuturismDashboard.vue'
import TechwearDashboard from '@renderer/views/dashboards/TechwearDashboard.vue'
import StudioDashboard from '@renderer/views/dashboards/StudioDashboard.vue'
import EchoDashboard from '@renderer/views/dashboards/EchoDashboard.vue'
import PaperDashboard from '@renderer/views/dashboards/PaperDashboard.vue'
import SciFiDashboard from '@renderer/views/dashboards/SciFiDashboard.vue'
import SciFiModuleLibrary from '@renderer/views/scifi/SciFiModuleLibrary.vue'
import SciFiSettings from '@renderer/views/scifi/SciFiSettings.vue'
import SciFiModuleShell from '@renderer/views/scifi/SciFiModuleShell.vue'

export type ThemePage = 'library' | 'settings' | 'moduleShell'

/**
 * Theme contract.
 *
 * A theme provides a Dashboard and may override the shared Library, Settings and
 * Module Shell pages. Pages left undefined fall back to the shared Business
 * implementations, so a new theme can start with one Dashboard and opt into
 * bespoke pages later.
 *
 * Reserved themes are intentionally absent: their components and assets remain
 * in the repository as checkpoints, but they are not part of the active bundle.
 */
export interface ThemeExperience {
  dashboard: Component
  homeLabel: string
  library?: Component
  settings?: Component
  moduleShell?: Component
}

const BUSINESS_EXPERIENCE: ThemeExperience = {
  dashboard: BusinessDashboard,
  homeLabel: 'Overview'
}

const SCIFI_EXPERIENCE: ThemeExperience = {
  dashboard: SciFiDashboard,
  homeLabel: 'Access Point',
  library: SciFiModuleLibrary,
  settings: SciFiSettings,
  moduleShell: SciFiModuleShell
}

const HANGAR_EXPERIENCE: ThemeExperience = {
  dashboard: HangarDashboard,
  homeLabel: 'Hangar'
}

const RETRO_FUTURISM_EXPERIENCE: ThemeExperience = {
  dashboard: RetroFuturismDashboard,
  homeLabel: 'System'
}

const TECHWEAR_EXPERIENCE: ThemeExperience = {
  dashboard: TechwearDashboard,
  homeLabel: 'Field'
}

const STUDIO_EXPERIENCE: ThemeExperience = {
  dashboard: StudioDashboard,
  homeLabel: 'Studio'
}

const ECHO_EXPERIENCE: ThemeExperience = {
  dashboard: EchoDashboard,
  homeLabel: 'Signal'
}

const PAPER_EXPERIENCE: ThemeExperience = {
  dashboard: PaperDashboard,
  homeLabel: 'Paper'
}

const FALLBACK_EXPERIENCE = BUSINESS_EXPERIENCE

const THEME_EXPERIENCES: Partial<Record<ThemeId, ThemeExperience>> = {
  business: BUSINESS_EXPERIENCE,
  scifi: SCIFI_EXPERIENCE,
  hangar: HANGAR_EXPERIENCE,
  'retro-futurism': RETRO_FUTURISM_EXPERIENCE,
  techwear: TECHWEAR_EXPERIENCE,
  studio: STUDIO_EXPERIENCE,
  echo: ECHO_EXPERIENCE,
  paper: PAPER_EXPERIENCE
}

export function themeExperience(themeId: ThemeId): ThemeExperience {
  return THEME_EXPERIENCES[themeId] ?? FALLBACK_EXPERIENCE
}

export function themePage(themeId: ThemeId, page: ThemePage): Component | undefined {
  const experience = themeExperience(themeId)
  if (page === 'library') return experience.library
  if (page === 'settings') return experience.settings
  return experience.moduleShell
}

export { THEME_EXPERIENCES }
