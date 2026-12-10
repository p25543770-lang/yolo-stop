const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mictuner', {
  platform: process.platform,
  version: ipcRenderer.sendSync('mictuner:version'),
  windowAction: (action) => ipcRenderer.send('mictuner:window', action),
  getAppStatus: () => ipcRenderer.invoke('mictuner:status:get'),
  refreshAppStatus: () => ipcRenderer.invoke('mictuner:status:refresh'),
  openReleases: () => ipcRenderer.invoke('mictuner:releases:open'),
  installUpdate: () => ipcRenderer.invoke('mictuner:update:install'),
  openWindowsSoundSettings: () => ipcRenderer.invoke('mictuner:windows:open-sound-settings'),
  openBlackHoleWebsite: () => ipcRenderer.invoke('mictuner:macos:open-blackhole-website'),
  setupDiscordAudio: () => ipcRenderer.invoke('mictuner:discord:setup-audio'),
  createVirtualChannel: () => ipcRenderer.invoke('mictuner:virtual-channel:create'),
  openVirtualChannelInstaller: (installerPath) => ipcRenderer.invoke('mictuner:virtual-channel:open-installer', installerPath),
  onVirtualChannelProgress: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('mictuner:virtual-channel:progress', listener)
    return () => ipcRenderer.removeListener('mictuner:virtual-channel:progress', listener)
  },
  onAppStatus: (callback) => {
    const listener = (_event, status) => callback(status)
    ipcRenderer.on('mictuner:status:changed', listener)
    return () => ipcRenderer.removeListener('mictuner:status:changed', listener)
  },
})
