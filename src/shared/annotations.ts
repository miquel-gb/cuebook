import type {
  Anchor,
  Annotation,
  HighlightAnnotation,
  HighlightColor,
  NoteAnnotation,
  Session
} from './session'

/** Highlights smaller than this (normalized) are treated as accidental clicks. */
export const MIN_HIGHLIGHT_SIZE = 0.005

export function newNote(id: string, at: Anchor, text = ''): NoteAnnotation {
  return { id, type: 'note', page: at.page, x: at.x, y: at.y, text, locked: false }
}

/** Highlight spanning two corners dragged in any direction, or null if it is too small. */
export function newHighlight(
  id: string,
  page: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
  color: HighlightColor = 'yellow'
): HighlightAnnotation | null {
  const x = clamp01(Math.min(a.x, b.x))
  const y = clamp01(Math.min(a.y, b.y))
  const width = clamp01(Math.max(a.x, b.x)) - x
  const height = clamp01(Math.max(a.y, b.y)) - y
  if (width < MIN_HIGHLIGHT_SIZE || height < MIN_HIGHLIGHT_SIZE) return null
  return { id, type: 'highlight', page, x, y, width, height, color, locked: false }
}

export function addAnnotation(session: Session, annotation: Annotation): Session {
  return { ...session, annotations: [...session.annotations, annotation] }
}

export function removeAnnotation(session: Session, id: string): Session {
  return { ...session, annotations: session.annotations.filter((a) => a.id !== id) }
}

export function updateAnnotation(
  session: Session,
  id: string,
  change: Partial<Omit<NoteAnnotation, 'type'>> | Partial<Omit<HighlightAnnotation, 'type'>>
): Session {
  return {
    ...session,
    annotations: session.annotations.map((a) =>
      a.id === id ? ({ ...a, ...change, id, type: a.type } as Annotation) : a
    )
  }
}

/** A copy of an annotation to paste: new id, nudged down and right so both stay visible. */
export function pastedAnnotation(annotation: Annotation, id: string): Annotation {
  return moveAnnotation({ ...annotation, id, locked: false }, 0.02, 0.02)
}

/**
 * Moves an annotation by a normalized offset, keeping it on the page. Moving it by hand also
 * settles any doubt about its position after a script change.
 */
export function moveAnnotation(annotation: Annotation, dx: number, dy: number): Annotation {
  if (annotation.type === 'highlight') {
    return {
      ...annotation,
      review: undefined,
      x: clamp(annotation.x + dx, 0, 1 - annotation.width),
      y: clamp(annotation.y + dy, 0, 1 - annotation.height)
    }
  }
  return {
    ...annotation,
    review: undefined,
    x: clamp01(annotation.x + dx),
    y: clamp01(annotation.y + dy)
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function clamp01(value: number): number {
  return clamp(value, 0, 1)
}
