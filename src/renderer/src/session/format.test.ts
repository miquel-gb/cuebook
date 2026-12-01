import { describe, expect, it } from 'vitest'
import { formatRelative, shortenPath } from './format'

describe('formatRelative', () => {
  const now = new Date(2026, 11, 1, 18, 0) // 1 Dec 2026, 18:00 local time.
  const ago = (ms: number): string => new Date(now.getTime() - ms).toISOString()

  it('describes recent times in words', () => {
    expect(formatRelative(ago(20_000), now)).toBe('just now')
    expect(formatRelative(ago(5 * 60_000), now)).toBe('5 min ago')
    expect(formatRelative(ago(2 * 3_600_000), now)).toBe('2 h ago')
    expect(formatRelative(new Date(2026, 10, 30, 22, 0).toISOString(), now)).toBe('yesterday')
    expect(formatRelative(new Date(2026, 10, 27, 12, 0).toISOString(), now)).toBe('4 days ago')
    expect(formatRelative(new Date(2026, 9, 3, 12, 0).toISOString(), now)).toBe('3 Oct 2026')
    expect(formatRelative('not a date', now)).toBe('')
  })
})

describe('shortenPath', () => {
  it('keeps the last two folders', () => {
    expect(shortenPath('C:\\Users\\me\\Documents\\MyShows\\My Musical')).toBe(
      '…\\MyShows\\My Musical'
    )
    expect(shortenPath('D:\\Shows')).toBe('D:\\Shows')
  })
})
