import { useEffect } from 'react'
import { useAudioEngine } from '../audio/useAudioEngine'

/**
 * Asks before leaving Show mode. While open it swallows every key, so a stray Space or pedal
 * press cannot fire a cue and nothing on the keyboard can confirm by accident: Esc means stay,
 * and leaving takes a mouse click.
 */
export function LeaveShowDialog(props: { onLeave(): void; onStay(): void }): React.JSX.Element {
  const { onStay } = props
  const { snapshot } = useAudioEngine()

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.code === 'Escape' && !event.repeat) onStay()
    }
    // Capture phase: runs before Show's own shortcuts (GO, stop, fade…).
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [onStay])

  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="alertdialog" aria-modal="true" aria-label="Leave Show mode">
        <h2>Leave Show mode?</h2>
        <p className="muted">
          Show will start again from the first cue next time.
          {snapshot.status !== 'stopped' && ' The cue that is playing will fade out.'}
        </p>
        <div className="bench-row dialog-actions">
          <button className="primary" onClick={onStay} onMouseDown={(e) => e.preventDefault()}>
            Stay in Show
          </button>
          <button onClick={props.onLeave} onMouseDown={(e) => e.preventDefault()}>
            Leave to Edit
          </button>
        </div>
      </div>
    </div>
  )
}
