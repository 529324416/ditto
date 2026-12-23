#!/usr/bin/env node
/**
 * ditto CLI.
 *
 * A dependency-free Node client for Ditto's `cli` LocalServer route. The CLI
 * finds the running Ditto profile through local-server.json, authenticates with
 * its bearer token, and prints either human-readable output or a JSON envelope.
 */

import { existsSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLI_PATH = '/api/v1/cli'
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const MAX_RETRIES = 5
const REQUEST_TIMEOUT_MS = 90_000

const VALUE_FLAGS = new Set([
  '--state',
  '--query',
  '--profile',
  '--url',
  '--token',
  '--project',
  '--group',
  '--version-id',
  '--parent',
  '--complete',
  '--status',
  '--in-progress',
  '--priority',
  '--tag',
  '--tag-match',
  '--due-from',
  '--due-to',
  '--milestone',
  '--calendar',
  '--ai-pending',
  '--title',
  '--notes',
  '--notes-file',
  '--description',
  '--description-file',
  '--file',
  '--link',
  '--depends-on',
  '--due',
  '--due-start',
  '--revision-id',
  '--context',
  '--context-length',
  '--heading',
  '--level',
  '--max-replacements',
  '--text',
  '--text-file',
  '--old',
  '--old-file',
  '--new',
  '--new-file',
  '--node-id',
  '--type',
  '--id',
  '--x',
  '--y',
  '--width',
  '--height',
  '--color',
  '--date',
  '--start',
  '--end',
  '--importance'
])

const MULTI_VALUE_FLAGS = new Set(['--tag', '--depends-on'])

const HELP = `ditto CLI — tasks in the open Ditto workspace

Usage:
  ditto status [--json]
  ditto project list [--state active|idle|archived|all] [--query <text>] [--json]
  ditto group list --project <projectId> [--query <text>] [--parent <groupId|root>]
                   [--complete true|false] [--json]
  ditto version list --project <projectId> [--query <text>]
                     [--state empty|in_progress|complete|all]
                     [--due-from <YYYY-MM-DD>] [--due-to <YYYY-MM-DD>] [--json]
  ditto group tasks --project <projectId> --group <groupId|root> [filters] [--json]
  ditto version tasks --project <projectId> --version-id <versionId> [filters] [--json]
  ditto project create --title <text> [--description <text> | --description-file <path|->] [--json]
  ditto group create --project <projectId> --title <text>
                     [--parent <groupId>] [--notes <text> | --notes-file <path|->] [--json]
  ditto version create --project <projectId> --title <versionCode>
                       [--description <text> | --description-file <path|->]
                       [--due <YYYY-MM-DD>] [--json]
  ditto version update --version-id <versionId>
                       --description <text> | --description-file <path|-> [--json]
  ditto task create --project <projectId> --title <text>
                    [--notes <text> | --notes-file <path|->]
                    [--group <groupId|root>] [--version-id <versionId>]
                    [--priority low|normal|high] [--tag <tagId>]...
                    [--depends-on <taskId>]... [--due-start <date>] [--due <date>]
                    [--link <url>] [--milestone true|false] [--calendar true|false] [--json]
  ditto task create-batch --project <projectId> --file <jsonPath|-> [--json]
  ditto task complete <taskId> [--json]
  ditto task remove <taskId> [--json]
  ditto group remove <groupId> [--json]
  ditto version remove <versionId> [--json]
  ditto note md read <path> [--json]
  ditto note canvas read <path> [--json]
  ditto note timeline read <path> [--json]
  ditto note md diff <path> --revision-id <id> [--context true|false]
                        [--context-length <n>] [--json]
  ditto note canvas diff <path> --revision-id <id> [--context true|false]
                            [--context-length <n>] [--json]
  ditto note timeline diff <path> --revision-id <id> [--json]
  ditto note timeline add-milestone <path> --date <YYYY-MM-DD> --title <text>
                            [--description <text> | --description-file <path|->]
                            [--importance important|secondary] [--json]
  ditto note timeline add-region <path> --start <date> --end <date> --title <text>
                            [--description <text> | --description-file <path|->] [--json]
  ditto note timeline add-timepin <path> --date <date> --title <text> [--json]
  ditto note timeline update-milestone <path> --id <id>
                            [--date <date>] [--title <text>]
                            [--description <text> | --description-file <path|->]
                            [--importance important|secondary|none] [--json]
  ditto note timeline update-region <path> --id <id>
                            [--start <date>] [--end <date>] [--title <text>]
                            [--description <text> | --description-file <path|->] [--json]
  ditto note timeline update-timepin <path> --id <id>
                            [--date <date>] [--title <text>] [--json]
  ditto note timeline remove-milestone <path> --id <id> [--json]
  ditto note timeline remove-region <path> --id <id> [--json]
  ditto note timeline remove-timepin <path> --id <id> [--json]
  ditto note md section <path> --heading <text> [--level 1-6] [--json]
  ditto note md replace <path> --old <text> | --old-file <path|->
                        --new <text> | --new-file <path|-> [--max-replacements <n>] [--json]
  ditto note md append <path> --text <text> | --text-file <path|-> [--json]
  ditto note md insert <path> --heading <text> [--level 1-6]
                        --text <text> | --text-file <path|-> [--json]
  ditto note canvas add-node <path> --text <text> | --text-file <path|->
                           [--type text|list] [--id <id>] [--x <n>] [--y <n>]
                           [--width <n>] [--height <n>] [--color <value>] [--json]
  ditto note canvas replace-node-text <path> --node-id <id>
                           --text <text> | --text-file <path|-> [--json]
  ditto note canvas append-node-text <path> --node-id <id>
                           --text <text> | --text-file <path|-> [--json]

Filters for group / version tasks:
  --status open|done|all          --in-progress true|false
  --priority low|normal|high|all  --tag <tagId> (repeatable)
  --tag-match any|all             --query <text>
  --due-from <date> --due-to <date>
  --milestone true|false          --calendar true|false
  --ai-pending true|false         Tasks marked for an AI work queue
  --group <groupId|root>          only on "version tasks"
  --version-id <versionId>        only on "group tasks" (filter by Version)

Connection:
  The CLI talks to Ditto's Local Server (127.0.0.1) and reads the endpoint and
  bearer token from <profile>/local-server.json. Ditto must be running with the
  Local Server enabled; the "Ditto CLI" route is enabled by default and can be
  toggled under Settings → Local Server.

Profiles:
  --profile <dir>        Ditto profile directory containing local-server.json
  DITTO_USER_DATA=<dir>  same as --profile
  DITTO_URL=<url>        override the endpoint (token still comes from the profile)
  DITTO_TOKEN=<token>    override the bearer token (hidden by default)

Output:
  --json                 print the full { ok, data } / { ok, error } envelope
  --help                 show this help
  --version              show the CLI version

Content and ids:
  --notes-file <path|->       read Task / TaskGroup notes from a file or stdin
  --description-file <path|-> read Project / Version description from a file or stdin
  --file <path|->             read a Task create-batch JSON file or stdin
  --version-id <versionId>    Version entity id; --version alone prints CLI version
  --group root                root-level Tasks (or root TaskGroups with --parent root)
  --revision-id <id>          Notes read revision id used by note md/canvas/timeline diff
  --heading <text>            Markdown heading text (note md section)
  --level <1-6>               Optional heading level to disambiguate
  --max-replacements <n>      Markdown replace count: 0 = all, 1 = first (default)
  --text / --text-file        text for note edits; "--file -" style reads stdin via <path|->
  --old / --new (or --*-file) Markdown replacement source / destination text
  --node-id <id>              Canvas node id for node text edits

Exit codes:
  0 success · 1 command or connection failure · 2 usage error
`

class UsageError extends Error {
  constructor(message) {
    super(message)
    this.name = 'UsageError'
    this.code = 'USAGE'
  }
}

class CliError extends Error {
  constructor(code, message, details) {
    super(message)
    this.name = 'CliError'
    this.code = code
    this.details = details
  }
}

function parseArgs(argv) {
  const flags = {
    json: false,
    help: false,
    version: false,
    state: undefined,
    query: undefined,
    profile: undefined,
    url: undefined,
    token: undefined,
    project: undefined,
    group: undefined,
    'version-id': undefined,
    parent: undefined,
    complete: undefined,
    status: undefined,
    'in-progress': undefined,
    priority: undefined,
    tag: [],
    'tag-match': undefined,
    'due-from': undefined,
    'due-to': undefined,
    milestone: undefined,
    calendar: undefined,
    'ai-pending': undefined,
    title: undefined,
    notes: undefined,
    'notes-file': undefined,
    description: undefined,
    'description-file': undefined,
    file: undefined,
    link: undefined,
    'depends-on': [],
    due: undefined,
    'due-start': undefined,
    'revision-id': undefined,
    context: undefined,
    'context-length': undefined,
    heading: undefined,
    level: undefined,
    'max-replacements': undefined,
    text: undefined,
    'text-file': undefined,
    old: undefined,
    'old-file': undefined,
    new: undefined,
    'new-file': undefined,
    'node-id': undefined,
    type: undefined,
    id: undefined,
    x: undefined,
    y: undefined,
    width: undefined,
    height: undefined,
    color: undefined,
    date: undefined,
    start: undefined,
    end: undefined,
    importance: undefined
  }
  const positionals = []
  const used = new Set()
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--') {
      positionals.push(...argv.slice(index + 1))
      break
    }
    if (arg === '-h' || arg === '--help') {
      flags.help = true
      continue
    }
    if (arg === '--json') {
      flags.json = true
      continue
    }
    if (arg === '-v' || arg === '--version') {
      flags.version = true
      continue
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=')
      const name = eq >= 0 ? arg.slice(0, eq) : arg
      if (!VALUE_FLAGS.has(name)) throw new UsageError(`Unknown option: ${name}`)
      let value = eq >= 0 ? arg.slice(eq + 1) : undefined
      if (value === undefined) {
        value = argv[index + 1]
        if (value === undefined || value.startsWith('--')) {
          throw new UsageError(`Option ${name} requires a value.`)
        }
        index += 1
      }
      const key = name.slice(2)
      used.add(key)
      if (MULTI_VALUE_FLAGS.has(name)) flags[key].push(value)
      else flags[key] = value
      continue
    }
    if (arg.startsWith('-')) throw new UsageError(`Unknown option: ${arg}`)
    positionals.push(arg)
  }
  return { flags, positionals, used }
}

