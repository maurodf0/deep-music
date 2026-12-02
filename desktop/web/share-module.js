export default (_nm, call) => ({
  share: (payload) => call('share', [payload]),
  shareCard: (payload) => call('shareCard', [payload]),
  copy: (text) => call('copy', [text]),
  openUrl: (url) => call('openUrl', [url]),
  background: () => {},
  shareScreen: (title) => call('shareScreen', [title]),
})
