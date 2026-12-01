import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Anchor } from '../../../shared/session'
import { openPdf, type PageSize, type PdfDocument } from './pdfjs'

export type MarkerState = 'normal' | 'selected' | 'next' | 'playing'

export interface Marker {
  id: string
  anchor: Anchor
  label: string
  title: string
  state: MarkerState
  /** The cue is a vamp (loops until exited). */
  loop?: boolean
  /** Fixed on the script: shows a closed padlock and cannot be dragged. */
  locked?: boolean
  /** Placed at a guess when the script was replaced: drawn with a dashed outline. */
  review?: boolean
}

export interface ScrollRequest {
  anchor: Anchor
  /** Changes on every request so the same anchor can be scrolled to twice. */
  key: number
}

interface PdfViewerProps {
  data: Uint8Array
  /** 1 = page width fits the viewer. */
  zoom: number
  initialPage: number
  markers: Marker[]
  scrollRequest: ScrollRequest | null
  /**
   * What a click on a page does: 'select' reports clicks on empty page areas, 'point' reports
   * the clicked position (cues, notes), 'rect' lets the user drag a rectangle (highlights).
   */
  tool: ViewerTool
  onMarkerClick(id: string): void
  /** Edit mode: markers can be dragged to a new point, on any page. */
  markersDraggable?: boolean
  onMarkerMove?(id: string, anchor: Anchor): void
  /** Edit mode: padlock on each marker to fix it in place. */
  onMarkerLockToggle?(id: string): void
  onPoint?(anchor: Anchor): void
  onRect?(page: number, a: Point, b: Point): void
  onBackgroundClick?(): void
  /** Extra content drawn on each page (annotations), positioned in % of the page. */
  renderOverlay?(page: number): React.ReactNode
  onPageChange(page: number): void
  onZoomChange(zoom: number): void
}

export type ViewerTool = 'select' | 'point' | 'rect' | 'none'

/** Normalized position on a page (0–1). */
export interface Point {
  x: number
  y: number
}

/** Pointer position relative to the page element under it, normalized 0–1. */
function pointIn(event: React.PointerEvent | React.MouseEvent): Point {
  const page = (event.currentTarget as HTMLElement).closest('.pdf-page') ?? event.currentTarget
  const rect = (page as HTMLElement).getBoundingClientRect()
  return {
    x: clamp01((event.clientX - rect.left) / rect.width),
    y: clamp01((event.clientY - rect.top) / rect.height)
  }
}

const PAGE_GAP = 16
const SIDE_PADDING = 24
export const MIN_ZOOM = 0.5
export const MAX_ZOOM = 3

/**
 * Scrolling view of a whole PDF. Every page has a placeholder of the right size, but only pages
 * near the viewport get a canvas, so long scripts stay light.
 */
