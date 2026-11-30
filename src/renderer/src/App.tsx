import { AudioTestBench } from './components/AudioTestBench'
import { SessionBar } from './components/SessionBar'
import { SessionsScreen } from './components/SessionsScreen'
import { useSession, type SessionController } from './session/useSession'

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
          <SessionContent controller={controller} />
        ) : (
          <SessionsScreen controller={controller} />
        )}
      </main>
    </div>
  )
}

/** Temporary content of an open session until the PDF viewer and cue editor exist. */
function SessionContent({ controller }: { controller: SessionController }): React.JSX.Element {
  const { session } = controller.opened!

  const addTracks = async (): Promise<void> => {
    const result = await window.api.importTracks()
    if (!result.ok) return controller.reportError(result.error)
    if (result.value.length === 0) return
    controller.update((s) => ({ ...s, tracks: [...s.tracks, ...result.value] }))
  }

  const choosePdf = async (): Promise<void> => {
    const result = await window.api.importPdf()
    if (!result.ok) return controller.reportError(result.error)
    const pdf = result.value
    if (pdf) controller.update((s) => ({ ...s, pdf }))
  }

  return (
    <div className="session-content">
      <div className="script-row">
        <span className="muted">Script:</span>
        <span>{session.pdf ? session.pdf.originalName : 'No PDF yet'}</span>
        <button onClick={() => void choosePdf()}>
          {session.pdf ? 'Replace PDF…' : 'Choose PDF…'}
        </button>
      </div>
      <AudioTestBench tracks={session.tracks} onAddTracks={() => void addTracks()} />
    </div>
  )
}

export default App
