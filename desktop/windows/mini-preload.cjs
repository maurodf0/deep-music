// Ponte della mini finestra (desktop/mini.html): comandi verso il processo
// principale e stato del brano in arrivo.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('deepMini', {
  postMessage: (msg) => ipcRenderer.send('deep-mini', msg),
})
ipcRenderer.on('mini-state', (_e, s) => {
  try { window.__mini(s) } catch {}
})