function packageVersion() {
  try {
    const pkg = JSON.parse(readFileSync(join(SCRIPT_DIR, '..', 'package.json'), 'utf8'))
    return typeof pkg.version === 'string' ? pkg.version : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

function profileCandidates(flags) {
  if (flags.profile) return [resolve(flags.profile)]
  if (process.env.DITTO_USER_DATA) return [resolve(process.env.DITTO_USER_DATA)]
  const candidates = [
    join(process.cwd(), '.ditto-data'),
    join(SCRIPT_DIR, '..', '.ditto-data')
  ]
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA
    if (appData) candidates.push(join(appData, 'Ditto'))
  } else if (process.platform === 'darwin') {
    candidates.push(join(homedir(), 'Library', 'Application Support', 'Ditto'))
  } else {
    const configHome = process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
    candidates.push(join(configHome, 'Ditto'))
  }
  return candidates
}

function readServerFile(directory) {
  const file = join(directory, 'local-server.json')
  if (!existsSync(file)) return null
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const port = raw.port
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null
    if (typeof raw.token !== 'string' || !raw.token) return null
    return {
      file,
      endpoint: `http://127.0.0.1:${port}`,
      token: raw.token
    }
  } catch {
    return null
  }
}

function findProfile(flags) {
  if (flags.profile || process.env.DITTO_USER_DATA) {
    const directory = profileCandidates(flags)[0]
    const found = readServerFile(directory)
    if (!found) {
      throw new CliError(
        'PROFILE_NOT_FOUND',
        `local-server.json was not found in ${directory}. Start Ditto once with that profile or pass --profile.`
      )
    }
    return found
  }
  for (const directory of profileCandidates(flags)) {
    const found = readServerFile(directory)
    if (found) return found
  }
  return null
}

