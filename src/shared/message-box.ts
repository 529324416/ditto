/**
 * Message box contract.
 *
 * A message box is a short-lived, frameless window created by the main process
 * and exposed over the LocalServer `/api/v1/message-box` route. The request
 * carries a logical `tag` (e.g. translate / alarm) plus an optional `requestId`
 * so the caller can track its own request; the server adds a stable `id`.
 *
 * Appearance is profile-based: a named profile provides the full surface, and a
 * request may override a small, sanitized subset (icon, colours, size, timing,
 * position). Raw CSS / QSS is never accepted.
 */

import { sanitizeUiFontFamily } from './fonts'
import {
  AVAILABLE_THEME_IDS,
  isColorMode,
  isThemeId,
  type ColorMode,
  type ThemeId
} from './theme'

export const MESSAGE_BOX_CONFIG_SCHEMA_VERSION = 1
export const MESSAGE_BOX_MAX_PROFILES = 16
export const MESSAGE_BOX_MAX_BOXES = 8
export const MESSAGE_BOX_MAX_SECTIONS = 24
export const MESSAGE_BOX_MAX_ACTIONS = 6
export const MESSAGE_BOX_MAX_TEXT = 40_000
export const MESSAGE_BOX_MAX_TITLE = 200
export const MESSAGE_BOX_MAX_DURATION_MS = 300_000
export const MESSAGE_BOX_MIN_DURATION_MS = 1_000
export const MESSAGE_BOX_SHADOW_GUTTER = 24
export const MESSAGE_BOX_DEFAULT_WIDTH = 380
export const MESSAGE_BOX_DEFAULT_HEIGHT = 260
export const MESSAGE_BOX_MIN_WIDTH = 220
export const MESSAGE_BOX_MIN_HEIGHT = 120
export const MESSAGE_BOX_MAX_WIDTH = 1_200
export const MESSAGE_BOX_MAX_HEIGHT = 1_200

export type MessageBoxTone = 'info' | 'success' | 'warning' | 'error'
export type MessageBoxIconId =
  | MessageBoxTone
  | 'translate'
  | 'alarm'
  | 'message'
  | 'ditto'
export type MessageBoxAnchor =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center-left'
  | 'center'
  | 'center-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
export type MessageBoxDisplay = 'primary' | 'cursor' | number
export type MessageBoxFocus = 'none' | 'click' | 'show'
export type MessageBoxMouse = 'interactive' | 'pass-through'
export type MessageBoxLevel = 'floating' | 'screen-saver'
export type MessageBoxAnimationPreset =
  | 'none'
  | 'fade'
  | 'slide-up'
  | 'slide-down'
  | 'slide-left'
  | 'slide-right'
  | 'scale'
export type MessageBoxActionKind = 'copy' | 'dismiss' | 'open-url'

export interface MessageBoxBackgroundSolid {
  type: 'solid'
  color: string
  alpha: number
}

export interface MessageBoxBackgroundGradient {
  type: 'gradient'
  from: string
  to: string
  angle: number
  alpha: number
}

export type MessageBoxBackground =
  | MessageBoxBackgroundSolid
  | MessageBoxBackgroundGradient

export interface MessageBoxShadow {
  blur: number
  x: number
  y: number
  color: string
}

export interface MessageBoxAnimation {
  enter: MessageBoxAnimationPreset
  exit: MessageBoxAnimationPreset
  durationMs: number
}

export interface MessageBoxAppearance {
  baseTheme: 'app' | ThemeId
  baseMode: 'auto' | ColorMode
  width: number
  height: number
  radius: number
  padding: number
  contentPadding: number
  gap: number
  background: MessageBoxBackground
  titleColor: string
  bodyColor: string
  mutedColor: string
  accentColor: string
  fontDisplay: string
  fontBody: string
  fontMono: string
  titleSize: number
  bodySize: number
  shadow: MessageBoxShadow
  animation: MessageBoxAnimation
}

export interface MessageBoxPosition {
  display: MessageBoxDisplay
  anchor: MessageBoxAnchor
  offsetX: number
  offsetY: number
  margin: number
  /** null follows the anchor's default (0 / 0.5 / 1). */
  biasX: number | null
  biasY: number | null
}

