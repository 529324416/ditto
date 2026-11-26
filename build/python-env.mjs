#!/usr/bin/env node
/**
 * Fetch the bundled Python base used by the PythonEnv tool layer.
 *
 *   npm run python:fetch
 *   npm run python:fetch -- --force
 *   npm run python:fetch -- --url <install_only.tar.gz> [--sha256 <hex>]
 *
 * The archive is a python-build-standalone win-x64 `install_only` build. It is
 * unpacked into `vendor/python-env/` (git-ignored) and copied into the installer
 * through electron-builder `extraResources`. Nothing here runs at app runtime:
 * the packaged app only reads `resources/python-env`.
 */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const TARGET = join(ROOT, 'vendor', 'python-env')
const DOWNLOAD_DIR = join(ROOT, '.python-env-download')
const PIN_FILE = join(ROOT, 'vendor', 'python-env.json')
const API = 'https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest'
const ASSET_PATTERN = /^cpython-(3\.12\.\d+)\+\d+-x86_64-pc-windows-msvc-install_only\.tar\.gz$/

function argValue(name) {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function hasFlag(name) {
  return process.argv.includes(name)
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return null
  }
}

async function resolveAsset() {
  const explicit = argValue('--url') ?? process.env.PYTHON_ENV_URL
  if (explicit) return { url: explicit, version: null }

  const pin = readJson(PIN_FILE)
  if (pin?.url) return { url: pin.url, version: pin.version ?? null }

  console.log('Resolving the latest python-build-standalone release…')
  const response = await fetch(API, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'ditto-python-fetch' }
  })
  if (!response.ok) {
    throw new Error(
      `GitHub API returned ${response.status}. Pass --url <install_only.tar.gz> or set PYTHON_ENV_URL.`
    )
  }
  const release = await response.json()
  const asset = (release.assets ?? []).find((item) =>
    ASSET_PATTERN.test(String(item.name ?? ''))
  )
  if (!asset) {
    throw new Error(
      `No CPython 3.12 win-x64 install_only asset in ${release.tag_name}. ` +
        'Pass --url <install_only.tar.gz> explicitly.'
    )
  }
  return { url: asset.browser_download_url, version: ASSET_PATTERN.exec(asset.name)?.[1] ?? null }
}

function findPythonExe(directory, depth = 0) {
  if (depth > 3) return null
  let entries
  try {
    entries = readdirSync(directory)
  } catch {
    return null
  }
  if (entries.includes('python.exe')) return directory
  for (const name of entries) {
    const full = join(directory, name)
    try {
      if (!statSync(full).isDirectory()) continue
    } catch {
      continue
    }
    const found = findPythonExe(full, depth + 1)
    if (found) return found
  }
  return null
}

async function main() {
  if (existsSync(join(TARGET, 'python.exe')) && !hasFlag('--force')) {
    const pin = readJson(PIN_FILE)
    console.log(`Base already present: vendor/python-env (${pin?.version ?? 'unknown version'})`)
    console.log('Use --force to download it again.')
    return
  }

  const asset = await resolveAsset()
  console.log(`Downloading ${asset.url}`)
  const response = await fetch(asset.url, { redirect: 'follow' })
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`)
  const archive = Buffer.from(await response.arrayBuffer())
  const sha256 = createHash('sha256').update(archive).digest('hex')
  console.log(`Downloaded ${(archive.length / 1024 / 1024).toFixed(1)} MB · sha256 ${sha256}`)

  const expected = argValue('--sha256') ?? readJson(PIN_FILE)?.sha256
  if (expected && expected !== sha256) {
    throw new Error(`sha256 mismatch: expected ${expected}, got ${sha256}`)
  }

  rmSync(DOWNLOAD_DIR, { recursive: true, force: true })
  mkdirSync(DOWNLOAD_DIR, { recursive: true })
  const archivePath = join(DOWNLOAD_DIR, 'python-env.tar.gz')
  writeFileSync(archivePath, archive)

  const extractDir = join(DOWNLOAD_DIR, 'extract')
  mkdirSync(extractDir, { recursive: true })
  const extract = spawnSync('tar', ['-xzf', archivePath, '-C', extractDir], {
    stdio: 'inherit'
  })
  if (extract.error) {
    throw new Error(`Could not run tar: ${extract.error.message}. Extract the archive manually.`)
  }
  if (extract.status !== 0) throw new Error(`tar exited with ${extract.status}`)

  const source = findPythonExe(extractDir)
  if (!source) throw new Error('The archive does not contain python.exe.')

  rmSync(TARGET, { recursive: true, force: true })
  mkdirSync(resolve(TARGET, '..'), { recursive: true })
  cpSync(source, TARGET, { recursive: true })

  // python-build-standalone ships ~80 MB of debug symbols that the app never uses.
  let stripped = 0
  for (const entry of readdirSync(TARGET, { recursive: true })) {
    if (!String(entry).endsWith('.pdb')) continue
    try {
      stripped += statSync(join(TARGET, String(entry))).size
      rmSync(join(TARGET, String(entry)), { force: true })
    } catch {
      // A missing symbol file is not a build failure.
    }
  }
  if (stripped > 0) {
    console.log(`Removed ${(stripped / 1024 / 1024).toFixed(1)} MB of .pdb debug symbols.`)
  }

  const version = asset.version ?? 'unknown'
  writeFileSync(
    PIN_FILE,
    `${JSON.stringify(
      { version, url: asset.url, sha256, fetchedAt: new Date().toISOString() },
      null,
      2
    )}\n`,
    'utf8'
  )
  rmSync(DOWNLOAD_DIR, { recursive: true, force: true })
  console.log(`Base ready: vendor/python-env (Python ${version})`)
}

main().catch((error) => {
  console.error(`python:fetch failed — ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
})
