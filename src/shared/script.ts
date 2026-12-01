import { relocate, type PagePoint, type TextLine } from './relocate'
import type { Annotation, Cue, PdfRef, Session } from './session'

/** What happened to the items on the script when it was replaced. */
export interface ScriptChange {
  session: Session
  /** Items found at their text in the new script. */
  moved: number
  /** Items placed at a guess or left where they were: cue numbers and annotation counts. */
  review: { cues: string[]; notes: number; highlights: number }
  /** False when the old or the new PDF has no text to match (a scanned script). */
  hadText: boolean
}

export interface ScriptText {
  lines: TextLine[]
  pageCount: number
}

/**
 * Swaps the script PDF and moves every placed cue, note and highlight to the same text in the
 * new version. Locked items move too: the padlock guards against accidental drags, and here the
 * text itself moved. The running order of the cues is kept as it was.
 */
export function replaceScript(
  session: Session,
  pdf: PdfRef,
  before: ScriptText,
  after: ScriptText
): ScriptChange {
  const placed = session.cues.filter((c) => c.anchor !== null)
  const points: PagePoint[] = [
    ...placed.map((c) => c.anchor!),
    ...session.annotations.map((a) =>
      // A highlight is tied to the text in its middle, a note to where it is pinned.
      a.type === 'highlight' ? { page: a.page, x: a.x, y: a.y + a.height / 2 } : a
    )
  ]
  const results = relocate(points, before.lines, after.lines, {
    old: before.pageCount,
    new: after.pageCount
  })

  const review = { cues: [] as string[], notes: 0, highlights: 0 }
  let moved = 0
  const cueResults = new Map(placed.map((c, i) => [c.id, results[i]]))
  const cues = session.cues.map((cue): Cue => {
    const result = cueResults.get(cue.id)
    if (!result) return cue
    if (result.status === 'review') review.cues.push(cue.number)
    else moved++
    return {
      ...cue,
      anchor: result.to,
      review: result.status === 'review' ? true : undefined
    }
  })
  const annotations = session.annotations.map((annotation, i): Annotation => {
    const result = results[placed.length + i]
    const flag = result.status === 'review' ? true : undefined
    if (result.status === 'review') review[annotation.type === 'note' ? 'notes' : 'highlights']++
    else moved++
    if (annotation.type === 'note') {
      return { ...annotation, page: result.to.page, x: result.to.x, y: result.to.y, review: flag }
    }
    const x = Math.min(result.to.x, 1 - annotation.width)
    const y = Math.min(Math.max(0, result.to.y - annotation.height / 2), 1 - annotation.height)
    return { ...annotation, page: result.to.page, x: Math.max(0, x), y, review: flag }
  })

  return {
    session: { ...session, pdf, cues, annotations },
    moved,
    review,
    hadText: before.lines.length > 0 && after.lines.length > 0
  }
}
