/**
 * Moves things placed on a script (cues, notes, highlights) to the same text in a new version
 * of the script.
 *
 * Positions are stored as page + x/y. When the PDF is replaced, each position is tied to the
 * line of text it sits next to in the old PDF; that line (with the lines just before and after
 * it, to tell apart repeated lines such as a character name) is then looked for in the new PDF.
 * The position keeps its offset from the line, so a cue in the margin stays in the margin.
 *
 * Pure functions: the PDF text is extracted elsewhere (pdf.js in the renderer).
 */

/** One line of text on a page. Coordinates are normalized 0–1 from the top-left corner. */
export interface TextLine {
  page: number
  x: number
  y: number
  width: number
  height: number
  text: string
}

export interface PagePoint {
  page: number
  x: number
  y: number
}

/**
 * - `moved`: found its text in the new script with confidence.
 * - `review`: placed at the best guess (or left where it was); someone should check it.
 */
export interface Relocation {
  status: 'moved' | 'review'
  to: PagePoint
}

/** How far (in page heights) a point may be from a line and still belong to it. */
const MAX_LINE_DISTANCE = 0.12
/** Below this similarity the line is not considered the same text. */
const MIN_GUESS_SIMILARITY = 0.6
const CONFIDENT_SIMILARITY = 0.85
/** A sure match also needs its neighbours to agree, or to be clearly better than the rest. */
const CONFIDENT_CONTEXT = 0.9
const CLEAR_MARGIN = 0.5

interface IndexedLine extends TextLine {
  /** Position in reading order across the whole document. */
  index: number
  key: string
  grams: Map<string, number>
}

/** Lowercase, no accents or punctuation, single spaces: layout changes should not matter. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function bigrams(key: string): Map<string, number> {
  const grams = new Map<string, number>()
  const s = key.replace(/ /g, '')
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2)
    grams.set(g, (grams.get(g) ?? 0) + 1)
  }
  return grams
}

/** Dice coefficient on character pairs: 1 for the same text, near 0 for unrelated text. */
function similarity(a: IndexedLine | undefined, b: IndexedLine | undefined): number {
  if (!a || !b) return 0
  if (a.key === b.key) return 1
  if (a.grams.size === 0 || b.grams.size === 0) return 0
  let shared = 0
  let total = 0
  for (const [g, n] of a.grams) {
    shared += Math.min(n, b.grams.get(g) ?? 0)
    total += n
  }
  for (const n of b.grams.values()) total += n
  return (2 * shared) / total
}

function indexLines(lines: TextLine[]): IndexedLine[] {
  return [...lines]
    .map((line) => ({ ...line, key: normalizeText(line.text) }))
    .filter((line) => line.key.length > 0)
    .sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)
    .map((line, index) => ({ ...line, index, grams: bigrams(line.key) }))
}

/** The line a point belongs to: the nearest one vertically on its page, preferring longer text. */
function lineAt(lines: IndexedLine[], point: PagePoint): IndexedLine | undefined {
  let best: IndexedLine | undefined
  let bestScore = Infinity
  for (const line of lines) {
    if (line.page !== point.page) continue
    const centre = line.y + line.height / 2
    const distance = Math.abs(point.y - centre)
    if (distance > MAX_LINE_DISTANCE) continue
    // Very short lines ("1.", "A") are poor landmarks; prefer a real line nearby.
    const score = distance + (line.key.length < 4 ? 0.01 : 0)
    if (score < bestScore) {
      best = line
      bestScore = score
    }
  }
  return best
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n))

interface Match {
  line: IndexedLine
  sure: boolean
}

/** The best place for an old line in the new script, if any line there is similar enough. */
function findLine(
  line: IndexedLine,
  before: IndexedLine[],
  after: IndexedLine[],
  pageCounts: { old: number; new: number }
): Match | null {
  const prev = before[line.index - 1]
  const next = before[line.index + 1]
  // Where the line would be if nothing had changed but the length of the script.
  const expectedPage = (line.page / Math.max(1, pageCounts.old)) * pageCounts.new

  let best: { line: IndexedLine; own: number; context: number; score: number } | null = null
  let runnerUp = -Infinity
  for (const candidate of after) {
    const own = similarity(line, candidate)
    if (own < MIN_GUESS_SIMILARITY) continue
    const context =
      similarity(prev, after[candidate.index - 1]) + similarity(next, after[candidate.index + 1])
    // A gentle pull towards the expected page breaks ties between identical lines.
    const drift = Math.min(1, Math.abs(candidate.page - expectedPage) / 10)
    const score = 2 * own + context - 0.4 * drift
    if (!best || score > best.score) {
      if (best) runnerUp = Math.max(runnerUp, best.score)
      best = { line: candidate, own, context, score }
    } else {
      runnerUp = Math.max(runnerUp, score)
    }
  }
  if (!best) return null
  const sure =
    best.own >= CONFIDENT_SIMILARITY &&
    (best.context >= CONFIDENT_CONTEXT || best.score - runnerUp >= CLEAR_MARGIN)
  return { line: best.line, sure }
}

/** The same point relative to a line found in the new script. */
function offsetFrom(point: PagePoint, from: IndexedLine, to: IndexedLine): PagePoint {
  return {
    page: to.page,
    x: clamp01(to.x + (point.x - from.x)),
    y: clamp01(to.y + (point.y - from.y))
  }
}

/**
 * Finds where each point goes in the new script.
 *
 * A point follows the line it sits next to. If that line is gone (cut or rewritten), the point
 * follows the nearest line of the same page that was found, so it lands in the right part of
 * the script, and is marked for review. With no text to go by (a scanned PDF, an empty page),
 * it keeps its position (on the last page if the new script is shorter), also for review.
 */
export function relocate(
  points: PagePoint[],
  oldLines: TextLine[],
  newLines: TextLine[],
  pageCounts: { old: number; new: number }
): Relocation[] {
  const before = indexLines(oldLines)
  const after = indexLines(newLines)

  return points.map((point): Relocation => {
    const stay: Relocation = {
      status: 'review',
      to: { ...point, page: Math.min(point.page, Math.max(1, pageCounts.new)) }
    }
    if (after.length === 0) return stay

    const own = lineAt(before, point)
    const match = own && findLine(own, before, after, pageCounts)
    if (own && match) {
      return { status: match.sure ? 'moved' : 'review', to: offsetFrom(point, own, match.line) }
    }

    // Its own line is gone: go by the nearest line on the same page that can be found.
    const neighbours = before
      .filter((line) => line.page === point.page && line !== own)
      .sort(
        (a, b) => Math.abs(a.y + a.height / 2 - point.y) - Math.abs(b.y + b.height / 2 - point.y)
      )
    for (const neighbour of neighbours) {
      const found = findLine(neighbour, before, after, pageCounts)
      if (found?.sure) return { status: 'review', to: offsetFrom(point, neighbour, found.line) }
    }
    return stay
  })
}
