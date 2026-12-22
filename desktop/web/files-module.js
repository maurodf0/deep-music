// File scelti dall'utente: stessa interfaccia di DeepFilesModule (Android).
export default (_nm, call) => ({
  pick: (cb) => { Promise.resolve(call('pickFile', [])).then((r) => cb(r || ''), () => cb('')) },
  // qui importInBackground manca: basta lasciare aperta l'app
  save: (name, cb) => { Promise.resolve(call('saveFile', [name])).then((r) => cb(r || ''), () => cb('')) },
})
