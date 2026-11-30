/**
 * Pure playback-position math, independent of Web Audio so it can be unit tested.
 * All times are in seconds. `now` is any monotonic clock (AudioContext.currentTime in the engine).
 */

export type PlaybackStatus = 'stopped' | 'playing' | 'paused'

export interface Playhead {
  readonly status: PlaybackStatus
  /** Track position at the moment `anchorTime` was taken (or the frozen position when not playing). */
  readonly offset: number
  /** Clock time when playback last (re)started. Only meaningful while playing. */
  readonly anchorTime: number
  readonly duration: number
}

export function createPlayhead(duration: number): Playhead {
  return { status: 'stopped', offset: 0, anchorTime: 0, duration: Math.max(0, duration) }
}

export function clampPosition(position: number, duration: number): number {
  if (!Number.isFinite(position)) return 0
  return Math.min(Math.max(position, 0), duration)
}

export function positionAt(ph: Playhead, now: number): number {
  if (ph.status !== 'playing') return ph.offset
  return clampPosition(ph.offset + (now - ph.anchorTime), ph.duration)
}

export function remainingAt(ph: Playhead, now: number): number {
  return ph.duration - positionAt(ph, now)
}

export function play(ph: Playhead, now: number, from: number = ph.offset): Playhead {
  return { ...ph, status: 'playing', offset: clampPosition(from, ph.duration), anchorTime: now }
}

export function pause(ph: Playhead, now: number): Playhead {
  if (ph.status !== 'playing') return ph
  return { ...ph, status: 'paused', offset: positionAt(ph, now) }
}

/** Moves the playhead without changing its status. */
export function seek(ph: Playhead, now: number, to: number): Playhead {
  return { ...ph, offset: clampPosition(to, ph.duration), anchorTime: now }
}

export function stop(ph: Playhead): Playhead {
  return { ...ph, status: 'stopped', offset: 0, anchorTime: 0 }
}
