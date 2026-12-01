import { useEffect, useState } from 'react'
import type { RecentSession } from '../../../shared/api'
import { formatRelative, shortenPath } from '../session/format'
import type { SessionController } from '../session/useSession'

/** Show a filter box once the recent list is longer than this. */
const FILTER_FROM = 6

/**
 * Start screen: continue the last session, create, open or import one, and the recent list
 * with a few details of each show.
 */
export function SessionsScreen({
  controller
}: {
  controller: SessionController
}): React.JSX.Element {
  const [recent, setRecent] = useState<RecentSession[]>([])
  const [name, setName] = useState('')
  const [filter, setFilter] = useState('')

  useEffect(() => {
    window.api.listRecent().then(setRecent, () => setRecent([]))
  }, [])

  const forget = async (dir: string): Promise<void> => {
    await window.api.forgetRecent(dir)
    setRecent((list) => list.filter((r) => r.dir !== dir))
  }

  const open = (dir: string): void => void controller.run(() => window.api.openSession(dir))
  const create = (): void => {
    const trimmed = name.trim()
    if (trimmed) void controller.run(() => window.api.newSession(trimmed))
  }

  const latest = recent.find((r) => !r.missing) ?? null
  const query = filter.trim().toLowerCase()
  const shown = query
    ? recent.filter((r) => `${r.name} ${r.dir}`.toLowerCase().includes(query))
    : recent

  return (
    <div className="start">
      <section className="start-main">
        {latest ? (
          <div className="continue-card">
            <span className="continue-label">Continue where you left off</span>
            <strong className="continue-name">{latest.name}</strong>
            <span className="muted">{describe(latest)}</span>
            <button className="primary" onClick={() => open(latest.dir)}>
              Open
            </button>
          </div>
        ) : (
          <div className="continue-card is-empty">
            <strong className="continue-name">Welcome to Cue Script</strong>
            <span className="muted">
              Create a session for your show: a script PDF, its music and the cues.
            </span>
          </div>
        )}

        <div className="action-cards">
          <form
            className="action-card"
            onSubmit={(e) => {
              e.preventDefault()
              create()
            }}
          >
            <span className="action-icon" aria-hidden="true">
              +
            </span>
            <strong>New session</strong>
            <input
              aria-label="New session name"
              placeholder="Show name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" disabled={!name.trim()}>
              Create…
            </button>
          </form>
          <button
            className="action-card"
            onClick={() => void controller.run(() => window.api.openSession())}
          >
            <span className="action-icon" aria-hidden="true">
              <FolderIcon />
            </span>
            <strong>Open folder</strong>
            <span className="muted small">Any session folder</span>
          </button>
          <button
            className="action-card"
            onClick={() => void controller.run(() => window.api.importArchive())}
          >
            <span className="action-icon" aria-hidden="true">
              <ImportIcon />
            </span>
            <strong>Import</strong>
            <span className="muted small">A .cueshow file</span>
          </button>
        </div>

        <div className="tips-card">
          <strong>Before a show</strong>
          <ul>
            <li>Test the output with the speaker button at the top right.</li>
            <li>Keep sessions in a local folder, not OneDrive or Dropbox.</li>
            <li>In Show: Space GO · P pause · F fade · Esc stop.</li>
          </ul>
          <button className="link-button" onClick={() => void window.api.openManual()}>
            Open the manual (F1)
          </button>
        </div>
      </section>

      <section className="start-recent">
        <div className="recent-header">
          <h2>Recent</h2>
          {recent.length >= FILTER_FROM && (
            <input
              className="recent-filter"
              aria-label="Filter recent sessions"
              placeholder="Filter"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
        </div>
        {recent.length === 0 && <p className="muted">Sessions you open will appear here.</p>}
        {recent.length > 0 && shown.length === 0 && (
          <p className="muted">No recent session matches “{filter}”.</p>
        )}
        <ul className="recent-list">
          {shown.map((r) => (
            <li key={r.dir} className={r.missing ? 'is-missing' : ''}>
              <button
                className="recent-row"
                disabled={r.missing}
                title={r.dir}
                onClick={() => open(r.dir)}
              >
                <span className="recent-top">
                  <strong>{r.name}</strong>
                  {r.missing ? (
                    <span className="badge is-danger">folder not found</span>
                  ) : r.cloud ? (
                    <span className="badge is-warning">cloud folder</span>
                  ) : (
                    <span className="muted small">{formatRelative(r.openedAt)}</span>
                  )}
                </span>
                <span className="muted small recent-details">
                  {r.missing ? r.dir : `${describe(r)} · ${shortenPath(r.dir)}`}
                </span>
              </button>
              <button
                className="icon"
                title="Remove from list (does not delete anything)"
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

/** "24 cues · 31 tracks · script v3.pdf". */
function describe(r: RecentSession): string {
  const parts: string[] = []
  if (r.cueCount !== undefined) parts.push(`${r.cueCount} cue${r.cueCount === 1 ? '' : 's'}`)
  if (r.trackCount !== undefined)
    parts.push(`${r.trackCount} track${r.trackCount === 1 ? '' : 's'}`)
  if (r.pdfName) parts.push(r.pdfName)
  if (!r.cueCount && !r.trackCount && !r.pdfName && r.openedAt) {
    parts.push(`opened ${formatRelative(r.openedAt)}`)
  }
  return parts.join(' · ')
}

function FolderIcon(): React.JSX.Element {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" />
    </svg>
  )
}

function ImportIcon(): React.JSX.Element {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5" />
      <path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" />
    </svg>
  )
}
