const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('researchOSDesktop', Object.freeze({
  ...ipcRenderer.sendSync('researchos:language'),
  setLanguage: language => ipcRenderer.invoke('researchos:set-language', language),
  chooseDirectory: (purpose) => ipcRenderer.invoke('researchos:choose-directory', purpose),
  requestMicrophone: () => ipcRenderer.invoke('researchos:request-microphone'),
}));
