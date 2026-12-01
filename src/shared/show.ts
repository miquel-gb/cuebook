import type { Cue } from './session'

/** A second GO within this window is ignored (double press, bouncy pedal). */
export const GO_LOCKOUT_MS = 600

/**
 * Accepts a GO only if enough time has passed since the last accepted one.
 * The clock is injected so the rule can be tested.
 */
export class GoGuard {
  private lastAccepted = -Infinity

  constructor(private readonly lockoutMs = GO_LOCKOUT_MS) {}

  tryGo(now: number): boolean {
    if (now - this.lastAccepted < this.lockoutMs) return false
    this.lastAccepted = now
    return true
  }
}

/**
 * GO only fires when nothing is sounding. While a cue plays (including a vamp or a fade-out),
 * the operator must let it end, or stop or fade it first. A paused cue does not block GO.
 */
export function canGo(status: 'stopped' | 'playing' | 'paused'): boolean {
  return status !== 'playing'
}

/** Cue that will stand by after `firedId` goes: simply the next one in the running order. */
export function standbyAfter(cues: Cue[], firedId: string): string | null {
  const index = cues.findIndex((c) => c.id === firedId)
  return index >= 0 ? (cues[index + 1]?.id ?? null) : null
}

/** Moves the standby one cue earlier or later without firing anything. */
export function stepStandby(
  cues: Cue[],
  standbyId: string | null,
  direction: -1 | 1
): string | null {
  if (cues.length === 0) return null
  const index = cues.findIndex((c) => c.id === standbyId)
  if (index < 0) return direction === 1 ? cues[0].id : cues[cues.length - 1].id
  const next = Math.min(cues.length - 1, Math.max(0, index + direction))
  return cues[next].id
}

export type PreflightLevel = 'error' | 'warning'

export interface PreflightItem {
  level: PreflightLevel
  message: string
}

/** Checks of the show data itself; file and device checks are added by the caller. */
export function checkCues(cues: Cue[], trackIds: Set<string>): PreflightItem[] {
  const items: PreflightItem[] = []
  if (cues.length === 0) items.push({ level: 'error', message: 'There are no cues.' })
  for (const cue of cues) {
    if (!trackIds.has(cue.trackId)) {
      items.push({ level: 'error', message: `Cue ${cue.number} has no audio track.` })
    }
  }
  const unplaced = cues.filter((c) => !c.anchor)
  if (unplaced.length) {
    items.push({
      level: 'warning',
      message: `${unplaced.length} cue(s) not placed on the script: ${unplaced.map((c) => c.number).join(', ')}`
    })
  }
  const toCheck = cues.filter((c) => c.review)
  if (toCheck.length) {
    items.push({
      level: 'warning',
      message: `${toCheck.length} cue(s) to check on the new script: ${toCheck.map((c) => c.number).join(', ')}`
    })
  }
  const numbers = new Map<string, number>()
  cues.forEach((c) => numbers.set(c.number, (numbers.get(c.number) ?? 0) + 1))
  const repeated = [...numbers].filter(([, n]) => n > 1).map(([number]) => number)
  if (repeated.length) {
    items.push({ level: 'warning', message: `Repeated cue numbers: ${repeated.join(', ')}` })
  }
  return items
}
