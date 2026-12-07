const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('clock', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSize: (w, h) => ipcRenderer.invoke('settings:set-size', w, h),
  setOpacity: (v) => ipcRenderer.invoke('settings:set-opacity', v),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('clock:set-always-on-top', flag),
  quit: () => ipcRenderer.invoke('app:quit')
})
