import { EditScreen } from './components/EditScreen'
import { SessionBar } from './components/SessionBar'
import { SessionsScreen } from './components/SessionsScreen'
import { ShowScreen } from './components/ShowScreen'
import { useSession } from './session/useSession'

function App(): React.JSX.Element {
  const controller = useSession()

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
