import { createHash } from 'node:crypto'
import {
  createReadStream,
  createWriteStream,
  type Dirent,
  type ReadStream,
  type WriteStream
} from 'node:fs'
import {
  mkdir,
  readFile,
  readdir,
  rm,
  stat
} from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { finished, pipeline } from 'node:stream/promises'
import { ZipFile } from 'yazl'
import yauzl from 'yauzl'
import { SessionSerializer } from 'wireclaw'
import {
  FILES_MAX_FILE_BYTES,
  FILES_MAX_WORKSPACE_BYTES,
  FILES_META_MAX_BYTES,
  FILES_META_SCHEMA_VERSION,
  FILES_NORMAL_MAX_BYTES,
  filesStorageTier,
  isFilesHash,
  sanitizeFilesDocument,
  type FilesDocument
} from '../../shared/files'
import {
  NOTES_META_SCHEMA_VERSION,
  isNotesFilePath,
  isValidNotesIconId,
  normalizeNotesPath
} from '../../shared/notes'
import {
  NOTES_COMMENTS_SCHEMA_VERSION,
  NOTES_MAX_COMMENTS_FILE_BYTES,
  isMarkdownNotesPath,
  isNotesCommentSidecarPath,
  sanitizeNotesComments
} from '../../shared/notes-comments'
import { notesCommentSidecarRelative } from './notes-comments'
import { sanitizeScriptsDocument } from '../../shared/scripts'
import {
  AI_SESSION_MAX_BYTES,
  AI_SESSION_MAX_COUNT,
  AI_SESSION_MAX_DEPTH,
  AI_SESSIONS_INDEX_FILE,
  AI_SESSIONS_META_DIR,
  aiSessionIdFromPath,
  isAiSessionFilePath,
  sanitizeAiSessionEnvelope,
  sanitizeAiSessionIndex
} from '../../shared/ai-session'
import {
  WORKSPACE_ARCHIVE_ENTRY,
  WORKSPACE_ARCHIVE_MAX_BYTES,
  WORKSPACE_ARCHIVE_MAX_ENTRIES,
  isWorkspaceArchiveManifest,
  type WorkspaceArchiveManifest
} from '../../shared/workspace'

const ALLOWED_ROOTS = new Set([
  WORKSPACE_ARCHIVE_ENTRY,
  'workspace.json',
  'modules',
  'notes',
  'files',
  'ai',
  'scripts'
])
const MAX_MODULE_BYTES = 5 * 1024 * 1024
const MODULE_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/

function isDirectoryName(name: string): boolean {
  return name.endsWith('/')
}

function safeEntryName(name: string): string | null {
  if (!name || name.length > 240) return null
  if (name.includes('\\') || name.includes('\0')) return null
  if (name.startsWith('/') || name.startsWith('.')) {
    // `bundle.json` / `.ditto` are allowed below; reject generic dot paths.
  }
  const normalized = name.replace(/\/$/, '')
  if (!normalized || normalized.startsWith('/') || normalized.includes('\\')) return null
  if (normalized.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    return null
  }
  const root = normalized.split('/')[0] ?? ''
  if (!ALLOWED_ROOTS.has(root)) return null
  return normalized
}

async function isFile(path: string): Promise<boolean> {
  return Boolean((await stat(path).catch(() => null))?.isFile())
}

async function walk(source: string, targetPrefix: string, add: (sourcePath: string, name: string, directory: boolean) => void, skip?: (name: string) => boolean): Promise<void> {
  let entries
  try {
    entries = await readdir(source, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const full = join(source, entry.name)
    const name = targetPrefix ? `${targetPrefix}/${entry.name}` : entry.name
    if (skip?.(name)) continue
    if (entry.isDirectory()) {
      add(full, name, true)
      await walk(full, name, add, skip)
    } else if (entry.isFile()) {
      add(full, name, false)
    }
  }
}

async function countFiles(directory: string): Promise<number> {
  let count = 0
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    if (entry.isDirectory()) count += await countFiles(join(directory, entry.name))
    else if (entry.isFile()) count += 1
  }
  return count
}

