import {
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder
} from '@lucide/vue'
import type { Component } from 'vue'
import type { FilesEntry } from '@shared/files'
import { filesIconKind, type FilesIconKind } from '@renderer/features/files/model'

const ICONS: Record<FilesIconKind, Component> = {
  folder: Folder,
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  pdf: FileText,
  sheet: FileSpreadsheet,
  doc: FileText,
  archive: FileArchive,
  code: FileCode2,
  file: File
}

/** Shared kind icon used by the Files page and its read-only attachments view. */
export function filesIconFor(entry: FilesEntry): Component {
  return ICONS[filesIconKind(entry)]
}
