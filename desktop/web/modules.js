// Moduli nativi lato "worker" di Lynx for Web. Ogni metodo gira nel worker e
// inoltra la chiamata al thread principale (shell.js) tramite `call`.
// Vedi docs/native-audio.md: stessa interfaccia dei moduli Android.
const mk = (names) => (_nm, call) => Object.fromEntries(names.map((n) => [n, (...args) => call(n, args)]))

export default mk(['load', 'play', 'pause', 'seek', 'stop', 'setVolume', 'setGain', 'setCrossfade', 'setEq', 'setEqBands', 'setVisualizer', 'fadeOutAndPause'])
