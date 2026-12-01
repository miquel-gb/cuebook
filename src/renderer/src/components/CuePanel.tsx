import { useEffect, useRef, useState } from 'react'
import type { Cue, Session } from '../../../shared/session'
import { getAudioEngine } from '../audio/AudioEngine'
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
  onDeleteTrack(trackId: string): void
}

/** Shortest loop accepted, in seconds. */
const MIN_LOOP = 0.1

/** Vamp settings: off, or a section that repeats until the operator exits it. */
function LoopFields(props: { cue: Cue; onChange(loop: Cue['loop']): void }): React.JSX.Element {
  const { cue, onChange } = props
  const duration = getAudioEngine().getBuffer(cue.trackId)?.duration ?? Infinity

  /** Loops the entire track, e.g. intermission music that repeats until it is faded out. */
  const loopWholeTrack = async (): Promise<void> => {
    try {
      const buffer = await getAudioEngine().load(cue.trackId)
      onChange({ from: 0, to: Math.floor(buffer.duration * 100) / 100 })
    } catch {
      // Track not readable: the preview bar already reports it.
    }
  }

  return (
    <div className="loop-fields">
      <div className="loop-row">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={cue.loop !== null}
            onChange={(e) => {
              if (!e.target.checked) return onChange(null)
              const from = Math.min(cue.startSeconds, Math.max(0, duration - 1))
              onChange({ from, to: Math.min(duration, from + 8) })
            }}
          />
          Loop (vamp) until exited
        </label>
        <button
          className="small-button"
          title="Repeat the entire track (e.g. intermission music)"
          onClick={() => void loopWholeTrack()}
        >
          Whole track
        </button>
      </div>
      {cue.loop && (
        <div className="field-grid two">
          <NumberField
            label="Loop from"
            suffix="s"
            min={0}
            max={cue.loop.to - MIN_LOOP}
            value={cue.loop.from}
            onChange={(from) => cue.loop && onChange({ ...cue.loop, from })}
          />
          <NumberField
            label="Loop to"
            suffix="s"
            min={cue.loop.from + MIN_LOOP}
            max={Number.isFinite(duration) ? duration : undefined}
            value={cue.loop.to}
            onChange={(to) => cue.loop && onChange({ ...cue.loop, to })}
          />
        </div>
      )}
    </div>
  )
}

/** Audio files in the session, with how many cues use each one. */
function TrackList(props: {
  session: Session
  onDelete(trackId: string): void
}): React.JSX.Element {
  const { session } = props
  const [confirming, setConfirming] = useState<string | null>(null)

  if (session.tracks.length === 0) {
    return (
      <p className="muted panel-hint">No audio yet. Use “Add audio…” to import MP3 or WAV files.</p>
    )
  }

  return (
    <ul className="track-list">
      {session.tracks.map((track) => {
        const users = session.cues.filter((c) => c.trackId === track.id)
        const isConfirming = confirming === track.id
        return (
          <li key={track.id} className="track-row">
            <span className="cue-name">
              {track.originalName}
              <span className="muted small">
                {users.length === 0
                  ? 'Not used by any cue'
                  : `Used by cue ${users.map((c) => c.number).join(', ')}`}
              </span>
            </span>
            {isConfirming ? (
              <span className="bench-row">
                <button
                  className="danger is-armed"
                  onClick={() => {
                    setConfirming(null)
                    props.onDelete(track.id)
                  }}
                >
                  {users.length
                    ? `Delete + ${users.length} cue${users.length > 1 ? 's' : ''}`
                    : 'Delete'}
                </button>
                <button onClick={() => setConfirming(null)}>Cancel</button>
              </span>
            ) : (
              <button
                className="danger"
                aria-label={`Delete ${track.originalName}`}
                onClick={() => setConfirming(track.id)}
              >
                Delete…
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Running order of cues plus the properties of the selected one. */
export function CuePanel(props: CuePanelProps): React.JSX.Element {
  const { session, selectedId } = props
  const [tab, setTab] = useState<'cues' | 'tracks'>('cues')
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

  const header = (
    <div className="panel-header">
      <div className="panel-tabs" role="tablist">
        {(['cues', 'tracks'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={tab === t ? 'is-active' : ''}
            onClick={() => setTab(t)}
          >
            {t === 'cues' ? `Cues (${session.cues.length})` : `Tracks (${session.tracks.length})`}
          </button>
        ))}
      </div>
      <div className="bench-row">
        <button onClick={props.onAddAudio}>Add audio…</button>
        {tab === 'cues' && (
          <button onClick={props.onAddCue} disabled={session.tracks.length === 0}>
            + Cue
          </button>
        )}
      </div>
    </div>
  )

  if (tab === 'tracks') {
    return (
      <aside className="cue-panel">
        {header}
        <TrackList session={session} onDelete={props.onDeleteTrack} />
      </aside>
    )
  }

  return (
    <aside className="cue-panel">
      {header}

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
              {cue.review ? (
                <span className="review-badge" title="Placed at a guess when the script changed">
                  check
                </span>
              ) : (
                <span className="muted small">
                  {cue.anchor ? `p. ${cue.anchor.page}` : 'not placed'}
                </span>
              )}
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
          <LoopFields cue={selected} onChange={(loop) => props.onChange(selected.id, { loop })} />
          <TextField
            label="Note"
            multiline
            value={selected.note}
            onChange={(note) => props.onChange(selected.id, { note })}
          />
          {selected.review && (
            <div className="review-notice">
              <span>
                The script was replaced and this cue&apos;s text was not found for sure. Check where
                it is on the script.
              </span>
              <button onClick={() => props.onChange(selected.id, { review: undefined })}>
                Position is OK
              </button>
            </div>
          )}
          <div className="bench-row">
            <button
              onClick={() => props.onPlace(selected.id)}
              disabled={!props.hasScript || selected.locked}
              title={
                selected.locked
                  ? 'Locked on the script: unlock it with the padlock to move it'
                  : undefined
              }
            >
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
