import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Anchor, Cue, SessionProblem } from '../../../shared/session'
import {
  GO_LOCKOUT_MS,
  GoGuard,
  canGo,
  checkCues,
  standbyAfter,
  stepStandby,
  type PreflightItem
} from '../../../shared/show'
import { QUICK_FADE_SECONDS, getAudioEngine } from '../audio/AudioEngine'
import { findSavedDevice, listOutputDevices } from '../audio/outputDevices'
import { getOutputPreference } from '../audio/outputPreference'
import {
  formatClock,
  formatTime,
  useAudioEngine,
  useElapsedSinceGo,
  usePlaybackPosition
} from '../audio/useAudioEngine'
import { useSessionTrackLoader } from '../audio/useSessionAudio'
import { AnnotationLayer } from '../pdf/AnnotationLayer'
import { ExitLoopIcon, FadeIcon, PauseIcon, PlayIcon, StopIcon } from './icons'
import { PdfViewer, type Marker, type ScrollRequest } from '../pdf/PdfViewer'
import type { SessionController } from '../session/useSession'
import { LevelMeter } from './LevelMeter'
import { TestOutputButton } from './TestOutputButton'
import { Waveform } from './Waveform'

/** Fade used by the Fade button when the cue has no fade time of its own. */
const DEFAULT_FADE_SECONDS = 2.5

/**
 * Show mode. Nothing can be edited. Space fires the standby cue (GO) and stands by the next one
 * without firing it. Clicking the script or the list only changes the standby.
 */
