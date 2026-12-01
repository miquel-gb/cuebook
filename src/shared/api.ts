import type { PdfRef, Session, SessionProblem, SessionState, Track } from './session'

/** IPC results carry errors as data so the UI gets a clean message, not an Electron stack. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export interface OpenedSession {
  dir: string
  session: Session
  state: SessionState
  problems: SessionProblem[]
}

/** Progress of a long task in the main process (checking, importing, exporting). */
export interface Progress {
  /** Short description shown to the user, e.g. "Checking audio files". */
  task: string
  done: number
  total: number
  /** Last message of the task: hide the progress display. */
  finished?: boolean
}

export type ProgressFn = (progress: Progress) => void

export interface SavedOutput {
  id: string
  /** Used to find the device again if Windows gives it a new id. */
  label: string
}

export interface RecentSession {
  dir: string
  name: string
  /** ISO date. */
  openedAt: string
  /** The folder or its session.json is gone. */
  missing?: boolean
  /** The folder is synced by a cloud client (OneDrive, Dropbox…). */
  cloud?: boolean
  cueCount?: number
  trackCount?: number
  /** Original name of the script PDF, if any. */
  pdfName?: string | null
}

/**
 * What the preload script exposes as `window.api`. All file access happens in the main process;
 * the renderer only names files relative to the open session.
 * Methods that show a dialog resolve to `null` when the user cancels.
 */
export interface CuebookApi {
  listRecent(): Promise<RecentSession[]>
  forgetRecent(dir: string): Promise<void>

  newSession(name: string): Promise<Result<OpenedSession | null>>
  /** Without `dir`, asks for a session folder. */
  openSession(dir?: string): Promise<Result<OpenedSession | null>>
  closeSession(): Promise<void>
  duplicateSession(newName: string): Promise<Result<OpenedSession | null>>
  exportSession(): Promise<Result<string | null>>
  importArchive(): Promise<Result<OpenedSession | null>>

  saveSession(session: Session): Promise<Result<void>>
  saveState(state: SessionState): Promise<Result<void>>

  importTracks(): Promise<Result<Track[]>>
  importPdf(): Promise<Result<PdfRef | null>>
  readMedia(file: string): Promise<Uint8Array>
  /** Re-checks that every media file exists and is unchanged. */
  checkMedia(): Promise<Result<SessionProblem[]>>

  /**
   * A .cuebook file opened from Windows (double-click) waits in the main process. This gives
   * its file name, or null when there is none.
   */
  pendingArchive(): Promise<string | null>
  /** Asks where to put the waiting archive, then imports and opens it. */
  importPendingArchive(): Promise<Result<OpenedSession | null>>
  /** A .cuebook file was opened while the app was running. Returns an unsubscribe. */
  onArchiveOpened(handler: () => void): () => void

  /** Opens the user manual in its own window (or brings it to the front). */
  openManual(): Promise<void>

  /** Keeps the display awake while in Show mode. */
  setShowMode(on: boolean): Promise<void>

  /** Audio output remembered on this computer ('' id = system default). */
  getAudioOutput(): Promise<SavedOutput | null>
  setAudioOutput(output: SavedOutput | null): Promise<void>

  /** Progress of long tasks (checking media, importing, exporting). Returns an unsubscribe. */
  onProgress(handler: (progress: Progress) => void): () => void

  /** Main asks the UI to write pending changes before the window closes. */
  onFlushRequest(handler: () => Promise<void>): () => void
}

export const IPC = {
  listRecent: 'library:list-recent',
  forgetRecent: 'library:forget-recent',
  newSession: 'session:new',
  openSession: 'session:open',
  closeSession: 'session:close',
  duplicateSession: 'session:duplicate',
  exportSession: 'session:export',
  importArchive: 'session:import-archive',
  pendingArchive: 'session:pending-archive',
  importPendingArchive: 'session:import-pending-archive',
  archiveOpened: 'app:archive-opened',
  saveSession: 'session:save',
  saveState: 'session:save-state',
  importTracks: 'media:import-tracks',
  importPdf: 'media:import-pdf',
  readMedia: 'media:read',
  checkMedia: 'media:check',
  setShowMode: 'app:set-show-mode',
  openManual: 'app:open-manual',
  getAudioOutput: 'settings:get-audio-output',
  setAudioOutput: 'settings:set-audio-output',
  progress: 'app:progress',
  flushRequest: 'app:flush-request',
  flushDone: 'app:flush-done'
} as const
