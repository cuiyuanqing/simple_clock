const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, shell } = require('electron')
const path = require('path')
const fs = require('fs')
const updater = require('./updater')
// Disable Chromium's native window occlusion tracker on Windows: when the clock is
// fully covered (e.g. behind the taskbar) Chromium would mark it occluded/hidden and
// freeze rendering, so the time stops updating. Needed for the translucent-taskbar use case.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

// 便携版 exe：配置放在 exe 旁边的 data 目录（可跟着 exe 走）；
// 安装版（NSIS 默认装到 %LOCALAPPDATA%\Programs，可在安装向导中修改）：配置放在程序安装目录，
// 卸载器只删它装过的文件，运行时生成的 settings.json 在卸载/升级/覆盖安装时都会保留
let CONFIG_DIR
if (app.isPackaged) {
  CONFIG_DIR = process.env.PORTABLE_EXECUTABLE_DIR
    ? path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data')
    : path.dirname(app.getPath('exe'))
  app.setPath('userData', CONFIG_DIR)
} else {
  CONFIG_DIR = __dirname
}

const SETTINGS_FILE = path.join(CONFIG_DIR, 'settings.json')
// 升级检测只在安装版（非便携）启用：便携版无法原地覆盖升级
const UPDATER_ENABLED = app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR

const DEFAULTS = { width: 560, height: 190, opacity: 1, alwaysOnTop: true, wrap: false, bgColor: '#101418', fColor: '#e8eef4' }
// 最小尺寸：代码级写死
const MIN_W = 10
const MIN_H = 10

// —— Windows 最小尺寸修复 ——
// Chromium 会给无边框窗口的最小跟踪尺寸强加原生非客户区内边距（实测高约 39px、宽约 32px），
// minWidth/minHeight 与 setMinimumSize 都无法突破。用原生 DLL（native/mintrack.c 编译）
// 在 WM_GETMINMAXINFO 里把 ptMinTrackSize 改回 MIN_W x MIN_H，让 10px 下限真正生效。
// 注意：不能在 JS 里做 WndProc 回调（Electron 主进程重入 V8 会崩溃），必须纯 C 子类化。
let minTrackFix = null
function applyMinTrackFix(win) {
  if (process.platform !== 'win32') return
  try {
    const koffi = require('koffi')
    const dllPath = app.isPackaged
      ? path.join(process.resourcesPath, 'mintrack.dll')
      : path.join(__dirname, '..', 'native', 'mintrack.dll')
    const dll = koffi.load(dllPath)
    minTrackFix = {
      install: dll.func('InstallMinTrackFix', 'void', ['int64', 'int', 'int']),
      remove: dll.func('RemoveMinTrackFix', 'void', ['int64']),
      query: dll.func('IsInstalled', 'int', ['int64'])
    }
    const buf = win.getNativeWindowHandle()
    let hwnd = 0n
    for (let i = 0; i < Math.min(buf.length, 8); i++) hwnd |= BigInt(buf[i]) << BigInt(8 * i)
    minTrackFix.install(hwnd, MIN_W, MIN_H)
    win.on('closed', () => { try { minTrackFix.remove(hwnd) } catch (e) {} })
  } catch (err) {
    console.error('min-track fix failed:', err)
  }
}
function loadSettings() {
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'))
    const s = { ...DEFAULTS }
    if (Number.isFinite(raw.width) && raw.width >= MIN_W) s.width = Math.round(raw.width)
    if (Number.isFinite(raw.height) && raw.height >= MIN_H) s.height = Math.round(raw.height)
    if (Number.isFinite(raw.opacity)) s.opacity = Math.min(1, Math.max(0.05, raw.opacity))
    if (typeof raw.wrap === 'boolean') s.wrap = raw.wrap
    if (typeof raw.bgColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.bgColor)) s.bgColor = raw.bgColor
    if (typeof raw.fColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(raw.fColor)) s.fColor = raw.fColor
    s.alwaysOnTop = raw.alwaysOnTop !== false
    // 上次的窗口位置
    if (Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
      s.x = Math.round(raw.x)
      s.y = Math.round(raw.y)
    }
    return s
  } catch (e) {
    return { ...DEFAULTS }
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true })
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2))
  } catch (e) {}
}

let win = null
let settingsWin = null
let aboutWin = null
let tray = null
let settings = loadSettings()
let quitting = false

