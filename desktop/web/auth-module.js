export default (_nm, call) => ({
  // callback(cookie) — stringa vuota se annullato
  login: (callback) => { Promise.resolve(call('login', [])).then((c) => callback(c || '')) },
  logout: () => call('logout', []),
})
