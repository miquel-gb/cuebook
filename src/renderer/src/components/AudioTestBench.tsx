import { useCallback, useEffect, useState } from 'react'
import { QUICK_FADE_SECONDS } from '../audio/AudioEngine'
import { listOutputDevices, watchOutputDevices, type OutputDevice } from '../audio/outputDevices'
import { formatTime, useAudioEngine, usePlaybackPosition } from '../audio/useAudioEngine'

/**
 * Temporary screen to exercise the audio engine with real files and a real sound card.
 * It will be replaced by the Edit/Show screens once sessions exist.
 */

interface BenchTrack {
  id: string
  name: string
  file: File
}

const CUE_FADE_SECONDS = 2.5

export function AudioTestBench(): React.JSX.Element {
  const [tracks, setTracks] = useState<BenchTrack[]>([])
  const { engine, snapshot } = useAudioEngine()

  // The bench owns the track files; the engine asks for bytes by id.
  useEffect(() => {
    const files = new Map(tracks.map((t) => [t.id, t.file]))
    engine.setTrackLoader(async (trackId) => {
      const file = files.get(trackId)
      if (!file) throw new Error(`Unknown track ${trackId}`)
      return file.arrayBuffer()
    })
  }, [engine, tracks])
  const position = usePlaybackPosition(engine)
  const [nextIndex, setNextIndex] = useState(0)
  const [volume, setVolume] = useState(1)
  const [devices, setDevices] = useState<OutputDevice[]>([])
  const [scrub, setScrub] = useState<number | null>(null)

  useEffect(() => {
    listOutputDevices().then(setDevices, () => setDevices([]))
    return watchOutputDevices(setDevices)
  }, [])

  // Keep the next two cues decoded and ready.
  useEffect(() => {
    engine.preload(tracks.slice(nextIndex, nextIndex + 2).map((t) => t.id))
  }, [engine, tracks, nextIndex])

  const status = snapshot?.status ?? 'stopped'
  const duration = snapshot?.duration ?? 0
  const current = tracks.find((t) => t.id === snapshot?.trackId)
  const next = tracks[nextIndex]

  const go = useCallback(() => {
    if (!next) return
    void engine.go(next.id, { volume })
    setNextIndex((i) => Math.min(i + 1, tracks.length))
  }, [engine, next, volume, tracks.length])

  const togglePause = useCallback(() => {
    if (status === 'playing') engine.pause()
    else if (status === 'paused') void engine.resume()
  }, [engine, status])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.repeat || event.target instanceof HTMLInputElement) return
      if (event.code === 'Space') {
        event.preventDefault()
        go()
      } else if (event.code === 'KeyP') {
        togglePause()
      } else if (event.code === 'Escape') {
        engine.fadeOut(QUICK_FADE_SECONDS)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, togglePause, engine])

  const addFiles = (files: FileList | null): void => {
    if (!files) return
    const added = [...files].map((file) => ({ id: crypto.randomUUID(), name: file.name, file }))
    setTracks((prev) => [...prev, ...added])
  }

  const shownPosition = scrub ?? position

  return (
    <div className="bench">
      <section className="bench-tracks">
        <div className="bench-row">
          <h2>Tracks</h2>
          <label className="button">
            Add audio…
            <input
              type="file"
              accept="audio/mpeg,audio/wav,.mp3,.wav"
              multiple
              hidden
              onChange={(e) => {
                addFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </label>
        </div>
        {tracks.length === 0 && <p className="muted">Add one or more MP3 files to test.</p>}
        <ol className="track-list">
          {tracks.map((track, i) => (
            <li
              key={track.id}
              className={[
                track.id === snapshot?.trackId && status !== 'stopped' ? 'is-current' : '',
                i === nextIndex ? 'is-next' : ''
              ].join(' ')}
              onClick={() => setNextIndex(i)}
            >
              <span className="track-number">{i + 1}</span>
              {track.name}
            </li>
          ))}
        </ol>
      </section>

      <section className="bench-transport">
        {snapshot?.outputLost && (
          <div className="alert">The selected audio output was disconnected.</div>
        )}
        {snapshot?.error && <div className="alert">{snapshot.error}</div>}

        <div className="now-playing">
          <span className="muted">{status === 'stopped' ? 'Stopped' : (current?.name ?? '')}</span>
          <span className="remaining">-{formatTime(duration - shownPosition)}</span>
          <span className="muted">
            {formatTime(shownPosition)} / {formatTime(duration)}
            {snapshot?.fading ? ' · fading' : ''}
          </span>
        </div>

        <input
          className="timeline"
          type="range"
          min={0}
          max={duration || 1}
          step={0.01}
          value={shownPosition}
          disabled={status === 'stopped'}
          onChange={(e) => setScrub(Number(e.target.value))}
          onPointerUp={() => {
            if (scrub !== null) engine.seek(scrub)
            setScrub(null)
          }}
          onKeyUp={() => {
            if (scrub !== null) engine.seek(scrub)
            setScrub(null)
          }}
        />

        <div className="bench-row">
          <button className="go" onClick={go} disabled={!next}>
            GO{next ? ` · ${next.name}` : ''}
          </button>
        </div>
        <div className="bench-row">
          <button onClick={togglePause} disabled={status === 'stopped'}>
            {status === 'paused' ? 'Resume' : 'Pause'}
          </button>
          <button onClick={() => engine.stop()} disabled={status === 'stopped'}>
            Stop
          </button>
          <button onClick={() => engine.fadeOut(CUE_FADE_SECONDS)} disabled={status !== 'playing'}>
            Fade out {CUE_FADE_SECONDS}s
          </button>
          <button
            onClick={() => engine.fadeOut(QUICK_FADE_SECONDS)}
            disabled={status !== 'playing'}
          >
            Panic fade
          </button>
        </div>

        <div className="bench-row">
          <label>
            Volume
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => {
                const v = Number(e.target.value)
                setVolume(v)
                engine.setVolume(v)
              }}
            />
            {Math.round(volume * 100)}%
          </label>
          <label>
            Output
            <select
              value={snapshot?.sinkId ?? ''}
              onChange={(e) => void engine.setOutputDevice(e.target.value)}
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="muted small">Keys: Space = GO · P = pause/resume · Esc = panic fade</p>
      </section>
    </div>
  )
}