function resolveConnection(flags) {
  const profile = findProfile(flags)
  const urlOverride = flags.url || process.env.DITTO_URL
  const tokenOverride = flags.token || process.env.DITTO_TOKEN
  const endpoint = urlOverride ? String(urlOverride).replace(/\/+$/, '') : profile?.endpoint
  const token = tokenOverride || profile?.token
  if (!endpoint || !token) {
    throw new CliError(
      'PROFILE_NOT_FOUND',
      'Could not find local-server.json and no DITTO_URL / DITTO_TOKEN override was given. Start Ditto once or pass --profile.'
    )
  }
  return {
    endpoint,
    token,
    profileFile: profile?.file ?? null
  }
}

function describeHttpError(status, error) {
  const code = typeof error?.code === 'string' ? error.code : `HTTP_${status}`
  let message =
    typeof error?.message === 'string' && error.message
      ? error.message
      : `Ditto answered HTTP ${status}.`
  if (status === 401) {
    message =
      'The bearer token was rejected. If the token was rotated, retry with the current local-server.json (or pass --profile).'
  } else if (status === 404 && code === 'ROUTE_DISABLED') {
    message =
      'The Ditto CLI route is disabled. Enable "Ditto CLI" under Settings → Local Server.'
  } else if (status === 404 && code === 'NOT_FOUND') {
    message =
      'This Ditto build does not expose /api/v1/cli. Update Ditto to a build with ditto CLI support.'
  }
  return { code, message }
}

async function callDitto(connection, command, params) {
  const url = `${connection.endpoint}${CLI_PATH}`
  const body = JSON.stringify({ command, params })
  let lastStatus = 0
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    let response
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${connection.token}`,
          'Content-Type': 'application/json'
        },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      })
    } catch (error) {
      const reason =
        error?.name === 'TimeoutError'
          ? 'the request timed out'
          : 'the connection was refused or failed'
      throw new CliError(
        'CONNECTION_FAILED',
        `Cannot reach Ditto at ${connection.endpoint} (${reason}). Start Ditto and make sure Local Server is running.`
      )
    }
    lastStatus = response.status
    if (response.status === 429 && attempt < MAX_RETRIES - 1) {
      const retryAfter = Number(response.headers.get('retry-after'))
      const waitSeconds = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter, 10)
        : 1
      await new Promise((resolveSleep) => setTimeout(resolveSleep, waitSeconds * 1000))
      continue
    }
    let payload
    try {
      payload = await response.json()
    } catch {
      throw new CliError(
        'INVALID_RESPONSE',
        `Ditto returned a non-JSON response (HTTP ${response.status}).`
      )
    }
    if (!response.ok || payload?.ok === false) {
      const described = describeHttpError(response.status, payload?.error)
      throw new CliError(described.code, described.message, payload?.error?.details)
    }
    return payload
  }
  throw new CliError(
    'RATE_LIMITED',
    `Ditto kept rate-limiting CLI requests (last HTTP ${lastStatus}). Retry shortly.`
  )
}

function outputJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
}

function printStatus(data, connection) {
  console.log(`Ditto ${data.appVersion}`)
  console.log(`Endpoint: ${connection.endpoint}`)
  if (data.workspace) {
    console.log(`Workspace: ${data.workspace.name} (${data.workspace.id})`)
  } else {
    console.log('Workspace: none')
  }
  if (Array.isArray(data.commands) && data.commands.length > 0) {
    console.log(`Commands: ${data.commands.join(', ')}`)
  }
}

function printProjects(data) {
  const projects = Array.isArray(data?.projects) ? data.projects : []
  if (projects.length === 0) {
    console.log('No projects.')
    return
  }
  console.log('ID\tSTATE\tOPEN/TOTAL\tGROUPS\tVERSIONS\tTITLE')
  for (const project of projects) {
    console.log(
      [
        project.id,
        project.state.toUpperCase(),
        `${project.openTaskCount}/${project.taskCount}`,
        project.groupCount,
        project.versionCount,
        project.title
      ].join('\t')
    )
  }
}

function validateProjectListFlags(flags) {
  const states = ['active', 'idle', 'archived', 'all']
  if (flags.state !== undefined && !states.includes(flags.state)) {
    throw new UsageError('--state must be one of active, idle, archived, all.')
  }
  return {
    ...(flags.state !== undefined ? { state: flags.state } : {}),
    ...(flags.query !== undefined ? { query: flags.query } : {})
  }
}

function assertAllowedFlags(used, allowed, command) {
  const permitted = new Set(['profile', 'url', 'token', ...allowed])
  for (const flag of used) {
    if (!permitted.has(flag)) {
      throw new UsageError(`--${flag} is not valid for ${command}.`)
    }
  }
}

function requiredFlag(flags, name, label = `--${name}`) {
  const value = flags[name]
  if (value === undefined || value === '') {
    throw new UsageError(`${label} is required.`)
  }
  return value
}

function booleanFlag(value, name) {
  if (value === undefined) return undefined
  if (value === 'true') return true
  if (value === 'false') return false
  throw new UsageError(`--${name} must be true or false.`)
}

function finiteNumberFlag(value, name) {
  if (value === undefined) return undefined
  const number = Number(value)
  if (!Number.isFinite(number)) {
    throw new UsageError(`--${name} must be a number.`)
  }
  return number
}

function nonNegativeIntegerFlag(value, name) {
  if (value === undefined) return undefined
  const number = Number(value)
  if (!Number.isInteger(number) || number < 0) {
    throw new UsageError(`--${name} must be a non-negative integer.`)
  }
  return number
}

function levelFlag(value) {
  if (value === undefined) return undefined
  const number = Number(value)
  if (!Number.isInteger(number) || number < 1 || number > 6) {
    throw new UsageError('--level must be an integer from 1 to 6.')
  }
  return number
}

function dateFlag(value, name) {
  if (value === undefined) return undefined
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) throw new UsageError(`--${name} must be a YYYY-MM-DD date.`)
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new UsageError(`--${name} must be a valid YYYY-MM-DD date.`)
  }
  return value
}

function groupRef(value) {
  if (value === undefined) return undefined
  if (value.toLowerCase() === 'root') return null
  if (!value.trim()) throw new UsageError('--group must be a Group id or "root".')
  return value
}

function taskFilterFlags(flags) {
  const params = {}
  if (flags.status !== undefined) {
    if (!['open', 'done', 'all'].includes(flags.status)) {
      throw new UsageError('--status must be one of open, done, all.')
    }
    params.status = flags.status
  }
  const inProgress = booleanFlag(flags['in-progress'], 'in-progress')
  if (inProgress !== undefined) params.inProgress = inProgress
  if (flags.priority !== undefined) {
    if (!['low', 'normal', 'high', 'all'].includes(flags.priority)) {
      throw new UsageError('--priority must be one of low, normal, high, all.')
    }
    params.priority = flags.priority
  }
  if (flags.tag.length > 0) {
    for (const tag of flags.tag) {
      if (!tag.trim()) throw new UsageError('--tag requires a non-empty tag id.')
    }
    params.tagIds = flags.tag
  }
  if (flags['tag-match'] !== undefined) {
    if (!['any', 'all'].includes(flags['tag-match'])) {
      throw new UsageError('--tag-match must be any or all.')
    }
    params.tagMatch = flags['tag-match']
  }
  if (flags.query !== undefined) params.query = flags.query
  const dueFrom = dateFlag(flags['due-from'], 'due-from')
  const dueTo = dateFlag(flags['due-to'], 'due-to')
  if (dueFrom && dueTo && dueFrom > dueTo) {
    throw new UsageError('--due-from must not be after --due-to.')
  }
  if (dueFrom !== undefined) params.dueFrom = dueFrom
  if (dueTo !== undefined) params.dueTo = dueTo
  const milestone = booleanFlag(flags.milestone, 'milestone')
  if (milestone !== undefined) params.milestone = milestone
  const markCalendar = booleanFlag(flags.calendar, 'calendar')
  if (markCalendar !== undefined) params.markCalendar = markCalendar
  const aiPending = booleanFlag(flags['ai-pending'], 'ai-pending')
  if (aiPending !== undefined) params.aiPending = aiPending
  return params
}

async function readStdinText() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function readInputFile(file) {
  if (file === '-') return await readStdinText()
  try {
    return await readFile(resolve(file), 'utf8')
  } catch (error) {
    throw new CliError(
      'READ_FAILED',
      `Could not read ${file}: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

async function contentFromFlags(flags, textName, fileName) {
  const text = flags[textName]
  const file = flags[fileName]
  if (text !== undefined && file !== undefined) {
    throw new UsageError(`Use --${textName} or --${fileName}, not both.`)
  }
  if (file !== undefined) return await readInputFile(file)
  return text
}

async function batchTasksFromFile(file) {
  const text = await readInputFile(file)
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new CliError('INVALID_PARAMS', 'The batch file is not valid JSON.')
  }
  const tasks = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray(parsed.tasks)
      ? parsed.tasks
      : null
  if (!tasks) {
    throw new CliError(
      'INVALID_PARAMS',
      'The batch file must be an array of Tasks or an object with a "tasks" array.'
    )
  }
  return tasks
}

