#!/usr/bin/env node
/**
 * Set the packaged app version before a distribution build.
 *
 *   node build/set-version.mjs 0.1.2
 *
 * Updates package.json (and package-lock.json when present) so electron-builder
 * uses the requested version for the app metadata, installer name and UI. The
 * change is persistent: the caller is expected to commit the version bump.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const requested = (process.argv[2] ?? '').trim()

if (!SEMVER.test(requested)) {
  console.error(`[set-version] Invalid semantic version: ${requested || '(empty)'}`)
  process.exit(1)
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packagePath = join(root, 'package.json')
const packageJson = JSON.parse(readFileSync(packagePath, 'utf8'))
let changed = false

if (packageJson.version !== requested) {
  packageJson.version = requested
  writeFileSync(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`, 'utf8')
  changed = true
}

const lockPath = join(root, 'package-lock.json')
if (existsSync(lockPath)) {
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  let lockChanged = false
  if (lock.version !== requested) {
    lock.version = requested
    lockChanged = true
  }
  if (lock.packages && lock.packages[''] && lock.packages[''].version !== requested) {
    lock.packages[''].version = requested
    lockChanged = true
  }
  if (lockChanged) {
    writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8')
    changed = true
  }
}

console.log(
  changed
    ? `[set-version] package version set to ${requested}`
    : `[set-version] package version already ${requested}`
)