function createWindow() {
  const opts = {
    width: settings.width,
    height: settings.height,
    minWidth: MIN_W,
    minHeight: MIN_H,
    frame: false,
    thickFrame: true,
    show: false,
    skipTaskbar: true,
    autoHideMenuBar: true,
    alwaysOnTop: settings.alwaysOnTop,
    title: '中国时间',
    webPreferences: {
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  }
  if (Number.isFinite(settings.x) && Number.isFinite(settings.y)) {
    opts.x = settings.x
    opts.y = settings.y
  }
  win = new BrowserWindow(opts)
  Menu.setApplicationMenu(null)
  win.setAlwaysOnTop(settings.alwaysOnTop, 'screen-saver')
  win.setOpacity(settings.opacity)
  win.setMinimumSize(MIN_W, MIN_H)
  try { applyMinTrackFix(win) } catch (err) { console.error('min-track fix failed:', err) }
  win.setBounds({ x: win.getBounds().x, y: win.getBounds().y, width: settings.width, height: settings.height })
  win.show()
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))

  // 大小和位置记忆：move / resize 防抖 300ms 后保存
  let saveTimer = null
  const saveBounds = () => {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      if (win && !win.isDestroyed()) {
        const b = win.getBounds()
        settings.x = b.x
        settings.y = b.y
        settings.width = b.width
        settings.height = b.height
        saveSettings()
      }
    }, 300)
  }
  win.on('move', saveBounds)
  win.on('resize', saveBounds)

  // 关闭窗口 = 隐藏到托盘，退出走托盘菜单
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => { win = null })
}

function createAboutWindow() {
  if (aboutWin && !aboutWin.isDestroyed()) { aboutWin.focus(); return }
  aboutWin = new BrowserWindow({
    width: 420,
    height: 340,
    resizable: false,
    maximizable: false,
    title: '关于中国时间',
    autoHideMenuBar: true,
    backgroundColor: '#101418',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  aboutWin.setMenuBarVisibility(false)
  aboutWin.loadFile(path.join(__dirname, 'about.html'))
  aboutWin.on('closed', () => { aboutWin = null })
}

function buildTrayMenu() {
  const onTop = !!(win && !win.isDestroyed() && win.isAlwaysOnTop())
  return Menu.buildFromTemplate([
    { label: '设置', click: openSettings },
    { label: '窗口置顶', type: 'checkbox', checked: onTop, click: (item) => toggleOnTop(item.checked) },
    { label: '开机启动', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }) },
    { label: '重置位置', click: () => { if (win && !win.isDestroyed()) { win.center(); win.show() } } },
    { label: '关于我们', click: createAboutWindow },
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
    height: 480,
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
    alwaysOnTop: alive ? win.isAlwaysOnTop() : settings.alwaysOnTop,
    wrap: settings.wrap,
    bgColor: settings.bgColor,
    fColor: settings.fColor
  }
})

ipcMain.handle('settings:set-size', (e, w, h) => {
  w = Math.round(Number(w)); h = Math.round(Number(h))
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < MIN_W || h < MIN_H || w > 8000 || h > 8000) return false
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

ipcMain.handle('settings:set-display', (e, patch) => {
  patch = patch || {}
  if (typeof patch.wrap === 'boolean') settings.wrap = patch.wrap
  if (typeof patch.bgColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(patch.bgColor)) settings.bgColor = patch.bgColor
  if (typeof patch.fColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(patch.fColor)) settings.fColor = patch.fColor
  saveSettings()
  if (win && !win.isDestroyed()) win.webContents.send('display:changed', { wrap: settings.wrap, bgColor: settings.bgColor, fColor: settings.fColor })
  return { wrap: settings.wrap, bgColor: settings.bgColor, fColor: settings.fColor }
})

ipcMain.handle('clock:set-always-on-top', (e, flag) => {
  toggleOnTop(flag)
  return settings.alwaysOnTop
})

ipcMain.handle('app:quit', () => { quitting = true; app.quit() })
ipcMain.handle('about:get', () => ({
  name: '中国时间',
  version: app.getVersion(),
  author: 'cuiyuanqing',
  repo: 'https://github.com/cuiyuanqing/simple_clock',
  updaterEnabled: UPDATER_ENABLED,
  update: updater.getStatus()
}))
ipcMain.handle('about:open-repo', () => { shell.openExternal('https://github.com/cuiyuanqing/simple_clock') })
ipcMain.handle('about:install', () => { updater.install() })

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
    if (UPDATER_ENABLED) updater.init()
    updater.onStatus((s) => {
      if (aboutWin && !aboutWin.isDestroyed()) aboutWin.webContents.send('update:status', s)
    })
    if (process.env.CLOCK_OPEN_ABOUT === '1') createAboutWindow()
  })
}
app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => app.quit())