function printGroups(data) {
  const groups = Array.isArray(data?.groups) ? data.groups : []
  if (groups.length === 0) {
    console.log('No task groups.')
    return
  }
  console.log('ID\tCOMPLETE\tOPEN/TOTAL\tPATH')
  for (const group of groups) {
    console.log(
      [
        group.id,
        group.complete ? 'yes' : 'no',
        `${group.openTaskCount}/${group.taskCount}`,
        group.path
      ].join('\t')
    )
  }
}

function printVersions(data) {
  const versions = Array.isArray(data?.versions) ? data.versions : []
  if (versions.length === 0) {
    console.log('No versions.')
    return
  }
  console.log('ID\tSTATE\tDUE\tOPEN/TOTAL\tCOMPLETED\tTITLE')
  for (const version of versions) {
    console.log(
      [
        version.id,
        version.state,
        version.dueDate ?? '-',
        `${version.openTaskCount}/${version.taskCount}`,
        version.completeDate ?? '-',
        version.title
      ].join('\t')
    )
  }
}

function printTasks(data) {
  const tasks = Array.isArray(data?.tasks) ? data.tasks : []
  if (tasks.length === 0) {
    console.log('No tasks.')
    return
  }
  console.log('ID\tSTATUS\tPROGRESS\tPRIORITY\tDUE\tBLOCKED\tGROUP\tVERSION\tTITLE')
  for (const task of tasks) {
    console.log(
      [
        task.id,
        task.status,
        task.inProgress ? 'yes' : '-',
        task.priority,
        task.dueDate ?? '-',
        task.blockedBy.length,
        task.groupPath ?? 'ROOT',
        task.versionTitle ?? '-',
        task.title
      ].join('\t')
    )
  }
}

function printCreated(kind, id, title) {
  console.log(`Created ${kind} ${id} · ${title}`)
}

function printNoteContent(data) {
  if (data.kind === 'canvas' || data.kind === 'timeline') {
    console.log(JSON.stringify(data.content, null, 2))
    return
  }
  const content = typeof data.content === 'string' ? data.content : ''
  process.stdout.write(content.endsWith('\n') || !content ? content : `${content}\n`)
}

