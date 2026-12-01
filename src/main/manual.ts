import { BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'

/**
 * The user manual in its own window. Not modal and not always-on-top: the main window stays
 * usable and can be brought back with a click while the manual is open. One window at most.
 */
let manualWindow: BrowserWindow | null = null

export function openManual(): void {
  if (manualWindow && !manualWindow.isDestroyed()) {
    if (manualWindow.isMinimized()) manualWindow.restore()
    manualWindow.focus()
    return
  }
  const window = new BrowserWindow({
    width: 880,
    height: 820,
    minWidth: 520,
    minHeight: 400,
    title: 'Cue Script — manual',
    backgroundColor: '#0b0b0d',
    autoHideMenuBar: true,
    icon,
    show: false,
    webPreferences: { sandbox: true }
  })
  window.on('ready-to-show', () => window.show())
  window.on('page-title-updated', (event) => event.preventDefault())
  window.on('closed', () => {
    if (manualWindow === window) manualWindow = null
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void window.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/manual.html`)
  } else {
    void window.loadFile(join(__dirname, '../renderer/manual.html'))
  }
  manualWindow = window
}

/** The manual should not keep the app running once the main window is gone. */
export function closeManual(): void {
  if (manualWindow && !manualWindow.isDestroyed()) manualWindow.close()
  manualWindow = null
}
