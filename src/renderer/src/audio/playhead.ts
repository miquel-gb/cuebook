/**
 * Pure playback-position math, independent of Web Audio so it can be unit tested.
 * All times are in seconds. `now` is any monotonic clock (AudioContext.currentTime in the engine).
 */

export type PlaybackStatus = 'stopped' | 'playing' | 'paused'

/** A vamp: playback jumps from `to` back to `from` until the loop is exited. */
export interface Loop {
  from: number
  to: number
}

export interface Playhead {
  readonly status: PlaybackStatus
  /** Track position at the moment `anchorTime` was taken (or the frozen position when not playing). */
  readonly offset: number
  /** Clock time when playback last (re)started. Only meaningful while playing. */
  readonly anchorTime: number
  readonly duration: number
  /** Active loop, or null. */
  readonly loop: Loop | null
}

export function createPlayhead(duration: number, loop: Loop | null = null): Playhead {
  const d = Math.max(0, duration)
  return { status: 'stopped', offset: 0, anchorTime: 0, duration: d, loop: validLoop(loop, d) }
}

export function clampPosition(position: number, duration: number): number {
  if (!Number.isFinite(position)) return 0
  return Math.min(Math.max(position, 0), duration)
}

/**
 * Whether the loop will be hit from `position`. Starting past the loop end plays straight on,
 * which is also what Web Audio does when the source is told not to loop.
 */
export function loopEngaged(loop: Loop | null, position: number): loop is Loop {
  return loop !== null && position < loop.to
}

export function positionAt(ph: Playhead, now: number): number {
  if (ph.status !== 'playing') return ph.offset
  const raw = ph.offset + (now - ph.anchorTime)
  if (loopEngaged(ph.loop, ph.offset) && raw >= ph.loop.to) {
    const { from, to } = ph.loop
    return from + ((raw - from) % (to - from))
  }
  return clampPosition(raw, ph.duration)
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

/** Sets or clears the loop from the current position onwards (null = exit the vamp). */
export function setLoop(ph: Playhead, now: number, loop: Loop | null): Playhead {
  return { ...ph, offset: positionAt(ph, now), anchorTime: now, loop: validLoop(loop, ph.duration) }
}

export function stop(ph: Playhead): Playhead {
  return { ...ph, status: 'stopped', offset: 0, anchorTime: 0 }
}

function validLoop(loop: Loop | null, duration: number): Loop | null {
  if (!loop) return null
  const from = clampPosition(loop.from, duration)
  const to = clampPosition(loop.to, duration)
  return to - from >= 0.05 ? { from, to } : null
}
