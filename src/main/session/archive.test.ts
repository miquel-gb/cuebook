import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import yauzl from 'yauzl'
import yazl from 'yazl'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { exportArchive, importArchive } from './archive'
import { exists, removeQuietly } from './files'
import { SessionError, createSession, importTrack, saveSession } from './store'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cue-script-archive-'))
})

afterEach(async () => {
  await removeQuietly(root)
})

async function showWithTrack(): Promise<string> {
  const { dir, session } = await createSession(join(root, 'shows'), 'My Musical')
  await writeFile(join(root, 'Overture.mp3'), 'audio bytes')
  const track = await importTrack(dir, join(root, 'Overture.mp3'))
  await saveSession(dir, { ...session, tracks: [track] })
  return dir
}

function zipBuffer(entries: Record<string, string>): Promise<Buffer> {
  const zip = new yazl.ZipFile()
  for (const [name, content] of Object.entries(entries)) zip.addBuffer(Buffer.from(content), name)
  zip.end()
  const chunks: Buffer[] = []
  return new Promise((resolve, reject) => {
    zip.outputStream.on('data', (c: Buffer) => chunks.push(c))
    zip.outputStream.on('end', () => resolve(Buffer.concat(chunks)))
    zip.outputStream.on('error', reject)
  })
}

function compressionMethods(path: string): Promise<Record<string, number>> {
  return new Promise((resolve, reject) => {
    const methods: Record<string, number> = {}
    yauzl.open(path, (err, zip) => {
      if (err || !zip) return reject(err)
      zip.on('entry', (e) => (methods[e.fileName] = e.compressionMethod))
      zip.on('end', () => resolve(methods))
    })
  })
}

describe('archive', () => {
  it('round-trips a session into a new folder', async () => {
    const dir = await showWithTrack()
    const archive = join(root, 'show.cueshow')
    await exportArchive(dir, archive)

    const imported = await importArchive(archive, join(root, 'imported'))
    expect(imported.dir).toBe(join(root, 'imported', 'My Musical'))
    expect(imported.problems).toEqual([])
    expect(imported.session.tracks[0].originalName).toBe('Overture.mp3')
    const audio = await readFile(join(imported.dir, imported.session.tracks[0].file), 'utf8')
    expect(audio).toBe('audio bytes')
    expect(await exists(join(imported.dir, 'backups'))).toBe(true)
  })

  it('stores audio uncompressed', async () => {
    const dir = await showWithTrack()
    const archive = join(root, 'show.cueshow')
    await exportArchive(dir, archive)
    const methods = await compressionMethods(archive)
    const audio = Object.keys(methods).find((n) => n.endsWith('.mp3'))!
    expect(methods[audio]).toBe(0)
  })

  it('never overwrites an existing folder', async () => {
    const dir = await showWithTrack()
    const archive = join(root, 'show.cueshow')
    await exportArchive(dir, archive)
    const first = await importArchive(archive, join(root, 'imported'))
    const second = await importArchive(archive, join(root, 'imported'))
    expect(second.dir).not.toBe(first.dir)
  })

  it('rejects entries that escape the destination and leaves nothing behind', async () => {
    const dir = await showWithTrack()
    const session = await readFile(join(dir, 'session.json'), 'utf8')
    // Same length as the safe name, then patched in place, because yazl refuses to write "..".
    const safeName = 'media/aaaa.mp3'
    const evilName = '../../evil.mp3'
    const bytes = await zipBuffer({ 'session.json': session, [safeName]: 'x' })
    const patched = Buffer.from(bytes.toString('latin1').replaceAll(safeName, evilName), 'latin1')
    const archive = join(root, 'evil.cueshow')
    await writeFile(archive, patched)

    const parent = join(root, 'imported')
    await expect(importArchive(archive, parent)).rejects.toThrow(SessionError)
    expect(await readdir(parent)).toEqual([])
    expect(await exists(join(root, 'evil.mp3'))).toBe(false)
  })

  it('rejects archives without a valid session', async () => {
    const parent = join(root, 'imported')
    const noSession = join(root, 'empty.cueshow')
    await writeFile(noSession, await zipBuffer({ 'readme.txt': 'hi' }))
    await expect(importArchive(noSession, parent)).rejects.toThrow(/no session\.json/)

    const badSession = join(root, 'bad.cueshow')
    await writeFile(badSession, await zipBuffer({ 'session.json': '{"name": 1}' }))
    await expect(importArchive(badSession, parent)).rejects.toThrow(SessionError)
    expect(await readdir(parent)).toEqual([])
  })

  it('refuses to export a session with missing media', async () => {
    const dir = await showWithTrack()
    const { readdir: list } = await import('node:fs/promises')
    for (const f of await list(join(dir, 'media'))) await removeQuietly(join(dir, 'media', f))
    await expect(exportArchive(dir, join(root, 'x.cueshow'))).rejects.toThrow(/missing media/)
  })
})