async function main() {
  const argv = process.argv.slice(2)
  const wantsJson = argv.includes('--json')
  const { flags, positionals, used } = parseArgs(argv)

  if (flags.version) {
    if (wantsJson) outputJson({ ok: true, data: { version: packageVersion() } })
    else console.log(packageVersion())
    return
  }
  if (flags.help || positionals.length === 0) {
    process.stdout.write(HELP)
    return
  }

  const [group, action] = positionals
  let command
  let params = {}
  const taskFilterAllowed = [
    'status',
    'in-progress',
    'priority',
    'tag',
    'tag-match',
    'query',
    'due-from',
    'due-to',
    'milestone',
    'calendar',
    'ai-pending'
  ]
  if (positionals.length === 1 && group === 'status') {
    assertAllowedFlags(used, [], 'status')
    command = 'status'
  } else if (positionals.length === 2 && group === 'project' && action === 'list') {
    assertAllowedFlags(used, ['state', 'query'], 'project list')
    command = 'project.list'
    params = validateProjectListFlags(flags)
  } else if (positionals.length === 2 && group === 'group' && action === 'list') {
    assertAllowedFlags(used, ['project', 'query', 'parent', 'complete'], 'group list')
    const parentId = groupRef(flags.parent)
    const complete = booleanFlag(flags.complete, 'complete')
    command = 'group.list'
    params = {
      projectId: requiredFlag(flags, 'project'),
      ...(flags.query !== undefined ? { query: flags.query } : {}),
      ...(parentId !== undefined ? { parentId } : {}),
      ...(complete !== undefined ? { complete } : {})
    }
  } else if (positionals.length === 2 && group === 'version' && action === 'list') {
    assertAllowedFlags(used, ['project', 'query', 'state', 'due-from', 'due-to'], 'version list')
    const state = flags.state
    if (
      state !== undefined &&
      !['empty', 'in_progress', 'complete', 'all'].includes(state)
    ) {
      throw new UsageError('--state must be one of empty, in_progress, complete, all.')
    }
    const dueFrom = dateFlag(flags['due-from'], 'due-from')
    const dueTo = dateFlag(flags['due-to'], 'due-to')
    if (dueFrom && dueTo && dueFrom > dueTo) {
      throw new UsageError('--due-from must not be after --due-to.')
    }
    command = 'version.list'
    params = {
      projectId: requiredFlag(flags, 'project'),
      ...(flags.query !== undefined ? { query: flags.query } : {}),
      ...(state !== undefined ? { state } : {}),
      ...(dueFrom !== undefined ? { dueFrom } : {}),
      ...(dueTo !== undefined ? { dueTo } : {})
    }
  } else if (positionals.length === 2 && group === 'group' && action === 'tasks') {
    assertAllowedFlags(
      used,
      ['project', 'group', 'version-id', ...taskFilterAllowed],
      'group tasks'
    )
    command = 'group.tasks'
    params = {
      projectId: requiredFlag(flags, 'project'),
      groupId: groupRef(requiredFlag(flags, 'group')),
      ...(flags['version-id'] !== undefined ? { versionId: flags['version-id'] } : {}),
      ...taskFilterFlags(flags)
    }
  } else if (positionals.length === 2 && group === 'version' && action === 'tasks') {
    assertAllowedFlags(
      used,
      ['project', 'version-id', 'group', ...taskFilterAllowed],
      'version tasks'
    )
    const groupId = groupRef(flags.group)
    command = 'version.tasks'
    params = {
      projectId: requiredFlag(flags, 'project'),
      versionId: requiredFlag(flags, 'version-id'),
      ...(groupId !== undefined ? { groupId } : {}),
      ...taskFilterFlags(flags)
    }
  } else if (positionals.length === 2 && group === 'project' && action === 'create') {
    assertAllowedFlags(used, ['title', 'description', 'description-file'], 'project create')
    const title = requiredFlag(flags, 'title')
    const description = await contentFromFlags(flags, 'description', 'description-file')
    command = 'project.create'
    params = {
      title,
      ...(description !== undefined ? { description } : {})
    }
  } else if (positionals.length === 2 && group === 'group' && action === 'create') {
    assertAllowedFlags(
      used,
      ['project', 'title', 'parent', 'notes', 'notes-file'],
      'group create'
    )
    const parentId = groupRef(flags.parent)
    const notes = await contentFromFlags(flags, 'notes', 'notes-file')
    command = 'group.create'
    params = {
      projectId: requiredFlag(flags, 'project'),
      title: requiredFlag(flags, 'title'),
      ...(parentId !== undefined ? { parentId } : {}),
      ...(notes !== undefined ? { notes } : {})
    }
  } else if (positionals.length === 2 && group === 'version' && action === 'create') {
    assertAllowedFlags(
      used,
      ['project', 'title', 'description', 'description-file', 'due'],
      'version create'
    )
    const description = await contentFromFlags(flags, 'description', 'description-file')
    const dueDate = dateFlag(flags.due, 'due')
    command = 'version.create'
    params = {
      projectId: requiredFlag(flags, 'project'),
      title: requiredFlag(flags, 'title'),
      ...(description !== undefined ? { description } : {}),
      ...(dueDate !== undefined ? { dueDate } : {})
    }
  } else if (positionals.length === 2 && group === 'task' && action === 'create') {
    assertAllowedFlags(
      used,
      [
        'project',
        'title',
        'notes',
        'notes-file',
        'group',
        'version-id',
        'priority',
        'tag',
        'depends-on',
        'due',
        'due-start',
        'link',
        'milestone',
        'calendar'
      ],
      'task create'
    )
    if (
      flags.priority !== undefined &&
      !['low', 'normal', 'high'].includes(flags.priority)
    ) {
      throw new UsageError('--priority must be one of low, normal, high.')
    }
    for (const tag of flags.tag) {
      if (!tag.trim()) throw new UsageError('--tag requires a non-empty tag id.')
    }
    for (const dependency of flags['depends-on']) {
      if (!dependency.trim()) {
        throw new UsageError('--depends-on requires a non-empty Task id.')
      }
    }
    const notes = await contentFromFlags(flags, 'notes', 'notes-file')
    const groupId = groupRef(flags.group)
    const dueStartDate = dateFlag(flags['due-start'], 'due-start')
    const dueDate = dateFlag(flags.due, 'due')
    const milestone = booleanFlag(flags.milestone, 'milestone')
    const markCalendar = booleanFlag(flags.calendar, 'calendar')
    command = 'task.create'
    params = {
      projectId: requiredFlag(flags, 'project'),
      title: requiredFlag(flags, 'title'),
      ...(notes !== undefined ? { notes } : {}),
      ...(groupId !== undefined ? { groupId } : {}),
      ...(flags['version-id'] !== undefined ? { versionId: flags['version-id'] } : {}),
      ...(flags.priority !== undefined ? { priority: flags.priority } : {}),
      ...(flags.tag.length > 0 ? { tagIds: flags.tag } : {}),
      ...(flags['depends-on'].length > 0 ? { dependsOn: flags['depends-on'] } : {}),
      ...(dueStartDate !== undefined ? { dueStartDate } : {}),
      ...(dueDate !== undefined ? { dueDate } : {}),
      ...(flags.link !== undefined ? { link: flags.link } : {}),
      ...(milestone !== undefined ? { isMilestone: milestone } : {}),
      ...(markCalendar !== undefined ? { markCalendar } : {})
    }
  } else if (positionals.length === 2 && group === 'task' && action === 'create-batch') {
    assertAllowedFlags(used, ['project', 'file'], 'task create-batch')
    const tasks = await batchTasksFromFile(requiredFlag(flags, 'file'))
    command = 'task.createBatch'
    params = {
      projectId: requiredFlag(flags, 'project'),
      tasks
    }
  } else if (positionals.length === 3 && group === 'task' && action === 'complete') {
    assertAllowedFlags(used, [], 'task complete')
    const taskId = positionals[2]
    if (!taskId.trim()) throw new UsageError('Usage: ditto task complete <taskId>')
    command = 'task.complete'
    params = { taskId }
  } else if (positionals.length === 3 && group === 'task' && action === 'remove') {
    assertAllowedFlags(used, [], 'task remove')
    const taskId = positionals[2]
    if (!taskId.trim()) throw new UsageError('Usage: ditto task remove <taskId>')
    command = 'task.remove'
    params = { taskId }
  } else if (positionals.length === 3 && group === 'group' && action === 'remove') {
    assertAllowedFlags(used, [], 'group remove')
    const groupId = positionals[2]
    if (!groupId.trim()) throw new UsageError('Usage: ditto group remove <groupId>')
    command = 'group.remove'
    params = { groupId }
  } else if (positionals.length === 3 && group === 'version' && action === 'remove') {
    assertAllowedFlags(used, [], 'version remove')
    const versionId = positionals[2]
    if (!versionId.trim()) throw new UsageError('Usage: ditto version remove <versionId>')
    command = 'version.remove'
    params = { versionId }
  } else if (positionals.length === 2 && group === 'version' && action === 'update') {
    assertAllowedFlags(
      used,
      ['version-id', 'description', 'description-file'],
      'version update'
    )
    const description = await contentFromFlags(flags, 'description', 'description-file')
    if (description === undefined) {
      throw new UsageError('Use --description or --description-file for version update.')
    }
    command = 'version.update'
    params = {
      versionId: requiredFlag(flags, 'version-id'),
      description
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'md' &&
    positionals[2] === 'read'
  ) {
    assertAllowedFlags(used, [], 'note md read')
    const path = positionals[3]
    if (!path.trim()) throw new UsageError('Usage: ditto note md read <path>')
    command = 'note.md.read'
    params = { path }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'canvas' &&
    positionals[2] === 'read'
  ) {
    assertAllowedFlags(used, [], 'note canvas read')
    const path = positionals[3]
    if (!path.trim()) throw new UsageError('Usage: ditto note canvas read <path>')
    command = 'note.canvas.read'
    params = { path }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'read'
  ) {
    assertAllowedFlags(used, [], 'note timeline read')
    const path = positionals[3]
    if (!path.trim()) throw new UsageError('Usage: ditto note timeline read <path>')
    command = 'note.timeline.read'
    params = { path }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    (action === 'md' || action === 'canvas' || action === 'timeline') &&
    positionals[2] === 'diff'
  ) {
    assertAllowedFlags(
      used,
      ['revision-id', 'context', 'context-length'],
      `note ${action} diff`
    )
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError(`Usage: ditto note ${action} diff <path> --revision-id <id>`)
    }
    const context = booleanFlag(flags.context, 'context')
    const contextLength = finiteNumberFlag(flags['context-length'], 'context-length')
    command =
      action === 'md'
        ? 'note.md.diff'
        : action === 'canvas'
          ? 'note.canvas.diff'
          : 'note.timeline.diff'
    params = {
      path,
      revisionId: requiredFlag(flags, 'revision-id'),
      ...(context !== undefined ? { context } : {}),
      ...(contextLength !== undefined ? { contextLength } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'add-milestone'
  ) {
    assertAllowedFlags(
      used,
      ['date', 'title', 'description', 'description-file', 'importance'],
      'note timeline add-milestone'
    )
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note timeline add-milestone <path> --date <date> --title <text>')
    }
    const description = await contentFromFlags(flags, 'description', 'description-file')
    const importance = flags.importance
    if (importance !== undefined && importance !== 'important' && importance !== 'secondary') {
      throw new UsageError('--importance must be important or secondary.')
    }
    command = 'note.timeline.addMilestone'
    params = {
      path,
      date: dateFlag(requiredFlag(flags, 'date'), 'date'),
      title: requiredFlag(flags, 'title'),
      ...(description !== undefined ? { description } : {}),
      ...(importance !== undefined ? { importance } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'add-region'
  ) {
    assertAllowedFlags(
      used,
      ['start', 'end', 'title', 'description', 'description-file'],
      'note timeline add-region'
    )
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note timeline add-region <path> --start <date> --end <date> --title <text>')
    }
    const description = await contentFromFlags(flags, 'description', 'description-file')
    command = 'note.timeline.addRegion'
    params = {
      path,
      start: dateFlag(requiredFlag(flags, 'start'), 'start'),
      end: dateFlag(requiredFlag(flags, 'end'), 'end'),
      title: requiredFlag(flags, 'title'),
      ...(description !== undefined ? { description } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'add-timepin'
  ) {
    assertAllowedFlags(used, ['date', 'title'], 'note timeline add-timepin')
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note timeline add-timepin <path> --date <date> --title <text>')
    }
    command = 'note.timeline.addTimepin'
    params = {
      path,
      date: dateFlag(requiredFlag(flags, 'date'), 'date'),
      title: requiredFlag(flags, 'title')
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'update-milestone'
  ) {
    assertAllowedFlags(
      used,
      ['id', 'date', 'title', 'description', 'description-file', 'importance'],
      'note timeline update-milestone'
    )
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note timeline update-milestone <path> --id <id> [fields]')
    }
    const description = await contentFromFlags(flags, 'description', 'description-file')
    const importance = flags.importance
    if (
      importance !== undefined &&
      importance !== 'important' &&
      importance !== 'secondary' &&
      importance !== 'none'
    ) {
      throw new UsageError('--importance must be important, secondary or none.')
    }
    command = 'note.timeline.updateMilestone'
    params = {
      path,
      id: requiredFlag(flags, 'id'),
      ...(flags.date !== undefined ? { date: dateFlag(flags.date, 'date') } : {}),
      ...(flags.title !== undefined ? { title: flags.title } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(importance !== undefined ? { importance } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'update-region'
  ) {
    assertAllowedFlags(
      used,
      ['id', 'start', 'end', 'title', 'description', 'description-file'],
      'note timeline update-region'
    )
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note timeline update-region <path> --id <id> [fields]')
    }
    const description = await contentFromFlags(flags, 'description', 'description-file')
    command = 'note.timeline.updateRegion'
    params = {
      path,
      id: requiredFlag(flags, 'id'),
      ...(flags.start !== undefined ? { start: dateFlag(flags.start, 'start') } : {}),
      ...(flags.end !== undefined ? { end: dateFlag(flags.end, 'end') } : {}),
      ...(flags.title !== undefined ? { title: flags.title } : {}),
      ...(description !== undefined ? { description } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'update-timepin'
  ) {
    assertAllowedFlags(used, ['id', 'date', 'title'], 'note timeline update-timepin')
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note timeline update-timepin <path> --id <id> [fields]')
    }
    command = 'note.timeline.updateTimepin'
    params = {
      path,
      id: requiredFlag(flags, 'id'),
      ...(flags.date !== undefined ? { date: dateFlag(flags.date, 'date') } : {}),
      ...(flags.title !== undefined ? { title: flags.title } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'remove-milestone'
  ) {
    assertAllowedFlags(used, ['id'], 'note timeline remove-milestone')
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note timeline remove-milestone <path> --id <id>')
    }
    command = 'note.timeline.removeMilestone'
    params = { path, id: requiredFlag(flags, 'id') }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'remove-region'
  ) {
    assertAllowedFlags(used, ['id'], 'note timeline remove-region')
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note timeline remove-region <path> --id <id>')
    }
    command = 'note.timeline.removeRegion'
    params = { path, id: requiredFlag(flags, 'id') }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'timeline' &&
    positionals[2] === 'remove-timepin'
  ) {
    assertAllowedFlags(used, ['id'], 'note timeline remove-timepin')
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note timeline remove-timepin <path> --id <id>')
    }
    command = 'note.timeline.removeTimepin'
    params = { path, id: requiredFlag(flags, 'id') }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'md' &&
    positionals[2] === 'section'
  ) {
    assertAllowedFlags(used, ['heading', 'level'], 'note md section')
    const path = positionals[3]
    if (!path.trim()) throw new UsageError('Usage: ditto note md section <path> --heading <text>')
    command = 'note.md.section'
    const level = levelFlag(flags.level)
    params = {
      path,
      heading: requiredFlag(flags, 'heading'),
      ...(level !== undefined ? { level } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'md' &&
    positionals[2] === 'replace'
  ) {
    assertAllowedFlags(
      used,
      ['old', 'old-file', 'new', 'new-file', 'max-replacements'],
      'note md replace'
    )
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note md replace <path> --old ... --new ...')
    }
    const oldText = await contentFromFlags(flags, 'old', 'old-file')
    const newText = await contentFromFlags(flags, 'new', 'new-file')
    if (oldText === undefined || newText === undefined) {
      throw new UsageError(
        'note md replace requires --old/--old-file and --new/--new-file.'
      )
    }
    const maxReplacements = nonNegativeIntegerFlag(
      flags['max-replacements'],
      'max-replacements'
    )
    command = 'note.md.replace'
    params = {
      path,
      old: oldText,
      new: newText,
      ...(maxReplacements !== undefined ? { maxReplacements } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'md' &&
    positionals[2] === 'append'
  ) {
    assertAllowedFlags(used, ['text', 'text-file'], 'note md append')
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note md append <path> --text <text>')
    }
    const text = await contentFromFlags(flags, 'text', 'text-file')
    if (text === undefined) {
      throw new UsageError('note md append requires --text or --text-file.')
    }
    command = 'note.md.append'
    params = { path, text }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'md' &&
    positionals[2] === 'insert'
  ) {
    assertAllowedFlags(used, ['heading', 'level', 'text', 'text-file'], 'note md insert')
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError(
        'Usage: ditto note md insert <path> --heading <text> --text <text>'
      )
    }
    const text = await contentFromFlags(flags, 'text', 'text-file')
    if (text === undefined) {
      throw new UsageError('note md insert requires --text or --text-file.')
    }
    const level = levelFlag(flags.level)
    command = 'note.md.insert'
    params = {
      path,
      heading: requiredFlag(flags, 'heading'),
      text,
      ...(level !== undefined ? { level } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'canvas' &&
    positionals[2] === 'add-node'
  ) {
    assertAllowedFlags(
      used,
      ['text', 'text-file', 'type', 'id', 'x', 'y', 'width', 'height', 'color'],
      'note canvas add-node'
    )
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError('Usage: ditto note canvas add-node <path> --text <text>')
    }
    const text = await contentFromFlags(flags, 'text', 'text-file')
    if (text === undefined) {
      throw new UsageError('note canvas add-node requires --text or --text-file.')
    }
    if (flags.type !== undefined && flags.type !== 'text' && flags.type !== 'list') {
      throw new UsageError('--type must be text or list.')
    }
    const x = finiteNumberFlag(flags.x, 'x')
    const y = finiteNumberFlag(flags.y, 'y')
    const width = finiteNumberFlag(flags.width, 'width')
    const height = finiteNumberFlag(flags.height, 'height')
    command = 'note.canvas.addNode'
    params = {
      path,
      text,
      ...(flags.type !== undefined ? { type: flags.type } : {}),
      ...(flags.id !== undefined ? { id: flags.id } : {}),
      ...(x !== undefined ? { x } : {}),
      ...(y !== undefined ? { y } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      ...(flags.color !== undefined ? { color: flags.color } : {})
    }
  } else if (
    positionals.length === 4 &&
    group === 'note' &&
    action === 'canvas' &&
    (positionals[2] === 'replace-node-text' || positionals[2] === 'append-node-text')
  ) {
    const verb = positionals[2]
    assertAllowedFlags(used, ['node-id', 'text', 'text-file'], `note canvas ${verb}`)
    const path = positionals[3]
    if (!path.trim()) {
      throw new UsageError(`Usage: ditto note canvas ${verb} <path> --node-id <id> --text <text>`)
    }
    const text = await contentFromFlags(flags, 'text', 'text-file')
    if (text === undefined) {
      throw new UsageError(`note canvas ${verb} requires --text or --text-file.`)
    }
    command =
      verb === 'replace-node-text'
        ? 'note.canvas.replaceNodeText'
        : 'note.canvas.appendNodeText'
    params = {
      path,
      nodeId: requiredFlag(flags, 'node-id'),
      text
    }
  } else {
    throw new UsageError(`Unknown command: ${positionals.join(' ')}. Run "ditto --help".`)
  }

  const connection = resolveConnection(flags)
  const payload = await callDitto(connection, command, params)
  if (wantsJson) {
    outputJson(payload)
    return
  }
  if (command === 'status') printStatus(payload.data, connection)
  else if (command === 'project.list') printProjects(payload.data)
  else if (command === 'group.list') printGroups(payload.data)
  else if (command === 'version.list') printVersions(payload.data)
  else if (command === 'group.tasks' || command === 'version.tasks') printTasks(payload.data)
  else if (command === 'project.create') {
    printCreated('project', payload.data.project.id, payload.data.project.title)
  } else if (command === 'group.create') {
    printCreated('group', payload.data.group.id, payload.data.group.path)
  } else if (command === 'version.create') {
    printCreated('version', payload.data.version.id, payload.data.version.title)
  } else if (command === 'task.create') {
    printCreated('task', payload.data.task.id, payload.data.task.title)
  } else if (command === 'task.createBatch') {
    const tasks = Array.isArray(payload.data?.tasks) ? payload.data.tasks : []
    console.log(`Created ${tasks.length} task${tasks.length === 1 ? '' : 's'}:`)
    for (const task of tasks) console.log(`${task.id}\t${task.title}`)
  } else if (command === 'task.complete') {
    const result = payload.data
    if (result.retired) {
      console.log(`Completed and retired loop task ${result.taskId}`)
    } else if (!result.changed) {
      console.log(`Task already completed ${result.taskId} · ${result.task?.title ?? ''}`)
    } else {
      console.log(`Completed task ${result.taskId} · ${result.task?.title ?? ''}`)
    }
  } else if (command === 'task.remove') {
    console.log(`Removed task ${payload.data.taskId} · ${payload.data.title} (trash)`)
  } else if (command === 'group.remove') {
    console.log(
      `Removed group ${payload.data.groupId} · ${payload.data.title} ` +
        `(${payload.data.taskCount} tasks, ${payload.data.groupCount} groups, trash)`
    )
  } else if (command === 'version.remove') {
    console.log(
      `Removed version ${payload.data.versionId} · ${payload.data.title} ` +
        `(cleared from ${payload.data.clearedTaskCount} tasks)`
    )
  } else if (command === 'version.update') {
    console.log(`Updated version ${payload.data.version.id} · ${payload.data.version.title}`)
  } else if (
    command === 'note.md.read' ||
    command === 'note.canvas.read' ||
    command === 'note.timeline.read'
  ) {
    printNoteContent(payload.data)
  } else if (
    command === 'note.md.diff' ||
    command === 'note.canvas.diff' ||
    command === 'note.timeline.diff'
  ) {
    console.log(JSON.stringify(payload.data, null, 2))
  } else if (command === 'note.md.section') {
    const content = typeof payload.data?.content === 'string' ? payload.data.content : ''
    process.stdout.write(content.endsWith('\n') || !content ? content : `${content}\n`)
  } else if (command === 'note.md.replace') {
    console.log(
      `Replaced ${payload.data.replacedCount} matching occurrence(s) in ${payload.data.path}`
    )
  } else if (command === 'note.md.append' || command === 'note.md.insert') {
    console.log(`Updated ${payload.data.path}`)
  } else if (command === 'note.canvas.addNode') {
    console.log(`Added ${payload.data.nodeType} node ${payload.data.nodeId} to ${payload.data.path}`)
  } else if (
    command === 'note.canvas.replaceNodeText' ||
    command === 'note.canvas.appendNodeText'
  ) {
    console.log(
      `Updated ${payload.data.nodeType} node ${payload.data.nodeId} in ${payload.data.path} ` +
        `(${payload.data.changed ? 'changed' : 'unchanged'})`
    )
  } else if (
    command === 'note.timeline.addMilestone' ||
    command === 'note.timeline.addRegion' ||
    command === 'note.timeline.addTimepin'
  ) {
    console.log(`Added Timeline record ${payload.data.id} to ${payload.data.path}`)
  } else if (
    command === 'note.timeline.updateMilestone' ||
    command === 'note.timeline.updateRegion' ||
    command === 'note.timeline.updateTimepin'
  ) {
    console.log(`Updated Timeline record ${payload.data.id} in ${payload.data.path}`)
  } else if (
    command === 'note.timeline.removeMilestone' ||
    command === 'note.timeline.removeRegion' ||
    command === 'note.timeline.removeTimepin'
  ) {
    console.log(`Removed Timeline record ${payload.data.id} from ${payload.data.path}`)
  }
}

main().catch((error) => {
  const isUsage = error instanceof UsageError
  const code = isUsage ? 'USAGE' : error?.code || 'UNKNOWN_ERROR'
  const message = error instanceof Error ? error.message : String(error)
  const wantsJson = process.argv.includes('--json')
  if (wantsJson) {
    outputJson({
      ok: false,
      error: {
        code,
        message,
        ...(error?.details !== undefined ? { details: error.details } : {})
      }
    })
  } else {
    process.stderr.write(`ditto: ${code}: ${message}\n`)
    if (isUsage) process.stderr.write('Run "ditto --help" for usage.\n')
  }
  process.exitCode = isUsage ? 2 : 1
})
