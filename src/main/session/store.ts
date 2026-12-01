import { copyFile, mkdir, readFile, readdir, unlink } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import type { OpenedSession, ProgressFn } from '../../shared/api'
import { fingerprint, loadMediaCache, rememberFingerprint, saveMediaCache } from './mediaCache'
import {
  BACKUP_DIR,
  DEFAULT_STATE,
  MEDIA_DIR,
  MediaPath,
  SESSION_FILE,
  STATE_FILE,
  SessionSchema,
  StateSchema,
  emptySession,
  referencedMedia,
  type PdfRef,
  type Session,
  type SessionProblem,
  type SessionState,
  type Track
} from '../../shared/session'
import {
  exists,
  isCloudSyncedPath,
  isInside,
  makeUniqueDir,
  randomId,
  renameWithRetry,
  toFolderName,
  writeFileAtomic
} from './files'

/** Minimum time between two backups of session.json. */
export const BACKUP_INTERVAL_MS = 3 * 60 * 1000
export const MAX_BACKUPS = 20
export const AUDIO_EXTENSIONS = ['.mp3', '.wav']

export class SessionError extends Error {}

export type { OpenedSession }

// ---- Create / open / save -------------------------------------------------

export async function createSession(parentDir: string, name: string): Promise<OpenedSession> {
  const dir = await makeUniqueDir(parentDir, toFolderName(name))
  await mkdir(join(dir, MEDIA_DIR))
  await mkdir(join(dir, BACKUP_DIR))
  const session = emptySession(randomId(), name.trim() || 'Untitled session')
  await saveSession(dir, session)
  await saveState(dir, DEFAULT_STATE)
  return { dir, session, state: DEFAULT_STATE, problems: problemsForLocation(dir) }
}

/**
 * Opens a session folder. A corrupt session.json is replaced by the newest valid backup
 * (the corrupt file is kept aside). Missing or changed media are reported, not fatal.
 */
export async function openSession(dir: string, onProgress?: ProgressFn): Promise<OpenedSession> {
  dir = resolve(dir)
  const problems: SessionProblem[] = problemsForLocation(dir)
  let session = await readSessionFile(join(dir, SESSION_FILE))

  if (!session) {
    const restored = await newestValidBackup(dir)
    if (!restored) throw new SessionError(`No valid ${SESSION_FILE} or backup in ${dir}`)
    const sessionPath = join(dir, SESSION_FILE)
    if (await exists(sessionPath)) {
      await renameWithRetry(sessionPath, join(dir, `session.corrupt-${timestamp(new Date())}.json`))
    }
    session = restored.session
    await writeFileAtomic(sessionPath, serialize(session))
    problems.push({ kind: 'restored-from-backup', backup: restored.file })
  }

  await mkdir(join(dir, MEDIA_DIR), { recursive: true })
  await mkdir(join(dir, BACKUP_DIR), { recursive: true })
  problems.push(...(await checkMedia(dir, session, onProgress)))
  const state = await loadState(dir)
  return { dir, session, state, problems }
}

/** Validates and writes session.json atomically, then takes a backup if the last one is old enough. */
export async function saveSession(dir: string, session: Session, now = new Date()): Promise<void> {
  const valid = SessionSchema.parse(session)
  const sessionPath = join(dir, SESSION_FILE)
  const previous = await readSessionFile(sessionPath)

  // If this save stops referring to some media, back up the previous version first, so that
  // media stays referenced by a backup (and protected from pruning) until backups rotate.
  const kept = new Set(referencedMedia(valid))
  if (previous && referencedMedia(previous).some((f) => !kept.has(f))) {
    await writeBackup(dir, previous, now)
  }

  await writeFileAtomic(sessionPath, serialize(valid))
  await backupIfDue(dir, valid, now)
}

export async function loadState(dir: string): Promise<SessionState> {
  try {
    const parsed = StateSchema.safeParse(JSON.parse(await readFile(join(dir, STATE_FILE), 'utf8')))
    return parsed.success ? parsed.data : DEFAULT_STATE
  } catch {
    return DEFAULT_STATE
  }
}

