import { describe, expect, it } from 'vitest'
import type { Cue } from './session'
import { GoGuard, canGo, checkCues, standbyAfter, stepStandby } from './show'

const cue = (id: string, number = id, anchored = true, trackId = 't1'): Cue => ({
  id,
  number,
  name: `Cue ${id}`,
  trackId,
  anchor: anchored ? { page: 1, x: 0.5, y: 0.5 } : null,
  startSeconds: 0,
  volume: 1,
  fadeOutSeconds: 0,
  loop: null,
  note: '',
  locked: false
})

describe('GoGuard', () => {
  it('ignores a second GO inside the lockout window', () => {
    const guard = new GoGuard(600)
    expect(guard.tryGo(1000)).toBe(true)
    expect(guard.tryGo(1200)).toBe(false)
    expect(guard.tryGo(1599)).toBe(false)
    expect(guard.tryGo(1600)).toBe(true)
  })

  it('measures from the last accepted GO, not the last attempt', () => {
    const guard = new GoGuard(600)
    guard.tryGo(0)
    guard.tryGo(500) // Rejected; must not extend the lockout.
    expect(guard.tryGo(600)).toBe(true)
  })
})

describe('canGo', () => {
  it('blocks GO while something is playing, allows it when stopped or paused', () => {
    expect(canGo('playing')).toBe(false)
    expect(canGo('stopped')).toBe(true)
    expect(canGo('paused')).toBe(true)
  })
})

describe('standby', () => {
  const cues = [cue('a'), cue('b'), cue('c')]

  it('stands by the next cue after a GO, none after the last', () => {
    expect(standbyAfter(cues, 'a')).toBe('b')
    expect(standbyAfter(cues, 'c')).toBeNull()
    expect(standbyAfter(cues, 'missing')).toBeNull()
  })

  it('steps through cues and stops at the ends', () => {
    expect(stepStandby(cues, 'b', 1)).toBe('c')
    expect(stepStandby(cues, 'c', 1)).toBe('c')
    expect(stepStandby(cues, 'a', -1)).toBe('a')
    expect(stepStandby(cues, null, 1)).toBe('a')
    expect(stepStandby(cues, null, -1)).toBe('c')
    expect(stepStandby([], null, 1)).toBeNull()
  })
})

describe('checkCues', () => {
  it('passes a clean show', () => {
    expect(checkCues([cue('a', '1'), cue('b', '2')], new Set(['t1']))).toEqual([])
  })

  it('reports empty shows, missing tracks, unplaced and repeated cues', () => {
    expect(checkCues([], new Set())).toEqual([{ level: 'error', message: 'There are no cues.' }])
    const items = checkCues(
      [cue('a', '1'), cue('b', '1', false), cue('c', '3', true, 'gone')],
      new Set(['t1'])
    )
    expect(items.map((i) => i.level)).toEqual(['error', 'warning', 'warning'])
    expect(items[0].message).toContain('Cue 3')
    expect(items[1].message).toContain(': 1')
    expect(items[2].message).toContain('Repeated cue numbers: 1')
  })

  it('warns about cues placed at a guess when the script was replaced', () => {
    const items = checkCues([{ ...cue('a', '4'), review: true }, cue('b', '5')], new Set(['t1']))
    expect(items).toEqual([{ level: 'warning', message: '1 cue(s) to check on the new script: 4' }])
  })
})
