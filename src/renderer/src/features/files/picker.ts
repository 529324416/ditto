import type { FilesEntry } from '@shared/files'
import { filesIconKind } from './model'

export type FilesPickerType =
  | 'all'
  | 'image'
  | 'video'
  | 'pdf'
  | 'document'
  | 'sheet'
  | 'archive'
  | 'audio'
  | 'code'
  | 'other'

export interface FilesPickerTypeOption {
  id: FilesPickerType
  label: string
}

export const FILES_PICKER_TYPES: readonly FilesPickerTypeOption[] = [
  { id: 'all', label: 'ALL FILES' },
  { id: 'image', label: 'IMAGES' },
  { id: 'video', label: 'VIDEOS' },
  { id: 'pdf', label: 'PDF' },
  { id: 'document', label: 'DOCUMENTS' },
  { id: 'sheet', label: 'SHEETS' },
  { id: 'archive', label: 'ARCHIVES' },
  { id: 'audio', label: 'AUDIO' },
  { id: 'code', label: 'CODE' },
  { id: 'other', label: 'OTHER' }
]

export function filesPickerType(entry: FilesEntry): Exclude<FilesPickerType, 'all'> {
  if (entry.kind !== 'file') return 'other'
  switch (filesIconKind(entry)) {
    case 'image':
      return 'image'
    case 'video':
      return 'video'
    case 'pdf':
      return 'pdf'
    case 'doc':
      return 'document'
    case 'sheet':
      return 'sheet'
    case 'archive':
      return 'archive'
    case 'audio':
      return 'audio'
    case 'code':
      return 'code'
    default:
      return 'other'
  }
}

export function filesPickerTypeLabel(type: FilesPickerType): string {
  return FILES_PICKER_TYPES.find((option) => option.id === type)?.label ?? 'OTHER'
}

export function filesPickerTypeOptions(mode: 'file' | 'image'): FilesPickerTypeOption[] {
  if (mode === 'image') return [{ id: 'image', label: 'IMAGES' }]
  return FILES_PICKER_TYPES.slice()
}

/**
 * Title relevance is deliberately weighted above the type constraint:
 * exact title > title prefix > title contains > type-only match. The picker
 * filters non-matching titles; this score orders the remaining matches.
 */
export function filesPickerTitleScore(name: string, query: string): number {
  const needle = query.trim().toLowerCase()
  if (!needle) return 0
  const value = name.toLowerCase()
  if (value === needle) return 100
  if (value.startsWith(needle)) return 60
  if (value.includes(needle)) return 30
  return 0
}

export function rankFilesForPicker(
  entries: readonly FilesEntry[],
  query: string,
  type: FilesPickerType
): FilesEntry[] {
  const needle = query.trim().toLowerCase()
  return entries
    .filter((entry) => entry.kind === 'file')
    .filter((entry) => type === 'all' || filesPickerType(entry) === type)
    .filter((entry) => !needle || entry.name.toLowerCase().includes(needle))
    .map((entry) => ({
      entry,
      title: filesPickerTitleScore(entry.name, needle),
      type: type === 'all' ? 0 : 5
    }))
    .sort((a, b) => {
      const score = b.title + b.type - (a.title + a.type)
      if (score !== 0) return score
      if (a.entry.uploadedAt !== b.entry.uploadedAt) {
        return b.entry.uploadedAt - a.entry.uploadedAt
      }
      return a.entry.name.localeCompare(b.entry.name)
    })
    .map((item) => item.entry)
}

export function filesPickerUploadedLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—'
  const date = new Date(seconds * 1000)
  if (Number.isNaN(date.getTime())) return '—'
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
