import { useSyncExternalStore } from 'react'
import type { SavedOutput } from '../../../shared/api'
import { getAudioEngine } from './AudioEngine'
import {
  findSavedDevice,
  listOutputDevices,
  watchOutputDevices,
  type OutputDevice
} from './outputDevices'

/**
 * The audio output chosen on this computer is remembered across restarts. It is applied on
 * start-up and again whenever it is plugged back in (e.g. the USB interface reconnects).
 */
interface PreferenceState {
  saved: SavedOutput | null
  /** The saved device is not connected right now. */
  missing: boolean
}

let state: PreferenceState = { saved: null, missing: false }
const listeners = new Set<() => void>()

function setState(next: PreferenceState): void {
  if (next.saved === state.saved && next.missing === state.missing) return
  state = next
  listeners.forEach((l) => l())
}

/** Loads the saved output and keeps following device changes. Returns a stop function. */
export async function startOutputPreference(): Promise<() => void> {
  setState({ saved: await window.api.getAudioOutput(), missing: false })
  await apply(await listOutputDevices().catch(() => []))
  return watchOutputDevices((devices) => void apply(devices))
}

async function apply(devices: OutputDevice[]): Promise<void> {
  const { saved } = state
  if (!saved) return setState({ saved, missing: false })
  const match = findSavedDevice(devices, saved)
  setState({ saved, missing: !match })
  if (!match) return
  const engine = getAudioEngine()
  if (engine.getSnapshot().sinkId !== match.id) await engine.setOutputDevice(match.id)
  if (match.id !== saved.id) await remember({ id: match.id, label: match.label })
}

/** The user picked an output: use it now and remember it. */
export async function chooseOutput(device: OutputDevice): Promise<void> {
  await getAudioEngine().setOutputDevice(device.id)
  await remember(device.id === '' ? null : { id: device.id, label: device.label })
}

async function remember(saved: SavedOutput | null): Promise<void> {
  setState({ saved, missing: false })
  await window.api.setAudioOutput(saved)
}

export function getOutputPreference(): PreferenceState {
  return state
}

export function useOutputPreference(): PreferenceState {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
    () => state
  )
}
