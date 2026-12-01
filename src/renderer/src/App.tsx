import { useEffect } from 'react'
import { startOutputPreference } from './audio/outputPreference'
import { EditScreen } from './components/EditScreen'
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

  return (
    <div className="app">
      {controller.opened ? (
        <SessionBar controller={controller} />
      ) : (
        <header className="topbar">
          <strong>Cue Script</strong>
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
