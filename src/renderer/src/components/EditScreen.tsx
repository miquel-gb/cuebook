import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addCue,
  moveCue,
  newCue,
  removeCue,
  removeTrack,
  suggestTrack,
  updateCue
} from '../../../shared/cues'
import type { Anchor, Cue } from '../../../shared/session'
import { getAudioEngine } from '../audio/AudioEngine'
import { useAudioEngine } from '../audio/useAudioEngine'
import { useSessionTrackLoader } from '../audio/useSessionAudio'
import { MAX_ZOOM, MIN_ZOOM, PdfViewer, type Marker, type ScrollRequest } from '../pdf/PdfViewer'
import type { SessionController } from '../session/useSession'
import { CuePanel } from './CuePanel'
import { PreviewBar } from './PreviewBar'

type Tool = 'select' | 'cue'

/** Edit mode: script in the middle, cues on the right, preview transport at the bottom. */
export function EditScreen({ controller }: { controller: SessionController }): React.JSX.Element {
  const { session, state } = controller.opened!
  const { update, updateState, reportError } = controller
  useSessionTrackLoader(session.tracks)
  const { snapshot } = useAudioEngine()

  // Restored from state.json: selection and page. Nothing ever starts playing on open.
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    session.cues.some((c) => c.id === state.lastCueId) ? state.lastCueId : null
  )
  const [initialPage] = useState(state.page)
  const [tool, setTool] = useState<Tool>('select')
  const [placingCueId, setPlacingCueId] = useState<string | null>(null)
  const [scrollRequest, setScrollRequest] = useState<ScrollRequest | null>(null)
  const [previewCueId, setPreviewCueId] = useState<string | null>(null)
  const [pdfData, setPdfData] = useState<Uint8Array | null>(null)

  const pdfFile = session.pdf?.file ?? null
  useEffect(() => {
    if (!pdfFile) return
    let cancelled = false
    window.api.readMedia(pdfFile).then(
      (bytes) => !cancelled && setPdfData(bytes),
      (err: Error) => reportError(`Could not read the script: ${err.message}`)
    )
    return () => {
      cancelled = true
      setPdfData(null)
    }
  }, [pdfFile, reportError])

  const selected = session.cues.find((c) => c.id === selectedId) ?? null
  const playingCueId = snapshot.status === 'stopped' ? null : previewCueId
  const playingCue = session.cues.find((c) => c.id === playingCueId) ?? null

  const select = useCallback(
    (id: string | null, scroll: boolean) => {
      setSelectedId(id)
      updateState((s) => ({ ...s, lastCueId: id }))
      const anchor = session.cues.find((c) => c.id === id)?.anchor
      if (scroll && anchor) setScrollRequest({ anchor, key: Date.now() })
    },
    [session.cues, updateState]
  )

  const createCue = (anchor: Anchor | null): void => {
    const trackId = suggestTrack(session)
    if (!trackId) return reportError('Add audio before creating cues.')
    const cue = newCue(crypto.randomUUID().slice(0, 8), session, anchor, trackId)
    update((s) => addCue(s, cue))
    setSelectedId(cue.id)
    updateState((s) => ({ ...s, lastCueId: cue.id }))
  }

  const place = (anchor: Anchor): void => {
    if (placingCueId) {
      // Moving a cue on the script also moves it in the running order.
      const id = placingCueId
      update((s) => {
        const cue = s.cues.find((c) => c.id === id)
        return cue ? addCue(removeCue(s, id), { ...cue, anchor }) : s
      })
      setPlacingCueId(null)
    } else if (tool === 'cue') {
      createCue(anchor)
    }
  }

  const deleteCue = (id: string): void => {
    const index = session.cues.findIndex((c) => c.id === id)
    const neighbour = session.cues[index + 1] ?? session.cues[index - 1] ?? null
    update((s) => removeCue(s, id))
    select(neighbour?.id ?? null, false)
  }

  const preview = useCallback((cue: Cue) => {
    setPreviewCueId(cue.id)
    void getAudioEngine().go(cue.trackId, { from: cue.startSeconds, volume: cue.volume })
  }, [])

  const setZoom = useCallback(
    (zoom: number) => updateState((s) => ({ ...s, zoom: Math.round(zoom * 100) / 100 })),
    [updateState]
  )
  const onPageChange = useCallback(
    (page: number) => updateState((s) => (s.page === page ? s : { ...s, page })),
    [updateState]
  )

  /** Removes a track and every cue that uses it. Its file stays until no backup refers to it. */
  const deleteTrack = (trackId: string): void => {
    const engine = getAudioEngine()
    if (engine.getSnapshot().trackId === trackId) engine.stop()
    const selectedUsesIt = session.cues.some((c) => c.id === selectedId && c.trackId === trackId)
    update((s) => removeTrack(s, trackId))
    if (selectedUsesIt) select(null, false)
  }

  // Keyboard: Space preview/pause, arrows move the selection, Esc cancels placing or stops.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement
      if (event.repeat || target.closest('input, textarea, select')) return
      const engine = getAudioEngine()
      const index = session.cues.findIndex((c) => c.id === selectedId)
      if (event.code === 'Space') {
        event.preventDefault()
        const { status } = engine.getSnapshot()
        if (status === 'playing') engine.pause()
        else if (status === 'paused') void engine.resume()
        else if (selected) preview(selected)
      } else if (event.code === 'ArrowDown' || event.code === 'ArrowUp') {
        event.preventDefault()
        const next = session.cues[index + (event.code === 'ArrowDown' ? 1 : -1)]
        if (next) select(next.id, true)
      } else if (event.code === 'Escape') {
        if (placingCueId || tool !== 'select') {
          setPlacingCueId(null)
          setTool('select')
        } else engine.stop()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [session.cues, selectedId, selected, placingCueId, tool, preview, select])

  const markers: Marker[] = useMemo(
    () =>
      session.cues
        .filter((c): c is Cue & { anchor: Anchor } => c.anchor !== null)
        .map((c) => ({
          id: c.id,
          anchor: c.anchor,
          label: c.number,
          title: c.name,
          state: c.id === selectedId ? 'selected' : c.id === playingCueId ? 'playing' : 'normal'
        })),
    [session.cues, selectedId, playingCueId]
  )

  const choosePdf = async (): Promise<void> => {
    const result = await window.api.importPdf()
    if (!result.ok) return reportError(result.error)
    const pdf = result.value
    if (!pdf) return
    const hadAnchors = session.pdf && session.cues.some((c) => c.anchor)
    update((s) => ({ ...s, pdf }))
    if (hadAnchors)
      reportError('Script replaced. Check that every cue is still in the right place.')
  }

  const addAudio = async (): Promise<void> => {
    const result = await window.api.importTracks()
    if (!result.ok) return reportError(result.error)
    if (result.value.length) update((s) => ({ ...s, tracks: [...s.tracks, ...result.value] }))
  }

  const placing = tool === 'cue' || placingCueId !== null

  return (
    <div className="edit-screen">
      <nav className="tools" aria-label="Tools">
        <button
          className={tool === 'select' && !placingCueId ? 'is-active' : ''}
          onClick={() => {
            setTool('select')
            setPlacingCueId(null)
          }}
          title="Select (Esc)"
        >
          Select
        </button>
        <button
          className={tool === 'cue' ? 'is-active' : ''}
          disabled={!pdfFile || session.tracks.length === 0}
          onClick={() => setTool('cue')}
          title="Click on the script to place a new cue"
        >
          + Cue
        </button>
        <div className="tools-spacer" />
        <button
          onClick={() => setZoom(Math.min(MAX_ZOOM, state.zoom * 1.2))}
          disabled={!pdfFile}
          aria-label="Zoom in"
        >
          +
        </button>
        <span className="muted small zoom-value">{Math.round(state.zoom * 100)}%</span>
        <button
          onClick={() => setZoom(Math.max(MIN_ZOOM, state.zoom / 1.2))}
          disabled={!pdfFile}
          aria-label="Zoom out"
        >
          −
        </button>
        <button onClick={() => void choosePdf()} title="Choose or replace the script PDF">
          Script…
        </button>
      </nav>

      <section className="script-area">
        {pdfFile && pdfData ? (
          <PdfViewer
            data={pdfData}
            zoom={state.zoom}
            initialPage={initialPage}
            markers={markers}
            scrollRequest={scrollRequest}
            placing={placing}
            onMarkerClick={(id) => select(id, false)}
            onPlace={place}
            onPageChange={onPageChange}
            onZoomChange={setZoom}
          />
        ) : (
          <div className="pdf-message">
            {pdfFile ? (
              <span className="muted">Loading script…</span>
            ) : (
              <>
                <p className="muted">No script yet.</p>
                <button onClick={() => void choosePdf()}>Choose PDF…</button>
              </>
            )}
          </div>
        )}
        {placing && (
          <div className="placing-hint">
            {placingCueId ? 'Click where this cue goes' : 'Click on the script to add a cue'} · Esc
            to cancel
          </div>
        )}
      </section>

      <CuePanel
        session={session}
        selectedId={selectedId}
        playingCueId={playingCueId}
        placingCueId={placingCueId}
        hasScript={pdfFile !== null}
        onSelect={(id) => select(id, true)}
        onAddCue={() => (pdfFile ? setTool('cue') : createCue(null))}
        onAddAudio={() => void addAudio()}
        onChange={(id, change) => update((s) => updateCue(s, id, change))}
        onMove={(id, direction) => update((s) => moveCue(s, id, direction))}
        onDelete={deleteCue}
        onPlace={(id) => setPlacingCueId((current) => (current === id ? null : id))}
        onDeleteTrack={deleteTrack}
      />

      <PreviewBar
        cue={selected}
        playingName={playingCue ? `${playingCue.number} · ${playingCue.name}` : null}
        onPreview={preview}
      />
    </div>
  )
}
