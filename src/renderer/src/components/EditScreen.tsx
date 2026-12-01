import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addCue,
  moveCue,
  moveCueTo,
  newCue,
  pastedCue,
  removeCue,
  removeTrack,
  suggestTrack,
  updateCue
} from '../../../shared/cues'
import {
  addAnnotation,
  newHighlight,
  newNote,
  pastedAnnotation,
  removeAnnotation,
  updateAnnotation
} from '../../../shared/annotations'
import { replaceScript } from '../../../shared/script'
import type { Anchor, Annotation, Cue } from '../../../shared/session'
import { AnnotationLayer } from '../pdf/AnnotationLayer'
import { extractTextLines } from '../pdf/textLines'
import { getAudioEngine } from '../audio/AudioEngine'
import { useAudioEngine } from '../audio/useAudioEngine'
import { useSessionTrackLoader } from '../audio/useSessionAudio'
import {
  MAX_ZOOM,
  MIN_ZOOM,
  PdfViewer,
  type Marker,
  type Point,
  type ScrollRequest,
  type ViewerTool
} from '../pdf/PdfViewer'
import type { SessionController } from '../session/useSession'
import { CuePanel } from './CuePanel'
import { PreviewBar } from './PreviewBar'
import { ScriptChangeDialog, type ScriptChangeSummary } from './ScriptChangeDialog'

type Tool = 'select' | 'highlight' | 'note' | 'cue'

