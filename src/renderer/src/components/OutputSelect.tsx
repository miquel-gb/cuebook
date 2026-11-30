import { useEffect, useState } from 'react'
import { listOutputDevices, watchOutputDevices, type OutputDevice } from '../audio/outputDevices'
import { useAudioEngine } from '../audio/useAudioEngine'

/** Audio output picker. Warns when the chosen device disappears. */
export function OutputSelect(): React.JSX.Element {
  const { engine, snapshot } = useAudioEngine()
  const [devices, setDevices] = useState<OutputDevice[]>([])

  useEffect(() => {
    listOutputDevices().then(setDevices, () => setDevices([]))
    return watchOutputDevices(setDevices)
  }, [])

  const known = devices.some((d) => d.id === snapshot.sinkId)
  return (
    <span className="output-select">
      {snapshot.outputLost && <span className="error-text">Output disconnected</span>}
      <select
        aria-label="Audio output"
        value={snapshot.sinkId}
        onChange={(e) => {
          void engine.setOutputDevice(e.target.value)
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
    </span>
  )
}
