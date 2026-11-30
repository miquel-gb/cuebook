import { useCallback, useEffect, useRef, useState } from 'react'
import type { OpenedSession, Result } from '../../../shared/api'
import type { Session, SessionState } from '../../../shared/session'
import { getAudioEngine } from '../audio/AudioEngine'

export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'error'

/** Delay after the last edit before writing to disk. */
const AUTOSAVE_DELAY_MS = 500

export interface SessionController {
  opened: OpenedSession | null
  saveStatus: SaveStatus
  /** Last error from any session action, for the UI to show. */
  error: string | null
  clearError(): void
  reportError(message: string): void
  /** Applies a change to the open session and schedules an autosave. */
  update(change: (session: Session) => Session): void
  updateState(change: (state: SessionState) => SessionState): void
  /** Runs a session-level action (open, new, import…) after saving pending changes. */
  run(action: () => Promise<Result<OpenedSession | null>>): Promise<void>
  close(): Promise<void>
  flush(): Promise<void>
}

export function useSession(): SessionController {
  const [opened, setOpened] = useState<OpenedSession | null>(null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved')
  const [error, setError] = useState<string | null>(null)

  const pendingSession = useRef<Session | null>(null)
  const pendingState = useRef<SessionState | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** Saves are chained so they reach the disk in order. */
  const queue = useRef<Promise<void>>(Promise.resolve())

  const flush = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current)
    const session = pendingSession.current
    const state = pendingState.current
    pendingSession.current = null
    pendingState.current = null
    if (!session && !state) return queue.current

    if (session) setSaveStatus('saving')
    queue.current = queue.current.then(async () => {
      if (state) await window.api.saveState(state) // Best effort: UI position only.
      if (!session) return
      const result = await window.api.saveSession(session)
      if (!result.ok) {
        pendingSession.current ??= session // Retry with the next change.
        setSaveStatus('error')
        setError(`Could not save: ${result.error}`)
      } else if (!pendingSession.current) {
        setSaveStatus('saved')
      }
    })
    return queue.current
  }, [])

  const schedule = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), AUTOSAVE_DELAY_MS)
  }, [flush])

  const update = useCallback(
    (change: (session: Session) => Session) => {
      setOpened((prev) => {
        if (!prev) return prev
        const session = change(prev.session)
        pendingSession.current = session
        return { ...prev, session }
      })
      setSaveStatus('unsaved')
      schedule()
    },
    [schedule]
  )

  const updateState = useCallback(
    (change: (state: SessionState) => SessionState) => {
      setOpened((prev) => {
        if (!prev) return prev
        const state = change(prev.state)
        pendingState.current = state
        return { ...prev, state }
      })
      schedule()
    },
    [schedule]
  )

  const run = useCallback(
    async (action: () => Promise<Result<OpenedSession | null>>) => {
      await flush()
      const result = await action()
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (!result.value) return // Cancelled.
      // A newly opened session never plays anything: stop and forget the previous audio.
      getAudioEngine().reset()
      setOpened(result.value)
      setSaveStatus('saved')
      setError(null)
    },
    [flush]
  )

  const close = useCallback(async () => {
    await flush()
    getAudioEngine().reset()
    await window.api.closeSession()
    setOpened(null)
  }, [flush])

  // The main process asks for a flush before the window closes.
  useEffect(() => window.api.onFlushRequest(flush), [flush])

  return {
    opened,
    saveStatus,
    error,
    clearError: () => setError(null),
    reportError: setError,
    update,
    updateState,
    run,
    close,
    flush
  }
}