export interface MessageBoxSection {
  label: string
  text: string
}

export interface MessageBoxAction {
  id: string
  label: string
  kind: MessageBoxActionKind
  value: string
  primary: boolean
}

export interface MessageBoxProfile {
  id: string
  name: string
  icon: MessageBoxIconId
  appearance: MessageBoxAppearance
  titlebar: boolean
  closable: boolean
  durationMs: number
  focus: MessageBoxFocus
  mouse: MessageBoxMouse
  level: MessageBoxLevel
  position: MessageBoxPosition
}

export interface MessageBoxConfig {
  schemaVersion: number
  profiles: Record<string, MessageBoxProfile>
  defaultProfile: string
  maxBoxes: number
  maxBodyChars: number
  maxDurationMs: number
}

export interface MessageBoxRequest {
  requestId?: string
  tag?: string
  source?: string
  preset?: string
  appearance?: string | Partial<MessageBoxAppearance>
  title?: string
  body?: string
  tone?: MessageBoxTone
  icon?: MessageBoxIconId
  titlebar?: boolean
  closable?: boolean
  durationMs?: number
  focus?: MessageBoxFocus
  mouse?: MessageBoxMouse
  level?: MessageBoxLevel
  position?: Partial<MessageBoxPosition>
  sections?: Array<Partial<MessageBoxSection>>
  actions?: Array<Partial<MessageBoxAction>>
  replace?: boolean
}

export interface MessageBoxRecord {
  id: string
  requestId: string
  tag: string
  source: string
  preset: string
  title: string
  tone: MessageBoxTone
  icon: MessageBoxIconId
  titlebar: boolean
  closable: boolean
  durationMs: number
  focus: MessageBoxFocus
  mouse: MessageBoxMouse
  level: MessageBoxLevel
  position: MessageBoxPosition
  appearance: MessageBoxAppearance
  sections: MessageBoxSection[]
  actions: MessageBoxAction[]
  createdAt: string
  expiresAt: string | null
  status: 'open' | 'closed'
}

export interface MessageBoxSummary {
  id: string
  requestId: string
  tag: string
  source: string
  preset: string
  title: string
  tone: MessageBoxTone
  icon: MessageBoxIconId
  createdAt: string
  expiresAt: string | null
  status: 'open' | 'closed'
  actionCount: number
}

export interface MessageBoxActionResult {
  ok: boolean
  error?: string
}

export class MessageBoxRequestError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'MessageBoxRequestError'
    this.status = status
    this.code = code
  }
}

const ANCHORS: readonly MessageBoxAnchor[] = [
  'top-left',
  'top-center',
  'top-right',
  'center-left',
  'center',
  'center-right',
  'bottom-left',
  'bottom-center',
  'bottom-right'
]
const ANIMATIONS: readonly MessageBoxAnimationPreset[] = [
  'none',
  'fade',
  'slide-up',
  'slide-down',
  'slide-left',
  'slide-right',
  'scale'
]
const TONES: readonly MessageBoxTone[] = ['info', 'success', 'warning', 'error']
const ICONS: readonly MessageBoxIconId[] = [
  'info',
  'success',
  'warning',
  'error',
  'translate',
  'alarm',
  'message',
  'ditto'
]
const ACTION_KINDS: readonly MessageBoxActionKind[] = ['copy', 'dismiss', 'open-url']
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/
const ACTION_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/
const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGB_COLOR =
  /^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\)$/i

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function numberValue(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  round = true
): number {
  const parsed = finite(value)
  if (parsed === null) return fallback
  return clamp(round ? Math.round(parsed) : parsed, min, max)
}

function colorValue(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  return HEX_COLOR.test(trimmed) || RGB_COLOR.test(trimmed) ? trimmed : fallback
}

function alphaValue(value: unknown, fallback: number): number {
  return numberValue(value, fallback, 0, 1, false)
}

function textValue(value: unknown, fallback: string, max: number): string {
  if (typeof value !== 'string') return fallback
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
}

