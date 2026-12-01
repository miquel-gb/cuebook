/**
 * Undo/redo history of immutable values (the session). Pure, so it can be tested.
 *
 * Changes that arrive in quick succession (typing a name, dragging a marker, nudging a field)
 * are merged into one step, so Ctrl+Z undoes the whole burst instead of one keystroke.
 */

export const MERGE_WINDOW_MS = 1000
export const HISTORY_LIMIT = 100

export interface History<T> {
  /** Earlier values, oldest first. */
  past: T[]
  /** Values undone, most recent last. */
  future: T[]
  /** When the latest change was recorded (ms), for merging bursts. */
  lastChangeAt: number
}

export function emptyHistory<T>(): History<T> {
  return { past: [], future: [], lastChangeAt: -Infinity }
}

/** Records that `previous` is about to be replaced by a new value at time `now`. */
export function recordChange<T>(h: History<T>, previous: T, now: number): History<T> {
  const merge = now - h.lastChangeAt < MERGE_WINDOW_MS && h.past.length > 0
  const past = merge ? h.past : [...h.past, previous].slice(-HISTORY_LIMIT)
  return { past, future: [], lastChangeAt: now }
}

/** Steps back: returns the value to show and the new history, or null if nothing to undo. */
export function undo<T>(h: History<T>, current: T): { value: T; history: History<T> } | null {
  if (h.past.length === 0) return null
  return {
    value: h.past[h.past.length - 1],
    history: { past: h.past.slice(0, -1), future: [...h.future, current], lastChangeAt: -Infinity }
  }
}

/** Steps forward again after an undo, or null if nothing to redo. */
export function redo<T>(h: History<T>, current: T): { value: T; history: History<T> } | null {
  if (h.future.length === 0) return null
  return {
    value: h.future[h.future.length - 1],
    history: { past: [...h.past, current], future: h.future.slice(0, -1), lastChangeAt: -Infinity }
  }
}
