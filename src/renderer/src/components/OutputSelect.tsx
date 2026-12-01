import { useEffect, useState } from 'react'
import { listOutputDevices, watchOutputDevices, type OutputDevice } from '../audio/outputDevices'
import { chooseOutput, useOutputPreference } from '../audio/outputPreference'
import { useAudioEngine } from '../audio/useAudioEngine'
import { TestOutputButton } from './TestOutputButton'

/** Audio output picker. The choice is remembered on this computer. */
export function OutputSelect(): React.JSX.Element {
  const { snapshot } = useAudioEngine()
  const preference = useOutputPreference()
  const [devices, setDevices] = useState<OutputDevice[]>([])

  useEffect(() => {
    listOutputDevices().then(setDevices, () => setDevices([]))
    return watchOutputDevices(setDevices)
  }, [])

  const known = devices.some((d) => d.id === snapshot.sinkId)
  return (
    <span className="output-select">
      {snapshot.outputLost && <span className="error-text">Output disconnected</span>}
      {!snapshot.outputLost && preference.missing && preference.saved && (
        <span className="error-text" title="Plug it in and it will be used automatically">
          {preference.saved.label} not connected
        </span>
      )}
      <select
        aria-label="Audio output"
        value={snapshot.sinkId}
        onChange={(e) => {
          const device = devices.find((d) => d.id === e.target.value)
          if (device) void chooseOutput(device)
          e.target.blur() // Keep keyboard shortcuts (Space = GO) away from the list.
        }}
      >
        {!known && <option value={snapshot.sinkId}>Disconnected device</option>}
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label}
          </option>
        ))}
      </select>
      <TestOutputButton />
    </span>
  )
}
