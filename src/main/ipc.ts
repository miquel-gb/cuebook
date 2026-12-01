import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  powerSaveBlocker,
  type IpcMainInvokeEvent
} from 'electron'
import { basename, join } from 'node:path'
import { z } from 'zod'
import {
  IPC,
  type OpenedSession,
  type Progress,
  type ProgressFn,
  type Result,
  type SavedOutput
} from '../shared/api'
import {
  ARCHIVE_EXTENSION,
  LEGACY_ARCHIVE_EXTENSIONS,
  StateSchema,
  type Session,
  type SessionState,
  type Track
} from '../shared/session'
import { openManual } from './manual'
import { pendingArchiveName, takePendingArchive } from './openFile'
import { exportArchive, importArchive } from './session/archive'
import { SessionLibrary } from './session/library'
import {
  AUDIO_EXTENSIONS,
  createSession,
  duplicateSession,
  importPdf,
  importTrack,
  openSession,
  pruneUnusedMedia,
  readMedia,
  saveSession,
  saveState
} from './session/store'

/** Folder of the session currently open. The renderer never sends absolute paths for media. */
let currentDir: string | null = null

const library = (): SessionLibrary =>
  new SessionLibrary(join(app.getPath('userData'), 'library.json'))
const defaultParentDir = (): string => join(app.getPath('documents'), 'MyShows')

/** Id of the active power save blocker while in Show mode. */
let showBlocker: number | null = null

export function registerIpc(): void {
  ipcMain.handle(IPC.setShowMode, (_e, on: boolean) => {
    if (on && showBlocker === null) {
      showBlocker = powerSaveBlocker.start('prevent-display-sleep')
    } else if (!on && showBlocker !== null) {
      powerSaveBlocker.stop(showBlocker)
      showBlocker = null
    }
  })

  ipcMain.handle(IPC.checkMedia, (e) =>
    attempt(() =>
      withProgress(e, async (report) => (await openSession(requireSession(), report)).problems)
    )
  )

  ipcMain.handle(IPC.openManual, () => openManual())

  ipcMain.handle(IPC.getAudioOutput, () => library().audioOutput())
  ipcMain.handle(IPC.setAudioOutput, (_e, output: SavedOutput | null) =>
    library().setAudioOutput(output)
  )

  ipcMain.handle(IPC.listRecent, () => library().listRecent())
  ipcMain.handle(IPC.forgetRecent, (_e, dir: string) => library().forget(dir))

  ipcMain.handle(IPC.newSession, (e, name: string) =>
    attempt(async () => {
      const parent = await chooseFolder(e, 'Choose where to create the session')
      if (!parent) return null
      await library().setLastParentDir(parent)
      return activate(e, await createSession(parent, name))
    })
  )

  ipcMain.handle(IPC.openSession, (e, dir?: string) =>
    attempt(async () => {
      const target = dir ?? (await chooseFolder(e, 'Open a session folder'))
      if (!target) return null
      return activate(e, await withProgress(e, (report) => openSession(target, report)))
    })
  )

  ipcMain.handle(IPC.closeSession, (e) => {
    if (currentDir) void pruneUnusedMedia(currentDir).catch(() => undefined)
    currentDir = null
    windowOf(e)?.setTitle('Cuebook')
  })

  ipcMain.handle(IPC.duplicateSession, (e, newName: string) =>
    attempt(async () => activate(e, await duplicateSession(requireSession(), newName)))
  )

  ipcMain.handle(IPC.exportSession, (e) =>
    attempt(async () => {
      const dir = requireSession()
      const window = windowOf(e)
      const options = {
        title: 'Export session',
        defaultPath: join(
          app.getPath('documents'),
          `${dir.split(/[\\/]/).pop()}.${ARCHIVE_EXTENSION}`
        ),
        filters: [{ name: 'Cuebook session', extensions: [ARCHIVE_EXTENSION] }]
      }
      const { canceled, filePath } = window
        ? await dialog.showSaveDialog(window, options)
        : await dialog.showSaveDialog(options)
      if (canceled || !filePath) return null
      await withProgress(e, (report) => exportArchive(dir, filePath, report))
      return filePath
    })
  )

  ipcMain.handle(IPC.importArchive, (e) =>
    attempt(async () => {
      const [archive] = await chooseFiles(e, 'Import session', [
        {
          name: 'Cuebook session',
          extensions: [ARCHIVE_EXTENSION, ...LEGACY_ARCHIVE_EXTENSIONS]
        }
      ])
      if (!archive) return null
      return importInto(e, archive)
    })
  )

  ipcMain.handle(IPC.pendingArchive, () => pendingArchiveName())

  ipcMain.handle(IPC.importPendingArchive, (e) =>
    attempt(async () => {
      const archive = takePendingArchive()
      return archive ? importInto(e, archive) : null
    })
  )

  ipcMain.handle(IPC.saveSession, (_e, session: Session) =>
    attempt(() => saveSession(requireSession(), session))
  )

  ipcMain.handle(IPC.saveState, (_e, state: SessionState) =>
    attempt(() => saveState(requireSession(), StateSchema.parse(state)))
  )

  ipcMain.handle(IPC.importTracks, (e) =>
    attempt(async () => {
      const dir = requireSession()
      const files = await chooseFiles(
        e,
        'Add audio',
        [{ name: 'Audio', extensions: AUDIO_EXTENSIONS.map((x) => x.slice(1)) }],
        true
      )
      const tracks: Track[] = []
      await withProgress(e, async (report) => {
        for (const [i, file] of files.entries()) {
          report({ task: 'Importing audio', done: i, total: files.length })
          tracks.push(await importTrack(dir, file))
        }
      })
      return tracks
    })
  )

  ipcMain.handle(IPC.importPdf, (e) =>
    attempt(async () => {
      const dir = requireSession()
      const [file] = await chooseFiles(e, 'Choose the script PDF', [
        { name: 'PDF', extensions: ['pdf'] }
      ])
      return file ? importPdf(dir, file) : null
    })
  )

  ipcMain.handle(IPC.readMedia, async (_e, file: string) => readMedia(requireSession(), file))
}