/** Keeps line breaks for message bodies while stripping unsafe control chars. */
function bodyTextValue(value: unknown, fallback: string, max: number): string {
  if (typeof value !== 'string') return fallback
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, max)
}

function idValue(value: unknown): string {
  return typeof value === 'string' && ID_PATTERN.test(value) ? value : ''
}

function toneValue(value: unknown, fallback: MessageBoxTone): MessageBoxTone {
  return TONES.includes(value as MessageBoxTone) ? (value as MessageBoxTone) : fallback
}

function iconValue(value: unknown, fallback: MessageBoxIconId): MessageBoxIconId {
  return ICONS.includes(value as MessageBoxIconId) ? (value as MessageBoxIconId) : fallback
}

function anchorValue(value: unknown, fallback: MessageBoxAnchor): MessageBoxAnchor {
  return ANCHORS.includes(value as MessageBoxAnchor)
    ? (value as MessageBoxAnchor)
    : fallback
}

function animationValue(
  value: unknown,
  fallback: MessageBoxAnimationPreset
): MessageBoxAnimationPreset {
  return ANIMATIONS.includes(value as MessageBoxAnimationPreset)
    ? (value as MessageBoxAnimationPreset)
    : fallback
}

function focusValue(value: unknown, fallback: MessageBoxFocus): MessageBoxFocus {
  return value === 'none' || value === 'click' || value === 'show'
    ? value
    : fallback
}

function mouseValue(value: unknown, fallback: MessageBoxMouse): MessageBoxMouse {
  return value === 'interactive' || value === 'pass-through' ? value : fallback
}

function levelValue(value: unknown, fallback: MessageBoxLevel): MessageBoxLevel {
  return value === 'floating' || value === 'screen-saver' ? value : fallback
}

const BASE_APPEARANCE: MessageBoxAppearance = {
  baseTheme: 'app',
  baseMode: 'auto',
  width: MESSAGE_BOX_DEFAULT_WIDTH,
  height: MESSAGE_BOX_DEFAULT_HEIGHT,
  radius: 12,
  padding: 12,
  contentPadding: 16,
  gap: 10,
  background: { type: 'solid', color: '#16171c', alpha: 0.96 },
  titleColor: '#f5f7fb',
  bodyColor: '#c8d1e0',
  mutedColor: '#8a96aa',
  accentColor: '#0066ec',
  fontDisplay: '',
  fontBody: '',
  fontMono: '',
  titleSize: 15,
  bodySize: 12,
  shadow: { blur: 18, x: 0, y: 10, color: 'rgba(0, 0, 0, 0.45)' },
  animation: { enter: 'fade', exit: 'fade', durationMs: 180 }
}

const BASE_POSITION: MessageBoxPosition = {
  display: 'primary',
  anchor: 'bottom-right',
  offsetX: 0,
  offsetY: 0,
  margin: 16,
  biasX: null,
  biasY: null
}

const DEFAULT_PROFILE: MessageBoxProfile = {
  id: 'default',
  name: 'Default',
  icon: 'info',
  appearance: clone(BASE_APPEARANCE),
  titlebar: true,
  closable: true,
  durationMs: 5_000,
  focus: 'click',
  mouse: 'interactive',
  level: 'floating',
  position: clone(BASE_POSITION)
}

const TRANSLATE_PROFILE: MessageBoxProfile = {
  id: 'translate',
  name: 'Translate',
  icon: 'translate',
  appearance: {
    ...clone(BASE_APPEARANCE),
    baseTheme: 'business',
    baseMode: 'dark',
    width: 760,
    height: 560,
    radius: 12,
    padding: 10,
    contentPadding: 16,
    gap: 8,
    background: { type: 'solid', color: '#1f202d', alpha: 1 },
    titleColor: '#e8e8f0',
    bodyColor: '#e8e8f0',
    mutedColor: '#a5a8bb',
    accentColor: '#b13c45',
    fontBody: 'Microsoft YaHei UI',
    fontMono: 'Cascadia Mono',
    titleSize: 16,
    bodySize: 13,
    shadow: { blur: 15, x: 4, y: 4, color: 'rgba(0, 0, 0, 0.47)' },
    animation: { enter: 'slide-up', exit: 'fade', durationMs: 220 }
  },
  titlebar: true,
  closable: true,
  durationMs: 12_000,
  focus: 'click',
  mouse: 'interactive',
  level: 'floating',
  position: {
    display: 'cursor',
    anchor: 'top-center',
    offsetX: 0,
    offsetY: 0,
    margin: 16,
    biasX: null,
    biasY: 0.25
  }
}

