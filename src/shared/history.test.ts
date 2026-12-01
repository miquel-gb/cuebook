import { describe, expect, it } from 'vitest'
import { HISTORY_LIMIT, emptyHistory, recordChange, redo, undo } from './history'

describe('history', () => {
  it('undoes and redoes separate changes one by one', () => {
    let h = emptyHistory<string>()
    h = recordChange(h, 'a', 0) // a -> b
    h = recordChange(h, 'b', 5000) // b -> c
    const u1 = undo(h, 'c')!
    expect(u1.value).toBe('b')
    const u2 = undo(u1.history, 'b')!
    expect(u2.value).toBe('a')
    expect(undo(u2.history, 'a')).toBeNull()
    const r1 = redo(u2.history, 'a')!
    expect(r1.value).toBe('b')
    expect(redo(r1.history, 'b')!.value).toBe('c')
  })

  it('merges a quick burst of changes into one step', () => {
    let h = emptyHistory<string>()
    h = recordChange(h, 'N', 0) // typing "Name"
    h = recordChange(h, 'Na', 200)
    h = recordChange(h, 'Nam', 400)
    h = recordChange(h, 'Name', 900) // Still within a second of the previous key.
    expect(undo(h, 'Name!')!.value).toBe('N')
  })

  it('a new change after an undo drops the redo branch', () => {
    let h = emptyHistory<string>()
    h = recordChange(h, 'a', 0)
    const u = undo(h, 'b')!
    h = recordChange(u.history, 'a', 10_000)
    expect(h.future).toEqual([])
    expect(redo(h, 'x')).toBeNull()
  })

  it('does not merge the first change after an undo', () => {
    let h = recordChange(emptyHistory<string>(), 'a', 0)
    const u = undo(h, 'b')!
    h = recordChange(u.history, 'a', 100)
    expect(h.past).toEqual(['a'])
  })

  it('keeps a bounded number of steps', () => {
    let h = emptyHistory<number>()
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) h = recordChange(h, i, i * 5000)
    expect(h.past.length).toBe(HISTORY_LIMIT)
    expect(h.past[0]).toBe(20)
  })
})
