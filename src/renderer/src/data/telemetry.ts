/**
 * Presentation-only telemetry fixtures for the current UI shell.
 * Domain features must not read these values; wire real module state through
 * feature stores and the tool layer instead.
 */
import { MODULES } from './modules'

export interface ModuleTelemetry {
  priority: string
  status: string
  load: number
  channel: string
  signal: number[]
  output: string[]
}

export const MODULE_TELEMETRY: Record<string, ModuleTelemetry> = {
  tasks: {
    priority: 'P-01',
    status: 'ACTIVE',
    load: 62,
    channel: 'CH-01',
    signal: [18, 34, 24, 51, 39, 63, 42, 71, 52, 66, 48, 74],
    output: ['TASK BUS SYNCHRONIZED', '02 / 05 OBJECTIVES LOCKED', 'NEXT WINDOW 25 MIN']
  },
  reminders: {
    priority: 'P-02',
    status: 'ARMED',
    load: 28,
    channel: 'CH-02',
    signal: [8, 12, 10, 18, 13, 22, 14, 17, 11, 19, 15, 12],
    output: ['03 EVENTS QUEUED', 'NEXT ALARM 00:42', 'TIMER BUS STABLE']
  },
  notes: {
    priority: 'P-03',
    status: 'SYNCED',
    load: 44,
    channel: 'CH-03',
    signal: [31, 26, 44, 38, 29, 47, 35, 42, 32, 49, 41, 36],
    output: ['12 ENTRIES INDEXED', 'CAPTURE BUFFER CLEAR', 'LOCAL STORE OPTIMAL']
  },
  focus: {
    priority: 'P-04',
    status: 'RUNNING',
    load: 78,
    channel: 'CH-04',
    signal: [22, 40, 36, 58, 49, 72, 57, 84, 63, 77, 59, 88],
    output: ['DEEP WORK WINDOW OPEN', '25:00 SESSION READY', 'FLOW SIGNAL NOMINAL']
  },
  files: {
    priority: 'P-05',
    status: 'INDEXED',
    load: 36,
    channel: 'CH-05',
    signal: [14, 19, 16, 25, 21, 28, 18, 24, 20, 31, 23, 27],
    output: ['24 FILES IN BUFFER', 'RECENT INDEX READY', 'NO LOCKED VOLUMES']
  },
  system: {
    priority: 'P-06',
    status: 'NOMINAL',
    load: 47.8,
    channel: 'CH-06',
    signal: [37, 42, 39, 48, 43, 51, 44, 47, 40, 53, 46, 49],
    output: ['LOCAL NODE STABLE', 'MEMORY PRESSURE LOW', 'NO EXTERNAL SIGNAL']
  }
}

export function telemetryFor(id: string): ModuleTelemetry {
  return MODULE_TELEMETRY[id] ?? MODULE_TELEMETRY.tasks
}

export const SYSTEM_EVENTS = [
  { time: '01:20', code: 'SYS.01', text: 'MODULE BUS INITIALIZED / 06 CHANNELS', tone: 'ok' },
  { time: '01:21', code: 'TSK.02', text: 'TODAY FOCUS ARRAY SYNCHRONIZED', tone: 'warn' },
  { time: '01:22', code: 'CAP.03', text: 'NOTE BUFFER FLUSHED TO LOCAL STORE', tone: 'ok' },
  { time: '01:23', code: 'FOC.04', text: 'DEEP WORK WINDOW LEFT OPEN', tone: 'warn' },
  { time: '01:24', code: 'SYS.05', text: 'CARRIER SHELL NOMINAL / NO ALERTS', tone: 'ok' }
] as const

export const SYSTEM_LOAD = 47.8

export function moduleLabel(id: string): string {
  return MODULES.find((module) => module.id === id)?.name.toUpperCase() ?? id.toUpperCase()
}