const ALARM_PROFILE: MessageBoxProfile = {
  id: 'alarm',
  name: 'Alarm',
  icon: 'alarm',
  appearance: {
    ...clone(BASE_APPEARANCE),
    width: 360,
    height: 180,
    background: { type: 'solid', color: '#16171c', alpha: 0.94 },
    accentColor: '#d7a35a',
    titleSize: 15,
    bodySize: 12,
    animation: { enter: 'slide-up', exit: 'fade', durationMs: 180 }
  },
  titlebar: false,
  closable: false,
  durationMs: 3_000,
  focus: 'none',
  mouse: 'pass-through',
  level: 'floating',
  position: {
    display: 'primary',
    anchor: 'bottom-right',
    offsetX: 0,
    offsetY: 0,
    margin: 16,
    biasX: null,
    biasY: null
  }
}

export function createDefaultMessageBoxConfig(): MessageBoxConfig {
  return {
    schemaVersion: MESSAGE_BOX_CONFIG_SCHEMA_VERSION,
    profiles: {
      default: clone(DEFAULT_PROFILE),
      translate: clone(TRANSLATE_PROFILE),
      alarm: clone(ALARM_PROFILE)
    },
    defaultProfile: 'default',
    maxBoxes: 5,
    maxBodyChars: MESSAGE_BOX_MAX_TEXT,
    maxDurationMs: MESSAGE_BOX_MAX_DURATION_MS
  }
}

export function isMessageBoxAnchor(value: unknown): value is MessageBoxAnchor {
  return ANCHORS.includes(value as MessageBoxAnchor)
}

export function isMessageBoxDisplay(value: unknown): value is MessageBoxDisplay {
  return (
    value === 'primary' ||
    value === 'cursor' ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 16)
  )
}

export function sanitizeMessageBoxColor(value: unknown, fallback: string): string {
  return colorValue(value, fallback)
}

