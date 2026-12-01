import { useCallback, useEffect, useRef, useState } from 'react'
import type { OpenedSession, Result } from '../../../shared/api'
import {
  emptyHistory,
  recordChange,
  redo as redoHistory,
  undo as undoHistory,
  type History
} from '../../../shared/history'
import type { Mode, Session, SessionState } from '../../../shared/session'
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
  /** Applies a change to the open session and schedules an autosave. Undoable. */
  update(change: (session: Session) => Session): void
  /** UI position (page, zoom, selection, mode). Not part of undo. */
  updateState(change: (state: SessionState) => SessionState): void
  undo(): void
  redo(): void
  canUndo: boolean
  canRedo: boolean
  /** The show differs from how it was when the session was opened (saved or not). */
  modified: boolean
  /**
   * Switches between Edit and Show. Leaving Show asks for confirmation first: the change waits
   * in `pendingMode` until `confirmModeChange` or `cancelModeChange`.
   */
  requestMode(mode: Mode): void
  pendingMode: Mode | null
  confirmModeChange(): void
  cancelModeChange(): void
  /** Runs a session-level action (open, new, import…) after saving pending changes. */
  run(action: () => Promise<Result<OpenedSession | null>>): Promise<void>
  close(): Promise<void>
  flush(): Promise<void>
}

export function useSession(): SessionController {
  const [opened, setOpened] = useState<OpenedSession | null>(null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved')
  const [error, setError] = useState<string | null>(null)
  const [historySize, setHistorySize] = useState({ undo: 0, redo: 0 })
  const [modified, setModified] = useState(false)
  const [pendingMode, setPendingMode] = useState<Mode | null>(null)
  /** The show as it was when the session was opened, to tell whether it has been modified. */
  const baseline = useRef('')

  /**
   * The open session as of the latest change. Changes are computed from this ref, not inside
   * setState updaters, so recording history never runs twice (React may call updaters twice).
   */
  const current = useRef<OpenedSession | null>(null)
  const history = useRef<History<Session>>(emptyHistory())

  const pendingSession = useRef<Session | null>(null)
  const pendingState = useRef<SessionState | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** Saves are chained so they reach the disk in order. */
  const queue = useRef<Promise<void>>(Promise.resolve())

  const commit = useCallback((next: OpenedSession | null) => {
    current.current = next
    setOpened(next)
    setHistorySize({ undo: history.current.past.length, redo: history.current.future.length })
  }, [])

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

  /** Shows a new version of the session and queues it for saving. */
  const applySession = useCallback(
    (session: Session) => {
      const prev = current.current
      if (!prev) return
      pendingSession.current = session
      setModified(JSON.stringify(session) !== baseline.current)
      commit({ ...prev, session })
      setSaveStatus('unsaved')
      schedule()
    },
    [commit, schedule]
  )

  const update = useCallback(
    (change: (session: Session) => Session) => {
      const prev = current.current
      if (!prev) return
      const session = change(prev.session)
      if (session === prev.session) return
      history.current = recordChange(history.current, prev.session, Date.now())
      applySession(session)
    },
    [applySession]
  )

  const undo = useCallback(() => {
    const prev = current.current
    const step = prev && undoHistory(history.current, prev.session)
    if (!step) return
    history.current = step.history
    applySession(step.value)
  }, [applySession])

  const redo = useCallback(() => {
    const prev = current.current
    const step = prev && redoHistory(history.current, prev.session)
    if (!step) return
    history.current = step.history
    applySession(step.value)
  }, [applySession])

  const updateState = useCallback(
    (change: (state: SessionState) => SessionState) => {
      const prev = current.current
      if (!prev) return
      const state = change(prev.state)
      if (state === prev.state) return
      pendingState.current = state
      commit({ ...prev, state })
      schedule()
    },
    [commit, schedule]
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
      history.current = emptyHistory()
      baseline.current = JSON.stringify(result.value.session)
      setModified(false)
      setPendingMode(null)
      // Always open in Edit (page and selected cue are still restored).
      const opened = result.value
      if (opened.state.mode !== 'edit') {
        const state = { ...opened.state, mode: 'edit' as const }
        pendingState.current = state
        commit({ ...opened, state })
        schedule()
      } else {
        commit(opened)
      }
      setSaveStatus('saved')
      setError(null)
    },
    [flush, commit, schedule]
  )

  const setMode = useCallback(
    (mode: Mode) => updateState((s) => (s.mode === mode ? s : { ...s, mode })),
    [updateState]
  )

  const requestMode = useCallback(
    (mode: Mode) => {
      const from = current.current?.state.mode
      if (from === mode) return
      if (from === 'show')
        setPendingMode(mode) // Leaving Show: confirm first.
      else setMode(mode)
    },
    [setMode]
  )

  const confirmModeChange = useCallback(() => {
    if (!pendingMode) return
    // Leaving Show ends the performance view: fade out anything still sounding.
    getAudioEngine().fadeOut()
    setMode(pendingMode)
    setPendingMode(null)
  }, [pendingMode, setMode])

  const cancelModeChange = useCallback(() => setPendingMode(null), [])

  const close = useCallback(async () => {
    await flush()
    getAudioEngine().reset()
    await window.api.closeSession()
    history.current = emptyHistory()
    setModified(false)
    setPendingMode(null)
    commit(null)
  }, [flush, commit])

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
    undo,
    redo,
    canUndo: historySize.undo > 0,
    canRedo: historySize.redo > 0,
    modified,
    requestMode,
    pendingMode,
    confirmModeChange,
    cancelModeChange,
    run,
    close,
    flush
  }
}
