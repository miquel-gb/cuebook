import { useEffect, useState } from 'react'
import type { Cue } from '../../../shared/session'
import { listOutputDevices, watchOutputDevices, type OutputDevice } from '../audio/outputDevices'
import { formatTime, useAudioEngine, usePlaybackPosition } from '../audio/useAudioEngine'

/** Edit-mode transport: preview the selected cue and seek freely. */
export function PreviewBar({
  cue,
  playingName,
  onPreview
}: {
  cue: Cue | null
  playingName: string | null
  onPreview(cue: Cue): void
}): React.JSX.Element {
  const { engine, snapshot } = useAudioEngine()
  const position = usePlaybackPosition(engine)
  const [scrub, setScrub] = useState<number | null>(null)
  const [devices, setDevices] = useState<OutputDevice[]>([])
  const { status, duration } = snapshot

  useEffect(() => {
    listOutputDevices().then(setDevices, () => setDevices([]))
    return watchOutputDevices(setDevices)
  }, [])

  const shown = scrub ?? position
  const commitScrub = (): void => {
    if (scrub !== null) engine.seek(scrub)
    setScrub(null)
  }

  return (
    <footer className="preview-bar">
      {snapshot.error && <span className="error-text">{snapshot.error}</span>}
      {snapshot.outputLost && <span className="error-text">Audio output disconnected</span>}
      <button className="primary" disabled={!cue} onClick={() => cue && onPreview(cue)}>
        ▶ Preview {cue ? cue.number : ''}
      </button>
      <button
        disabled={status === 'stopped'}
        onClick={() => (status === 'playing' ? engine.pause() : void engine.resume())}
      >
        {status === 'paused' ? 'Resume' : 'Pause'}
      </button>
      <button disabled={status === 'stopped'} onClick={() => engine.stop()}>
        Stop
      </button>
      <button
        disabled={status !== 'playing' || !cue}
        onClick={() => cue && engine.fadeOut(cue.fadeOutSeconds)}
        title="Fade out using the selected cue's fade time"
      >
        Fade
      </button>
      <span className="preview-name muted">{status === 'stopped' ? '' : playingName}</span>
      <span className="preview-time">{formatTime(shown)}</span>
      <input
        className="timeline"
        type="range"
        aria-label="Timeline"
        min={0}
        max={duration || 1}
        step={0.01}
        value={shown}
        disabled={status === 'stopped'}
        onChange={(e) => setScrub(Number(e.target.value))}
        onPointerUp={commitScrub}
        onKeyUp={commitScrub}
      />
      <span className="preview-time">-{formatTime(duration - shown)}</span>
      <select
        aria-label="Audio output"
        value={snapshot.sinkId}
        onChange={(e) => void engine.setOutputDevice(e.target.value)}
      >
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.label}
          </option>
        ))}
      </select>
    </footer>
  )
}