export function ShowScreen({ controller }: { controller: SessionController }): React.JSX.Element {
  const { session, state } = controller.opened!
  const { updateState, flush } = controller
  const followScript = state.followScript
  const { cues } = session
  useSessionTrackLoader(session.tracks)
  const { engine, snapshot } = useAudioEngine()
  const position = usePlaybackPosition(engine)
  const elapsed = useElapsedSinceGo(engine)

  // Show always starts from the top of the running order, whatever is selected in Edit.
  const [standbyId, setStandbyId] = useState<string | null>(() => cues[0]?.id ?? null)
  const [firedId, setFiredId] = useState<string | null>(null)
  const [locked, setLocked] = useState(false)
  const [preflight, setPreflight] = useState<PreflightItem[] | null>(null)
  const [started, setStarted] = useState(false)
  const [scrollRequest, setScrollRequest] = useState<ScrollRequest | null>(null)
  const [pdfData, setPdfData] = useState<Uint8Array | null>(null)
  const [initialPage] = useState(() => cues[0]?.anchor?.page ?? 1)
  const guard = useRef(new GoGuard())

  const standby = cues.find((c) => c.id === standbyId) ?? null
  const fired = cues.find((c) => c.id === firedId) ?? null
  const status = snapshot.status
  const playingId = status === 'stopped' ? null : firedId

  // Keep the display awake for as long as Show mode is on screen.
  useEffect(() => {
    void window.api.setShowMode(true)
    return () => void window.api.setShowMode(false)
  }, [])

  const pdfFile = session.pdf?.file ?? null
  useEffect(() => {
    if (!pdfFile) return
    let cancelled = false
    window.api.readMedia(pdfFile).then((bytes) => !cancelled && setPdfData(bytes))
    return () => {
      cancelled = true
    }
  }, [pdfFile])

  // Pre-show check: data, files on disk, audio output, and decoding the first cues.
  useEffect(() => {
    let cancelled = false
    const run = async (): Promise<void> => {
      await flush()
      const items = checkCues(cues, new Set(session.tracks.map((t) => t.id)))
      const media = await window.api.checkMedia()
      if (!media.ok) items.push({ level: 'error', message: media.error })
      else items.push(...media.value.map(describeProblem))

      const engineState = getAudioEngine().getSnapshot()
      const devices = await listOutputDevices().catch(() => [])
      const { saved } = getOutputPreference()
      if (saved && !findSavedDevice(devices, saved)) {
        items.push({
          level: 'error',
          message: `Audio output "${saved.label}" is not connected. Sound would go to the system default.`
        })
      } else if (engineState.outputLost || !devices.some((d) => d.id === engineState.sinkId)) {
        items.push({ level: 'error', message: 'The selected audio output is not available.' })
      }

      const first = cues.slice(
        Math.max(
          0,
          cues.findIndex((c) => c.id === standbyId)
        ),
        undefined
      )
      for (const cue of first.slice(0, 2)) {
        try {
          await getAudioEngine().load(cue.trackId)
        } catch (err) {
          items.push({
            level: 'error',
            message: `Cue ${cue.number} cannot be loaded: ${(err as Error).message}`
          })
        }
      }
      if (!cancelled) setPreflight(items)
    }
    void run()
    return () => {
      cancelled = true
    }
    // Runs once when entering Show mode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep the standby cue and the one after it decoded and ready.
  useEffect(() => {
    if (!standby) return
    const after = cues.find((c) => c.id === standbyAfter(cues, standby.id))
    engine.preload([standby.trackId, ...(after ? [after.trackId] : [])])
  }, [engine, cues, standby])

  const setStandby = useCallback(
    (id: string | null, scroll: boolean) => {
      setStandbyId(id)
      const anchor = cues.find((c) => c.id === id)?.anchor
      if (scroll && anchor) setScrollRequest({ anchor, key: Date.now() })
    },
    [cues]
  )

  const go = useCallback(() => {
    if (!started || !standby) return
    // Read the engine directly: the rendered status can lag a frame behind.
    if (!canGo(engine.getSnapshot().status)) return
    if (!guard.current.tryGo(performance.now())) return
    void engine.go(standby.trackId, {
      from: standby.startSeconds,
      volume: standby.volume,
      loop: standby.loop
    })
    setFiredId(standby.id)
    // Stand by the next cue. The script stays put so the operator can follow the song, unless
    // "Follow script" is on: then the next cue is brought into view to read ahead.
    const nextId = standbyAfter(cues, standby.id)
    setStandby(nextId, false)
    const anchor = cues.find((c) => c.id === nextId)?.anchor ?? standby.anchor
    if (followScript && anchor) setScrollRequest({ anchor, key: Date.now() })
    setLocked(true)
    setTimeout(() => setLocked(false), GO_LOCKOUT_MS)
  }, [started, standby, cues, engine, setStandby, followScript])

  const togglePause = useCallback(() => {
    if (status === 'playing') engine.pause()
    else if (status === 'paused') void engine.resume()
  }, [engine, status])

  const fade = useCallback(() => {
    engine.fadeOut(fired?.fadeOutSeconds || DEFAULT_FADE_SECONDS)
  }, [engine, fired])

  const panic = useCallback(() => engine.fadeOut(QUICK_FADE_SECONDS), [engine])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.code === 'Space') event.preventDefault() // Never let Space click a focused button.
      if (event.repeat) return
      switch (event.code) {
        case 'Space':
          go()
          break
        case 'KeyP':
          togglePause()
          break
        case 'KeyF':
          fade()
          break
        case 'KeyL':
          engine.exitLoop()
          break
        case 'Escape':
          panic()
          break
        case 'ArrowDown':
        case 'ArrowUp':
          event.preventDefault()
          setStandby(stepStandby(cues, standbyId, event.code === 'ArrowDown' ? 1 : -1), true)
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, togglePause, fade, panic, setStandby, cues, standbyId, engine])

  const markers: Marker[] = useMemo(
    () =>
      cues
        .filter((c): c is Cue & { anchor: Anchor } => c.anchor !== null)
        .map((c) => ({
          id: c.id,
          anchor: c.anchor,
          label: c.number,
          title: c.name,
          loop: c.loop !== null,
          state: c.id === playingId ? 'playing' : c.id === standbyId ? 'next' : 'normal'
        })),
    [cues, playingId, standbyId]
  )

  // Show does not record its page: Edit restores its own, and Show always starts at cue 1.
  const onPageChange = useCallback(() => undefined, [])
  const setZoom = useCallback(
    (zoom: number) => updateState((s) => ({ ...s, zoom: Math.round(zoom * 100) / 100 })),
    [updateState]
  )

  const errors = preflight?.filter((i) => i.level === 'error') ?? []
  const remaining = Math.max(0, snapshot.duration - position)

  return (
    <div className="show-screen">
      <section className="script-area">
        {pdfData ? (
          <PdfViewer
            data={pdfData}
            zoom={state.zoom}
            initialPage={initialPage}
            markers={markers}
            scrollRequest={scrollRequest}
            tool="none"
            onMarkerClick={(id) => setStandby(id, false)}
            renderOverlay={(page) => (
              <AnnotationLayer
                annotations={session.annotations.filter((a) => a.page === page)}
                selectedId={null}
                editable={false}
              />
            )}
            onPageChange={onPageChange}
            onZoomChange={setZoom}
          />
        ) : (
          <div className="pdf-message muted">{pdfFile ? 'Loading script…' : 'No script'}</div>
        )}
      </section>

      <aside className="show-panel">
        <button
          className="go-button"
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          disabled={!started || !standby || locked || !canGo(status)}
          onClick={go}
        >
          <span className="go-label">GO</span>
          <span className="go-cue">
            {standby ? `${standby.number} · ${standby.name}` : 'End of show'}
          </span>
          {!canGo(status) && (
            <span className="go-blocked">Cue playing · F fade or Esc stop to continue</span>
          )}
        </button>
        {standby?.note && <p className="standby-note">{standby.note}</p>}
        <ol className="cue-list show-cues">
          {cues.map((cue) => (
            <li key={cue.id}>
              <button
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                className={[
                  'cue-row',
                  cue.id === standbyId ? 'is-standby' : '',
                  cue.id === playingId ? 'is-playing' : ''
                ].join(' ')}
                onClick={() => setStandby(cue.id, true)}
              >
                <span className="cue-number">{cue.number}</span>
                <span className="cue-name">{cue.name}</span>
                <span className="muted small">
                  {cue.id === playingId ? (status === 'paused' ? 'paused' : 'playing') : ''}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <p className="muted small keys-hint">
          Space GO · P pause · L exit loop · F fade · Esc stop · ↑↓ standby
        </p>
      </aside>

      <footer className="show-bar">
        <ShowButton
          label={status === 'paused' ? 'Resume' : 'Pause'}
          keyName="P"
          onClick={togglePause}
          disabled={status === 'stopped'}
        >
          {status === 'paused' ? <PlayIcon size={26} /> : <PauseIcon size={26} />}
        </ShowButton>
        <ShowButton label="Fade" keyName="F" onClick={fade} disabled={status !== 'playing'}>
          <FadeIcon size={26} />
        </ShowButton>
        {snapshot.looping && (
          <ShowButton
            label="Exit loop"
            keyName="L"
            className="exit-loop"
            onClick={() => engine.exitLoop()}
          >
            <ExitLoopIcon size={26} />
          </ShowButton>
        )}
        <ShowButton label="Stop" keyName="Esc" onClick={panic} disabled={status === 'stopped'}>
          <StopIcon size={26} />
        </ShowButton>
        <div className="show-now">
          <span className="muted small">
            {fired && status !== 'stopped'
              ? `${fired.number} · ${fired.name}${snapshot.fading ? ' · fading' : ''}${snapshot.looping ? ' · looping until exit (L)' : ''}`
              : 'Stopped'}
          </span>
          <Waveform
            trackId={status === 'stopped' ? null : snapshot.trackId}
            loop={snapshot.looping ? (fired?.loop ?? null) : null}
            position={position}
            seekable={status === 'paused'}
            onSeek={(t) => engine.seek(t)}
          />
        </div>
        <LevelMeter orientation="vertical" />
        <div
          className={[
            'show-remaining',
            status === 'playing' && remaining < 10 && !snapshot.looping ? 'is-ending' : '',
            snapshot.looping ? 'is-looping' : ''
          ].join(' ')}
        >
          {snapshot.looping && <span className="loop-badge">LOOP</span>}
          {status === 'stopped' ? (
            '--:--'
          ) : snapshot.looping ? (
            // A vamp has no meaningful "time left": show how long it has been running.
            <span className="loop-elapsed" title="Time since GO">
              {formatClock(elapsed)}
              <small>SINCE GO</small>
            </span>
          ) : (
            `-${formatTime(remaining)}`
          )}
        </div>
      </footer>

      {!started && (
        <div className="preflight-backdrop">
          <div className="preflight" role="dialog" aria-label="Pre-show check">
            <h2>Pre-show check</h2>
            {preflight === null ? (
              <p className="muted">Checking files, audio output and the first cues…</p>
            ) : preflight.length === 0 ? (
              <p className="ok-text">Everything is ready.</p>
            ) : (
              <ul>
                {preflight.map((item, i) => (
                  <li key={i} className={item.level === 'error' ? 'error-text' : 'warning-text'}>
                    {item.level === 'error' ? 'Error: ' : 'Warning: '}
                    {item.message}
                  </li>
                ))}
              </ul>
            )}
            <div className="bench-row">
              <button
                className="primary"
                disabled={preflight === null}
                onClick={() => {
                  setStarted(true)
                  if (standby?.anchor) setScrollRequest({ anchor: standby.anchor, key: Date.now() })
                }}
              >
                {errors.length ? 'Start anyway' : 'Start show'}
              </button>
              <button onClick={() => updateState((s) => ({ ...s, mode: 'edit' }))}>
                Back to Edit
              </button>
              <TestOutputButton withLabel />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Show transport button: icon with its key underneath. It never takes keyboard focus, so Space
 * can only ever mean GO.
 */
function ShowButton(props: {
  label: string
  keyName: string
  className?: string
  disabled?: boolean
  onClick(): void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <button
      className={`show-button ${props.className ?? ''}`}
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      title={`${props.label} (${props.keyName})`}
      aria-label={`${props.label} (${props.keyName})`}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.children}
      <kbd>{props.keyName}</kbd>
    </button>
  )
}

function describeProblem(problem: SessionProblem): PreflightItem {
  switch (problem.kind) {
    case 'missing-file':
      return { level: 'error', message: `Missing file: ${problem.originalName}` }
    case 'file-changed':
      return { level: 'warning', message: `File changed since import: ${problem.originalName}` }
    case 'cloud-folder':
      return { level: 'warning', message: 'Session is in a cloud-synced folder.' }
    case 'restored-from-backup':
      return { level: 'warning', message: `Session was restored from backup ${problem.backup}.` }
  }
}
