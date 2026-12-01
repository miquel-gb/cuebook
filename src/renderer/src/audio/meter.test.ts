import { describe, expect, it } from 'vitest'
import {
  METER_FLOOR_DB,
  dbFromLinear,
  formatDb,
  isClipping,
  meterPosition,
  meterZone,
  peakOf,
  silentChannel,
  stepChannel
} from './meter'

describe('meter', () => {
  it('converts amplitude to dBFS with a floor', () => {
    expect(dbFromLinear(1)).toBeCloseTo(0)
    expect(dbFromLinear(0.5)).toBeCloseTo(-6.02, 1)
    expect(dbFromLinear(0.25)).toBeCloseTo(-12.04, 1)
    expect(dbFromLinear(0)).toBe(METER_FLOOR_DB)
    expect(dbFromLinear(1e-9)).toBe(METER_FLOOR_DB)
    expect(dbFromLinear(Number.NaN)).toBe(METER_FLOOR_DB)
  })

  it('finds the peak of a block and maps levels onto the scale', () => {
    expect(peakOf([0.1, -0.7, 0.3])).toBeCloseTo(0.7)
    expect(meterPosition(0)).toBe(1)
    expect(meterPosition(-30)).toBe(0.5)
    expect(meterPosition(-90)).toBe(0)
  })

  it('rises instantly and falls smoothly', () => {
    let m = stepChannel(silentChannel(), -6, 1 / 60, 0)
    expect(m.level).toBe(-6)
    m = stepChannel(m, METER_FLOOR_DB, 0.5, 0.5) // Silence for half a second.
    expect(m.level).toBeCloseTo(-18) // Fell 24 dB/s.
  })

  it('holds the peak, then lets it fall', () => {
    let m = stepChannel(silentChannel(), -3, 0.1, 0)
    m = stepChannel(m, -40, 1, 1)
    expect(m.peak).toBe(-3) // Still held after 1 s.
    m = stepChannel(m, -40, 1, 2)
    expect(m.peak).toBeLessThan(-3)
  })

  it('formats the numeric readout and its colour zone', () => {
    expect(formatDb(-12.04)).toBe('−12.0')
    expect(formatDb(-0.04)).toBe('0.0')
    expect(formatDb(0)).toBe('0.0')
    expect(formatDb(-6.26)).toBe('−6.3')
    expect(formatDb(METER_FLOOR_DB)).toBe('−∞')
    expect(meterZone(-20)).toBe('normal')
    expect(meterZone(-12)).toBe('warn')
    expect(meterZone(-1)).toBe('hot')
  })

  it('lights the clip indicator for a while after full scale', () => {
    let m = stepChannel(silentChannel(), 0, 0.1, 10)
    expect(isClipping(m, 11)).toBe(true)
    m = stepChannel(m, -20, 0.1, 13)
    expect(isClipping(m, 13)).toBe(false)
    expect(isClipping(stepChannel(silentChannel(), -1, 0.1, 0), 0)).toBe(false)
  })
})
