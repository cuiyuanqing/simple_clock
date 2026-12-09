const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('clock', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSize: (w, h) => ipcRenderer.invoke('settings:set-size', w, h),
  setOpacity: (v) => ipcRenderer.invoke('settings:set-opacity', v),
  setDisplay: (patch) => ipcRenderer.invoke('settings:set-display', patch),
  onDisplayChanged: (cb) => ipcRenderer.on('display:changed', (e, s) => cb(s)),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('clock:set-always-on-top', flag),
  quit: () => ipcRenderer.invoke('app:quit'),
  getAbout: () => ipcRenderer.invoke('about:get'),
  onUpdateStatus: (cb) => ipcRenderer.on('update:status', (e, s) => cb(s)),
  openRepo: () => ipcRenderer.invoke('about:open-repo'),
  installUpdate: () => ipcRenderer.invoke('about:install')
})
