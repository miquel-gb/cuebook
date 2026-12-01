import { useEffect } from 'react'
import { startOutputPreference } from './audio/outputPreference'
import { AppLogo } from './components/AppLogo'
import { EditScreen } from './components/EditScreen'
import { OutputSelect } from './components/OutputSelect'
import { LeaveShowDialog } from './components/LeaveShowDialog'
import { ProgressOverlay } from './components/ProgressOverlay'
import { SessionBar } from './components/SessionBar'
import { SessionsScreen } from './components/SessionsScreen'
import { ShowScreen } from './components/ShowScreen'
import { useSession } from './session/useSession'

function App(): React.JSX.Element {
  const controller = useSession()

  // Use the audio output remembered on this computer, and follow it if it reconnects.
  useEffect(() => {
    let stop: (() => void) | null = null
    let cancelled = false
    startOutputPreference().then(
      (s) => (cancelled ? s() : (stop = s)),
      () => undefined
    )
    return () => {
      cancelled = true
      stop?.()
    }
  }, [])

  // F1 opens the manual in its own window, except in Show: a new window would take the
  // keyboard focus, and Space must always reach GO during a performance.
  const inShow = controller.opened?.state.mode === 'show'
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.code !== 'F1' || inShow) return
      event.preventDefault()
      void window.api.openManual()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [inShow])

  // A .cuebook file opened from Windows (double-click) is imported as soon as the app is out of
  // Show: a folder dialog must never appear in the middle of a performance. In Show the file
  // keeps waiting in the main process, and leaving Show picks it up.
  const { run } = controller
  useEffect(() => {
    if (inShow) return
    const importWaiting = (): void =>
      void window.api.pendingArchive().then((name) => {
        if (name) void run(() => window.api.importPendingArchive())
      })
    importWaiting()
    return window.api.onArchiveOpened(importWaiting)
  }, [inShow, run])

  return (
    <div className="app">
      {controller.opened ? (
        <SessionBar controller={controller} />
      ) : (
        <header className="topbar">
          <AppLogo />
          <strong>Cuebook</strong>
          <div className="topbar-actions">
            <OutputSelect />
            <button onClick={() => void window.api.openManual()} title="Open the manual (F1)">
              Manual
            </button>
          </div>
        </header>
      )}
      {controller.error && (
        <div className="alert">
          {controller.error}
          <button className="icon" aria-label="Dismiss" onClick={controller.clearError}>
            ×
          </button>
        </div>
      )}
      <ProgressOverlay />
      {controller.pendingMode && (
        <LeaveShowDialog
          onLeave={controller.confirmModeChange}
          onStay={controller.cancelModeChange}
        />
      )}
      <main className="content">
        {controller.opened ? (
          // Remount per session and mode so view state never leaks between them.
          controller.opened.state.mode === 'show' ? (
            <ShowScreen key={`${controller.opened.dir}:show`} controller={controller} />
          ) : (
            <EditScreen key={`${controller.opened.dir}:edit`} controller={controller} />
          )
        ) : (
          <SessionsScreen controller={controller} />
        )}
      </main>
    </div>
  )
}

export default App
