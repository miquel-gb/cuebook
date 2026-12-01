import { describe, expect, it } from 'vitest'
import { formatClock, formatTime } from './useAudioEngine'

describe('time formats', () => {
  it('formatClock shows whole seconds, with hours only when needed', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(5.9)).toBe('0:05')
    expect(formatClock(12 * 60 + 34)).toBe('12:34')
    expect(formatClock(3600 + 2 * 60 + 3)).toBe('1:02:03')
    expect(formatClock(-4)).toBe('0:00')
  })

  it('formatTime keeps tenths for short countdowns', () => {
    expect(formatTime(3.25)).toBe('0:03.3')
    expect(formatTime(65)).toBe('1:05.0')
  })
})
