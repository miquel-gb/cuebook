export interface OutputDevice {
  /** '' means the system default output. */
  id: string
  label: string
}

export const DEFAULT_OUTPUT: OutputDevice = { id: '', label: 'System default' }

/** Finds a remembered device among the connected ones: by id first, then by its name. */
export function findSavedDevice(
  devices: OutputDevice[],
  saved: { id: string; label: string } | null
): OutputDevice | null {
  if (!saved) return null
  return (
    devices.find((d) => d.id === saved.id) ??
    devices.find((d) => d.id !== '' && d.label === saved.label) ??
    null
  )
}

export async function listOutputDevices(): Promise<OutputDevice[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  const outputs = devices
    .filter((d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== '')
    .map((d, i) => ({ id: d.deviceId, label: d.label || `Output ${i + 1}` }))
  return [DEFAULT_OUTPUT, ...outputs]
}

/** Calls `onChange` with the fresh list whenever a device is plugged in or removed. */
export function watchOutputDevices(onChange: (devices: OutputDevice[]) => void): () => void {
  const handler = (): void => {
    listOutputDevices().then(onChange, () => onChange([DEFAULT_OUTPUT]))
  }
  navigator.mediaDevices.addEventListener('devicechange', handler)
  return () => navigator.mediaDevices.removeEventListener('devicechange', handler)
}
