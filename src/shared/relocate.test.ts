import { describe, expect, it } from 'vitest'
import { normalizeText, relocate, type TextLine } from './relocate'

/** A page of script lines, one every 0.05 of the page height starting at `top`. */
function page(n: number, texts: string[], top = 0.1, x = 0.2): TextLine[] {
  return texts.map((text, i) => ({ page: n, x, y: top + i * 0.05, width: 0.5, height: 0.02, text }))
}

const ACT_ONE = [
  'SCENE 1. A street in Seville',
  'MARIA enters with a basket',
  'MARIA: Good morning, everyone!',
  'CHORUS: Good morning, Maria!',
  'Music: Opening number',
  'JUAN: Where is the bread?'
]

describe('normalizeText', () => {
  it('ignores case, accents and punctuation', () => {
    expect(normalizeText('  ¡María: Buenos  días!  ')).toBe('maria buenos dias')
  })
})

describe('relocate', () => {
  it('follows a line that moved to another page, keeping the offset from it', () => {
    const before = page(1, ACT_ONE)
    // A new page was added at the start; the scene now starts lower on page 2.
    const after = [...page(1, ['Cast list', 'Prologue']), ...page(2, ACT_ONE, 0.3)]
    // A cue in the left margin, next to "Music: Opening number" (y = 0.3 + 0.01).
    const [result] = relocate([{ page: 1, x: 0.05, y: 0.31 }], before, after, { old: 1, new: 2 })
    expect(result.status).toBe('moved')
    expect(result.to.page).toBe(2)
    expect(result.to.x).toBeCloseTo(0.05)
    expect(result.to.y).toBeCloseTo(0.51)
  })

  it('still finds a line with a small edit', () => {
    const before = page(1, ACT_ONE)
    const edited = [...ACT_ONE]
    edited[4] = 'Music: Opening number (reprise)'
    const [result] = relocate([{ page: 1, x: 0.05, y: 0.31 }], before, page(1, edited, 0.2), {
      old: 1,
      new: 1
    })
    expect(result.to.y).toBeCloseTo(0.41)
    expect(['moved', 'review']).toContain(result.status)
  })

  it('tells repeated lines apart by the lines around them', () => {
    const scene = (who: string): string[] => [`${who} enters`, 'MARIA:', `Hello ${who}`]
    const before = [...page(1, scene('JUAN')), ...page(2, scene('PEDRO'))]
    // Same content, but PEDRO's scene now comes first.
    const after = [...page(1, scene('PEDRO')), ...page(2, scene('JUAN'))]
    // The cue sits on the second "MARIA:" (PEDRO's scene, page 2).
    const [result] = relocate([{ page: 2, x: 0.1, y: 0.16 }], before, after, { old: 2, new: 2 })
    expect(result.status).toBe('moved')
    expect(result.to.page).toBe(1)
  })

  it('leaves a point whose text was cut where it was, for review', () => {
    const before = page(3, ACT_ONE)
    const after = page(1, ['Something completely different', 'Nothing in common here'])
    const [result] = relocate([{ page: 3, x: 0.05, y: 0.31 }], before, after, { old: 3, new: 1 })
    expect(result.status).toBe('review')
    // Kept, but on a page that exists in the shorter script.
    expect(result.to).toEqual({ page: 1, x: 0.05, y: 0.31 })
  })

  it('marks everything for review when the PDF has no text (a scan)', () => {
    const results = relocate(
      [
        { page: 1, x: 0.1, y: 0.1 },
        { page: 2, x: 0.5, y: 0.5 }
      ],
      [],
      page(1, ACT_ONE),
      { old: 2, new: 2 }
    )
    expect(results.map((r) => r.status)).toEqual(['review', 'review'])
    expect(results[1].to).toEqual({ page: 2, x: 0.5, y: 0.5 })
  })

  it('places a point away from any text by the text of its page, for review', () => {
    const before = page(1, ['Only line at the top'])
    const after = page(2, ['Only line at the top'], 0.05)
    const [result] = relocate([{ page: 1, x: 0.5, y: 0.9 }], before, after, { old: 1, new: 2 })
    expect(result.status).toBe('review')
    expect(result.to.page).toBe(2)
    expect(result.to.y).toBeCloseTo(0.85)
  })

  it('places a point whose line was cut next to the lines around it, for review', () => {
    const before = page(1, ACT_ONE)
    const cut = ACT_ONE.filter((line) => !line.startsWith('Music'))
    const after = [...page(1, ['Cast list']), ...page(2, cut, 0.3)]
    // On "Music: Opening number"; the nearest remaining line is "CHORUS: ..." just above it.
    const [result] = relocate([{ page: 1, x: 0.05, y: 0.31 }], before, after, { old: 1, new: 2 })
    expect(result.status).toBe('review')
    expect(result.to.page).toBe(2)
    expect(result.to.y).toBeCloseTo(0.51)
  })
})
