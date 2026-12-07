const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage } = require('electron')
const path = require('path')
const fs = require('fs')

const SETTINGS_FILE = path.join(__dirname, 'settings.json')
const DEFAULTS = { width: 560, height: 190, opacity: 1, alwaysOnTop: true }

function loadSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'))
    const s = { ...DEFAULTS }
    if (Number.isFinite(raw.width) && raw.width >= 40) s.width = Math.round(raw.width)
    if (Number.isFinite(raw.height) && raw.height >= 24) s.height = Math.round(raw.height)
    if (Number.isFinite(raw.opacity)) s.opacity = Math.min(1, Math.max(0.05, raw.opacity))
    s.alwaysOnTop = raw.alwaysOnTop !== false
    return s
  } catch (e) {
    return { ...DEFAULTS }
  }
}

function saveSettings() {
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)) } catch (e) {}
}

let win = null
let settingsWin = null
let tray = null
let settings = loadSettings()
let quitting = false

function createWindow() {
  win = new BrowserWindow({
    width: settings.width,
    height: settings.height,
    useContentSize: true,
    minWidth: 40,
    minHeight: 24,
    frame: false,
    autoHideMenuBar: true,
    alwaysOnTop: settings.alwaysOnTop,
    title: '中国时间',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  Menu.setApplicationMenu(null)
  win.setAlwaysOnTop(settings.alwaysOnTop, 'screen-saver')
  win.setOpacity(settings.opacity)
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  // 关闭窗口 = 隐藏到托盘，退出走托盘菜单
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => { win = null })
}

function buildTrayMenu() {
  const onTop = !!(win && !win.isDestroyed() && win.isAlwaysOnTop())
  return Menu.buildFromTemplate([
    { label: '设置', click: openSettings },
    { label: '窗口置顶', type: 'checkbox', checked: onTop, click: (item) => toggleOnTop(item.checked) },
    { label: '重置位置', click: () => { if (win && !win.isDestroyed()) { win.center(); win.show() } } },
    { type: 'separator' },
    { label: '退出', click: () => { quitting = true; app.quit() } }
  ])
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png'))
  tray = new Tray(icon)
  tray.setToolTip('中国时间')
  tray.setContextMenu(buildTrayMenu())
}

function toggleOnTop(flag) {
  settings.alwaysOnTop = !!flag
  saveSettings()
  if (win && !win.isDestroyed()) win.setAlwaysOnTop(!!flag, 'screen-saver')
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.focus(); return }
  settingsWin = new BrowserWindow({
    width: 380,
    height: 330,
    useContentSize: true,
    title: '时钟设置',
    autoHideMenuBar: true,
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  settingsWin.setMenuBarVisibility(false)
  settingsWin.loadFile(path.join(__dirname, 'settings.html'))
  settingsWin.on('closed', () => { settingsWin = null })
}

ipcMain.handle('settings:get', () => {
  const alive = win && !win.isDestroyed()
  return {
    width: alive ? win.getContentSize()[0] : settings.width,
    height: alive ? win.getContentSize()[1] : settings.height,
    opacity: alive ? win.getOpacity() : settings.opacity,
    alwaysOnTop: alive ? win.isAlwaysOnTop() : settings.alwaysOnTop
  }
})

ipcMain.handle('settings:set-size', (e, w, h) => {
  w = Math.round(Number(w)); h = Math.round(Number(h))
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 40 || h < 24 || w > 8000 || h > 8000) return false
  settings.width = w; settings.height = h
  saveSettings()
  if (win && !win.isDestroyed()) win.setContentSize(w, h)
  return true
})

ipcMain.handle('settings:set-opacity', (e, v) => {
  v = Number(v)
  if (!Number.isFinite(v)) return false
  v = Math.min(1, Math.max(0.05, v))
  settings.opacity = v
  saveSettings()
  if (win && !win.isDestroyed()) win.setOpacity(v)
  return v
})

ipcMain.handle('clock:set-always-on-top', (e, flag) => {
  toggleOnTop(flag)
  return settings.alwaysOnTop
})

ipcMain.handle('app:quit', () => { quitting = true; app.quit() })

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win && !win.isDestroyed()) { win.show(); win.focus() }
  })
  app.whenReady().then(() => {
    createWindow()
    createTray()
  })
}
app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => app.quit())