export async function saveState(dir: string, state: SessionState): Promise<void> {
  await writeFileAtomic(join(dir, STATE_FILE), JSON.stringify(StateSchema.parse(state), null, 2))
}

// ---- Media ----------------------------------------------------------------

/** Copies an audio file into media/ under a unique name. */
export async function importTrack(dir: string, sourcePath: string): Promise<Track> {
  const ext = extname(sourcePath).toLowerCase()
  if (!AUDIO_EXTENSIONS.includes(ext)) {
    throw new SessionError(`Unsupported audio file: ${basename(sourcePath)} (use MP3 or WAV)`)
  }
  const id = await unusedMediaId(dir, (id) => `${id}${ext}`)
  const file = `${MEDIA_DIR}/${id}${ext}`
  await copyFile(sourcePath, join(dir, file))
  return {
    id,
    file,
    originalName: basename(sourcePath),
    sha256: await rememberFingerprint(dir, file)
  }
}

/** Copies a PDF into media/ under a unique name. */
export async function importPdf(dir: string, sourcePath: string): Promise<PdfRef> {
  if (extname(sourcePath).toLowerCase() !== '.pdf') {
    throw new SessionError(`Not a PDF: ${basename(sourcePath)}`)
  }
  const id = await unusedMediaId(dir, (id) => `script-${id}.pdf`)
  const file = `${MEDIA_DIR}/script-${id}.pdf`
  await copyFile(sourcePath, join(dir, file))
  return { file, originalName: basename(sourcePath), sha256: await rememberFingerprint(dir, file) }
}

/** Reads a media file, refusing anything outside the session's media folder. */
export async function readMedia(dir: string, file: string): Promise<Buffer> {
  return readFile(mediaPath(dir, file))
}

/**
 * Deletes files in media/ that neither session.json nor any backup refers to,
 * so restoring a backup never finds its audio gone.
 */
export async function pruneUnusedMedia(dir: string): Promise<string[]> {
  const keep = new Set<string>()
  const current = await readSessionFile(join(dir, SESSION_FILE))
  if (!current) return [] // Never delete anything while the session itself is unreadable.
  referencedMedia(current).forEach((f) => keep.add(f))
  for (const backup of await listBackups(dir)) {
    // Be generous with backups: any media path mentioned at all is kept.
    const text = await readFile(join(dir, BACKUP_DIR, backup), 'utf8').catch(() => '')
    for (const match of text.matchAll(/"(media\/[A-Za-z0-9._-]+)"/g)) keep.add(match[1])
  }
  const removed: string[] = []
  for (const name of await readdir(join(dir, MEDIA_DIR))) {
    const file = `${MEDIA_DIR}/${name}`
    if (keep.has(file)) continue
    await unlink(join(dir, MEDIA_DIR, name))
    removed.push(file)
  }
  return removed
}

// ---- Duplicate ------------------------------------------------------------

/** Copies a session (data, media and UI state, not backups) next to the original under a new name. */
export async function duplicateSession(dir: string, newName: string): Promise<OpenedSession> {
  const source = await openSession(dir)
  const target = await makeUniqueDir(resolve(dir, '..'), toFolderName(newName))
  await mkdir(join(target, MEDIA_DIR))
  await mkdir(join(target, BACKUP_DIR))
  for (const file of referencedMedia(source.session)) {
    if (await exists(join(dir, file))) await copyFile(join(dir, file), join(target, file))
  }
  const session: Session = {
    ...source.session,
    id: randomId(),
    name: newName.trim() || source.session.name
  }
  await saveSession(target, session)
  await saveState(target, source.state)
  return openSession(target)
}

// ---- Backups --------------------------------------------------------------

