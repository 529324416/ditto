/**
 * Copies the PDF.js CMap and standard-font data into the renderer public folder.
 *
 * PDF.js resolves `cMapUrl` / `standardFontDataUrl` as directory URLs, so the
 * files must exist as plain assets next to index.html. Copying them out of
 * `node_modules` keeps the repository small; the destination is git-ignored.
 *
 * Wired as `predev` / `prebuild` / `prestart` in package.json so a normal
 * `npm run dev` or `npm run build` always has the assets.
 */
import { existsSync } from 'node:fs'
import { cp, mkdir, readdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = resolve(root, 'node_modules/pdfjs-dist')
const target = resolve(root, 'src/renderer/public/pdfjs')

async function hasFiles(directory) {
  try {
    return (await readdir(directory)).length > 0
  } catch {
    return false
  }
}

for (const name of ['cmaps', 'standard_fonts']) {
  const from = resolve(source, name)
  const to = resolve(target, name)
  if (!existsSync(from)) {
    console.warn(`[pdfjs] missing ${from}; PDF text may fall back to embedded fonts only`)
    continue
  }
  if (await hasFiles(to)) continue
  await mkdir(to, { recursive: true })
  await cp(from, to, { recursive: true })
  console.log(`[pdfjs] copied ${name} -> src/renderer/public/pdfjs/${name}`)
}
