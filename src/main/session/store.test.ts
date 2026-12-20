import { mkdtemp, readFile, readdir, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SESSION_FILE, type Session } from '../../shared/session'
import { exists, isCloudSyncedPath, removeQuietly, toFolderName } from './files'
import {
  BACKUP_INTERVAL_MS,
  MAX_BACKUPS,
  SessionError,
  createSession,
  duplicateSession,
  importPdf,
  importTrack,
  listBackups,
  openSession,
  pruneUnusedMedia,
  readMedia,
  saveSession,
  saveState
} from './store'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cuebook-test-'))
})

afterEach(async () => {
  await removeQuietly(root)
})

async function fakeAudio(name: string, content = name): Promise<string> {
  const path = join(root, name)
  await writeFile(path, content)
  return path
}

async function sessionWithTrack(): Promise<{ dir: string; session: Session }> {
  const { dir, session } = await createSession(join(root, 'shows'), 'My Musical')
  const track = await importTrack(dir, await fakeAudio('Overture.mp3'))
  const next: Session = { ...session, tracks: [track] }
  await saveSession(dir, next)
  return { dir, session: next }
}

describe('createSession', () => {
  it('creates the folder layout with a valid session', async () => {
    const { dir, session } = await createSession(join(root, 'shows'), 'My Musical')
    expect(dir).toBe(join(root, 'shows', 'My Musical'))
    for (const entry of ['session.json', 'state.json', 'media', 'backups']) {
      expect(await exists(join(dir, entry))).toBe(true)
    }
    expect(session.name).toBe('My Musical')
    expect(session.tracks).toEqual([])
  })

  it('never reuses an existing folder', async () => {
    await createSession(root, 'Show')
    const second = await createSession(root, 'Show')
    expect(second.dir).toBe(join(root, 'Show (2)'))
  })

  it('makes names safe for Windows', () => {
    expect(toFolderName('Act 1: "Opening" / Night?')).toBe('Act 1 Opening Night')
    expect(toFolderName('CON')).toBe('Untitled session')
    expect(toFolderName('  ...  ')).toBe('Untitled session')
  })
})

