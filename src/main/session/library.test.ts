import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { removeQuietly } from './files'
import { SessionLibrary } from './library'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cue-script-library-'))
})

afterEach(async () => {
  await removeQuietly(root)
})

describe('SessionLibrary', () => {
  it('remembers the audio output', async () => {
    const library = new SessionLibrary(join(root, 'library.json'))
    expect(await library.audioOutput()).toBeNull()
    await library.setAudioOutput({ id: 'abc', label: 'UMC 404HD' })
    expect(await new SessionLibrary(join(root, 'library.json')).audioOutput()).toEqual({
      id: 'abc',
      label: 'UMC 404HD'
    })
  })

  it('keeps recent sessions from a file written before audio outputs were saved', async () => {
    const dir = join(root, 'Show')
    await mkdir(dir)
    await writeFile(join(dir, 'session.json'), '{}')
    const file = join(root, 'library.json')
    await writeFile(
      file,
      JSON.stringify({ recent: [{ dir, name: 'Show', openedAt: 'x' }], lastParentDir: null })
    )
    const library = new SessionLibrary(file)
    expect((await library.listRecent()).map((r) => r.name)).toEqual(['Show'])
    expect(await library.audioOutput()).toBeNull()
  })

  it('lists recent sessions newest first, without duplicates', async () => {
    const library = new SessionLibrary(join(root, 'library.json'))
    for (const name of ['A', 'B']) {
      await mkdir(join(root, name))
      await writeFile(join(root, name, 'session.json'), '{}')
    }
    await library.addRecent(join(root, 'A'), 'A')
    await library.addRecent(join(root, 'B'), 'B')
    await library.addRecent(join(root, 'A'), 'A')
    expect((await library.listRecent()).map((r) => r.name)).toEqual(['A', 'B'])
  })
})
