import { describe, expect, it } from 'vitest'
import { moveAnnotation, newHighlight, newNote } from './annotations'
import { moveCueTo, newCue } from './cues'
import type { TextLine } from './relocate'
import { replaceScript } from './script'
import { SessionSchema, emptySession, type Session } from './session'

const sha = 'b'.repeat(64)
const lines = (page: number, top: number, texts: string[]): TextLine[] =>
  texts.map((text, i) => ({ page, x: 0.2, y: top + i * 0.05, width: 0.5, height: 0.02, text }))

const SCENE = ['ANA: Is anyone there?', 'Music: The storm', 'PEPE: Close the windows!']
const newPdf = { file: 'media/script-2.pdf', originalName: 'Script v2.pdf', sha256: sha }

function show(): Session {
  let s: Session = {
    ...emptySession('s1', 'Show'),
    pdf: { file: 'media/script-1.pdf', originalName: 'Script v1.pdf', sha256: sha },
    tracks: [{ id: 't1', file: 'media/t1.mp3', originalName: 'Storm.mp3', sha256: sha }]
  }
  const storm = { ...newCue('c1', s, { page: 1, x: 0.05, y: 0.16 }, 't1'), locked: true }
  const cut = newCue('c2', s, { page: 1, x: 0.05, y: 0.52 }, 't1')
  const unplaced = newCue('c3', s, null, 't1')
  s = { ...s, cues: [storm, cut, unplaced] }
  const note = newNote('n1', { page: 1, x: 0.75, y: 0.21 }, 'Thunder')
  const highlight = newHighlight('h1', 1, { x: 0.2, y: 0.2 }, { x: 0.7, y: 0.22 })!
  return { ...s, annotations: [note, highlight] }
}

describe('replaceScript', () => {
  // Version 2: two pages were added before the scene, which now starts lower on page 3.
  const before = {
    lines: [...lines(1, 0.1, SCENE), ...lines(1, 0.5, ['A cut line'])],
    pageCount: 1
  }
  const after = {
    lines: [...lines(1, 0.1, ['Cast']), ...lines(2, 0.1, ['Notes']), ...lines(3, 0.4, SCENE)],
    pageCount: 3
  }

  it('moves cues, notes and highlights with their text and flags what it could not find', () => {
    const change = replaceScript(show(), newPdf, before, after)
    const [storm, cut, unplaced] = change.session.cues

    expect(change.session.pdf).toEqual(newPdf)
    // The locked cue followed its line ("Music: The storm"), keeping its margin offset.
    expect(storm.anchor).toEqual({ page: 3, x: expect.closeTo(0.05), y: expect.closeTo(0.46) })
    expect(storm.review).toBeUndefined()
    expect(storm.locked).toBe(true)
    // Its text was cut: it follows the nearest line that survived, and is marked for review.
    expect(cut.review).toBe(true)
    expect(cut.anchor).toEqual({ page: 3, x: expect.closeTo(0.05), y: expect.closeTo(0.82) })
    expect(unplaced.anchor).toBeNull()

    const [note, highlight] = change.session.annotations
    expect(note).toMatchObject({ page: 3, x: 0.75, y: expect.closeTo(0.51) })
    expect(highlight).toMatchObject({ page: 3, y: expect.closeTo(0.5) })

    expect(change.moved).toBe(3)
    expect(change.review).toEqual({ cues: [cut.number], notes: 0, highlights: 0 })
    expect(change.hadText).toBe(true)
    expect(SessionSchema.safeParse(change.session).success).toBe(true)
  })

  it('clears the review flag once an item is moved by hand', () => {
    const change = replaceScript(show(), newPdf, before, after)
    const cut = change.session.cues[1]
    const placed = moveCueTo(change.session, cut.id, { page: 3, x: 0.05, y: 0.9 })
    expect(placed.cues.find((c) => c.id === cut.id)?.review).toBeUndefined()

    const flagged = { ...change.session.annotations[0], review: true }
    expect(moveAnnotation(flagged, 0.01, 0).review).toBeUndefined()
  })

  it('keeps every position, for review, when the old script has no text', () => {
    const change = replaceScript(show(), newPdf, { lines: [], pageCount: 1 }, after)
    expect(change.hadText).toBe(false)
    expect(change.moved).toBe(0)
    expect(change.session.cues[0].anchor).toEqual(show().cues[0].anchor)
    expect(change.review.cues).toHaveLength(2)
  })
})
