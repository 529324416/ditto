/**
 * Ditto diff snapshots.
 *
 * Ported from Lucy's `src/utils/diff/diff.ts` (markdown path only). The cache is
 * machine-local: `<userData>/ai/cache/diffs/<workspaceId>/<sessionId>.json`.
 * Revision ids are only meaningful for one chat session; `notes_read` can
 * recreate a snapshot when the cache is gone.
 */

import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { diffLines } from 'diff'
import {
  attachContext,
  DEFAULT_CONTEXT_LENGTH,
  splitLines,
  toHunks,
  withTrailingNewline,
  type Hunk
} from './hunk'
import {
  diffCanvas,
  type CanvasStructuralChange
} from './canvas-diff'
import {
  diffTimeline,
  type TimelineStructuralChange
} from './timeline-diff'
import { parseCanvasDocument } from '../../../../shared/notes-canvas'
import { parseTimelineDocument } from '../../../../shared/notes-timeline'

export const DIFF_CACHE_SCHEMA_VERSION = 1

export type DiffReadOptions = {
  /** Include unchanged lines around each change. Default false. */
  context?: boolean
  /** Total context lines per hunk (before + after), clamped to 32–128. */
  contextLength?: number
}

export type DiffResult = {
  path: string
  changes: Hunk[]
  /** Canvas node / edge changes, or Timeline milestone / region / timepin changes. */
  structural?: CanvasStructuralChange[] | TimelineStructuralChange[]
  /** Old revision id. */
  from: string
  /** New revision id (possibly reused when the content was seen before). */
  to: string
}

export type DiffRecordData = {
  id: string
  versions: [string, DiffFileRecordData][]
}

export type FileContent = {
  text: string
  hash: string
  time: number
}

export type DiffFileRecordData = {
  vaultPath: string
  versionMap: Record<string, FileContent>
}

export type DiffNoteRead = {
  content: string
  extension: string
}

export interface DiffNoteReader {
  read(path: string): Promise<DiffNoteRead>
  exists(path: string): Promise<boolean>
}

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
}

/** One file's historical versions. */
export class DiffFileRecord {
  static deserialize(input: unknown): DiffFileRecord | null {
    const data = asRecord(input)
    const vaultPath = data.vaultPath
    if (!vaultPath || typeof vaultPath !== 'string') return null

    const versionMap = data.versionMap
    if (!versionMap || typeof versionMap !== 'object' || Array.isArray(versionMap)) return null

    const versions = new Map<string, FileContent>()
    for (const [revisionId, value] of Object.entries(versionMap as Record<string, unknown>)) {
      if (typeof revisionId !== 'string') continue
      const content = asRecord(value)
      const text = content.text
      const hash = content.hash
      const time = content.time
      if (
        typeof text !== 'string' ||
        typeof hash !== 'string' ||
        typeof time !== 'number' ||
        !Number.isFinite(time)
      ) {
        continue
      }
      versions.set(revisionId, { text, hash, time })
    }

    return new DiffFileRecord(vaultPath, versions)
  }

  private readonly _vaultPath: string
  private readonly _versionMap: Map<string, FileContent>

  constructor(vaultPath: string, versionMap?: Map<string, FileContent>) {
    this._vaultPath = vaultPath
    this._versionMap = versionMap ?? new Map<string, FileContent>()
  }

  get latestRevisionId(): string | undefined {
    let latestRevisionId: string | undefined
    let latestContent: FileContent | undefined

    for (const [revisionId, content] of this._versionMap.entries()) {
      if (latestContent === undefined || content.time >= latestContent.time) {
        latestContent = content
        latestRevisionId = revisionId
      }
    }
    return latestRevisionId
  }

  read(revisionId: string): string {
    if (!revisionId) throw new Error('revisionId is required')
    const content = this._versionMap.get(revisionId)
    if (!content) {
      throw new Error(
        `No version found for vaultPath: ${this._vaultPath}, revisionId: ${revisionId}`
      )
    }
    return content.text
  }

  update(revisionId: string, content: string): void {
    if (typeof content !== 'string') {
      throw new Error(`Invalid version content for vaultPath: ${this._vaultPath}`)
    }
    this._versionMap.set(revisionId, {
      text: content,
      hash: sha256(content),
      time: Date.now()
    })
  }

  queryLatestRevisionId(content: string): string | undefined {
    if (typeof content !== 'string') return undefined
    const hash = sha256(content)
    let latestRevisionId: string | undefined
    let latestContent: FileContent | undefined

    for (const [revisionId, value] of this._versionMap.entries()) {
      if (latestContent === undefined || value.time >= latestContent.time) {
        latestContent = value
        latestRevisionId = revisionId
      }
    }

    return latestContent?.hash === hash ? latestRevisionId : undefined
  }

