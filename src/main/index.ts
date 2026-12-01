import { app, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { flushBeforeClose, registerIpc } from './ipc'
import { closeManual } from './manual'

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 810,
    minWidth: 1024,
    minHeight: 576,
    backgroundColor: '#0b0b0d',
    title: 'Cue Script',
    show: false,
    autoHideMenuBar: true,
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow.show())
  // The manual window must not keep the app alive after the main window has gone.
  mainWindow.on('closed', closeManual)
  // The main process sets the title (session name); ignore the page's <title>.
  mainWindow.on('page-title-updated', (event) => event.preventDefault())
  flushBeforeClose(mainWindow)

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // electron-vite serves the renderer with HMR in development.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Lets an automated test run its own instance with separate settings, so it never shares the
// profile (recent sessions, audio output, browser storage) with the copy the user has open.
if (process.env.CUE_SCRIPT_USER_DATA) app.setPath('userData', process.env.CUE_SCRIPT_USER_DATA)

// A show runs without user gestures between cues; never block audio on autoplay policy.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.cuescript.app')

  // F12 opens DevTools in development; Ctrl+R reload is disabled in production.
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerIpc()
  createWindow()
})

app.on('window-all-closed', () => app.quit())