export function sanitizeMessageBoxAppearance(
  value: unknown,
  fallback: MessageBoxAppearance = BASE_APPEARANCE
): MessageBoxAppearance {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const base = fallback ?? BASE_APPEARANCE
  const theme =
    raw.baseTheme === 'app'
      ? 'app'
      : isThemeId(raw.baseTheme) && AVAILABLE_THEME_IDS.includes(raw.baseTheme)
        ? raw.baseTheme
        : base.baseTheme
  const mode = raw.baseMode === 'auto' ? 'auto' : isColorMode(raw.baseMode) ? raw.baseMode : base.baseMode
  const backgroundRaw =
    raw.background && typeof raw.background === 'object' && !Array.isArray(raw.background)
      ? (raw.background as Record<string, unknown>)
      : {}
  const fallbackBackground = base.background
  const background: MessageBoxBackground =
    backgroundRaw.type === 'gradient'
      ? {
          type: 'gradient',
          from: colorValue(
            backgroundRaw.from,
            fallbackBackground.type === 'gradient' ? fallbackBackground.from : '#1f202d'
          ),
          to: colorValue(
            backgroundRaw.to,
            fallbackBackground.type === 'gradient' ? fallbackBackground.to : '#101118'
          ),
          angle: numberValue(backgroundRaw.angle, 180, 0, 360),
          alpha: alphaValue(backgroundRaw.alpha, fallbackBackground.alpha)
        }
      : {
          type: 'solid',
          color: colorValue(
            backgroundRaw.color,
            fallbackBackground.type === 'solid' ? fallbackBackground.color : '#16171c'
          ),
          alpha: alphaValue(backgroundRaw.alpha, fallbackBackground.alpha)
        }
  const shadowRaw =
    raw.shadow && typeof raw.shadow === 'object' && !Array.isArray(raw.shadow)
      ? (raw.shadow as Record<string, unknown>)
      : {}
  const animationRaw =
    raw.animation && typeof raw.animation === 'object' && !Array.isArray(raw.animation)
      ? (raw.animation as Record<string, unknown>)
      : {}
  return {
    baseTheme: theme,
    baseMode: mode,
    width: numberValue(raw.width, base.width, MESSAGE_BOX_MIN_WIDTH, MESSAGE_BOX_MAX_WIDTH),
    height: numberValue(raw.height, base.height, MESSAGE_BOX_MIN_HEIGHT, MESSAGE_BOX_MAX_HEIGHT),
    radius: numberValue(raw.radius, base.radius, 0, 64),
    padding: numberValue(raw.padding, base.padding, 0, 64),
    contentPadding: numberValue(raw.contentPadding, base.contentPadding, 0, 64),
    gap: numberValue(raw.gap, base.gap, 0, 48),
    background,
    titleColor: colorValue(raw.titleColor, base.titleColor),
    bodyColor: colorValue(raw.bodyColor, base.bodyColor),
    mutedColor: colorValue(raw.mutedColor, base.mutedColor),
    accentColor: colorValue(raw.accentColor, base.accentColor),
    fontDisplay: sanitizeUiFontFamily(raw.fontDisplay) || base.fontDisplay,
    fontBody: sanitizeUiFontFamily(raw.fontBody) || base.fontBody,
    fontMono: sanitizeUiFontFamily(raw.fontMono) || base.fontMono,
    titleSize: numberValue(raw.titleSize, base.titleSize, 10, 32),
    bodySize: numberValue(raw.bodySize, base.bodySize, 9, 24),
    shadow: {
      blur: numberValue(shadowRaw.blur, base.shadow.blur, 0, 80),
      x: numberValue(shadowRaw.x, base.shadow.x, -40, 40),
      y: numberValue(shadowRaw.y, base.shadow.y, -40, 40),
      color: colorValue(shadowRaw.color, base.shadow.color)
    },
    animation: {
      enter: animationValue(animationRaw.enter, base.animation.enter),
      exit: animationValue(animationRaw.exit, base.animation.exit),
      durationMs: numberValue(animationRaw.durationMs, base.animation.durationMs, 0, 1000)
    }
  }
}

export function sanitizeMessageBoxPosition(
  value: unknown,
  fallback: MessageBoxPosition = BASE_POSITION
): MessageBoxPosition {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const base = fallback ?? BASE_POSITION
  const display = isMessageBoxDisplay(raw.display) ? raw.display : base.display
  const biasX =
    raw.biasX === null ? null : finite(raw.biasX) === null ? base.biasX : alphaValue(raw.biasX, 0.5)
  const biasY =
    raw.biasY === null ? null : finite(raw.biasY) === null ? base.biasY : alphaValue(raw.biasY, 0.5)
  return {
    display,
    anchor: anchorValue(raw.anchor, base.anchor),
    offsetX: numberValue(raw.offsetX, base.offsetX, -10_000, 10_000),
    offsetY: numberValue(raw.offsetY, base.offsetY, -10_000, 10_000),
    margin: numberValue(raw.margin, base.margin, 0, 200),
    biasX,
    biasY
  }
}

export function sanitizeMessageBoxProfile(
  value: unknown,
  fallback: MessageBoxProfile,
  id: string
): MessageBoxProfile {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  return {
    id,
    name: textValue(raw.name, fallback.name, 80) || fallback.name,
    icon: iconValue(raw.icon, fallback.icon ?? 'info'),
    appearance: sanitizeMessageBoxAppearance(raw.appearance, fallback.appearance),
    titlebar:
      typeof raw.titlebar === 'boolean' ? raw.titlebar : fallback.titlebar,
    closable:
      typeof raw.closable === 'boolean' ? raw.closable : fallback.closable,
    durationMs: numberValue(raw.durationMs, fallback.durationMs, 0, MESSAGE_BOX_MAX_DURATION_MS),
    focus: focusValue(raw.focus, fallback.focus),
    mouse: mouseValue(raw.mouse, fallback.mouse),
    level: levelValue(raw.level, fallback.level),
    position: sanitizeMessageBoxPosition(raw.position, fallback.position)
  }
}