  serialize(): DiffFileRecordData {
    return {
      vaultPath: this._vaultPath,
      versionMap: Object.fromEntries(this._versionMap)
    }
  }
}

/** One session's per-file snapshot history. */
export class DiffRecord {
  static deserialize(input: unknown, readFunc: (path: string) => Promise<DiffNoteRead>): DiffRecord | null {
    const data = asRecord(input)
    const id = data.id
    if (!id || typeof id !== 'string') return null

    const versions = data.versions
    if (!Array.isArray(versions)) return null

    const versionMap = new Map<string, DiffFileRecord>()
    for (const entry of versions) {
      if (!Array.isArray(entry) || entry.length !== 2) continue
      const [vaultPath, fileRecordData] = entry
      if (typeof vaultPath !== 'string') continue
      const fileRecord = DiffFileRecord.deserialize(fileRecordData)
      if (fileRecord) versionMap.set(vaultPath, fileRecord)
    }

    return new DiffRecord(id, readFunc, versionMap)
  }

  private readonly _id: string
  private readonly _versionMap: Map<string, DiffFileRecord>
  private readonly _readFunc: (path: string) => Promise<DiffNoteRead>

  get files(): string[] {
    return [...this._versionMap.keys()]
  }

  constructor(
    id: string,
    readFunc: (path: string) => Promise<DiffNoteRead>,
    versionMap?: Map<string, DiffFileRecord>
  ) {
    this._id = id
    this._readFunc = readFunc
    this._versionMap = versionMap ?? new Map<string, DiffFileRecord>()
  }

  async checkpoint(vaultPath: string): Promise<string> {
    const { content } = await this._readFunc(vaultPath)
    const revisionId = randomUUID()
    this.updateFileRevision(vaultPath, revisionId, content)
    return revisionId
  }

  get latestRevisionIds(): Map<string, string> {
    const result = new Map<string, string>()
    for (const [vaultPath, record] of this._versionMap) {
      const latest = record.latestRevisionId
      if (latest) result.set(vaultPath, latest)
    }
    return result
  }

  getLatestRevisionId(vaultPath: string): string | undefined {
    return this._versionMap.get(vaultPath)?.latestRevisionId
  }

  private readFileVersion(vaultPath: string, revisionId: string): string {
    let record = this._versionMap.get(vaultPath)
    if (!record) {
      record = new DiffFileRecord(vaultPath)
      this._versionMap.set(vaultPath, record)
    }
    return record.read(revisionId)
  }

  private updateFileRevision(vaultPath: string, revisionId: string, content: string): void {
    let record = this._versionMap.get(vaultPath)
    if (!record) {
      record = new DiffFileRecord(vaultPath)
      this._versionMap.set(vaultPath, record)
    }
    record.update(revisionId, content)
  }

  async read(
    vaultPath: string,
    revisionId: string,
    options: DiffReadOptions = {}
  ): Promise<DiffResult> {
    const oldVersion = this.readFileVersion(vaultPath, revisionId)
    const { content, extension } = await this._readFunc(vaultPath)

    const isCanvas = extension === 'canvas'
    const isTimeline = extension === 'timeline'
    if (
      !isCanvas &&
      !isTimeline &&
      extension !== 'md' &&
      extension !== 'markdown'
    ) {
      throw new Error(
        'Only Markdown notes, Canvas and Timeline files support diff snapshots.'
      )
    }
    if (content === oldVersion) {
      return { path: vaultPath, changes: [], from: revisionId, to: revisionId }
    }

    if (isCanvas) {
      const oldCanvas = parseCanvasDocument(oldVersion)
      if (oldCanvas.error) throw new Error(`The old canvas snapshot is invalid: ${oldCanvas.error}`)
      const newCanvas = parseCanvasDocument(content)
      if (newCanvas.error) throw new Error(`The current canvas is invalid: ${newCanvas.error}`)
      const { changes, structural } = diffCanvas(
        oldCanvas.document,
        newCanvas.document,
        options.context
          ? (options.contextLength ?? DEFAULT_CONTEXT_LENGTH)
          : undefined
      )
      const toRevisionId =
        this.queryLatestRevisionId(vaultPath, content) ?? randomUUID()
      this.updateFileRevision(vaultPath, toRevisionId, content)
      return {
        path: vaultPath,
        changes,
        structural,
        from: revisionId,
        to: toRevisionId
      }
    }

    if (isTimeline) {
      const oldTimeline = parseTimelineDocument(oldVersion)
      if (oldTimeline.error) {
        throw new Error(`The old timeline snapshot is invalid: ${oldTimeline.error}`)
      }
      const newTimeline = parseTimelineDocument(content)
      if (newTimeline.error) {
        throw new Error(`The current timeline is invalid: ${newTimeline.error}`)
      }
      const { changes, structural } = diffTimeline(
        oldTimeline.document,
        newTimeline.document
      )
      const toRevisionId =
        this.queryLatestRevisionId(vaultPath, content) ?? randomUUID()
      this.updateFileRevision(vaultPath, toRevisionId, content)
      return {
        path: vaultPath,
        changes,
        structural,
        from: revisionId,
        to: toRevisionId
      }
    }

    const changes = toHunks(
      diffLines(withTrailingNewline(oldVersion), withTrailingNewline(content))
    )
    if (options.context) {
      attachContext(
        changes,
        splitLines(content),
        options.contextLength ?? DEFAULT_CONTEXT_LENGTH
      )
    }
    const toRevisionId =
      this.queryLatestRevisionId(vaultPath, content) ?? randomUUID()
    this.updateFileRevision(vaultPath, toRevisionId, content)
    return { path: vaultPath, changes, from: revisionId, to: toRevisionId }
  }

