import type { CommandDefinition } from '@renderer/tools/commands/model'

/**
 * Files commands are surface-bound: `FilesView` supplies the handlers that use
 * its selection and modal state. They appear in the command list even while the
 * module is closed, but only respond when the Files page is mounted.
 */
export const filesCommands: readonly CommandDefinition[] = [
  {
    id: 'files.new-folder',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'New folder',
    titleZh: '新建文件夹',
    description: '在 Files 当前目录新建文件夹。',
    source: 'files',
    group: 'MODULES',
    meta: 'FILES',
    icon: 'files-new-folder',
    keywords: ['new', 'folder', 'directory', '新建', '文件夹', '资产'],
    defaultBinding: 'CommandOrControl+N',
    defaultScope: 'app',
    scopes: ['app'],
    allowInEditable: true,
    surface: true
  },
  {
    id: 'files.rename',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Rename selected file',
    titleZh: '重命名选中项',
    description: '重命名 Files 中选中的文件或文件夹。',
    source: 'files',
    group: 'MODULES',
    meta: 'FILES',
    icon: 'files-rename',
    keywords: ['rename', 'file', 'folder', '重命名', '文件'],
    defaultBinding: 'F2',
    defaultScope: 'app',
    scopes: ['app'],
    allowInEditable: true,
    surface: true
  },
  {
    id: 'files.delete',
    origin: 'builtin',
    runtime: 'renderer',
    title: 'Move selected file to trash',
    titleZh: '移入回收站',
    description: '把 Files 中选中的条目移入回收站。',
    source: 'files',
    group: 'MODULES',
    meta: 'FILES',
    icon: 'files-delete',
    keywords: ['delete', 'remove', 'trash', '删除', '回收站'],
    defaultBinding: 'Delete',
    defaultScope: 'app',
    scopes: ['app'],
    surface: true
  }
]
