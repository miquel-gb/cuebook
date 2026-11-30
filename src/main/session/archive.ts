import { createWriteStream } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import yauzl, { type Entry, type ZipFile as ReadZip } from 'yauzl'
import yazl from 'yazl'
import {
  BACKUP_DIR,
  DEFAULT_STATE,
  MediaPath,
  SESSION_FILE,
  referencedMedia
} from '../../shared/session'
import {
  exists,
  isInside,
  makeUniqueDir,
  randomId,
  removeQuietly,
  renameWithRetry,
  toFolderName
} from './files'
import { SessionError, openSession, saveState, type OpenedSession } from './store'

/**
 * Writes `session.json` + referenced media into a ZIP. Audio is stored uncompressed (MP3/WAV
 * gain nothing from deflate and stored entries are faster to write and read).
 */
export async function exportArchive(dir: string, outFile: string): Promise<void> {
  const { session } = await openSession(dir)
  const files = referencedMedia(session)
  const missing: string[] = []
  for (const file of files) if (!(await exists(join(dir, file)))) missing.push(file)
  if (missing.length) throw new SessionError(`Cannot export, missing media: ${missing.join(', ')}`)

  const zip = new yazl.ZipFile()
  zip.addBuffer(Buffer.from(JSON.stringify(session, null, 2) + '\n'), SESSION_FILE)
  for (const file of files) zip.addFile(join(dir, file), file, { compress: false })
  zip.end()

  const tmp = `${outFile}.tmp`
  try {
    await pipeline(zip.outputStream, createWriteStream(tmp))
    await renameWithRetry(tmp, outFile)
  } catch (err) {
    await removeQuietly(tmp)
    throw err
  }
}

/**
 * Extracts an archive into a new folder under `parentDir` and opens it.
 * Only `session.json` and `media/<file>` are extracted; any path that could escape the
 * destination rejects the whole archive. Nothing is left behind on failure.
 */
export async function importArchive(
  archivePath: string,
  parentDir: string
): Promise<OpenedSession> {
  const staging = await makeUniqueDir(parentDir, `.importing-${randomId()}`)
  try {
    await extractInto(archivePath, staging)
    if (!(await exists(join(staging, SESSION_FILE)))) {
      throw new SessionError(`Not a session archive: no ${SESSION_FILE} inside`)
    }
    const { session } = await openSession(staging) // Validates the JSON.
    await mkdir(join(staging, BACKUP_DIR), { recursive: true })
    await saveState(staging, DEFAULT_STATE)

    const target = await makeUniqueDir(parentDir, toFolderName(session.name))
    await rm(target, { recursive: true }) // Reserve the name, then move the staged folder there.
    await renameWithRetry(staging, target)
    return openSession(target)
  } catch (err) {
    await removeQuietly(staging)
    if (err instanceof SessionError) throw err
    throw new SessionError(`Could not import archive: ${(err as Error).message}`)
  }
}

async function extractInto(archivePath: string, destination: string): Promise<void> {
  const zip = await openZip(archivePath)
  try {
    for await (const entry of entries(zip)) {
      const name = entry.fileName
      if (name.endsWith('/')) continue // Directory entry.
      const allowed = name === SESSION_FILE || MediaPath.safeParse(name).success
      const target = resolve(destination, name)
      if (!isInside(destination, target) || /^[a-z]:/i.test(name) || name.includes('\\')) {
        throw new SessionError(`Unsafe path in archive: ${name}`)
      }
      if (!allowed) continue // Harmless extra file; ignore it.
      await mkdir(dirname(target), { recursive: true })
      await pipeline(await openEntry(zip, entry), createWriteStream(target, { flags: 'wx' }))
    }
  } finally {
    zip.close()
  }
}

function openZip(path: string): Promise<ReadZip> {
  return new Promise((resolvePromise, reject) => {
    yauzl.open(path, { lazyEntries: true, autoClose: false }, (err, zip) =>
      err || !zip ? reject(err ?? new Error('Cannot open archive')) : resolvePromise(zip)
    )
  })
}

function openEntry(zip: ReadZip, entry: Entry): Promise<NodeJS.ReadableStream> {
  return new Promise((resolvePromise, reject) => {
    zip.openReadStream(entry, (err, stream) =>
      err || !stream ? reject(err ?? new Error('Cannot read entry')) : resolvePromise(stream)
    )
  })
}

/** Iterates entries one at a time (yauzl's lazyEntries mode). */
async function* entries(zip: ReadZip): AsyncGenerator<Entry> {
  for (;;) {
    const entry = await new Promise<Entry | null>((resolvePromise, reject) => {
      const cleanup = (): void => {
        zip.off('entry', onEntry)
        zip.off('end', onEnd)
        zip.off('error', onError)
      }
      const onEntry = (e: Entry): void => {
        cleanup()
        resolvePromise(e)
      }
      const onEnd = (): void => {
        cleanup()
        resolvePromise(null)
      }
      const onError = (err: Error): void => {
        cleanup()
        reject(err)
      }
      zip.on('entry', onEntry)
      zip.on('end', onEnd)
      zip.on('error', onError)
      zip.readEntry()
    })
    if (!entry) return
    yield entry
  }
}