  queryLatestRevisionId(vaultPath: string, content: string): string | undefined {
    return this._versionMap.get(vaultPath)?.queryLatestRevisionId(content)
  }

  removeFile(vaultPath: string): void {
    this._versionMap.delete(vaultPath)
  }

  serialize(): DiffRecordData {
    return {
      id: this._id,
      versions: [...this._versionMap.entries()].map(([key, value]) => [key, value.serialize()])
    }
  }
}

interface DiffCacheDocument {
  schemaVersion: number
  record: DiffRecordData
}

/**
 * Async, per-session persistence around `DiffRecord`.
 *
 * The cache file is machine-local and not part of Workspace exports or cloud
 * snapshots. `notes_read` recreates a revision when the cache is missing.
 */
export class DiffRecordStore {
  static async open(options: {
    sessionId: string
    filePath: string
    reader: DiffNoteReader
  }): Promise<DiffRecordStore> {
    let record: DiffRecord | null = null
    try {
      const raw = JSON.parse(await readFile(options.filePath, 'utf8')) as unknown
      const document = asRecord(raw)
      if (document.schemaVersion === DIFF_CACHE_SCHEMA_VERSION) {
        record = DiffRecord.deserialize(document.record, (path) => options.reader.read(path))
      }
    } catch {
      // Missing / corrupt cache starts empty; read_note will checkpoint again.
    }
    return new DiffRecordStore(
      options.sessionId,
      options.filePath,
      options.reader,
      record ?? new DiffRecord(options.sessionId, (path) => options.reader.read(path))
    )
  }

  private readonly sessionId: string
  private readonly filePath: string
  private readonly reader: DiffNoteReader
  private readonly record: DiffRecord
  private persistChain: Promise<void> = Promise.resolve()

  private constructor(
    sessionId: string,
    filePath: string,
    reader: DiffNoteReader,
    record: DiffRecord
  ) {
    this.sessionId = sessionId
    this.filePath = filePath
    this.reader = reader
    this.record = record
  }

  async checkpoint(path: string): Promise<string> {
    const revisionId = await this.record.checkpoint(path)
    await this.persist()
    return revisionId
  }

  async getChanges(
    path: string,
    revisionId: string,
    options?: DiffReadOptions
  ): Promise<DiffResult> {
    if (!this.sessionId || !revisionId) throw new Error('sessionId and revisionId are required')
    if (!(await this.reader.exists(path))) {
      this.record.removeFile(path)
      throw new Error(`File ${path} does not exist`)
    }
    const result = await this.record.read(path, revisionId, options)
    if (result.changes.length > 0 || result.from !== result.to) {
      await this.persist()
    }
    return result
  }

  async getLatestRevisionIds(): Promise<Record<string, string>> {
    const result: Record<string, string> = {}
    for (const [path, revisionId] of this.record.latestRevisionIds) {
      if (await this.reader.exists(path)) result[path] = revisionId
    }
    return result
  }

  queryLatestRevisionId(path: string, content: string): string | undefined {
    return this.record.queryLatestRevisionId(path, content)
  }

  async removeFile(path: string): Promise<void> {
    this.record.removeFile(path)
    await this.persist()
  }

  async delete(): Promise<void> {
    await rm(this.filePath, { force: true })
  }

  private async persist(): Promise<void> {
    const document: DiffCacheDocument = {
      schemaVersion: DIFF_CACHE_SCHEMA_VERSION,
      record: this.record.serialize()
    }
    const serialized = `${JSON.stringify(document, null, 2)}\n`
    this.persistChain = this.persistChain
      .catch(() => undefined)
      .then(async () => {
        await mkdir(dirname(this.filePath), { recursive: true })
        const temp = `${this.filePath}.tmp-${randomUUID()}`
        await writeFile(temp, serialized, 'utf8')
        await rename(temp, this.filePath)
      })
    await this.persistChain
  }
}