async function fileHash(path: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

export async function buildWorkspaceArchiveManifest(
  sourceRoot: string,
  appId: string,
  appVersion: string,
  workspaceName: string
): Promise<WorkspaceArchiveManifest> {
  const workspace = JSON.parse(await readFile(join(sourceRoot, 'workspace.json'), 'utf8')) as Record<string, unknown>
  const modules: WorkspaceArchiveManifest['modules'] = []
  const modulesRaw = workspace.modules
  if (modulesRaw && typeof modulesRaw === 'object' && !Array.isArray(modulesRaw)) {
    for (const [id, value] of Object.entries(modulesRaw as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue
      const item = value as Record<string, unknown>
      if (
        typeof item.schemaVersion === 'number' &&
        Number.isInteger(item.schemaVersion) &&
        item.schemaVersion >= 1 &&
        typeof item.updatedAt === 'string'
      ) {
        modules.push({ id, schemaVersion: item.schemaVersion, updatedAt: item.updatedAt })
      }
    }
  }

  let files: WorkspaceArchiveManifest['files'] = null
  if (await isFile(join(sourceRoot, 'files', '.ditto', 'files.json'))) {
    try {
      const document = sanitizeFilesDocument(
        JSON.parse(await readFile(join(sourceRoot, 'files', '.ditto', 'files.json'), 'utf8'))
      )
      files = {
        schemaVersion: document.schemaVersion,
        files: document.files.length,
        bytes: totalBytes(document)
      }
    } catch {
      files = null
    }
  }

  return {
    format: 'ditto.workspace',
    formatVersion: 2,
    appId,
    appVersion,
    exportedAt: new Date().toISOString(),
    workspace: {
      name: workspaceName,
      createdAt: typeof workspace.createdAt === 'string' ? workspace.createdAt : new Date().toISOString(),
      updatedAt: typeof workspace.updatedAt === 'string' ? workspace.updatedAt : new Date().toISOString()
    },
    modules: modules.sort((a, b) => a.id.localeCompare(b.id)),
    notes: { files: await countFiles(join(sourceRoot, 'notes')) },
    files,
    ai: { sessions: await countAiSessionFiles(join(sourceRoot, 'ai', 'sessions')) }
  }
}

async function countAiSessionFiles(directory: string, relative = ''): Promise<number> {
  let count = 0
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      if (childRelative === AI_SESSIONS_META_DIR) continue
      count += await countAiSessionFiles(join(directory, entry.name), childRelative)
      continue
    }
    if (entry.isFile() && isAiSessionFilePath(childRelative)) count += 1
  }
  return count
}

function totalBytes(document: FilesDocument): number {
  let total = 0
  for (const file of document.files) total += file.size
  for (const entry of document.trash) for (const file of entry.files) total += file.size
  return total
}

export async function writeWorkspaceArchive(
  sourceRoot: string,
  targetPath: string,
  manifest: WorkspaceArchiveManifest
): Promise<void> {
  const zip = new ZipFile()
  const output = createWriteStream(targetPath)
  const finishedOutput = finished(output as WriteStream)
  zip.outputStream.pipe(output)

  zip.addBuffer(Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8'), WORKSPACE_ARCHIVE_ENTRY)
  if (await isFile(join(sourceRoot, 'workspace.json'))) {
    zip.addFile(join(sourceRoot, 'workspace.json'), 'workspace.json')
  }
  await walk(join(sourceRoot, 'modules'), 'modules', (sourcePath, name, directory) => {
    if (directory) zip.addEmptyDirectory(`${name}/`)
    else zip.addFile(sourcePath, name)
  })
  await walk(join(sourceRoot, 'notes'), 'notes', (sourcePath, name, directory) => {
    if (directory) zip.addEmptyDirectory(`${name}/`)
    else if (!name.endsWith('.tmp')) zip.addFile(sourcePath, name)
  })
  await walk(
    join(sourceRoot, 'files'),
    'files',
    (sourcePath, name, directory) => {
      if (directory) zip.addEmptyDirectory(`${name}/`)
      else zip.addFile(sourcePath, name)
    },
    (name) => name === 'files/tmp' || name.startsWith('files/tmp/')
  )
  await walk(
    join(sourceRoot, 'ai'),
    'ai',
    (sourcePath, name, directory) => {
      if (directory) zip.addEmptyDirectory(`${name}/`)
      else zip.addFile(sourcePath, name)
    },
    (name) => name.includes('.tmp-') || name.endsWith('.tmp')
  )
  await walk(
    join(sourceRoot, 'scripts'),
    'scripts',
    (sourcePath, name, directory) => {
      if (directory) zip.addEmptyDirectory(`${name}/`)
      else if (!name.endsWith('.tmp')) zip.addFile(sourcePath, name)
    },
    (name) => name.includes('.tmp-')
  )
  zip.end()
  await finishedOutput
}

function nextEntry(zip: yauzl.ZipFile): Promise<yauzl.Entry | null> {
  return new Promise((resolveEntry, reject) => {
    const onEntry = (entry: yauzl.Entry): void => {
      cleanup()
      resolveEntry(entry)
    }
    const onEnd = (): void => {
      cleanup()
      resolveEntry(null)
    }
    const onError = (error: Error): void => {
      cleanup()
      reject(error)
    }
    const cleanup = (): void => {
      zip.removeListener('entry', onEntry)
      zip.removeListener('end', onEnd)
      zip.removeListener('error', onError)
    }
    zip.once('entry', onEntry)
    zip.once('end', onEnd)
    zip.once('error', onError)
    zip.readEntry()
  })
}

function openZip(path: string): Promise<yauzl.ZipFile> {
  return new Promise((resolveZip, reject) => {
    yauzl.open(path, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) reject(error ?? new Error('Could not open ZIP archive'))
      else resolveZip(zip)
    })
  })
}

