import { useAudioEngine } from '../audio/useAudioEngine'
import { SpeakerIcon } from './icons'

/**
 * Plays the output test (beep left, right, both) through the selected output.
 * Disabled while a cue is playing, so it can never sound in the middle of a show.
 */
export function TestOutputButton({
  withLabel = false
}: {
  withLabel?: boolean
}): React.JSX.Element {
  const { engine, snapshot } = useAudioEngine()
  const busy = snapshot.status === 'playing' || snapshot.testing
  const label = snapshot.testing
    ? 'Testing: left, right, both…'
    : 'Test output: beep left, right, both'
  return (
    <button
      className={`test-output ${withLabel ? '' : 'icon-button'} ${snapshot.testing ? 'is-testing' : ''}`}
      title={snapshot.status === 'playing' ? 'Not available while a cue is playing' : label}
      aria-label={label}
      disabled={busy}
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => void engine.playTestTone()}
    >
      <SpeakerIcon />
      {withLabel && <span>{snapshot.testing ? 'Testing…' : 'Test sound'}</span>}
    </button>
  )
}
