import { useEffect } from 'react'
import type { ScriptChange } from '../../../shared/script'

export type ScriptChangeSummary = Omit<ScriptChange, 'session'>

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

/** What happened to the cues, notes and highlights after the script PDF was replaced. */
export function ScriptChangeDialog(props: {
  summary: ScriptChangeSummary
  onUndo(): void
  onClose(): void
}): React.JSX.Element {
  const { summary, onClose } = props
  const { review } = summary
  const toCheck = review.cues.length + review.notes + review.highlights
  const total = summary.moved + toCheck

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.code !== 'Escape' && event.code !== 'Enter') return
      event.preventDefault()
      event.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [onClose])

  return (
    <div className="dialog-backdrop">
      <div
        className="dialog script-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label="New script loaded"
      >
        <h2>New script loaded</h2>
        {!summary.hadText ? (
          <p className="muted">
            This script has no readable text (it may be a scan), so nothing could follow its text.
            Every item stayed at the same page and position and is marked for checking.
          </p>
        ) : toCheck === 0 ? (
          <p className="muted">
            All {plural(total, 'item')} on the script found their text in the new version and moved
            with it.
          </p>
        ) : (
          <>
            <p className="muted">
              {summary.moved} of {plural(total, 'item')} found their text in the new version and
              moved with it. Check these, marked with a dashed outline:
            </p>
            <ul>
              {review.cues.length > 0 && (
                <li>
                  {review.cues.length === 1 ? 'Cue' : 'Cues'} {review.cues.join(', ')}
                </li>
              )}
              {review.notes > 0 && <li>{plural(review.notes, 'note')}</li>}
              {review.highlights > 0 && <li>{plural(review.highlights, 'highlight')}</li>}
            </ul>
            <p className="muted small">
              Move each one to the right place, or confirm it with Position is OK.
            </p>
          </>
        )}
        <div className="bench-row dialog-actions">
          <button onClick={props.onUndo}>Undo the change</button>
          <button className="primary" onClick={onClose} autoFocus>
            OK
          </button>
        </div>
      </div>
    </div>
  )
}
