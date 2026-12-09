// GitHub release update checker (installed builds only).
// Uses electron-updater with the github provider configured in package.json
// (build.publish). Checks on startup and every 10 minutes; any network error
// is silent (the next timer tick retries) so the clock never breaks on it.
const { autoUpdater } = require('electron-updater')

const state = { phase: 'idle', version: null, percent: null, message: null }
const listeners = new Set()

function setStatus(patch) {
  Object.assign(state, patch)
  for (const l of Array.from(listeners)) {
    try { l({ ...state }) } catch (e) {}
  }
}

function init() {
  autoUpdater.logger = console
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => setStatus({ phase: 'checking' }))
  autoUpdater.on('update-available', (info) => setStatus({ phase: 'available', version: info.version }))
  autoUpdater.on('update-not-available', (info) => setStatus({ phase: 'latest', version: info.version }))
  autoUpdater.on('download-progress', (p) => setStatus({ phase: 'downloading', percent: Math.round(p.percent || 0) }))
  autoUpdater.on('update-downloaded', (info) => setStatus({ phase: 'downloaded', version: info.version }))
  autoUpdater.on('error', (err) => {
    setStatus({ phase: 'error', message: String((err && err.message) || err).slice(0, 200) })
  })
  const check = () => { autoUpdater.checkForUpdates().catch(() => {}) }
  check()
  setInterval(check, 10 * 60 * 1000)
}

function install() {
  try { autoUpdater.quitAndInstall() } catch (e) {}
}

module.exports = {
  init,
  install,
  getStatus: () => ({ ...state }),
  onStatus: (l) => { listeners.add(l); return () => listeners.delete(l) }
}