/**
 * Before the window closes, give the renderer a moment to write pending changes.
 * Closes anyway after a timeout so a stuck renderer cannot keep the app open.
 */
export function flushBeforeClose(window: BrowserWindow): void {
  let flushed = false
  window.on('close', (event) => {
    if (flushed || !currentDir) return
    event.preventDefault()
    const finish = (): void => {
      if (flushed) return
      flushed = true
      ipcMain.removeListener(IPC.flushDone, onDone)
      window.close()
    }
    const onDone = (e: Electron.IpcMainEvent): void => {
      if (e.sender === window.webContents) finish()
    }
    ipcMain.on(IPC.flushDone, onDone)
    window.webContents.send(IPC.flushRequest)
    setTimeout(finish, 2000)
  })
}

/** Asks where to put the session, then imports the archive there and opens it. */
async function importInto(e: IpcMainInvokeEvent, archive: string): Promise<OpenedSession | null> {
  const parent = await chooseFolder(e, `Choose where to put "${basename(archive)}"`)
  if (!parent) return null
  await library().setLastParentDir(parent)
  return activate(e, await withProgress(e, (report) => importArchive(archive, parent, report)))
}

async function activate(e: IpcMainInvokeEvent, opened: OpenedSession): Promise<OpenedSession> {
  if (currentDir && currentDir !== opened.dir)
    void pruneUnusedMedia(currentDir).catch(() => undefined)
  currentDir = opened.dir
  await library().addRecent(opened.dir, opened.session.name)
  windowOf(e)?.setTitle(`${opened.session.name} — Cuebook`)
  return opened
}

function requireSession(): string {
  if (!currentDir) throw new Error('No session is open')
  return currentDir
}

async function attempt<T>(action: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await action() }
  } catch (err) {
    if (err instanceof z.ZodError)
      return { ok: false, error: `Invalid data:\n${z.prettifyError(err)}` }
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

function windowOf(e: IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(e.sender)
}

async function chooseFolder(e: IpcMainInvokeEvent, title: string): Promise<string | null> {
  const window = windowOf(e)
  const options: Electron.OpenDialogOptions = {
    title,
    defaultPath: (await library().lastParentDir()) ?? defaultParentDir(),
    properties: ['openDirectory', 'createDirectory']
  }
  const { canceled, filePaths } = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options)
  return canceled ? null : (filePaths[0] ?? null)
}

async function chooseFiles(
  e: IpcMainInvokeEvent,
  title: string,
  filters: Electron.FileFilter[],
  multiple = false
): Promise<string[]> {
  const window = windowOf(e)
  const options: Electron.OpenDialogOptions = {
    title,
    filters,
    properties: multiple ? ['openFile', 'multiSelections'] : ['openFile']
  }
  const { canceled, filePaths } = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options)
  return canceled ? [] : filePaths
}

/**
 * Runs a long task while forwarding its progress to the window that asked for it, and always
 * tells the window when the task is over (so the progress display closes even on errors).
 */
async function withProgress<T>(
  e: IpcMainInvokeEvent,
  task: (report: ProgressFn) => Promise<T>
): Promise<T> {
  let last: Progress | null = null
  const send = (progress: Progress): void => {
    if (!e.sender.isDestroyed()) e.sender.send(IPC.progress, progress)
  }
  try {
    return await task((progress) => {
      last = progress
      send(progress)
    })
  } finally {
    if (last) send({ ...(last as Progress), finished: true })
  }
}
