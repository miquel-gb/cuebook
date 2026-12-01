import { existsSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { ARCHIVE_EXTENSION, LEGACY_ARCHIVE_EXTENSIONS } from '../shared/session'

/**
 * Session archives opened from Windows (double-click on a .cuebook file). Windows starts the
 * app with the file path as an argument; if the app is already running, the new instance hands
 * its arguments to the running one and quits. The path is kept here, in the main process: the
 * UI only learns the file name and asks to import "the pending file".
 */
const extensions = [ARCHIVE_EXTENSION, ...LEGACY_ARCHIVE_EXTENSIONS].map((e) => `.${e}`)

let pending: string | null = null

/** The archive among the command-line arguments, if any. */
export function archiveFromArgv(argv: readonly string[]): string | null {
  for (const arg of argv.slice(1)) {
    if (arg.startsWith('-')) continue
    if (extensions.includes(extname(arg).toLowerCase()) && existsSync(arg)) return arg
  }
  return null
}

export function setPendingArchive(path: string): void {
  pending = path
}

/** File name of the archive waiting to be imported, for the UI to show. */
export function pendingArchiveName(): string | null {
  return pending ? basename(pending) : null
}

/** Hands over the waiting archive once; later calls get null. */
export function takePendingArchive(): string | null {
  const path = pending
  pending = null
  return path
}
