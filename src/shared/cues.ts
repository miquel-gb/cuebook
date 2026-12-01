import type { Anchor, Cue, Session } from './session'

/** Reading order on the script: page first, then top to bottom, then left to right. */
export function compareAnchors(a: Anchor, b: Anchor): number {
  return a.page - b.page || a.y - b.y || a.x - b.x
}

/**
 * Where a cue placed at `anchor` belongs in the running order: after every anchored cue that
 * comes before it in the script. Unanchored cues keep their place.
 */
export function insertionIndex(cues: Cue[], anchor: Anchor): number {
  let index = 0
  cues.forEach((cue, i) => {
    if (cue.anchor && compareAnchors(cue.anchor, anchor) <= 0) index = i + 1
  })
  return index
}

/** Next whole number after the highest numeric cue number ("12A" counts as 12). */
export function nextCueNumber(cues: Cue[]): string {
  const highest = cues.reduce((max, cue) => {
    const n = parseInt(cue.number, 10)
    return Number.isFinite(n) ? Math.max(max, n) : max
  }, 0)
  return String(highest + 1)
}

export function newCue(id: string, session: Session, anchor: Anchor | null, trackId: string): Cue {
  const track = session.tracks.find((t) => t.id === trackId)
  return {
    id,
    number: nextCueNumber(session.cues),
    name: track ? stripExtension(track.originalName) : 'New cue',
    trackId,
    anchor,
    startSeconds: 0,
    volume: 1,
    fadeOutSeconds: 0,
    loop: null,
    note: '',
    locked: false
  }
}

/** Track to suggest for a new cue: the first one no cue uses yet, else the first track. */
export function suggestTrack(session: Session): string | null {
  const used = new Set(session.cues.map((c) => c.trackId))
  return (session.tracks.find((t) => !used.has(t.id)) ?? session.tracks[0])?.id ?? null
}

export function addCue(session: Session, cue: Cue): Session {
  const index = cue.anchor ? insertionIndex(session.cues, cue.anchor) : session.cues.length
  const cues = [...session.cues]
  cues.splice(index, 0, cue)
  return { ...session, cues }
}

export function updateCue(session: Session, id: string, change: Partial<Cue>): Session {
  return { ...session, cues: session.cues.map((c) => (c.id === id ? { ...c, ...change, id } : c)) }
}

export function removeCue(session: Session, id: string): Session {
  return { ...session, cues: session.cues.filter((c) => c.id !== id) }
}

/** How far below the original a pasted cue lands (fraction of the page height). */
export const PASTE_OFFSET = 0.03

/**
 * A copy of `cue` ready to paste into `session`: new id, next free number, placed slightly
 * below the original so both stay visible. Null when its track is not in this session.
 */
export function pastedCue(session: Session, cue: Cue, id: string): Cue | null {
  if (!session.tracks.some((t) => t.id === cue.trackId)) return null
  const anchor = cue.anchor && {
    ...cue.anchor,
    y: Math.min(1, cue.anchor.y + PASTE_OFFSET)
  }
  return {
    ...cue,
    id,
    number: nextCueNumber(session.cues),
    anchor,
    locked: false,
    review: undefined
  }
}

/** Places a cue at a new point of the script; it moves to the matching spot in the running order. */
export function moveCueTo(session: Session, id: string, anchor: Anchor): Session {
  const cue = session.cues.find((c) => c.id === id)
  // A locked cue stays where it is, whatever asks to move it.
  // Placing it by hand also settles any doubt about its position after a script change.
  return cue && !cue.locked
    ? addCue(removeCue(session, id), { ...cue, anchor, review: undefined })
    : session
}

/** Moves a cue one step earlier (-1) or later (+1) in the running order. */
export function moveCue(session: Session, id: string, direction: -1 | 1): Session {
  const from = session.cues.findIndex((c) => c.id === id)
  const to = from + direction
  if (from < 0 || to < 0 || to >= session.cues.length) return session
  const cues = [...session.cues]
  ;[cues[from], cues[to]] = [cues[to], cues[from]]
  return { ...session, cues }
}

/** Removes a track and every cue that uses it. */
export function removeTrack(session: Session, trackId: string): Session {
  return {
    ...session,
    tracks: session.tracks.filter((t) => t.id !== trackId),
    cues: session.cues.filter((c) => c.trackId !== trackId)
  }
}

function stripExtension(name: string): string {
  return name.replace(/\.[^.]+$/, '')
}
