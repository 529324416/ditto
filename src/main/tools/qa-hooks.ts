import { rm } from 'node:fs/promises'

/**
 * QA-only dialog and filesystem bypasses.
 *
 * Every value below is inert unless the matching `DITTO_QA_*` environment
 * variable is set before launch, so the shipped app always keeps the native
 * save / open dialogs, the confirmation MessageBoxes and the OS recycle bin.
 * The Chrome-DevTools-driven scripts in `scripts/qa/` opt in per run so they can
 * cover flows that are otherwise blocked by native modal windows:
 *
 *   DITTO_QA_EXPORT_PATH   destination for `workspace.exportCurrent()`
 *   DITTO_QA_IMPORT_FOLDER empty destination folder for a workspace import
 *   DITTO_QA_OPEN_FOLDER   folder passed to `workspace.openFolder()`
 *   DITTO_QA_CLOUD_FOLDER  folder passed to `cloudSync.link()`
 *   DITTO_QA_CONFIRM=1     accept push / pull / unlink confirmations
 *   DITTO_QA_TRASH=permanent
 *                          delete with `rm` instead of `shell.trashItem`
 *                          (a sandboxed launcher cannot reach the recycle bin)
 */
export const qaHooks = {
  exportPath: process.env.DITTO_QA_EXPORT_PATH ?? '',
  importFolder: process.env.DITTO_QA_IMPORT_FOLDER ?? '',
  openFolder: process.env.DITTO_QA_OPEN_FOLDER ?? '',
  cloudFolder: process.env.DITTO_QA_CLOUD_FOLDER ?? '',
  autoConfirm: process.env.DITTO_QA_CONFIRM === '1',
  permanentDelete: process.env.DITTO_QA_TRASH === 'permanent'
}

/** Only wired into the stores when `qaHooks.permanentDelete` is enabled. */
export async function qaTrashItem(absolutePath: string): Promise<void> {
  await rm(absolutePath, { recursive: true, force: true })
}