export function sanitizeMessageBoxConfig(value: unknown): MessageBoxConfig {
  const defaults = createDefaultMessageBoxConfig()
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const source =
    raw.profiles && typeof raw.profiles === 'object' && !Array.isArray(raw.profiles)
      ? (raw.profiles as Record<string, unknown>)
      : {}
  const profiles: Record<string, MessageBoxProfile> = {}
  for (const [id, profile] of Object.entries(defaults.profiles)) {
    profiles[id] = clone(profile)
  }
  for (const [id, entry] of Object.entries(source)) {
    if (!ID_PATTERN.test(id)) continue
    if (Object.keys(profiles).length >= MESSAGE_BOX_MAX_PROFILES && !profiles[id]) continue
    const fallback = defaults.profiles[id] ?? profiles[id] ?? defaults.profiles.default
    profiles[id] = sanitizeMessageBoxProfile(entry, fallback, id)
  }
  if (!profiles.default) profiles.default = clone(defaults.profiles.default)
  const defaultProfile =
    typeof raw.defaultProfile === 'string' && profiles[raw.defaultProfile]
      ? raw.defaultProfile
      : 'default'
  return {
    schemaVersion: MESSAGE_BOX_CONFIG_SCHEMA_VERSION,
    profiles,
    defaultProfile,
    maxBoxes: numberValue(raw.maxBoxes, defaults.maxBoxes, 1, 16),
    maxBodyChars: numberValue(raw.maxBodyChars, defaults.maxBodyChars, 100, 100_000),
    maxDurationMs: numberValue(
      raw.maxDurationMs,
      defaults.maxDurationMs,
      MESSAGE_BOX_MIN_DURATION_MS,
      3_600_000
    )
  }
}

export interface ResolvedMessageBox {
  requestId: string
  tag: string
  source: string
  preset: string
  title: string
  tone: MessageBoxTone
  icon: MessageBoxIconId
  titlebar: boolean
  closable: boolean
  durationMs: number
  focus: MessageBoxFocus
  mouse: MessageBoxMouse
  level: MessageBoxLevel
  replace: boolean
  position: MessageBoxPosition
  appearance: MessageBoxAppearance
  sections: MessageBoxSection[]
  actions: MessageBoxAction[]
}