function openEntryStream(zip: yauzl.ZipFile, entry: yauzl.Entry): Promise<ReadStream> {
  return new Promise((resolveStream, reject) => {
    zip.openReadStream(entry, (error, stream) => {
      if (error || !stream) reject(error ?? new Error(`Could not read ${entry.fileName}`))
      else resolveStream(stream as ReadStream)
    })
  })
}

export async function extractWorkspaceArchive(
  archivePath: string,
  targetDir: string
): Promise<WorkspaceArchiveManifest> {
  const info = await stat(archivePath)
  if (!info.isFile() || info.size > WORKSPACE_ARCHIVE_MAX_BYTES) {
    throw new Error('Workspace archive is too large')
  }
  await mkdir(targetDir, { recursive: true })
  const zip = await openZip(archivePath)
  let count = 0
  let total = 0
  const seen = new Set<string>()
  try {
    for (;;) {
      const entry = await nextEntry(zip)
      if (!entry) break
      count += 1
      if (count > WORKSPACE_ARCHIVE_MAX_ENTRIES) throw new Error('Workspace archive has too many entries')
      const name = safeEntryName(entry.fileName)
      if (!name) throw new Error(`Unsafe archive path: ${entry.fileName}`)
      const key = name.toLowerCase()
      if (seen.has(key)) throw new Error(`Duplicate archive path: ${entry.fileName}`)
      seen.add(key)
      if (entry.uncompressedSize > FILES_MAX_FILE_BYTES) {
        throw new Error(`Archive entry is too large: ${entry.fileName}`)
      }
      total += entry.uncompressedSize
      if (total > WORKSPACE_ARCHIVE_MAX_BYTES) throw new Error('Workspace archive is too large')
      const target = resolve(targetDir, name)
      const root = resolve(targetDir)
      if (target !== root && !target.startsWith(`${root}${sep}`)) {
        throw new Error(`Unsafe archive path: ${entry.fileName}`)
      }
      if (isDirectoryName(entry.fileName)) {
        await mkdir(target, { recursive: true })
        continue
      }
      await mkdir(dirname(target), { recursive: true })
      const stream = await openEntryStream(zip, entry)
      await pipeline(stream, createWriteStream(target))
    }
  } finally {
    zip.close()
  }

  const manifestPath = join(targetDir, WORKSPACE_ARCHIVE_ENTRY)
  let manifestRaw: unknown
  try {
    manifestRaw = JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch {
    throw new Error('Workspace archive is missing a valid bundle.json')
  }
  if (!isWorkspaceArchiveManifest(manifestRaw)) {
    throw new Error('Unsupported or incompatible workspace archive')
  }
  return manifestRaw
}

export async function validateWorkspaceArchive(
  extractedRoot: string,
  manifest: WorkspaceArchiveManifest,
  appId: string
): Promise<void> {
  if (manifest.appId !== appId) throw new Error('Workspace archive belongs to another application')
  const workspacePath = join(extractedRoot, 'workspace.json')
  if (!(await isFile(workspacePath))) throw new Error('Workspace archive is missing workspace.json')
  const workspace = JSON.parse(await readFile(workspacePath, 'utf8')) as Record<string, unknown>
  if (
    typeof workspace.id !== 'string' ||
    typeof workspace.createdAt !== 'string' ||
    typeof workspace.updatedAt !== 'string' ||
    !workspace.modules ||
    typeof workspace.modules !== 'object' ||
    Array.isArray(workspace.modules)
  ) {
    throw new Error('Workspace archive has an invalid workspace.json')
  }

  const modulesDir = join(extractedRoot, 'modules')
  const moduleFiles = await readdir(modulesDir).catch(() => [] as string[])
  const expectedModules = new Set(manifest.modules.map((module) => module.id))
  for (const name of moduleFiles) {
    if (!name.endsWith('.json')) throw new Error(`Unsupported module file: ${name}`)
    const id = name.slice(0, -5)
    if (!MODULE_ID.test(id) || !expectedModules.has(id)) {
      throw new Error(`Unknown module file: ${name}`)
    }
    const statInfo = await stat(join(modulesDir, name))
    if (statInfo.size > MAX_MODULE_BYTES) throw new Error(`Module is too large: ${name}`)
    const raw = JSON.parse(await readFile(join(modulesDir, name), 'utf8')) as Record<string, unknown>
    const expected = manifest.modules.find((module) => module.id === id)
    if (
      !expected ||
      raw.schemaVersion !== expected.schemaVersion ||
      typeof raw.updatedAt !== 'string' ||
      !('data' in raw)
    ) {
      throw new Error(`Invalid module document: ${id}`)
    }
  }
  for (const id of expectedModules) {
    if (!moduleFiles.includes(`${id}.json`)) throw new Error(`Module is missing: ${id}`)
  }

  const notesDir = join(extractedRoot, 'notes')
  await validateNotesDirectory(notesDir)
  const scriptsRoot = join(extractedRoot, 'scripts')
  if (await stat(scriptsRoot).then((info) => info.isDirectory(), () => false)) {
    await validateScriptsDirectory(scriptsRoot)
  }
  const aiRoot = join(extractedRoot, 'ai')
  if (await stat(aiRoot).then((info) => info.isDirectory(), () => false)) {
    const aiEntries = await readdir(aiRoot, { withFileTypes: true })
    for (const entry of aiEntries) {
      if (entry.isSymbolicLink()) throw new Error('Workspace archive contains a symbolic link')
      if (!entry.isDirectory() || entry.name !== 'sessions') {
        throw new Error(`Unsupported AI entry: ${entry.name}`)
      }
    }
    const sessionCount = await validateAiSessionsDirectory(join(aiRoot, 'sessions'))
    if (manifest.ai && manifest.ai.sessions !== sessionCount) {
      throw new Error('Workspace archive AI session count does not match its manifest')
    }
  } else if (manifest.ai && manifest.ai.sessions > 0) {
    throw new Error('Workspace archive is missing its AI sessions')
  }
  const filesRoot = join(extractedRoot, 'files')
  if (manifest.files) {
    await validateFilesDirectory(filesRoot, manifest.files.files)
  } else if (
    await stat(filesRoot).then((info) => info.isDirectory(), () => false)
  ) {
    throw new Error('Workspace archive has Files data without a manifest entry')
  }
}

async function validateScriptsDirectory(
  directory: string,
  relativePrefix = ''
): Promise<void> {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const child = join(directory, entry.name)
    const relativePath = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name
    if (entry.isSymbolicLink()) throw new Error('Workspace archive contains a symbolic link')
    if (entry.isDirectory()) {
      await validateScriptsDirectory(child, relativePath)
      continue
    }
    if (!entry.isFile()) throw new Error('Workspace archive contains an unsupported Scripts entry')
    if (relativePath !== '.ditto/scripts.json') continue
    const info = await stat(child)
    if (info.size > MAX_MODULE_BYTES) throw new Error('Workspace archive Scripts metadata is too large')
    try {
      sanitizeScriptsDocument(JSON.parse(await readFile(child, 'utf8')))
    } catch {
      throw new Error('Workspace archive has invalid Scripts metadata')
    }
  }
}

