import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, lstat, mkdir, readdir, readFile, rename, rm, unlink } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

const CONTENT_HASH_PATTERN = /^[a-f0-9]{64}$/i
const SMALL_FILE_COMPARE_BYTES = 1024 * 1024

export interface AttachmentCopyResult {
  files: number
  bytes: number
}

export interface AttachmentStoreStats {
  sessionCount: number
  fileCount: number
  totalBytes: number
}

function comparable(path: string): string {
  const resolved = resolve(path)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

export function isSamePath(a: string, b: string): boolean {
  return comparable(a) === comparable(b)
}

export function isSameOrInside(parent: string, child: string): boolean {
  const rel = relative(comparable(parent), comparable(child))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function isStrictlyInside(parent: string, child: string): boolean {
  const rel = relative(comparable(parent), comparable(child))
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

/** Rejects same-path, nested and non-absolute migration endpoints. */
export function assertAttachmentRootPaths(fromPath: string, toPath: string): void {
  if (!fromPath || !toPath) throw new Error('Attachment root paths are required.')
  if (!isAbsolute(fromPath) || !isAbsolute(toPath)) {
    throw new Error('Attachment root paths must be absolute.')
  }
  const from = resolve(fromPath)
  const to = resolve(toPath)
  if (isSamePath(from, to)) throw new Error('The new attachment root is the current root.')
  if (isStrictlyInside(from, to)) {
    throw new Error('The new attachment root cannot be inside the current root.')
  }
  if (isStrictlyInside(to, from)) {
    throw new Error('The current attachment root cannot be inside the new root.')
  }
}

async function hashFile(path: string): Promise<string> {
  return await new Promise<string>((resolveHash, rejectHash) => {
    const hash = createHash('sha256')
    const stream = createReadStream(path)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', rejectHash)
    stream.on('end', () => resolveHash(hash.digest('hex')))
  })
}

async function sameSmallFile(source: string, target: string): Promise<boolean> {
  const sourceBytes = await readFile(source)
  const targetBytes = await readFile(target)
  return sourceBytes.equals(targetBytes)
}

async function copyFileVerified(
  source: string,
  target: string,
  created: string[]
): Promise<{ copied: boolean; bytes: number }> {
  const name = basename(source)
  const expectedHash = CONTENT_HASH_PATTERN.test(name) ? name.toLowerCase() : null
  const sourceInfo = await lstat(source)
  if (!sourceInfo.isFile()) throw new Error(`Attachment store contains a non-file entry: ${name}`)

  try {
    const targetInfo = await lstat(target)
    if (!targetInfo.isFile()) {
      throw new Error(`The new attachment root already contains a folder named ${name}.`)
    }
    if (expectedHash) {
      const [sourceHash, targetHash] = await Promise.all([hashFile(source), hashFile(target)])
      if (sourceHash !== targetHash) {
        throw new Error(`The new attachment root already contains a different file: ${name}`)
      }
      return { copied: false, bytes: sourceInfo.size }
    }
    if (sourceInfo.size <= SMALL_FILE_COMPARE_BYTES) {
      if (!(await sameSmallFile(source, target))) {
        throw new Error(`The new attachment root already contains a different file: ${name}`)
      }
      return { copied: false, bytes: sourceInfo.size }
    }
    if (targetInfo.size !== sourceInfo.size) {
      throw new Error(`The new attachment root already contains a different file: ${name}`)
    }
    return { copied: false, bytes: sourceInfo.size }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }

  const tempPath = `${target}.tmp-${randomUUID()}`
  try {
    await copyFile(source, tempPath)
    if (expectedHash) {
      const copiedHash = await hashFile(tempPath)
      if (copiedHash !== expectedHash) {
        throw new Error(`Attachment bytes changed while migrating ${name}.`)
      }
    }
    await rename(tempPath, target)
    created.push(target)
    return { copied: true, bytes: sourceInfo.size }
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw error
  }
}

async function walk(
  sourceRoot: string,
  targetRoot: string,
  relativeDir: string,
  created: string[],
  result: AttachmentCopyResult
): Promise<void> {
  const sourceDir = join(sourceRoot, relativeDir)
  const entries = await readdir(sourceDir, { withFileTypes: true })
  entries.sort((a, b) => a.name.localeCompare(b.name))

  for (const entry of entries) {
    const relativePath = relativeDir ? join(relativeDir, entry.name) : entry.name
    const sourcePath = join(sourceRoot, relativePath)
    const targetPath = join(targetRoot, relativePath)
    const info = await lstat(sourcePath)
    if (info.isSymbolicLink()) {
      throw new Error(`Attachment stores cannot contain symlinks: ${relativePath}`)
    }
    if (info.isDirectory()) {
      await mkdir(targetPath, { recursive: true })
      await walk(sourceRoot, targetRoot, relativePath, created, result)
      continue
    }
    if (!info.isFile()) continue
    const copied = await copyFileVerified(sourcePath, targetPath, created)
    result.files += 1
    result.bytes += copied.bytes
  }
}

/**
 * Copies a `.wireclaw` tree into a new root. Existing identical files are
 * accepted (so a previous partial migration can resume); different files abort
 * the whole copy. Verification is content-hash based for attachment blobs.
 */
export async function copyAttachmentRoot(
  fromPath: string,
  toPath: string
): Promise<AttachmentCopyResult> {
  assertAttachmentRootPaths(fromPath, toPath)
  const sourceRoot = resolve(fromPath)
  const targetRoot = resolve(toPath)
  const result: AttachmentCopyResult = { files: 0, bytes: 0 }

  try {
    const info = await lstat(sourceRoot)
    if (!info.isDirectory()) throw new Error('The current attachment root is not a folder.')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      await mkdir(targetRoot, { recursive: true })
      return result
    }
    throw error
  }

  await mkdir(targetRoot, { recursive: true })
  const created: string[] = []
  try {
    await walk(sourceRoot, targetRoot, '', created, result)
    return result
  } catch (error) {
    for (const path of created) {
      await unlink(path).catch(() => undefined)
    }
    throw error
  }
}

export async function removeAttachmentRoot(path: string): Promise<void> {
  await rm(resolve(path), { recursive: true, force: true })
}

export async function collectAttachmentStats(rootPath: string): Promise<AttachmentStoreStats> {
  const stats: AttachmentStoreStats = { sessionCount: 0, fileCount: 0, totalBytes: 0 }
  let entries
  try {
    entries = await readdir(rootPath, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return stats
    throw error
  }

  async function walkFiles(directory: string): Promise<void> {
    const children = await readdir(directory, { withFileTypes: true })
    for (const child of children) {
      const fullPath = join(directory, child.name)
      if (child.isSymbolicLink()) continue
      if (child.isDirectory()) {
        await walkFiles(fullPath)
        continue
      }
      if (!child.isFile() || !CONTENT_HASH_PATTERN.test(child.name)) continue
      try {
        const info = await lstat(fullPath)
        stats.fileCount += 1
        stats.totalBytes += info.size
      } catch {
        // Concurrent cleanup may remove a file while stats are collected.
      }
    }
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    stats.sessionCount += 1
    await walkFiles(join(rootPath, entry.name))
  }

  return stats
}