/** Edit mode: script in the middle, cues on the right, preview transport at the bottom. */
export function EditScreen({ controller }: { controller: SessionController }): React.JSX.Element {
  const { session, state } = controller.opened!
  const { update, updateState, reportError, undo, redo, flush } = controller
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

  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null)

  /** Deselects the current annotation; a note left empty is removed. */
  const deselectAnnotation = (): void => {
    const current = session.annotations.find((a) => a.id === selectedAnnotationId)
    if (current?.type === 'note' && !current.text.trim()) {
      update((s) => removeAnnotation(s, current.id))
    }
    setSelectedAnnotationId(null)
  }

  const selectAnnotation = (id: string): void => {
    if (id !== selectedAnnotationId) deselectAnnotation()
    setSelectedAnnotationId(id)
  }

  const deleteAnnotation = (id: string): void => {
    update((s) => removeAnnotation(s, id))
    setSelectedAnnotationId(null)
  }

  const addHighlight = (page: number, a: Point, b: Point): void => {
    const highlight = newHighlight(crypto.randomUUID().slice(0, 8), page, a, b)
    if (!highlight) return
    update((s) => addAnnotation(s, highlight))
    deselectAnnotation()
    setSelectedAnnotationId(highlight.id)
  }

  const place = (anchor: Anchor): void => {
    if (tool === 'note' && !placingCueId) {
      const note = newNote(crypto.randomUUID().slice(0, 8), anchor)
      update((s) => addAnnotation(s, note))
      deselectAnnotation()
      setSelectedAnnotationId(note.id)
      setTool('select') // So typing goes straight into the new note.
      return
    }
    if (placingCueId) {
      // Moving a cue on the script also moves it in the running order.
      const id = placingCueId
      update((s) => moveCueTo(s, id, anchor))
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

  const preview = useCallback((cue: Cue, from?: number) => {
    setPreviewCueId(cue.id)
    void getAudioEngine().go(cue.trackId, {
      from: from ?? cue.startSeconds,
      volume: cue.volume,
      loop: cue.loop
    })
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

  // Editing shortcuts: undo/redo, copy/cut/paste of the selected cue or annotation, save.
  // Inside a text field the keys keep their usual meaning for the text (except Ctrl+S).
  const clipboard = useRef<
    { kind: 'cue'; cue: Cue } | { kind: 'annotation'; annotation: Annotation } | null
  >(null)
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const inField = (event.target as HTMLElement).closest('input, textarea, select') !== null
      const key = event.code
      if (key === 'KeyS') {
        event.preventDefault()
        void flush()
        return
      }
      if (inField) return
      const annotation = session.annotations.find((a) => a.id === selectedAnnotationId) ?? null
      const cue = annotation ? null : (session.cues.find((c) => c.id === selectedId) ?? null)

      if (key === 'KeyZ' && !event.shiftKey) {
        event.preventDefault()
        undo()
      } else if (key === 'KeyY' || (key === 'KeyZ' && event.shiftKey)) {
        event.preventDefault()
        redo()
      } else if ((key === 'KeyC' || key === 'KeyX') && !event.repeat) {
        if (annotation) clipboard.current = { kind: 'annotation', annotation }
        else if (cue) clipboard.current = { kind: 'cue', cue }
        else return
        event.preventDefault()
        if (key === 'KeyX') {
          if (annotation) deleteAnnotation(annotation.id)
          else if (cue) deleteCue(cue.id)
        }
      } else if (key === 'KeyV' && !event.repeat && clipboard.current) {
        event.preventDefault()
        const id = crypto.randomUUID().slice(0, 8)
        const clip = clipboard.current
        if (clip.kind === 'annotation') {
          const copy = pastedAnnotation(clip.annotation, id)
          update((s) => addAnnotation(s, copy))
          setSelectedAnnotationId(copy.id)
        } else {
          const copy = pastedCue(session, clip.cue, id)
          if (!copy) return reportError('The copied cue uses audio that is not in this session.')
          update((s) => addCue(s, copy))
          setSelectedAnnotationId(null)
          setSelectedId(copy.id)
          updateState((s) => ({ ...s, lastCueId: copy.id }))
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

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
      } else if ((event.code === 'Delete' || event.code === 'Backspace') && selectedAnnotationId) {
        event.preventDefault()
        update((s) => removeAnnotation(s, selectedAnnotationId))
        setSelectedAnnotationId(null)
      } else if (event.code === 'Escape') {
        if (placingCueId || tool !== 'select') {
          setPlacingCueId(null)
          setTool('select')
        } else if (selectedAnnotationId) {
          setSelectedAnnotationId(null)
        } else engine.stop()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    session.cues,
    selectedId,
    selected,
    placingCueId,
    tool,
    preview,
    select,
    selectedAnnotationId,
    update
  ])

  const markers: Marker[] = useMemo(
    () =>
      session.cues
        .filter((c): c is Cue & { anchor: Anchor } => c.anchor !== null)
        .map((c) => ({
          id: c.id,
          anchor: c.anchor,
          label: c.number,
          title: c.name,
          loop: c.loop !== null,
          locked: c.locked,
          review: c.review,
          state: c.id === selectedId ? 'selected' : c.id === playingCueId ? 'playing' : 'normal'
        })),
    [session.cues, selectedId, playingCueId]
  )

  // Replacing the script: everything placed on the old one follows its text to the new one.
  const [matching, setMatching] = useState<string | null>(null)
  const [scriptSummary, setScriptSummary] = useState<ScriptChangeSummary | null>(null)

  const choosePdf = async (): Promise<void> => {
    const result = await window.api.importPdf()
    if (!result.ok) return reportError(result.error)
    const pdf = result.value
    if (!pdf) return
    const old = session.pdf
    const placed = session.cues.some((c) => c.anchor) || session.annotations.length > 0
    if (!old || !placed) return update((s) => ({ ...s, pdf }))

    setMatching('Reading the current script')
    try {
      const [oldBytes, newBytes] = await Promise.all([
        window.api.readMedia(old.file),
        window.api.readMedia(pdf.file)
      ])
      const before = await extractTextLines(oldBytes, (done, total) =>
        setMatching(`Reading the current script · page ${done} of ${total}`)
      )
      const after = await extractTextLines(newBytes, (done, total) =>
        setMatching(`Reading the new script · page ${done} of ${total}`)
      )
      let summary: ScriptChangeSummary | null = null
      update((s) => {
        const { session: next, ...rest } = replaceScript(s, pdf, before, after)
        summary = rest
        return next
      })
      setScriptSummary(summary)
    } catch (err) {
      reportError(`Could not read the scripts to match them: ${(err as Error).message}`)
    } finally {
      setMatching(null)
    }
  }

  const addAudio = async (): Promise<void> => {
    const result = await window.api.importTracks()
    if (!result.ok) return reportError(result.error)
    if (result.value.length) update((s) => ({ ...s, tracks: [...s.tracks, ...result.value] }))
  }

  const viewerTool: ViewerTool =
    placingCueId || tool === 'cue' || tool === 'note'
      ? 'point'
      : tool === 'highlight'
        ? 'rect'
        : 'select'
  const hint = placingCueId
    ? 'Click where this cue goes'
    : tool === 'cue'
      ? 'Click on the script to add a cue'
      : tool === 'note'
        ? 'Click where the note goes'
        : tool === 'highlight'
          ? 'Drag over the text to highlight it'
          : null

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
          className={tool === 'highlight' ? 'is-active' : ''}
          disabled={!pdfFile}
          onClick={() => setTool('highlight')}
          title="Drag over the script to highlight"
        >
          Highlight
        </button>
        <button
          className={tool === 'note' ? 'is-active' : ''}
          disabled={!pdfFile}
          onClick={() => setTool('note')}
          title="Click on the script to add a note"
        >
          Note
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
            tool={viewerTool}
            onMarkerClick={(id) => select(id, false)}
            markersDraggable={tool === 'select' && !placingCueId}
            onMarkerLockToggle={(id) =>
              update((s) => {
                const cue = s.cues.find((c) => c.id === id)
                return cue ? updateCue(s, id, { locked: !cue.locked }) : s
              })
            }
            onMarkerMove={(id, anchor) => {
              update((s) => moveCueTo(s, id, anchor))
              select(id, false)
            }}
            onPoint={place}
            onRect={addHighlight}
            onBackgroundClick={deselectAnnotation}
            renderOverlay={(page) => (
              <AnnotationLayer
                annotations={session.annotations.filter((a) => a.page === page)}
                selectedId={selectedAnnotationId}
                editable={tool === 'select' && !placingCueId}
                onSelect={selectAnnotation}
                onChange={(a) => update((s) => updateAnnotation(s, a.id, a))}
                onDelete={deleteAnnotation}
                onToggleLock={(id) =>
                  update((s) => {
                    const a = s.annotations.find((x) => x.id === id)
                    return a ? updateAnnotation(s, id, { locked: !a.locked }) : s
                  })
                }
              />
            )}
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
        {hint && <div className="placing-hint">{hint} · Esc to cancel</div>}
        {matching && (
          <div className="progress-card" role="status" aria-live="polite">
            <div className="progress-text">
              <span className="spinner" aria-hidden="true" />
              <span>{matching}…</span>
            </div>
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

      {scriptSummary && (
        <ScriptChangeDialog
          summary={scriptSummary}
          onUndo={() => {
            undo()
            setScriptSummary(null)
          }}
          onClose={() => setScriptSummary(null)}
        />
      )}

      <PreviewBar
        cue={selected}
        playingName={playingCue ? `${playingCue.number} · ${playingCue.name}` : null}
        onPreview={preview}
        onChange={(change) => selected && update((s) => updateCue(s, selected.id, change))}
      />
    </div>
  )
}