async function validateNotesDirectory(
  directory: string,
  relativePrefix = ''
): Promise<void> {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const child = join(directory, entry.name)
    const relativePath = relativePrefix ? `${relativePrefix}/${entry.name}` : entry.name
    if (entry.isSymbolicLink()) throw new Error('Workspace archive contains a symbolic link')
    if (entry.isDirectory()) {
      await validateNotesDirectory(child, relativePath)
      continue
    }
    if (!entry.isFile()) throw new Error('Workspace archive contains an unsupported Notes entry')
    if (relativePath === '.ditto/notes.json') {
      const meta = JSON.parse(await readFile(child, 'utf8')) as Record<string, unknown>
      if (meta.schemaVersion !== NOTES_META_SCHEMA_VERSION) {
        throw new Error('Workspace archive has an unsupported Notes metadata schema')
      }
      if (!meta.icons || typeof meta.icons !== 'object' || Array.isArray(meta.icons)) {
        throw new Error('Workspace archive has invalid Notes metadata')
      }
      for (const [path, iconId] of Object.entries(meta.icons as Record<string, unknown>)) {
        if (normalizeNotesPath(path) === null || !isValidNotesIconId(iconId)) {
          throw new Error('Workspace archive has invalid Notes icon metadata')
        }
      }
      continue
    }
    if (relativePath.startsWith('.ditto/comments/')) {
      if (!isNotesCommentSidecarPath(relativePath)) {
        throw new Error(`Unsupported Notes file: ${relativePath}`)
      }
      if ((await stat(child)).size > NOTES_MAX_COMMENTS_FILE_BYTES) {
        throw new Error(`Notes comment sidecar is too large: ${relativePath}`)
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(await readFile(child, 'utf8'))
      } catch {
        throw new Error(`Invalid Notes comment sidecar: ${relativePath}`)
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`Invalid Notes comment sidecar: ${relativePath}`)
      }
      const record = parsed as Record<string, unknown>
      if (
        record.schemaVersion !== NOTES_COMMENTS_SCHEMA_VERSION ||
        !isMarkdownNotesPath(record.notePath) ||
        notesCommentSidecarRelative(record.notePath) !== relativePath
      ) {
        throw new Error(`Invalid Notes comment sidecar: ${relativePath}`)
      }
      sanitizeNotesComments(record.comments)
      continue
    }
    if (normalizeNotesPath(relativePath) !== relativePath || !isNotesFilePath(relativePath)) {
      throw new Error(`Unsupported Notes file: ${relativePath}`)
    }
    if ((await stat(child)).size > MAX_MODULE_BYTES) {
      throw new Error(`Notes file is too large: ${relativePath}`)
    }
  }
}

