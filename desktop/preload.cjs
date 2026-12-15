const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('researchOSDesktop', Object.freeze({
  ...ipcRenderer.sendSync('researchos:language'),
  update: action => ipcRenderer.invoke('researchos:update', action),
  loadCanvas: () => ipcRenderer.sendSync('researchos:load-canvas'),
  saveCanvas: data => ipcRenderer.sendSync('researchos:save-canvas', data),
  setLanguage: language => ipcRenderer.invoke('researchos:set-language', language),
  chooseDirectory: (purpose) => ipcRenderer.invoke('researchos:choose-directory', purpose),
  requestMicrophone: () => ipcRenderer.invoke('researchos:request-microphone'),
}));
