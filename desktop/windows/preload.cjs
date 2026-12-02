// Ponte tra la pagina (desktop/web/shell.js) e il processo principale: stessa
// forma di window.webkit.messageHandlers.deep usata su Mac e iPhone.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('deepNative', {
  postMessage: (msg) => ipcRenderer.send('deep', msg),
})

// Barra del titolo nascosta: una striscia trascinabile in alto (l'app lascia
// libera quell'altezza con safeAreaTop), lasciando i pulsanti di Windows a destra.
window.addEventListener('DOMContentLoaded', () => {
  const bar = document.createElement('div')
  bar.style.cssText = 'position:fixed;top:0;left:0;right:140px;height:34px;-webkit-app-region:drag;z-index:2147483647'
  document.body.appendChild(bar)
})