async function validateAiSessionsDirectory(
  directory: string,
  relative = ''
): Promise<number> {
  let count = 0
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch {
    return 0
  }

  for (const entry of entries) {
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name
    const child = join(directory, entry.name)
    if (entry.isSymbolicLink()) throw new Error('Workspace archive contains a symbolic link')
    if (entry.isDirectory()) {
      if (entry.name === AI_SESSIONS_META_DIR) {
        if (relative !== '') throw new Error('Unsupported AI metadata folder')
        const metaEntries = await readdir(child, { withFileTypes: true })
        for (const metaEntry of metaEntries) {
          if (!metaEntry.isFile() || metaEntry.name !== AI_SESSIONS_INDEX_FILE) {
            throw new Error('Unsupported AI session metadata')
          }
        }
        const raw = JSON.parse(await readFile(join(child, AI_SESSIONS_INDEX_FILE), 'utf8')) as unknown
        sanitizeAiSessionIndex(raw)
        continue
      }
      if (childRelative.split('/').length > AI_SESSION_MAX_DEPTH) {
        throw new Error('AI session folder is too deep')
      }
      count += await validateAiSessionsDirectory(child, childRelative)
      continue
    }
    if (!entry.isFile()) throw new Error('Workspace archive contains an unsupported AI entry')
    if (!isAiSessionFilePath(childRelative)) {
      throw new Error(`Unsupported AI session file: ${childRelative}`)
    }
    if ((await stat(child)).size > AI_SESSION_MAX_BYTES) {
      throw new Error(`AI session is too large: ${childRelative}`)
    }
    let raw: unknown
    try {
      raw = JSON.parse(await readFile(child, 'utf8'))
    } catch {
      throw new Error(`AI session is not valid JSON: ${childRelative}`)
    }
    const envelope = sanitizeAiSessionEnvelope(raw)
    if (!envelope || envelope.id !== aiSessionIdFromPath(childRelative)) {
      throw new Error(`Invalid AI session envelope: ${childRelative}`)
    }
    try {
      SessionSerializer.deserialize(envelope.session)
    } catch {
      throw new Error(`Invalid wireclaw session data: ${childRelative}`)
    }
    count += 1
    if (count > AI_SESSION_MAX_COUNT) throw new Error('Workspace archive has too many AI sessions')
  }
  return count
}

