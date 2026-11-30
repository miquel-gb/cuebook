import { useEffect, useState } from 'react'
import type { RecentSession } from '../../../shared/api'
import type { SessionController } from '../session/useSession'
import { NameForm } from './NameForm'

/** Start screen: create, open or import a session, or reopen a recent one. */
export function SessionsScreen({
  controller
}: {
  controller: SessionController
}): React.JSX.Element {
  const [recent, setRecent] = useState<RecentSession[]>([])

  useEffect(() => {
    window.api.listRecent().then(setRecent, () => setRecent([]))
  }, [])

  const forget = async (dir: string): Promise<void> => {
    await window.api.forgetRecent(dir)
    setRecent((list) => list.filter((r) => r.dir !== dir))
  }

  return (
    <div className="sessions">
      <section className="sessions-actions">
        <h1>Sessions</h1>
        <NameForm
          label="New session name"
          submitLabel="Create…"
          autoFocus
          onSubmit={(name) => void controller.run(() => window.api.newSession(name))}
        />
        <div className="bench-row">
          <button onClick={() => void controller.run(() => window.api.openSession())}>
            Open folder…
          </button>
          <button onClick={() => void controller.run(() => window.api.importArchive())}>
            Import archive…
          </button>
        </div>
      </section>

      <section className="sessions-recent">
        <h2>Recent</h2>
        {recent.length === 0 && <p className="muted">No recent sessions.</p>}
        <ul>
          {recent.map((r) => (
            <li key={r.dir}>
              <button
                className="recent-open"
                onClick={() => void controller.run(() => window.api.openSession(r.dir))}
              >
                <strong>{r.name}</strong>
                <span className="muted small">{r.dir}</span>
              </button>
              <button
                className="icon"
                title="Remove from list"
                aria-label={`Remove ${r.name} from recent sessions`}
                onClick={() => void forget(r.dir)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
