import { useEffect, useRef, useState } from 'react'
import type { Progress } from '../../../shared/api'

/** A task shorter than this never shows a progress card (no flicker on small sessions). */
const SHOW_AFTER_MS = 300

/** Progress card for long tasks run by the main process (checking, importing, exporting). */
export function ProgressOverlay(): React.JSX.Element | null {
  const [progress, setProgress] = useState<Progress | null>(null)
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const unsubscribe = window.api.onProgress((p) => {
      if (p.finished) {
        if (timer.current) clearTimeout(timer.current)
        timer.current = null
        setProgress(null)
        setVisible(false)
        return
      }
      setProgress(p)
      if (!timer.current) timer.current = setTimeout(() => setVisible(true), SHOW_AFTER_MS)
    })
    return () => {
      unsubscribe()
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  if (!visible || !progress) return null
  const ratio = progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0
  const unit = progress.task === 'Exporting session' ? ' MB' : ''
  return (
    <div className="progress-card" role="status" aria-live="polite">
      <div className="progress-text">
        <span className="spinner" aria-hidden="true" />
        <span>{progress.task}…</span>
        <span className="muted">
          {progress.done} / {progress.total}
          {unit}
        </span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  )
}
