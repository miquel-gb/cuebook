import { useEffect, useRef } from 'react'
import type { Cue, Session } from '../../../shared/session'
import { NumberField, TextField } from './fields'

interface CuePanelProps {
  session: Session
  selectedId: string | null
  playingCueId: string | null
  placingCueId: string | null
  hasScript: boolean
  onSelect(id: string): void
  onAddCue(): void
  onAddAudio(): void
  onChange(id: string, change: Partial<Cue>): void
  onMove(id: string, direction: -1 | 1): void
  onDelete(id: string): void
  onPlace(id: string): void
}

/** Running order of cues plus the properties of the selected one. */
export function CuePanel(props: CuePanelProps): React.JSX.Element {
  const { session, selectedId } = props
  const listRef = useRef<HTMLOListElement>(null)
  const selected = session.cues.find((c) => c.id === selectedId) ?? null
  const trackName = (id: string): string =>
    session.tracks.find((t) => t.id === id)?.originalName ?? 'Missing track'

  // Keep the selected cue visible when it is selected from the script.
  useEffect(() => {
    if (!selectedId) return
    listRef.current
      ?.querySelector(`[data-cue-id="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [selectedId])

  return (
    <aside className="cue-panel">
      <div className="panel-header">
        <h2>Cues</h2>
        <div className="bench-row">
          <button onClick={props.onAddAudio}>Add audio…</button>
          <button onClick={props.onAddCue} disabled={session.tracks.length === 0}>
            + Cue
          </button>
        </div>
      </div>

      {session.cues.length === 0 && (
        <p className="muted panel-hint">
          {session.tracks.length === 0
            ? 'Add audio first, then place cues on the script.'
            : 'Pick the + Cue tool and click on the script where each cue goes.'}
        </p>
      )}

      <ol className="cue-list" ref={listRef}>
        {session.cues.map((cue) => (
          <li key={cue.id} data-cue-id={cue.id}>
            <button
              className={[
                'cue-row',
                cue.id === selectedId ? 'is-selected' : '',
                cue.id === props.playingCueId ? 'is-playing' : ''
              ].join(' ')}
              onClick={() => props.onSelect(cue.id)}
            >
              <span className="cue-number">{cue.number}</span>
              <span className="cue-name">
                {cue.name}
                <span className="muted small">{trackName(cue.trackId)}</span>
              </span>
              <span className="muted small">
                {cue.anchor ? `p. ${cue.anchor.page}` : 'not placed'}
              </span>
            </button>
          </li>
        ))}
      </ol>

      {selected && (
        <div className="cue-properties" key={selected.id}>
          <div className="field-grid">
            <TextField
              label="Number"
              value={selected.number}
              onChange={(number) => props.onChange(selected.id, { number })}
            />
            <TextField
              label="Name"
              value={selected.name}
              onChange={(name) => props.onChange(selected.id, { name })}
            />
          </div>
          <label className="field">
            <span>Track</span>
            <select
              value={selected.trackId}
              onChange={(e) => props.onChange(selected.id, { trackId: e.target.value })}
            >
              {session.tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.originalName}
                </option>
              ))}
            </select>
          </label>
          <div className="field-grid three">
            <NumberField
              label="Start"
              suffix="s"
              min={0}
              value={selected.startSeconds}
              onChange={(startSeconds) => props.onChange(selected.id, { startSeconds })}
            />
            <NumberField
              label="Volume"
              suffix="%"
              min={0}
              max={1}
              scale={100}
              value={selected.volume}
              onChange={(volume) => props.onChange(selected.id, { volume })}
            />
            <NumberField
              label="Fade out"
              suffix="s"
              min={0}
              max={60}
              value={selected.fadeOutSeconds}
              onChange={(fadeOutSeconds) => props.onChange(selected.id, { fadeOutSeconds })}
            />
          </div>
          <TextField
            label="Note"
            multiline
            value={selected.note}
            onChange={(note) => props.onChange(selected.id, { note })}
          />
          <div className="bench-row">
            <button onClick={() => props.onPlace(selected.id)} disabled={!props.hasScript}>
              {props.placingCueId === selected.id
                ? 'Click on the script…'
                : selected.anchor
                  ? 'Move on script'
                  : 'Place on script'}
            </button>
            <button onClick={() => props.onMove(selected.id, -1)} aria-label="Move earlier">
              ↑
            </button>
            <button onClick={() => props.onMove(selected.id, 1)} aria-label="Move later">
              ↓
            </button>
            <button className="danger" onClick={() => props.onDelete(selected.id)}>
              Delete
            </button>
          </div>
        </div>
      )}
    </aside>
  )
}
