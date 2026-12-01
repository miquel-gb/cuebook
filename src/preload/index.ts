import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type CuebookApi, type Progress } from '../shared/api'

const api: CuebookApi = {
  listRecent: () => ipcRenderer.invoke(IPC.listRecent),
  forgetRecent: (dir) => ipcRenderer.invoke(IPC.forgetRecent, dir),

  newSession: (name) => ipcRenderer.invoke(IPC.newSession, name),
  openSession: (dir) => ipcRenderer.invoke(IPC.openSession, dir),
  closeSession: () => ipcRenderer.invoke(IPC.closeSession),
  duplicateSession: (newName) => ipcRenderer.invoke(IPC.duplicateSession, newName),
  exportSession: () => ipcRenderer.invoke(IPC.exportSession),
  importArchive: () => ipcRenderer.invoke(IPC.importArchive),
  pendingArchive: () => ipcRenderer.invoke(IPC.pendingArchive),
  importPendingArchive: () => ipcRenderer.invoke(IPC.importPendingArchive),
  onArchiveOpened: (handler) => {
    const listener = (): void => handler()
    ipcRenderer.on(IPC.archiveOpened, listener)
    return () => ipcRenderer.removeListener(IPC.archiveOpened, listener)
  },

  saveSession: (session) => ipcRenderer.invoke(IPC.saveSession, session),
  saveState: (state) => ipcRenderer.invoke(IPC.saveState, state),

  importTracks: () => ipcRenderer.invoke(IPC.importTracks),
  importPdf: () => ipcRenderer.invoke(IPC.importPdf),
  readMedia: (file) => ipcRenderer.invoke(IPC.readMedia, file),
  checkMedia: () => ipcRenderer.invoke(IPC.checkMedia),
  setShowMode: (on) => ipcRenderer.invoke(IPC.setShowMode, on),
  openManual: () => ipcRenderer.invoke(IPC.openManual),
  getAudioOutput: () => ipcRenderer.invoke(IPC.getAudioOutput),
  setAudioOutput: (output) => ipcRenderer.invoke(IPC.setAudioOutput, output),

  onProgress: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: Progress): void =>
      handler(progress)
    ipcRenderer.on(IPC.progress, listener)
    return () => ipcRenderer.removeListener(IPC.progress, listener)
  },

  onFlushRequest: (handler) => {
    const listener = (): void => {
      handler()
        .catch(() => undefined)
        .finally(() => ipcRenderer.send(IPC.flushDone))
    }
    ipcRenderer.on(IPC.flushRequest, listener)
    return () => ipcRenderer.removeListener(IPC.flushRequest, listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