export function PdfViewer(props: PdfViewerProps): React.JSX.Element {
  const { data, zoom, initialPage, onPageChange, onZoomChange, scrollRequest, tool } = props
  const [drawing, setDrawing] = useState<{ page: number; start: Point; end: Point } | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [pdf, setPdf] = useState<{ doc: PdfDocument; sizes: PageSize[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [viewerWidth, setViewerWidth] = useState(0)
  const [visible, setVisible] = useState<Set<number>>(new Set())
  const restoredFor = useRef<PdfDocument | null>(null)
  const lastReportedPage = useRef(0)

  useEffect(() => {
    let cancelled = false
    const loading = openPdf(data)
    loading.promise.then(
      (result) => {
        if (cancelled) return
        setPdf(result)
        setError(null)
      },
      (err: Error) => !cancelled && setError(`Could not open the PDF: ${err.message}`)
    )
    return () => {
      cancelled = true
      loading.destroy()
    }
  }, [data])

  useLayoutEffect(() => {
    const element = scroller.current
    if (!element) return
    const observer = new ResizeObserver(() => setViewerWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const pageWidth = Math.max(100, (viewerWidth - 2 * SIDE_PADDING) * zoom)
  const { pageHeights, pageTops } = useMemo(() => {
    const heights = pdf?.sizes.map((s) => (pageWidth * s.height) / s.width) ?? []
    const tops: number[] = []
    heights.forEach((_, i) =>
      tops.push(i === 0 ? PAGE_GAP : tops[i - 1] + heights[i - 1] + PAGE_GAP)
    )
    return { pageHeights: heights, pageTops: tops }
  }, [pdf, pageWidth])

  // Which pages are near the viewport, and which one is "current".
  const measure = useCallback(() => {
    const element = scroller.current
    if (!element || pageTops.length === 0) return
    const top = element.scrollTop - element.clientHeight
    const bottom = element.scrollTop + 2 * element.clientHeight
    const next = new Set<number>()
    pageTops.forEach((t, i) => {
      if (t + pageHeights[i] >= top && t <= bottom) next.add(i + 1)
    })
    setVisible((prev) =>
      prev.size === next.size && [...next].every((p) => prev.has(p)) ? prev : next
    )
    const middle = element.scrollTop + element.clientHeight / 3
    let current = 1
    pageTops.forEach((t, i) => {
      if (t <= middle) current = i + 1
    })
    if (current !== lastReportedPage.current) {
      lastReportedPage.current = current
      onPageChange(current)
    }
  }, [pageTops, pageHeights, onPageChange])

  useEffect(() => {
    const element = scroller.current
    if (!element) return
    let frame = 0
    const onScroll = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    element.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      element.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [measure])

  // When the page width changes (zoom, window resize), keep the same point of the script at the
  // reading line instead of keeping the same pixel offset.
  const previousWidth = useRef(pageWidth)
  useLayoutEffect(() => {
    const element = scroller.current
    const ratio = pageWidth / previousWidth.current
    previousWidth.current = pageWidth
    if (!element || ratio === 1 || restoredFor.current !== pdf?.doc) return
    const line = element.clientHeight / 3
    element.scrollTop = Math.max(0, (element.scrollTop + line) * ratio - line)
  }, [pageWidth, pdf])

  // Restore the saved page once per document, as soon as the layout is known.
  useLayoutEffect(() => {
    const element = scroller.current
    if (!pdf || !element || viewerWidth === 0 || restoredFor.current === pdf.doc) return
    restoredFor.current = pdf.doc
    const index = Math.min(Math.max(initialPage, 1), pageTops.length) - 1
    element.scrollTop = Math.max(0, pageTops[index] - PAGE_GAP)
  }, [pdf, viewerWidth, initialPage, pageTops])

  // Bring an anchor to the upper third of the view.
  useEffect(() => {
    const element = scroller.current
    if (!scrollRequest || !element || pageTops.length === 0) return
    const { page, y } = scrollRequest.anchor
    if (page > pageTops.length) return
    const target = pageTops[page - 1] + y * pageHeights[page - 1] - element.clientHeight / 3
    element.scrollTo({ top: Math.max(0, target), behavior: 'smooth' })
    // Only react to new requests, not to layout changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRequest])

  // Ctrl + wheel zooms, like a browser.
  useEffect(() => {
    const element = scroller.current
    if (!element) return
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1
      onZoomChange(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor)))
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [zoom, onZoomChange])

  const totalHeight = pageTops.length
    ? pageTops[pageTops.length - 1] + pageHeights[pageHeights.length - 1] + PAGE_GAP
    : 0

  return (
    <div ref={scroller} className={`pdf-viewer tool-${tool}`}>
      {error && <div className="pdf-message">{error}</div>}
      {!pdf && !error && <div className="pdf-message muted">Loading script…</div>}
      {pdf && (
        <div
          className="pdf-pages"
          style={{ height: totalHeight, width: pageWidth + 2 * SIDE_PADDING }}
        >
          {pdf.sizes.map((size, i) => {
            const page = i + 1
            return (
              <div
                key={page}
                className="pdf-page"
                data-page={page}
                style={{
                  top: pageTops[i],
                  left: SIDE_PADDING,
                  width: pageWidth,
                  height: pageHeights[i]
                }}
                onPointerDown={(event) => {
                  if (tool !== 'rect' || event.button !== 0) return
                  event.currentTarget.setPointerCapture(event.pointerId)
                  const start = pointIn(event)
                  setDrawing({ page, start, end: start })
                }}
                onPointerMove={(event) => {
                  if (drawing?.page !== page) return
                  setDrawing({ ...drawing, end: pointIn(event) })
                }}
                onPointerUp={(event) => {
                  if (drawing?.page !== page) return
                  setDrawing(null)
                  props.onRect?.(page, drawing.start, pointIn(event))
                }}
                onClick={(event) => {
                  if (tool === 'point') props.onPoint?.({ page, ...pointIn(event) })
                  else if (tool === 'select' && event.target === event.currentTarget.firstChild)
                    props.onBackgroundClick?.()
                }}
              >
                {visible.has(page) ? (
                  <PageCanvas doc={pdf.doc} page={page} width={pageWidth} size={size} />
                ) : (
                  <div className="pdf-canvas" />
                )}
                {props.renderOverlay?.(page)}
                {drawing?.page === page && (
                  <div
                    className="draw-preview"
                    style={{
                      left: `${Math.min(drawing.start.x, drawing.end.x) * 100}%`,
                      top: `${Math.min(drawing.start.y, drawing.end.y) * 100}%`,
                      width: `${Math.abs(drawing.end.x - drawing.start.x) * 100}%`,
                      height: `${Math.abs(drawing.end.y - drawing.start.y) * 100}%`
                    }}
                  />
                )}
                {props.markers
                  .filter((m) => m.anchor.page === page)
                  .map((m) => (
                    <CueMarker
                      key={m.id}
                      marker={m}
                      draggable={!!props.markersDraggable && !m.locked}
                      onClick={() => props.onMarkerClick(m.id)}
                      onMove={(anchor) => props.onMarkerMove?.(m.id, anchor)}
                      onToggleLock={
                        props.onMarkerLockToggle && (() => props.onMarkerLockToggle?.(m.id))
                      }
                    />
                  ))}
                <span className="pdf-page-number">{page}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function PageCanvas(props: {
  doc: PdfDocument
  page: number
  width: number
  size: PageSize
}): React.JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { doc, page, width, size } = props

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let task: { cancel(): void; promise: Promise<void> } | null = null
    let cancelled = false
    // Debounce so that zooming does not re-render every intermediate size.
    const timer = setTimeout(async () => {
      const pdfPage = await doc.getPage(page)
      if (cancelled) return
      const ratio = window.devicePixelRatio || 1
      const viewport = pdfPage.getViewport({ scale: (width / size.width) * ratio })
      const offscreen = document.createElement('canvas')
      offscreen.width = Math.floor(viewport.width)
      offscreen.height = Math.floor(viewport.height)
      task = pdfPage.render({ canvas: offscreen, viewport })
      try {
        await task.promise
      } catch {
        return // Cancelled or failed: keep whatever was drawn before.
      }
      if (cancelled) return
      // Swap in one go to avoid a blank flash while re-rendering.
      element.width = offscreen.width
      element.height = offscreen.height
      element.getContext('2d')?.drawImage(offscreen, 0, 0)
    }, 80)
    return () => {
      cancelled = true
      clearTimeout(timer)
      task?.cancel()
    }
  }, [doc, page, width, size])

  return <canvas ref={canvas} className="pdf-canvas" />
}

/** Pixels the pointer must travel before a press on a marker counts as a drag, not a click. */
const DRAG_THRESHOLD = 4

/**
 * A cue on the script. When draggable, it follows the pointer and lands where it is released,
 * on whichever page is under it; a press without movement is a plain click (select).
 */
function CueMarker(props: {
  marker: Marker
  draggable: boolean
  onClick(): void
  onMove(anchor: Anchor): void
  /** Edit mode: show the padlock and toggle the cue's lock. */
  onToggleLock?(): void
}): React.JSX.Element {
  const { marker, draggable } = props
  const [offset, setOffset] = useState<{ dx: number; dy: number } | null>(null)
  const drag = useRef<{
    x: number
    y: number
    /** The anchor point (centre of the number) in screen coordinates at press time. */
    ax: number
    ay: number
    /** Latest pointer position. */
    px: number
    py: number
    viewer: HTMLElement | null
    scroll0: number
    moved: boolean
  } | null>(null)
  const justDragged = useRef(false)

  /** Keeps the marker under the pointer, compensating for the script scrolling under it. */
  const refreshOffset = (): void => {
    const d = drag.current
    if (!d) return
    const scrolled = (d.viewer?.scrollTop ?? 0) - d.scroll0
    setOffset({ dx: d.px - d.x, dy: d.py - d.y + scrolled })
  }

  const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>): void => {
    if (!draggable || event.button !== 0) return
    event.stopPropagation()
    const page = event.currentTarget.closest('.pdf-page') as HTMLElement
    const viewer = event.currentTarget.closest('.pdf-viewer') as HTMLElement | null
    const rect = page.getBoundingClientRect()
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      ax: rect.left + marker.anchor.x * rect.width,
      ay: rect.top + marker.anchor.y * rect.height,
      px: event.clientX,
      py: event.clientY,
      viewer,
      scroll0: viewer?.scrollTop ?? 0,
      moved: false
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  // While dragging near the top or bottom edge, scroll the script so the cue can reach any page.
  const autoScroll = useRef<{ frame: number; speed: number } | null>(null)
  const stopAutoScroll = (): void => {
    if (autoScroll.current) cancelAnimationFrame(autoScroll.current.frame)
    autoScroll.current = null
  }
  // Never leave the scroll loop running if the marker goes away mid-drag.
  useEffect(
    () => () => {
      if (autoScroll.current) cancelAnimationFrame(autoScroll.current.frame)
    },
    []
  )
  const updateAutoScroll = (event: React.PointerEvent<HTMLButtonElement>): void => {
    const viewer = event.currentTarget.closest('.pdf-viewer') as HTMLElement | null
    if (!viewer) return
    const rect = viewer.getBoundingClientRect()
    const edge = 48
    const speed =
      event.clientY < rect.top + edge
        ? -Math.ceil((rect.top + edge - event.clientY) / 4)
        : event.clientY > rect.bottom - edge
          ? Math.ceil((event.clientY - (rect.bottom - edge)) / 4)
          : 0
    if (speed === 0) return stopAutoScroll()
    if (autoScroll.current) {
      autoScroll.current.speed = speed
      return
    }
    const state = { frame: 0, speed }
    const step = (): void => {
      viewer.scrollTop += state.speed
      refreshOffset()
      state.frame = requestAnimationFrame(step)
    }
    state.frame = requestAnimationFrame(step)
    autoScroll.current = state
  }

  const onPointerMove = (event: React.PointerEvent<HTMLButtonElement>): void => {
    const d = drag.current
    if (!d) return
    d.px = event.clientX
    d.py = event.clientY
    if (!d.moved && Math.hypot(d.px - d.x, d.py - d.y) < DRAG_THRESHOLD) return
    d.moved = true
    refreshOffset()
    updateAutoScroll(event)
  }

  const onPointerUp = (event: React.PointerEvent<HTMLButtonElement>): void => {
    const d = drag.current
    drag.current = null
    stopAutoScroll()
    setOffset(null)
    if (!d?.moved) return
    justDragged.current = true
    const x = d.ax + (event.clientX - d.x)
    const y = d.ay + (event.clientY - d.y)
    const self = event.currentTarget
    const page = document
      .elementsFromPoint(x, y)
      .find((el) => !self.contains(el) && el.closest('.pdf-page'))
      ?.closest('.pdf-page') as HTMLElement | undefined
    if (!page) return // Dropped outside the script: leave it where it was.
    const rect = page.getBoundingClientRect()
    props.onMove({
      page: Number(page.dataset.page),
      x: clamp01((x - rect.left) / rect.width),
      y: clamp01((y - rect.top) / rect.height)
    })
  }

  const button = (
    <button
      className={[
        'cue-marker',
        `is-${marker.state}`,
        draggable ? 'is-draggable' : '',
        marker.locked ? 'is-locked' : '',
        marker.review ? 'needs-review' : '',
        offset ? 'is-dragging' : ''
      ].join(' ')}
      style={{
        left: `${marker.anchor.x * 100}%`,
        top: `${marker.anchor.y * 100}%`,
        ...(offset && {
          transform: `translate(calc(-14px + ${offset.dx}px), calc(-50% + ${offset.dy}px))`
        })
      }}
      title={
        marker.review
          ? `${marker.title} (check its position: the script was replaced)`
          : marker.locked && props.onToggleLock
            ? `${marker.title} (locked)`
            : draggable
              ? `${marker.title} (drag to move)`
              : marker.title
      }
      aria-label={`Cue ${marker.label}: ${marker.title}${marker.loop ? ' (loop)' : ''}`}
      data-cue-id={marker.id}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onClick={(event) => {
        event.stopPropagation()
        if (justDragged.current) {
          justDragged.current = false
          return
        }
        props.onClick()
      }}
    >
      <span className="cue-marker-number">{marker.label}</span>
      {marker.title && <span className="cue-marker-name">{marker.title}</span>}
      {marker.loop && (
        <>
          <span className="cue-marker-sep" aria-hidden="true">
            ·
          </span>
          <span className="cue-marker-loop" title="Loops until exited (vamp)">
            <InfinityIcon />
          </span>
        </>
      )}
    </button>
  )

  if (!props.onToggleLock || offset) return button
  return (
    <>
      {button}
      <LockToggle
        locked={!!marker.locked}
        className="marker-lock"
        style={{ left: `${marker.anchor.x * 100}%`, top: `${marker.anchor.y * 100}%` }}
        onToggle={props.onToggleLock}
      />
    </>
  )
}

/**
 * Padlock that fixes an item on the script. Shown on hover in Edit (and always, faintly, when
 * the item is locked). Clicking it never selects or moves the item underneath.
 */
export function LockToggle(props: {
  locked: boolean
  className?: string
  style?: React.CSSProperties
  onToggle(): void
}): React.JSX.Element {
  const label = props.locked ? 'Unlock (allow moving)' : 'Lock in place'
  return (
    <button
      className={`lock-toggle ${props.locked ? 'is-locked' : ''} ${props.className ?? ''}`}
      style={props.style}
      title={label}
      aria-label={label}
      aria-pressed={props.locked}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        props.onToggle()
      }}
    >
      <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <rect x="4.5" y="10.5" width="15" height="10" rx="2" fill="currentColor" />
        <path
          d={props.locked ? 'M8 10.5V7.5a4 4 0 0 1 8 0v3' : 'M8 10.5V7.5a4 4 0 0 1 7.6-1.8'}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    </button>
  )
}

/** Infinity sign drawn as a path so it centres on the text line regardless of the font. */
function InfinityIcon(): React.JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M12 12c-2-2.67-4-4-6-4a4 4 0 1 0 0 8c2 0 4-1.33 6-4Zm0 0c2 2.67 4 4 6 4a4 4 0 0 0 0-8c-2 0-4 1.33-6 4Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}
