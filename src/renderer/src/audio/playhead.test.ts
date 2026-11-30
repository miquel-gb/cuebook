import { describe, expect, it } from 'vitest'
import {
  clampPosition,
  createPlayhead,
  pause,
  play,
  positionAt,
  remainingAt,
  seek,
  setLoop,
  stop
} from './playhead'

describe('playhead', () => {
  const fresh = createPlayhead(120)

  it('starts stopped at zero', () => {
    expect(fresh.status).toBe('stopped')
    expect(positionAt(fresh, 50)).toBe(0)
  })

  it('advances with the clock while playing', () => {
    const ph = play(fresh, 10)
    expect(positionAt(ph, 10)).toBe(0)
    expect(positionAt(ph, 15.5)).toBe(5.5)
    expect(remainingAt(ph, 15.5)).toBe(114.5)
  })

  it('can start from an offset', () => {
    const ph = play(fresh, 10, 30)
    expect(positionAt(ph, 12)).toBe(32)
  })

  it('never goes past the end or below zero', () => {
    const ph = play(fresh, 0)
    expect(positionAt(ph, 500)).toBe(120)
    expect(play(fresh, 0, -5).offset).toBe(0)
    expect(clampPosition(Number.NaN, 120)).toBe(0)
  })

  it('freezes on pause and resumes from the same spot', () => {
    const paused = pause(play(fresh, 0), 20)
    expect(paused.status).toBe('paused')
    expect(positionAt(paused, 999)).toBe(20)
    const resumed = play(paused, 100)
    expect(positionAt(resumed, 103)).toBe(23)
  })

  it('pausing twice is a no-op', () => {
    const paused = pause(play(fresh, 0), 20)
    expect(pause(paused, 50)).toBe(paused)
  })

  it('seeks while playing and keeps running', () => {
    const ph = seek(play(fresh, 0), 10, 60)
    expect(ph.status).toBe('playing')
    expect(positionAt(ph, 12)).toBe(62)
  })

  it('seeks while paused without starting', () => {
    const ph = seek(pause(play(fresh, 0), 5), 5, 90)
    expect(ph.status).toBe('paused')
    expect(positionAt(ph, 50)).toBe(90)
  })

  describe('loops (vamps)', () => {
    const looped = createPlayhead(120, { from: 10, to: 20 })

    it('wraps back to the loop start while looping', () => {
      const ph = play(looped, 0)
      expect(positionAt(ph, 15)).toBe(15)
      expect(positionAt(ph, 20)).toBe(10)
      expect(positionAt(ph, 27)).toBe(17)
      expect(positionAt(ph, 45)).toBe(15)
    })

    it('exiting continues straight on from where the loop was', () => {
      const ph = setLoop(play(looped, 0), 27, null) // At 17 s, inside the third pass.
      expect(ph.loop).toBeNull()
      expect(positionAt(ph, 27)).toBe(17)
      expect(positionAt(ph, 35)).toBe(25)
    })

    it('does not loop when starting after the loop end', () => {
      const ph = play(looped, 0, 30)
      expect(positionAt(ph, 10)).toBe(40)
    })

    it('pauses and resumes inside the loop', () => {
      const paused = pause(play(looped, 0), 23) // Wrapped to 13.
      expect(positionAt(paused, 100)).toBe(13)
      const resumed = play(paused, 100)
      expect(positionAt(resumed, 108)).toBe(11)
    })

    it('ignores loops that are too short or outside the track', () => {
      expect(createPlayhead(120, { from: 5, to: 5.01 }).loop).toBeNull()
      expect(createPlayhead(30, { from: 25, to: 50 }).loop).toEqual({ from: 25, to: 30 })
    })
  })

  it('stop rewinds to zero', () => {
    const ph = stop(play(fresh, 0, 40))
    expect(ph.status).toBe('stopped')
    expect(positionAt(ph, 100)).toBe(0)
  })
})