export function resolveMessageBoxRequest(
  value: unknown,
  config: MessageBoxConfig
): ResolvedMessageBox {
  const raw =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  const appearanceRef = typeof raw.appearance === 'string' ? raw.appearance : ''
  const presetId =
    (typeof raw.preset === 'string' && raw.preset) ||
    appearanceRef ||
    config.defaultProfile
  const profile =
    config.profiles[presetId] ??
    config.profiles[config.defaultProfile] ??
    config.profiles.default ??
    DEFAULT_PROFILE
  const overrides =
    raw.appearance && typeof raw.appearance === 'object' && !Array.isArray(raw.appearance)
      ? (raw.appearance as Record<string, unknown>)
      : {}
  const appearance = sanitizeMessageBoxAppearance(
    Object.keys(overrides).length ? { ...profile.appearance, ...overrides } : profile.appearance,
    profile.appearance
  )
  const positionRaw =
    raw.position && typeof raw.position === 'object' && !Array.isArray(raw.position)
      ? (raw.position as Record<string, unknown>)
      : {}
  const position = sanitizeMessageBoxPosition(
    Object.keys(positionRaw).length ? { ...profile.position, ...positionRaw } : profile.position,
    profile.position
  )
  const tone = toneValue(raw.tone, 'info')
  const icon = iconValue(raw.icon, profile.icon ?? tone)
  const sections: MessageBoxSection[] = []
  const sourceSections = Array.isArray(raw.sections) ? raw.sections : []
  for (const entry of sourceSections.slice(0, MESSAGE_BOX_MAX_SECTIONS)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const item = entry as Record<string, unknown>
    const text = bodyTextValue(item.text, '', config.maxBodyChars)
    if (!text) continue
    sections.push({ label: textValue(item.label, '', 40), text })
  }
  const body = bodyTextValue(raw.body, '', config.maxBodyChars)
  if (body) sections.push({ label: '', text: body })
  const total = sections.reduce((sum, section) => sum + section.text.length, 0)
  if (total > config.maxBodyChars) {
    throw new MessageBoxRequestError(
      400,
      'BODY_TOO_LARGE',
      `Message body is limited to ${config.maxBodyChars} characters.`
    )
  }
  const actions: MessageBoxAction[] = []
  const sourceActions = Array.isArray(raw.actions) ? raw.actions : []
  for (const entry of sourceActions.slice(0, MESSAGE_BOX_MAX_ACTIONS)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const item = entry as Record<string, unknown>
    const id = typeof item.id === 'string' && ACTION_ID_PATTERN.test(item.id) ? item.id : ''
    const label = textValue(item.label, '', 40)
    const kind = ACTION_KINDS.includes(item.kind as MessageBoxActionKind)
      ? (item.kind as MessageBoxActionKind)
      : null
    if (!id || !label || !kind) continue
    actions.push({
      id,
      label,
      kind,
      value: typeof item.value === 'string' ? item.value.slice(0, 100_000) : '',
      primary: item.primary === true
    })
  }
  const durationRaw = finite(raw.durationMs) ?? profile.durationMs
  const durationMs =
    durationRaw <= 0
      ? 0
      : clamp(
          Math.round(durationRaw),
          MESSAGE_BOX_MIN_DURATION_MS,
          config.maxDurationMs
        )
  const tag = idValue(raw.tag)
  return {
    requestId: idValue(raw.requestId),
    tag: tag || `message-box-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    source: textValue(raw.source, 'external', 80) || 'external',
    preset: profile.id,
    title: textValue(raw.title, '', MESSAGE_BOX_MAX_TITLE),
    tone,
    icon,
    titlebar:
      typeof raw.titlebar === 'boolean' ? raw.titlebar : profile.titlebar,
    closable:
      typeof raw.closable === 'boolean' ? raw.closable : profile.closable,
    durationMs,
    focus: focusValue(raw.focus, profile.focus),
    mouse: mouseValue(raw.mouse, profile.mouse),
    level: levelValue(raw.level, profile.level),
    replace: raw.replace === true,
    position,
    appearance,
    sections,
    actions
  }
}

export interface MessageBoxWorkArea {
  x: number
  y: number
  width: number
  height: number
}

function anchorBias(anchor: MessageBoxAnchor): [number, number] {
  switch (anchor) {
    case 'top-left':
      return [0, 0]
    case 'top-center':
      return [0.5, 0]
    case 'top-right':
      return [1, 0]
    case 'center-left':
      return [0, 0.5]
    case 'center':
      return [0.5, 0.5]
    case 'center-right':
      return [1, 0.5]
    case 'bottom-left':
      return [0, 1]
    case 'bottom-center':
      return [0.5, 1]
    case 'bottom-right':
    default:
      return [1, 1]
  }
}

/** Pure work-area math; the manager supplies the display work area. */
export function messageBoxBounds(
  area: MessageBoxWorkArea,
  size: { width: number; height: number },
  position: MessageBoxPosition
): { x: number; y: number; width: number; height: number } {
  const margin = clamp(position.margin, 0, 200)
  const width = Math.min(size.width, Math.max(0, area.width - margin * 2))
  const height = Math.min(size.height, Math.max(0, area.height - margin * 2))
  const [defaultX, defaultY] = anchorBias(position.anchor)
  const biasX = clamp(position.biasX ?? defaultX, 0, 1)
  const biasY = clamp(position.biasY ?? defaultY, 0, 1)
  const freeW = Math.max(0, area.width - width - margin * 2)
  const freeH = Math.max(0, area.height - height - margin * 2)
  let x = area.x + margin + Math.round(freeW * biasX) + position.offsetX
  let y = area.y + margin + Math.round(freeH * biasY) + position.offsetY
  x = Math.min(Math.max(x, area.x), area.x + Math.max(0, area.width - width))
  y = Math.min(Math.max(y, area.y), area.y + Math.max(0, area.height - height))
  return { x, y, width, height }
}
