import { describe, expect, it } from 'vitest'
import {
  addAnnotation,
  moveAnnotation,
  newHighlight,
  newNote,
  pastedAnnotation,
  removeAnnotation,
  updateAnnotation
} from './annotations'
import { SessionSchema, emptySession } from './session'

describe('annotations', () => {
  it('builds a highlight from corners dragged in any direction', () => {
    const h = newHighlight('h1', 2, { x: 0.6, y: 0.5 }, { x: 0.2, y: 0.4 })!
    expect(h).toMatchObject({ page: 2, color: 'yellow' })
    expect(h.x).toBeCloseTo(0.2)
    expect(h.y).toBeCloseTo(0.4)
    expect(h.width).toBeCloseTo(0.4)
    expect(h.height).toBeCloseTo(0.1)
  })

  it('ignores tiny highlights and clamps to the page', () => {
    expect(newHighlight('h', 1, { x: 0.5, y: 0.5 }, { x: 0.501, y: 0.6 })).toBeNull()
    const h = newHighlight('h', 1, { x: 0.9, y: 0.9 }, { x: 1.3, y: 1.2 })!
    expect(h.x + h.width).toBeCloseTo(1)
    expect(h.y + h.height).toBeCloseTo(1)
  })

  it('keeps annotations on the page when moved', () => {
    const h = newHighlight('h', 1, { x: 0.7, y: 0.1 }, { x: 0.9, y: 0.2 })!
    const moved = moveAnnotation(h, 0.5, -0.5)
    expect(moved.x).toBeCloseTo(0.8)
    expect(moved.y).toBe(0)
    expect(moveAnnotation(newNote('n', { page: 1, x: 0.9, y: 0.1 }), 0.3, 0)).toMatchObject({
      x: 1
    })
  })

  it('adds, edits and removes annotations in a valid session', () => {
    let s = emptySession('s', 'Show')
    s = addAnnotation(s, newNote('n1', { page: 3, x: 0.1, y: 0.5 }))
    s = addAnnotation(s, newHighlight('h1', 3, { x: 0.1, y: 0.1 }, { x: 0.5, y: 0.2 }, 'pink')!)
    s = updateAnnotation(s, 'n1', { text: 'Wait for the curtain' })
    s = updateAnnotation(s, 'h1', { color: 'green' })
    expect(SessionSchema.safeParse(s).success).toBe(true)
    expect(s.annotations).toMatchObject([
      { type: 'note', text: 'Wait for the curtain' },
      { type: 'highlight', color: 'green' }
    ])
    s = removeAnnotation(s, 'n1')
    expect(s.annotations.map((a) => a.id)).toEqual(['h1'])
  })

  it('pastes annotations nudged and still on the page', () => {
    const note = pastedAnnotation(newNote('n', { page: 1, x: 0.2, y: 0.3 }, 'Hi'), 'n2')
    expect(note).toMatchObject({ id: 'n2', text: 'Hi' })
    expect(note.x).toBeCloseTo(0.22)
    const h = newHighlight('h', 1, { x: 0.5, y: 0.97 }, { x: 0.9, y: 1 })!
    const copy = pastedAnnotation(h, 'h2')
    expect(copy.type === 'highlight' && copy.y + copy.height).toBeLessThanOrEqual(1)
  })

  it('rejects highlights that overflow the page', () => {
    const s = {
      ...emptySession('s', 'Show'),
      annotations: [
        {
          id: 'h',
          type: 'highlight',
          page: 1,
          x: 0.8,
          y: 0,
          width: 0.5,
          height: 0.1,
          color: 'blue'
        }
      ]
    }
    expect(SessionSchema.safeParse(s).success).toBe(false)
  })
})