export async function listBackups(dir: string): Promise<string[]> {
  try {
    const names = await readdir(join(dir, BACKUP_DIR))
    return names.filter((n) => /^session-\d{8}T\d{6}(-\d+)?\.json$/.test(n)).sort()
  } catch {
    return []
  }
}

async function backupIfDue(dir: string, session: Session, now: Date): Promise<void> {
  const newest = (await listBackups(dir)).at(-1)
  if (newest) {
    const age = now.getTime() - parseTimestamp(newest)
    // A negative age means the clock went backwards; back up rather than wait forever.
    if (age >= 0 && age < BACKUP_INTERVAL_MS) return
  }
  await writeBackup(dir, session, now)
}

async function writeBackup(dir: string, session: Session, now: Date): Promise<void> {
  await mkdir(join(dir, BACKUP_DIR), { recursive: true })
  const backups = await listBackups(dir)
  let name = `session-${timestamp(now)}.json`
  for (let n = 2; backups.includes(name); n++) name = `session-${timestamp(now)}-${n}.json`
  await writeFileAtomic(join(dir, BACKUP_DIR, name), serialize(session))

  const all = [...backups, name].sort()
  for (const old of all.slice(0, Math.max(0, all.length - MAX_BACKUPS))) {
    await unlink(join(dir, BACKUP_DIR, old)).catch(() => undefined)
  }
}

async function newestValidBackup(dir: string): Promise<{ file: string; session: Session } | null> {
  const backups = await listBackups(dir)
  for (const file of backups.reverse()) {
    const session = await readSessionFile(join(dir, BACKUP_DIR, file))
    if (session) return { file, session }
  }
  return null
}

// ---- Helpers --------------------------------------------------------------

async function readSessionFile(path: string): Promise<Session | null> {
  try {
    const parsed = SessionSchema.safeParse(JSON.parse(await readFile(path, 'utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/**
 * Reports missing media and media whose content changed since import. Unchanged files (same
 * size and modification time as last time) are not re-read, so repeated checks are instant.
 */
export async function checkMedia(
  dir: string,
  session: Session,
  onProgress?: ProgressFn
): Promise<SessionProblem[]> {
  const problems: SessionProblem[] = []
  const entries = [...session.tracks, ...(session.pdf ? [session.pdf] : [])]
  const cache = await loadMediaCache(dir)
  const before = JSON.stringify(cache)
  const task = 'Checking media files'
  for (const [i, { file, originalName, sha256 }] of entries.entries()) {
    onProgress?.({ task, done: i, total: entries.length })
    const actual = await fingerprint(dir, file, cache)
    if (actual === null) problems.push({ kind: 'missing-file', file, originalName })
    else if (actual !== sha256) problems.push({ kind: 'file-changed', file, originalName })
  }
  onProgress?.({ task, done: entries.length, total: entries.length })
  if (JSON.stringify(cache) !== before) await saveMediaCache(dir, cache).catch(() => undefined)
  return problems
}

function problemsForLocation(dir: string): SessionProblem[] {
  return isCloudSyncedPath(dir) ? [{ kind: 'cloud-folder', dir }] : []
}

function mediaPath(dir: string, file: string): string {
  const relative = MediaPath.parse(file)
  const full = resolve(dir, relative)
  if (!isInside(resolve(dir, MEDIA_DIR), full)) throw new SessionError(`Invalid media path ${file}`)
  return full
}

async function unusedMediaId(dir: string, fileName: (id: string) => string): Promise<string> {
  await mkdir(join(dir, MEDIA_DIR), { recursive: true })
  for (;;) {
    const id = randomId()
    if (!(await exists(join(dir, MEDIA_DIR, fileName(id))))) return id
  }
}

function serialize(session: Session): string {
  return JSON.stringify(session, null, 2) + '\n'
}

/** 2026-11-30T21:05:09Z -> 20261130T210509 (UTC, sorts chronologically). */
function timestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').slice(0, 15)
}

function parseTimestamp(backupName: string): number {
  const m = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(backupName)
  if (!m) return 0
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
}
