/**
 * Level meter maths, independent of Web Audio and drawing so it can be unit tested.
 * Levels are in dBFS: 0 is full scale, the meter floor is METER_FLOOR_DB.
 */

export const METER_FLOOR_DB = -60
/** Colour zones of the meter scale. */
export const METER_WARN_DB = -12
export const METER_HOT_DB = -3
/** A sample at or above this is treated as clipping. */
export const CLIP_DB = -0.1

/** How fast the bar falls after a peak (rises are instant). */
const FALL_DB_PER_SECOND = 24
/** Peak-hold line: stays this long, then falls. */
const PEAK_HOLD_SECONDS = 1.5
const PEAK_FALL_DB_PER_SECOND = 20
/** The clip light stays on this long after the last clipped sample. */
const CLIP_HOLD_SECONDS = 2

export function dbFromLinear(amplitude: number): number {
  if (!(amplitude > 0)) return METER_FLOOR_DB
  return Math.max(METER_FLOOR_DB, 20 * Math.log10(amplitude))
}

/** Largest absolute sample in a block (the block's peak level, linear). */
export function peakOf(samples: ArrayLike<number>): number {
  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i])
    if (v > peak) peak = v
  }
  return peak
}

/** 0–1 position of a level on the meter scale. */
export function meterPosition(db: number): number {
  return Math.min(1, Math.max(0, (db - METER_FLOOR_DB) / -METER_FLOOR_DB))
}

export interface ChannelMeter {
  /** Displayed level (dBFS): jumps up, falls smoothly. */
  level: number
  /** Peak-hold line (dBFS). */
  peak: number
  /** Time (s) the current peak was set. */
  peakAt: number
  /** Time (s) of the last clipped sample, or -Infinity. */
  clipAt: number
}

export function silentChannel(): ChannelMeter {
  return { level: METER_FLOOR_DB, peak: METER_FLOOR_DB, peakAt: -Infinity, clipAt: -Infinity }
}

/**
 * Advances one channel by one display frame.
 * @param inputDb peak level of the latest audio block
 * @param dt seconds since the previous frame
 * @param now current time in seconds
 */
export function stepChannel(
  m: ChannelMeter,
  inputDb: number,
  dt: number,
  now: number
): ChannelMeter {
  const fallen = Math.max(METER_FLOOR_DB, m.level - FALL_DB_PER_SECOND * dt)
  const level = Math.max(inputDb, fallen)

  let { peak, peakAt } = m
  if (inputDb >= peak) {
    peak = inputDb
    peakAt = now
  } else if (now - peakAt > PEAK_HOLD_SECONDS) {
    peak = Math.max(level, peak - PEAK_FALL_DB_PER_SECOND * dt)
  }

  const clipAt = inputDb >= CLIP_DB ? now : m.clipAt
  return { level, peak, peakAt, clipAt }
}

/** Numeric readout: one decimal with a real minus sign, "−∞" at the meter floor (silence). */
export function formatDb(db: number): string {
  if (db <= METER_FLOOR_DB + 0.05) return '−∞'
  const rounded = Math.round(db * 10) / 10
  if (rounded >= 0) return '0.0'
  return `−${Math.abs(rounded).toFixed(1)}`
}

/** Zone of a level on the meter scale, for colouring the readout. */
export function meterZone(db: number): 'normal' | 'warn' | 'hot' {
  return db >= METER_HOT_DB ? 'hot' : db >= METER_WARN_DB ? 'warn' : 'normal'
}

export function isClipping(m: ChannelMeter, now: number): boolean {
  return now - m.clipAt <= CLIP_HOLD_SECONDS
}
