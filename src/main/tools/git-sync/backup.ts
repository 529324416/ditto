import { cp, copyFile, mkdir, readdir, rm, stat } from 'node:fs/promises'
import { basename, isAbsolute, join, relative, resolve } from 'node:path'

export interface WorkspaceBackupResult {
  directory: string
  files: number
  createdAt: string
}

const SYNC_BACKUP_LIMIT = 20

function backupStamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-')
}

async function isFile(path: string): Promise<boolean> {
  const info = await stat(path).catch(() => null)
  return Boolean(info?.isFile())
}

async function isDirectory(path: string): Promise<boolean> {
  const info = await stat(path).catch(() => null)
  return Boolean(info?.isDirectory())
}

async function pruneSyncBackups(root: string, keep = SYNC_BACKUP_LIMIT): Promise<void> {
  const backupsDir = join(root, 'backups')
  let names: string[]
  try {
    names = await readdir(backupsDir)
  } catch {
    return
  }

  const entries: Array<{ name: string; path: string; time: number; directory: boolean }> = []
  for (const name of names) {
    const isSyncDir = name.startsWith('sync-')
    const isSyncFile = /-sync-[^/]*\.json$/.test(name)
    if (!isSyncDir && !isSyncFile) continue
    const path = join(backupsDir, name)
    const info = await stat(path).catch(() => null)
    if (!info) continue
    entries.push({ name, path, time: info.mtimeMs, directory: info.isDirectory() })
  }

  entries.sort((a, b) => b.time - a.time)
  for (const entry of entries.slice(keep)) {
    await rm(entry.path, { recursive: entry.directory, force: true }).catch(() => undefined)
  }
}

/**
 * Snapshots workspace.json + modules + notes before a destructive cloud pull.
 * The full snapshot lives in backups/sync-<stamp>/; each module is also copied
 * to backups/<key>-sync-<stamp>.json so the existing BACKUPS UI can restore it.
 */
export async function backupWorkspace(
  root: string,
  date = new Date()
): Promise<WorkspaceBackupResult> {
  const stamp = backupStamp(date)
  const backupsDir = join(root, 'backups')
  const directory = join(backupsDir, `sync-${stamp}`)
  await mkdir(directory, { recursive: true })

  let files = 0
  const manifestPath = join(root, 'workspace.json')
  if (await isFile(manifestPath)) {
    await copyFile(manifestPath, join(directory, 'workspace.json'))
    files += 1
  }

  const modulesDir = join(root, 'modules')
  if (await isDirectory(modulesDir)) {
    await cp(modulesDir, join(directory, 'modules'), { recursive: true, force: true })
    let names: string[] = []
    try {
      names = await readdir(modulesDir)
    } catch {
      names = []
    }
    for (const name of names) {
      if (!name.endsWith('.json')) continue
      const source = join(modulesDir, name)
      if (!(await isFile(source))) continue
      const stem = name.slice(0, -'.json'.length)
      await copyFile(source, join(backupsDir, `${stem}-sync-${stamp}.json`))
      files += 1
    }
  }

  const notesDir = join(root, 'notes')
  if (await isDirectory(notesDir)) {
    await cp(notesDir, join(directory, 'notes'), { recursive: true, force: true })
  }

  const aiDir = join(root, 'ai')
  if (await isDirectory(aiDir)) {
    await cp(aiDir, join(directory, 'ai'), { recursive: true, force: true })
  }

  const scriptsDir = join(root, 'scripts')
  if (await isDirectory(scriptsDir)) {
    await cp(scriptsDir, join(directory, 'scripts'), { recursive: true, force: true })
  }

  const filesManifest = join(root, 'files', '.ditto', 'files.json')
  if (await isFile(filesManifest)) {
    await mkdir(join(directory, 'files', '.ditto'), { recursive: true })
    await copyFile(filesManifest, join(directory, 'files', '.ditto', 'files.json'))
  }

  await pruneSyncBackups(root)
  return { directory, files, createdAt: date.toISOString() }
}

export async function restoreWorkspaceBackup(root: string, directory: string): Promise<void> {
  const backupsDir = resolve(root, 'backups')
  const target = resolve(directory)
  const inside = relative(backupsDir, target)
  if (!inside || inside.startsWith('..') || isAbsolute(inside)) {
    throw new Error('Backup directory is outside the workspace backups folder')
  }
  if (!basename(target).startsWith('sync-')) {
    throw new Error('Not a cloud sync backup')
  }
  const backupManifest = join(target, 'workspace.json')
  if (await isFile(backupManifest)) {
    await copyFile(backupManifest, join(root, 'workspace.json'))
  }
  const backupModules = join(target, 'modules')
  if (await isDirectory(backupModules)) {
    await rm(join(root, 'modules'), { recursive: true, force: true })
    await cp(backupModules, join(root, 'modules'), { recursive: true, force: true })
  }
  const backupNotes = join(target, 'notes')
  if (await isDirectory(backupNotes)) {
    await rm(join(root, 'notes'), { recursive: true, force: true })
    await cp(backupNotes, join(root, 'notes'), { recursive: true, force: true })
  }
  const backupAi = join(target, 'ai')
  if (await isDirectory(backupAi)) {
    await rm(join(root, 'ai'), { recursive: true, force: true })
    await cp(backupAi, join(root, 'ai'), { recursive: true, force: true })
  }
  const backupScripts = join(target, 'scripts')
  if (await isDirectory(backupScripts)) {
    await rm(join(root, 'scripts'), { recursive: true, force: true })
    await cp(backupScripts, join(root, 'scripts'), { recursive: true, force: true })
  }
  const backupFilesManifest = join(target, 'files', '.ditto', 'files.json')
  if (await isFile(backupFilesManifest)) {
    await mkdir(join(root, 'files', '.ditto'), { recursive: true })
    await copyFile(backupFilesManifest, join(root, 'files', '.ditto', 'files.json'))
  }
}
