import { AudioTestBench } from './components/AudioTestBench'

function App(): React.JSX.Element {
  return (
    <div className="app">
      <header className="topbar">
        <strong>Cue Script</strong>
        <span className="mode">Audio test</span>
      </header>
      <AudioTestBench />
    </div>
  )
}

export default App
