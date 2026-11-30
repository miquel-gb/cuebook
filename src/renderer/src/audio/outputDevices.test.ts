import { describe, expect, it } from 'vitest'
import { DEFAULT_OUTPUT, findSavedDevice } from './outputDevices'

const devices = [
  DEFAULT_OUTPUT,
  { id: 'abc', label: 'OUT 1-2 (BEHRINGER UMC 404HD 192k)' },
  { id: 'def', label: 'Speakers (Realtek(R) Audio)' }
]

describe('findSavedDevice', () => {
  it('finds the device by id', () => {
    expect(findSavedDevice(devices, { id: 'def', label: 'old name' })?.id).toBe('def')
  })

  it('falls back to the name when Windows gave the device a new id', () => {
    const saved = { id: 'stale', label: 'OUT 1-2 (BEHRINGER UMC 404HD 192k)' }
    expect(findSavedDevice(devices, saved)?.id).toBe('abc')
  })

  it('reports a missing device and never matches the default by name', () => {
    expect(findSavedDevice(devices, { id: 'gone', label: 'USB Interface' })).toBeNull()
    expect(findSavedDevice(devices, { id: 'gone', label: 'System default' })).toBeNull()
    expect(findSavedDevice(devices, null)).toBeNull()
  })
})
