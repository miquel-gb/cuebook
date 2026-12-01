import { useAudioEngine } from '../audio/useAudioEngine'
import { SpeakerIcon, StopIcon } from './icons'

/**
 * Output test: about 3 s of tone on the left, then the right, then both (about 9 s in all).
 * Clicking again while it runs stops it. Disabled while a cue is playing, so it can never
 * sound in the middle of a show.
 */
export function TestOutputButton({
  withLabel = false
}: {
  withLabel?: boolean
}): React.JSX.Element {
  const { engine, snapshot } = useAudioEngine()
  const testing = snapshot.testing
  const label = testing ? 'Stop the output test' : 'Test output: 3 s left, 3 s right, 3 s both'
  return (
    <button
      className={`test-output ${withLabel ? '' : 'icon-button'} ${testing ? 'is-testing' : ''}`}
      title={snapshot.status === 'playing' ? 'Not available while a cue is playing' : label}
      aria-label={label}
      disabled={snapshot.status === 'playing'}
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => (testing ? engine.stopTestTone() : void engine.playTestTone())}
    >
      {testing ? <StopIcon /> : <SpeakerIcon />}
      {withLabel && <span>{testing ? 'Stop test' : 'Test sound'}</span>}
    </button>
  )
}