async function validateFilesDirectory(directory: string, expectedFiles: number): Promise<void> {
  const manifestPath = join(directory, '.ditto', 'files.json')
  if (!(await isFile(manifestPath))) throw new Error('Workspace archive is missing the Files manifest')
  const raw = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>
  const version = typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 0
  if (version < 1 || version > FILES_META_SCHEMA_VERSION) {
    throw new Error('Workspace archive has an unsupported Files schema')
  }
  if (
    !Array.isArray(raw.folders) ||
    !Array.isArray(raw.files) ||
    !Array.isArray(raw.trash)
  ) {
    throw new Error('Workspace archive has an invalid Files manifest')
  }
  const document = sanitizeFilesDocument(raw)
  if (
    document.folders.length !== raw.folders.length ||
    document.files.length !== raw.files.length ||
    document.trash.length !== raw.trash.length ||
    document.files.length !== expectedFiles
  ) {
    throw new Error('Workspace archive has invalid Files entries')
  }
  const records = [...document.files]
  for (const entry of document.trash) records.push(...entry.files)
  const unique = new Map<string, (typeof records)[number]>()
  for (const file of records) {
    if (!isFilesHash(file.hash)) throw new Error('Workspace archive has an invalid Files hash')
    if (
      !Number.isInteger(file.size) ||
      file.size < 0 ||
      file.size > FILES_MAX_FILE_BYTES ||
      file.tier !== filesStorageTier(file.size)
    ) {
      throw new Error(`Workspace archive has an invalid Files record: ${file.name}`)
    }
    const previous = unique.get(file.hash)
    if (previous && (previous.size !== file.size || previous.tier !== file.tier)) {
      throw new Error('Workspace archive has conflicting Files records')
    }
    unique.set(file.hash, file)
  }
  if (unique.size === 0 && records.length === 0) {
    // Empty Files tree is valid.
  }
  let total = 0
  const expectedPaths = new Set<string>()
  for (const file of unique.values()) {
    total += file.size
    if (total > FILES_MAX_WORKSPACE_BYTES) throw new Error('Workspace archive Files tree is too large')
    const relativePath = `${file.tier === 'blob' ? 'blobs' : 'lfs'}/${file.hash.slice(0, 2)}/${file.hash}`
    expectedPaths.add(relativePath)
    const path = join(directory, relativePath)
    const info = await stat(path).catch(() => null)
    if (!info?.isFile() || info.size !== file.size) {
      throw new Error(`Workspace archive Files object is missing or has the wrong size: ${file.hash}`)
    }
    if (file.tier === 'blob' && file.size > FILES_NORMAL_MAX_BYTES) {
      throw new Error(`Workspace archive Files blob is too large: ${file.hash}`)
    }
    if (file.tier === 'lfs' && file.size <= FILES_NORMAL_MAX_BYTES) {
      throw new Error(`Workspace archive Files LFS object is too small: ${file.hash}`)
    }
    if ((await fileHash(path)) !== file.hash) {
      throw new Error(`Workspace archive Files object failed SHA-256 validation: ${file.hash}`)
    }
  }
  await validateFilesTreeFiles(directory, '', expectedPaths)
  if (await isFile(manifestPath)) {
    const info = await stat(manifestPath)
    if (info.size > FILES_META_MAX_BYTES) throw new Error('Workspace archive Files manifest is too large')
  }
}

async function validateFilesTreeFiles(
  directory: string,
  prefix: string,
  expected: Set<string>
): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(
    () => [] as Dirent[]
  )
  for (const entry of entries) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      await validateFilesTreeFiles(join(directory, entry.name), relativePath, expected)
      continue
    }
    if (!entry.isFile()) throw new Error('Workspace archive contains an unsupported Files entry')
    if (relativePath === '.ditto/files.json') continue
    if (!expected.has(relativePath)) {
      throw new Error(`Workspace archive contains an unknown Files object: ${relativePath}`)
    }
  }
}
