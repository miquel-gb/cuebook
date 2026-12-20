import { useState } from 'react'
import type { SessionProblem } from '../../../shared/session'
import type { SaveStatus, SessionController } from '../session/useSession'
import { AppLogo } from './AppLogo'
import { NameForm } from './NameForm'
import { OutputSelect } from './OutputSelect'

/**
 * Autosave state. Pending changes count as "saving": they are written half a second after the
 * last edit, so the spinner is always visible long enough to be noticed.
 */
function SaveIndicator({ status }: { status: SaveStatus }): React.JSX.Element {
  if (status === 'error') {
    return <span className="save-status is-error">⚠ Save failed</span>
  }
  if (status === 'unsaved' || status === 'saving') {
    return (
      <span className="save-status is-saving" role="status">
        <span className="spinner" aria-hidden="true" />
        Saving…
      </span>
    )
  }
  return (
    <span className="save-status is-saved" role="status">
      <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M5 12.5l4.5 4.5L19 7.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      All changes saved
    </span>
  )
}

/** Top bar while a session is open: name, save status and session actions. */
export function SessionBar({ controller }: { controller: SessionController }): React.JSX.Element {
  const [duplicating, setDuplicating] = useState(false)
  const [exported, setExported] = useState<string | null>(null)
  const opened = controller.opened!

  const exportSession = async (): Promise<void> => {
    await controller.flush()
    const result = await window.api.exportSession()
    if (result.ok) setExported(result.value)
    else controller.reportError(`Could not export: ${result.error}`)
  }

  return (
    <>
      <header className="topbar">
        <AppLogo />
        <strong>{opened.session.name}</strong>
        <SaveIndicator status={controller.saveStatus} />
        {controller.modified && (
          <span
            className="modified-badge"
            title="The show differs from when it was opened. Changes are saved automatically; Ctrl+Z undoes them."
          >
            Modified since opened
          </span>
        )}
        <div className="mode-switch" role="group" aria-label="Mode">
          {(['edit', 'show'] as const).map((mode) => (
            <button
              key={mode}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              className={opened.state.mode === mode ? 'is-active' : ''}
              aria-pressed={opened.state.mode === mode}
              onClick={() => controller.requestMode(mode)}
            >
              {mode === 'edit' ? 'Edit' : 'Show'}
            </button>
          ))}
        </div>
        <div className="topbar-actions">
          {opened.state.mode === 'show' ? (
            <>
              <label
                className="checkbox follow-script"
                title="After GO, scroll the script to the next cue. Off: the script stays where it is, so you can follow the song."
              >
                <input
                  type="checkbox"
                  tabIndex={-1}
                  checked={opened.state.followScript}
                  onChange={(e) => {
                    const on = e.target.checked
                    controller.updateState((s) => ({ ...s, followScript: on }))
                    e.target.blur() // Keep Space for GO.
                  }}
                />
                Follow script
              </label>
              <OutputSelect />
            </>
          ) : (
            <EditActions
              controller={controller}
              duplicating={duplicating}
              setDuplicating={setDuplicating}
              onExport={() => void exportSession()}
            />
          )}
        </div>
      </header>
      {exported && (
        <div className="notice">
          Exported to {exported}
          <button className="icon" aria-label="Dismiss" onClick={() => setExported(null)}>
            ×
          </button>
        </div>
      )}
      <ProblemList problems={opened.problems} />
    </>
  )
}

function EditActions(props: {
  controller: SessionController
  duplicating: boolean
  setDuplicating(on: boolean): void
  onExport(): void
}): React.JSX.Element {
  const { controller, duplicating, setDuplicating } = props
  const opened = controller.opened!
  return (
    <>
      {duplicating ? (
        <NameForm
          label="Name of the copy"
          submitLabel="Duplicate"
          initialValue={`${opened.session.name} (copy)`}
          autoFocus
          onCancel={() => setDuplicating(false)}
          onSubmit={(name) => {
            setDuplicating(false)
            void controller.run(() => window.api.duplicateSession(name))
          }}
        />
      ) : (
        <button onClick={() => setDuplicating(true)}>Duplicate…</button>
      )}
      <button onClick={props.onExport}>Export…</button>
      <button onClick={() => void window.api.openManual()} title="Open the manual (F1)">
        Manual
      </button>
      <button onClick={() => void controller.close()}>Sessions</button>
    </>
  )
}

function ProblemList({ problems }: { problems: SessionProblem[] }): React.JSX.Element | null {
  const [dismissed, setDismissed] = useState(false)
  if (problems.length === 0 || dismissed) return null
  return (
    <div className="alert problems">
      <ul>
        {problems.map((p, i) => (
          <li key={i}>{describeProblem(p)}</li>
        ))}
      </ul>
      <button className="icon" aria-label="Dismiss" onClick={() => setDismissed(true)}>
        ×
      </button>
    </div>
  )
}

function describeProblem(problem: SessionProblem): string {
  switch (problem.kind) {
    case 'missing-file':
      return `Missing file: ${problem.originalName} (${problem.file})`
    case 'file-changed':
      return `File changed since it was imported: ${problem.originalName}`
    case 'cloud-folder':
      return 'This session is in a cloud-synced folder. Move it to a local folder before a show.'
    case 'restored-from-backup':
      return `session.json was damaged and has been restored from backup ${problem.backup}.`
  }
}
