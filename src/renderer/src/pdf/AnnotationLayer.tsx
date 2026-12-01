import { useRef, useState } from 'react'
import { moveAnnotation } from '../../../shared/annotations'
import { HIGHLIGHT_COLORS, type Annotation, type HighlightColor } from '../../../shared/session'
import { LockToggle } from './PdfViewer'

interface AnnotationLayerProps {
  annotations: Annotation[]
  selectedId: string | null
  /** Edit mode: select, drag, edit and delete. Show mode: read-only. */
  editable: boolean
  onSelect?(id: string): void
  onChange?(annotation: Annotation): void
  onDelete?(id: string): void
  /** Edit mode: padlock on each item to fix it in place. */
  onToggleLock?(id: string): void
}

/** Notes and highlights of one page, positioned in % of the page. */
export function AnnotationLayer(props: AnnotationLayerProps): React.JSX.Element {
  // Highlights first so notes are drawn on top of them.
  const ordered = [...props.annotations].sort(
    (a, b) => (a.type === 'highlight' ? 0 : 1) - (b.type === 'highlight' ? 0 : 1)
  )
  return (
    <>
      {ordered.map((annotation) => (
        <AnnotationItem
          key={annotation.id}
          annotation={annotation}
          selected={annotation.id === props.selectedId}
          {...props}
        />
      ))}
    </>
  )
}

function AnnotationItem(
  props: AnnotationLayerProps & { annotation: Annotation; selected: boolean }
): React.JSX.Element {
  const { annotation, selected, editable } = props
  // Position while dragging; committed once on release so a drag is a single change.
  const [dragged, setDragged] = useState<Annotation | null>(null)
  const drag = useRef<{
    x: number
    y: number
    width: number
    height: number
    moved: boolean
  } | null>(null)
  const shown = dragged ?? annotation

  const onPointerDown = (event: React.PointerEvent): void => {
    if (!editable || event.button !== 0) return
    if ((event.target as HTMLElement).closest('textarea, button')) return
    event.stopPropagation()
    props.onSelect?.(annotation.id)
    if (annotation.locked) return // Locked: can be selected and edited, never dragged.
    const page = (event.currentTarget as HTMLElement).closest('.pdf-page') as HTMLElement
    const rect = page.getBoundingClientRect()
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      width: rect.width,
      height: rect.height,
      moved: false
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const lock =
    editable && props.onToggleLock ? (
      <LockToggle
        locked={annotation.locked}
        className="annotation-lock"
        onToggle={() => props.onToggleLock?.(annotation.id)}
      />
    ) : null

  // After a script change, an item placed at a guess can be confirmed where it is.
  const reviewOk =
    editable && selected && shown.review ? (
      <button
        className="review-ok"
        title="The script was replaced and this was placed at a guess"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          props.onChange?.({ ...shown, review: undefined })
        }}
      >
        Position is OK
      </button>
    ) : null

  /** Where the annotation ends up for a pointer at this position. */
  const draggedTo = (event: React.PointerEvent): Annotation | null => {
    const d = drag.current
    if (!d) return null
    if (!d.moved && Math.hypot(event.clientX - d.x, event.clientY - d.y) < 3) return null
    d.moved = true
    return moveAnnotation(
      annotation,
      (event.clientX - d.x) / d.width,
      (event.clientY - d.y) / d.height
    )
  }

  const onPointerMove = (event: React.PointerEvent): void => {
    const next = draggedTo(event)
    if (next) setDragged(next)
  }

  const onPointerUp = (event: React.PointerEvent): void => {
    // Use the release position itself: the last move may not have been rendered yet.
    const final = draggedTo(event)
    if (final) props.onChange?.(final)
    drag.current = null
    setDragged(null)
  }

  const common = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onClick: (event: React.MouseEvent) => event.stopPropagation(),
    'data-annotation-id': annotation.id
  }

  if (shown.type === 'highlight') {
    return (
      <div
        {...common}
        className={[
          'highlight',
          `is-${shown.color}`,
          selected ? 'is-selected' : '',
          editable ? 'is-editable' : '',
          shown.locked ? 'is-locked' : '',
          editable && shown.review ? 'needs-review' : ''
        ].join(' ')}
        style={{
          left: `${shown.x * 100}%`,
          top: `${shown.y * 100}%`,
          width: `${shown.width * 100}%`,
          height: `${shown.height * 100}%`
        }}
      >
        {lock}
        {reviewOk}
        {editable && selected && (
          <div className="annotation-tools" onPointerDown={(e) => e.stopPropagation()}>
            {HIGHLIGHT_COLORS.map((color: HighlightColor) => (
              <button
                key={color}
                className={`swatch is-${color}${shown.color === color ? ' is-active' : ''}`}
                aria-label={`${color} highlight`}
                onClick={(e) => {
                  e.stopPropagation()
                  props.onChange?.({ ...shown, color })
                }}
              />
            ))}
            <button
              className="icon"
              aria-label="Delete highlight"
              onClick={(e) => {
                e.stopPropagation()
                props.onDelete?.(annotation.id)
              }}
            >
              ×
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      {...common}
      className={[
        'note',
        selected ? 'is-selected' : '',
        editable ? 'is-editable' : '',
        shown.locked ? 'is-locked' : '',
        editable && shown.review ? 'needs-review' : ''
      ].join(' ')}
      style={{ left: `${shown.x * 100}%`, top: `${shown.y * 100}%` }}
    >
      {lock}
      {reviewOk}
      {editable && selected ? (
        <>
          <textarea
            autoFocus
            rows={3}
            value={shown.text}
            placeholder="Note…"
            aria-label="Note text"
            onChange={(e) => props.onChange?.({ ...shown, text: e.target.value })}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <button
            className="icon note-delete"
            aria-label="Delete note"
            onClick={(e) => {
              e.stopPropagation()
              props.onDelete?.(annotation.id)
            }}
          >
            ×
          </button>
        </>
      ) : (
        <span className="note-text">{shown.text || 'Empty note'}</span>
      )}
    </div>
  )
}
