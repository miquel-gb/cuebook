import { useEffect, useState } from 'react'
import type { Cue } from '../../../shared/session'
import { formatTime, useAudioEngine, usePlaybackPosition } from '../audio/useAudioEngine'
import { ExitLoopIcon, FadeIcon, PauseIcon, PlayIcon, StopIcon } from './icons'
import { LevelMeter } from './LevelMeter'
import { OutputSelect } from './OutputSelect'
import { Waveform } from './Waveform'

/**
 * Edit-mode transport. The waveform shows the selected cue's track with its start marker and
 * loop region, both draggable. Clicking the waveform previews from that point.
 */
export function PreviewBar({
  cue,
  playingName,
  onPreview,
  onChange
}: {
  cue: Cue | null
  playingName: string | null
  onPreview(cue: Cue, from?: number): void
  onChange(change: Partial<Cue>): void
}): React.JSX.Element {
  const { engine, snapshot } = useAudioEngine()
  const position = usePlaybackPosition(engine)
  const [readyTrack, setReadyTrack] = useState<string | null>(null)
  const [zoom, setZoom] = useState(0)
  const { status, duration } = snapshot
  const trackId = cue?.trackId ?? null

  // Decode the selected cue's track (only that one stays in memory besides what is playing).
  useEffect(() => {
    if (!trackId) return
    let cancelled = false
    engine.preload([trackId])
    engine.load(trackId).then(
      () => !cancelled && setReadyTrack(trackId),
      () => undefined
    )
    return () => {
      cancelled = true
    }
  }, [engine, trackId])

  const active = status !== 'stopped' && snapshot.trackId === trackId
  const shownPosition = active ? position : (cue?.startSeconds ?? 0)

  return (
    <footer className="preview-bar">
      <div className="preview-wave">
        {cue && readyTrack === trackId ? (
          <Waveform
            trackId={trackId}
            position={shownPosition}
            seekable
            onSeek={(t) => (active ? engine.seek(t) : onPreview(cue, t))}
            loop={cue.loop}
            startSeconds={cue.startSeconds}
            editable
            onStartChange={(startSeconds) => onChange({ startSeconds: round(startSeconds) })}
            onLoopChange={(loop) =>
              onChange({ loop: { from: round(loop.from), to: round(loop.to) } })
            }
            zoom={zoom}
            height={64}
          />
        ) : (
          <div className="preview-wave-empty muted small">
            {cue ? 'Loading waveform…' : 'Select a cue to see its waveform'}
          </div>
        )}
        <label className="zoom-control muted small">
          Zoom
          <input
            type="range"
            min={0}
            max={300}
            step={10}
            value={zoom}
            aria-label="Waveform zoom"
            onChange={(e) => setZoom(Number(e.target.value))}
          />
        </label>
      </div>
      <div className="preview-controls">
        {snapshot.error && <span className="error-text">{snapshot.error}</span>}
        <IconButton
          label={cue ? `Preview cue ${cue.number} (Space)` : 'Preview'}
          className="primary"
          disabled={!cue}
          onClick={() => cue && onPreview(cue)}
        >
          <PlayIcon />
        </IconButton>
        <IconButton
          label={status === 'paused' ? 'Resume (Space)' : 'Pause (Space)'}
          disabled={status === 'stopped'}
          onClick={() => (status === 'playing' ? engine.pause() : void engine.resume())}
        >
          {status === 'paused' ? <PlayIcon /> : <PauseIcon />}
        </IconButton>
        <IconButton
          label="Stop (Esc)"
          disabled={status === 'stopped'}
          onClick={() => engine.stop()}
        >
          <StopIcon />
        </IconButton>
        <IconButton
          label="Fade out with the cue's fade time"
          disabled={status !== 'playing' || !cue}
          onClick={() => cue && engine.fadeOut(cue.fadeOutSeconds)}
        >
          <FadeIcon />
        </IconButton>
        {snapshot.looping && (
          <IconButton label="Exit loop" className="loop" onClick={() => engine.exitLoop()}>
            <ExitLoopIcon />
          </IconButton>
        )}
        <span className="preview-name muted">
          {status === 'stopped' ? '' : playingName}
          {snapshot.looping ? ' · looping' : ''}
        </span>
        <span className="preview-time">
          {formatTime(active ? position : 0)} / {formatTime(duration)}
        </span>
        <LevelMeter orientation="horizontal" />
        <OutputSelect />
      </div>
    </footer>
  )
}

/** Square button with an icon; the label is its tooltip and accessible name. */
function IconButton(props: {
  label: string
  className?: string
  disabled?: boolean
  onClick(): void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      className={`icon-button ${props.className ?? ''}`}
      title={props.label}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  )
}

function round(seconds: number): number {
  return Math.round(seconds * 100) / 100
}
