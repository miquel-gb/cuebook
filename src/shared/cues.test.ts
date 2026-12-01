import { describe, expect, it } from 'vitest'
import {
  addCue,
  insertionIndex,
  moveCue,
  moveCueTo,
  newCue,
  nextCueNumber,
  removeTrack,
  suggestTrack,
  updateCue
} from './cues'
import { SessionSchema, emptySession, type Anchor, type Session } from './session'

const sha = 'a'.repeat(64)

function session(): Session {
  return {
    ...emptySession('s1', 'Show'),
    tracks: [
      { id: 't1', file: 'media/t1.mp3', originalName: 'Overture.mp3', sha256: sha },
      { id: 't2', file: 'media/t2.mp3', originalName: 'Finale.mp3', sha256: sha }
    ]
  }
}

const at = (page: number, y: number, x = 0.5): Anchor => ({ page, x, y })

describe('cues', () => {
  it('orders new cues by their position in the script', () => {
    let s = session()
    s = addCue(s, { ...newCue('a', s, at(3, 0.5), 't1') })
    s = addCue(s, { ...newCue('b', s, at(1, 0.9), 't1') })
    s = addCue(s, { ...newCue('c', s, at(3, 0.2), 't1') })
    s = addCue(s, { ...newCue('d', s, at(5, 0.1), 't1') })
    expect(s.cues.map((c) => c.id)).toEqual(['b', 'c', 'a', 'd'])
    expect(SessionSchema.safeParse(s).success).toBe(true)
  })

  it('keeps unanchored cues in place and appends new unanchored ones', () => {
    let s = session()
    s = addCue(s, newCue('a', s, at(2, 0.5), 't1'))
    s = addCue(s, newCue('free', s, null, 't1'))
    s = addCue(s, newCue('b', s, at(1, 0.5), 't1'))
    expect(s.cues.map((c) => c.id)).toEqual(['b', 'a', 'free'])
    expect(insertionIndex(s.cues, at(9, 0))).toBe(2)
  })

  it('numbers cues after the highest number', () => {
    const s = session()
    expect(nextCueNumber([])).toBe('1')
    const cues = [
      { ...newCue('a', s, null, 't1'), number: '12A' },
      { ...newCue('b', s, null, 't1'), number: 'Preshow' },
      { ...newCue('c', s, null, 't1'), number: '3' }
    ]
    expect(nextCueNumber(cues)).toBe('13')
  })

  it('names a new cue after its track and suggests unused tracks first', () => {
    let s = session()
    expect(suggestTrack(s)).toBe('t1')
    s = addCue(s, newCue('a', s, null, 't1'))
    expect(s.cues[0].name).toBe('Overture')
    expect(suggestTrack(s)).toBe('t2')
    s = addCue(s, newCue('b', s, null, 't2'))
    expect(suggestTrack(s)).toBe('t1')
    expect(suggestTrack(emptySession('x', 'Empty'))).toBeNull()
  })

  it('moving a cue on the script re-sorts it and keeps its settings', () => {
    let s = session()
    s = addCue(s, newCue('a', s, at(1, 0.2), 't1'))
    s = addCue(s, { ...newCue('b', s, at(2, 0.5), 't2'), volume: 0.5 })
    s = addCue(s, newCue('c', s, at(3, 0.5), 't1'))
    s = moveCueTo(s, 'b', at(4, 0.1))
    expect(s.cues.map((c) => c.id)).toEqual(['a', 'c', 'b'])
    expect(s.cues[2]).toMatchObject({ volume: 0.5, anchor: at(4, 0.1) })
    expect(moveCueTo(s, 'missing', at(1, 0))).toBe(s)
  })

  it('moves, edits and removes', () => {
    let s = session()
    s = addCue(s, newCue('a', s, null, 't1'))
    s = addCue(s, newCue('b', s, null, 't2'))
    s = moveCue(s, 'b', -1)
    expect(s.cues.map((c) => c.id)).toEqual(['b', 'a'])
    expect(moveCue(s, 'b', -1)).toBe(s)
    s = updateCue(s, 'a', { name: 'Renamed', id: 'ignored' } as never)
    expect(s.cues[1]).toMatchObject({ id: 'a', name: 'Renamed' })
    s = removeTrack(s, 't2')
    expect(s.tracks.map((t) => t.id)).toEqual(['t1'])
    expect(s.cues.map((c) => c.id)).toEqual(['a'])
  })
})