describe('media import', () => {
  it('copies audio under a unique internal name with its hash', async () => {
    const { dir } = await createSession(root, 'Show')
    const a = await importTrack(dir, await fakeAudio('Song.MP3'))
    const b = await importTrack(dir, await fakeAudio('Song.MP3'))
    expect(a.file).toMatch(/^media\/[0-9a-f]{8}\.mp3$/)
    expect(a.file).not.toBe(b.file)
    expect(a.originalName).toBe('Song.MP3')
    expect(a.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect((await readMedia(dir, a.file)).toString()).toBe('Song.MP3')
  })

  it('rejects unsupported files', async () => {
    const { dir } = await createSession(root, 'Show')
    await expect(importTrack(dir, await fakeAudio('notes.txt'))).rejects.toThrow(SessionError)
    await expect(importPdf(dir, await fakeAudio('script.docx'))).rejects.toThrow(SessionError)
  })

  it('imports a PDF', async () => {
    const { dir } = await createSession(root, 'Show')
    const pdf = await importPdf(dir, await fakeAudio('script v3.pdf'))
    expect(pdf.file).toMatch(/^media\/script-[0-9a-f]{8}\.pdf$/)
    expect(pdf.originalName).toBe('script v3.pdf')
  })

  it('refuses to read outside media/', async () => {
    const { dir } = await createSession(root, 'Show')
    await expect(readMedia(dir, 'media/../session.json')).rejects.toThrow()
    await expect(readMedia(dir, 'session.json')).rejects.toThrow()
  })
})

describe('openSession', () => {
  it('round-trips what was saved', async () => {
    const { dir, session } = await sessionWithTrack()
    await saveState(dir, {
      lastCueId: 'c1',
      page: 4,
      zoom: 1.5,
      mode: 'show',
      followScript: true
    })
    const opened = await openSession(dir)
    expect(opened.session).toEqual(session)
    expect(opened.state).toEqual({
      lastCueId: 'c1',
      page: 4,
      zoom: 1.5,
      mode: 'show',
      followScript: true
    })
    expect(opened.problems).toEqual([])
  })

  it('reports missing and changed audio', async () => {
    const { dir, session } = await sessionWithTrack()
    await writeFile(join(dir, session.tracks[0].file), 'different bytes')
    expect((await openSession(dir)).problems).toEqual([
      { kind: 'file-changed', file: session.tracks[0].file, originalName: 'Overture.mp3' }
    ])
    await removeQuietly(join(dir, session.tracks[0].file))
    expect((await openSession(dir)).problems[0].kind).toBe('missing-file')
  })

  it('remembers fingerprints so unchanged files are not re-read', async () => {
    const { dir, session } = await sessionWithTrack()
    const path = join(dir, session.tracks[0].file)
    // A whole-second date survives utimes exactly (fractions can be off by a rounding error).
    const date = new Date(Date.UTC(2026, 0, 1, 12, 0, 0))
    await utimes(path, date, date)
    await openSession(dir)
    expect(await exists(join(dir, 'media-cache.json'))).toBe(true)

    // Same size and modification time: the cached fingerprint is trusted without reading.
    await writeFile(path, 'Overture.mpX') // Same length as the original content.
    await utimes(path, date, date)
    expect((await openSession(dir)).problems).toEqual([])

    // Any change in size or date is re-checked and reported.
    await writeFile(path, 'a different length')
    expect((await openSession(dir)).problems.map((p) => p.kind)).toEqual(['file-changed'])
  })

  it('reports progress while checking media', async () => {
    const { dir } = await sessionWithTrack()
    const seen: string[] = []
    await openSession(dir, (p) => seen.push(`${p.done}/${p.total}`))
    expect(seen).toEqual(['0/1', '1/1'])
  })

  it('restores the newest valid backup when session.json is corrupt', async () => {
    const { dir, session } = await sessionWithTrack()
    // Make sure a backup with the track exists (saves within the interval are not backed up).
    await saveSession(dir, session, new Date(Date.now() + 2 * BACKUP_INTERVAL_MS))
    await writeFile(join(dir, SESSION_FILE), '{ not json')
    const opened = await openSession(dir)
    expect(opened.session.tracks).toEqual(session.tracks)
    expect(opened.problems.some((p) => p.kind === 'restored-from-backup')).toBe(true)
    const names = await readdir(dir)
    expect(names.some((n) => n.startsWith('session.corrupt-'))).toBe(true)
  })

  it('fails clearly when nothing can be recovered', async () => {
    await expect(openSession(root)).rejects.toThrow(SessionError)
  })

  it('reads a state.json written before the mode and follow fields existed', async () => {
    const { dir } = await sessionWithTrack()
    await writeFile(join(dir, 'state.json'), '{ "lastCueId": "c1", "page": 3, "zoom": 1 }')
    expect((await openSession(dir)).state).toEqual({
      lastCueId: 'c1',
      page: 3,
      zoom: 1,
      mode: 'edit',
      followScript: false
    })
  })

  it('reads JSON files saved with a byte-order mark (hand-edited on Windows)', async () => {
    const { dir } = await sessionWithTrack()
    const session = await readFile(join(dir, 'session.json'), 'utf8')
    await writeFile(join(dir, 'session.json'), '﻿' + session)
    await writeFile(join(dir, 'state.json'), '﻿{ "lastCueId": null, "page": 2, "zoom": 1 }')
    const opened = await openSession(dir)
    expect(opened.problems.some((p) => p.kind === 'restored-from-backup')).toBe(false)
    expect(opened.state.page).toBe(2)
  })

  it('falls back to default UI state when state.json is broken', async () => {
    const { dir } = await sessionWithTrack()
    await writeFile(join(dir, 'state.json'), 'garbage')
    expect((await openSession(dir)).state).toEqual({
      lastCueId: null,
      page: 1,
      zoom: 1,
      mode: 'edit',
      followScript: false
    })
  })
})

describe('saveSession', () => {
  it('rejects invalid data and leaves the file untouched', async () => {
    const { dir, session } = await sessionWithTrack()
    const before = await readFile(join(dir, SESSION_FILE), 'utf8')
    const broken = {
      ...session,
      cues: [
        {
          id: 'c1',
          number: '1',
          name: 'X',
          trackId: 'missing',
          anchor: null,
          startSeconds: 0,
          volume: 1,
          fadeOutSeconds: 0,
          loop: null,
          note: '',
          locked: false
        }
      ]
    }
    await expect(saveSession(dir, broken)).rejects.toThrow()
    expect(await readFile(join(dir, SESSION_FILE), 'utf8')).toBe(before)
    expect(await exists(join(dir, `${SESSION_FILE}.tmp`))).toBe(false)
  })

  it('backs up at most every few minutes and keeps the newest ones', async () => {
    const { dir, session } = await createSession(root, 'Show')
    const start = Date.UTC(2099, 0, 1)
    await saveSession(dir, session, new Date(start + 1000))
    const afterCreate = (await listBackups(dir)).length
    await saveSession(dir, session, new Date(start + 2000))
    expect((await listBackups(dir)).length).toBe(afterCreate)

    for (let i = 1; i <= MAX_BACKUPS + 5; i++) {
      await saveSession(dir, session, new Date(start + i * BACKUP_INTERVAL_MS + 5000))
    }
    const backups = await listBackups(dir)
    expect(backups.length).toBe(MAX_BACKUPS)
    expect(backups.at(-1)).toContain('20990101T')
  })

  it('still backs up if the clock goes backwards', async () => {
    const { dir, session } = await createSession(root, 'Show')
    const before = (await listBackups(dir)).length
    await saveSession(dir, session, new Date(Date.UTC(2000, 0, 1)))
    expect((await listBackups(dir)).length).toBe(before + 1)
  })
})

describe('pruneUnusedMedia', () => {
  it('keeps audio removed from the session but still in a backup', async () => {
    const { dir, session } = await sessionWithTrack()
    // Imported but never saved into the session: nothing refers to it.
    const orphan = await importTrack(dir, await fakeAudio('Unused.mp3'))
    // Removing a track right away (before the next timed backup) must still protect its audio.
    await saveSession(dir, { ...session, tracks: [] })
    const removed = await pruneUnusedMedia(dir)
    expect(removed).toEqual([orphan.file])
    expect(await exists(join(dir, session.tracks[0].file))).toBe(true)
  })
})

describe('duplicateSession', () => {
  it('copies data and media under a new name and id', async () => {
    const { dir, session } = await sessionWithTrack()
    const copy = await duplicateSession(dir, 'My Musical - Matinee')
    expect(copy.dir).toBe(join(root, 'shows', 'My Musical - Matinee'))
    expect(copy.session.id).not.toBe(session.id)
    expect(copy.session.name).toBe('My Musical - Matinee')
    expect(copy.session.tracks).toEqual(session.tracks)
    expect(copy.problems).toEqual([])
  })
})

describe('isCloudSyncedPath', () => {
  it('spots common sync folders', () => {
    const env = { OneDrive: 'C:\\Users\\me\\OneDrive' }
    expect(isCloudSyncedPath('C:\\Users\\me\\OneDrive\\Shows\\A', env)).toBe(true)
    expect(isCloudSyncedPath('C:\\Users\\me\\Dropbox\\Shows', {})).toBe(true)
    expect(isCloudSyncedPath('D:\\Shows\\A', env)).toBe(false)
  })
})
