// Thread principale: crea la lynx-view, collega i moduli nativi (audio, condivisione,
// accesso Google) e gli eventi globali. Funziona identico in WKWebView (Mac e iPhone)
// e in un browser.
const view = document.getElementById('app')
const params = new URLSearchParams(location.search)
const standalone = params.get('standalone') !== '0'
// chiave di sessione del motore: arriva dall'app nativa nell'URL, poi la togliamo dalla barra
let engineKey = params.get('k') || ''
try {
  if (engineKey) sessionStorage.setItem('deepKey', engineKey)
  else engineKey = sessionStorage.getItem('deepKey') || ''
} catch {}
if (params.has('k')) {
  params.delete('k')
  history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : '') + location.hash)
}
// ponte verso l'app nativa (se c'è): WKWebView su Mac/iPhone, preload di Electron su Windows
const native = window.webkit?.messageHandlers?.deep ?? window.deepNative

/* ------------------------------------------------------------------ audio */
const audio = new Audio()
window.__audio = audio
audio.preload = 'auto'
audio.crossOrigin = 'anonymous'
let meta = null
const emit = (name, obj) => view.sendGlobalEvent?.(name, [JSON.stringify(obj)])
const state = (s, extra = {}) => emit('deepAudio', { type: 'state', state: s, ...extra })
const ms = navigator.mediaSession

audio.addEventListener('waiting', () => state('loading'))
audio.addEventListener('playing', () => { state('playing'); if (ms) ms.playbackState = 'playing' })
audio.addEventListener('pause', () => { if (!audio.ended) { state('paused'); if (ms) ms.playbackState = 'paused' } })
audio.addEventListener('ended', () => state('ended'))
audio.addEventListener('error', () => state('error', { error: audio.error?.message || 'errore audio' }))
let lastTick = 0
audio.addEventListener('timeupdate', () => {
  const now = Date.now()
  if (now - lastTick < 400) return
  lastTick = now
  const d = Number.isFinite(audio.duration) ? audio.duration : null
  const b = audio.buffered.length ? audio.buffered.end(audio.buffered.length - 1) : 0
  emit('deepAudio', { type: 'progress', position: audio.currentTime, duration: d, buffered: b })
  if (ms && d) { try { ms.setPositionState({ duration: d, position: Math.min(audio.currentTime, d), playbackRate: 1 }) } catch {} }
})

if (ms) {
  const remote = (command, extra = {}) => emit('deepAudio', { type: 'remote', command, ...extra })
  const set = (a, fn) => { try { ms.setActionHandler(a, fn) } catch {} }
  set('play', () => remote('play'))
  set('pause', () => remote('pause'))
  set('nexttrack', () => remote('next'))
  set('previoustrack', () => remote('previous'))
  set('seekto', (d) => remote('seek', { position: d.seekTime }))
}

let fade = null
/* volume chiesto dall'app e guadagno del volume uniforme */
let userVol = 1
let gain = 1
const applyVol = () => { audio.volume = Math.max(0, Math.min(1, userVol * gain)) }
const handlers = {
  load([url, metaJson, autoplay]) {
    try { meta = JSON.parse(metaJson) } catch { meta = {} }
    if (fade) clearInterval(fade)
    userVol = 1
    applyVol()
    audio.src = new URL(url, location.href).href
    state('loading')
    if (ms) {
      ms.metadata = new MediaMetadata({
        title: meta.title || '', artist: meta.artist || '', album: meta.album || '',
        artwork: meta.artwork ? [{ src: meta.artwork, sizes: '512x512' }] : [],
      })
    }
    if (autoplay) audio.play().catch(() => state('paused'))
  },
  play() { audio.play().catch(() => {}) },
  pause() { audio.pause() },
  seek([sec]) { audio.currentTime = sec },
  stop() { audio.pause(); audio.removeAttribute('src'); audio.load(); state('idle') },
  setVolume([v]) { userVol = Math.max(0, Math.min(1, v)); applyVol() },
  setGain([g]) { gain = Math.max(0.1, Math.min(1, g)); if (!fade) applyVol() },
  setCrossfade() {},
  setEq() {},
  fadeOutAndPause([sec]) {
    const start = audio.volume
    const t0 = Date.now()
    if (fade) clearInterval(fade)
    fade = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / (sec * 1000))
      audio.volume = start * (1 - k)
      if (k >= 1) { clearInterval(fade); audio.pause(); audio.volume = start }
    }, 100)
  },
  /* condivisione */
  async share([payload]) {
    let p = {}
    try { p = JSON.parse(payload) } catch {}
    const data = { title: p.title, text: [p.text].filter(Boolean).join('\n') }
    if (navigator.share) { try { await navigator.share(data); return } catch { /* annullato */ } }
    handlers.copy([data.text || p.url || p.title || ''])
  },
  /* card di condivisione disegnata qui (1080×1350), condivisa come immagine + testo */
  async shareCard([payload]) {
    let p = {}
    try { p = JSON.parse(payload) } catch {}
    const text = [p.text, p.url].filter(Boolean).join('\n')
    try {
      const blob = await renderCard(p)
      const file = new File([blob], 'deep.png', { type: 'image/png' })
      const data = { files: [file], text, title: p.title }
      if (navigator.canShare?.(data)) { await navigator.share(data); return }
      if (native) {
        const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob) })
        native.postMessage({ type: 'shareImage', data: b64, text })
        return
      }
    } catch (e) { if (e?.name === 'AbortError') return }
    return handlers.share([JSON.stringify({ title: p.title, text })])
  },
  copy([text]) { navigator.clipboard?.writeText(text).catch(() => {}) },
  openUrl([url]) { if (native) native.postMessage({ type: 'open', url }); else window.open(url, '_blank') },
  shareScreen([title]) { return handlers.share([JSON.stringify({ title, text: title })]) },
  /* accesso Google */
  login() {
    if (!native) return ''
    return new Promise((resolve) => {
      window.__deepLogin = (cookie) => resolve(cookie || '')
      native.postMessage({ type: 'login' })
    })
  },
  logout() { native?.postMessage({ type: 'logout' }) },
}

view.nativeModulesMap = {
  DeepAudio: new URL('modules.js', location.href).href,
  DeepShare: new URL('share-module.js', location.href).href,
  ...(native ? { DeepAuth: new URL('auth-module.js', location.href).href } : {}),
}
view.onNativeModulesCall = (name, data, moduleName) => {
  const fn = handlers[name]
  return fn ? fn(data) : undefined
}

/* ------------------------------------------------- card di condivisione */
let cardFont = null
async function renderCard(p) {
  const W = 1080, H = 1350
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')
  if (!cardFont) {
    try { cardFont = new FontFace('Deep Display Card', 'url(/fonts/deep-display-800.ttf)'); await cardFont.load(); document.fonts.add(cardFont) } catch { cardFont = null }
  }
  const display = cardFont ? '"Deep Display Card"' : '-apple-system, system-ui, sans-serif'
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d)
  const bg = hex(p.bg, '#1a1d26'), deep = hex(p.deep, '#08090c'), accent = hex(p.accent, '#e8c547')
  let g = c.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, bg); g.addColorStop(0.7, deep); g.addColorStop(1, '#050608')
  c.fillStyle = g; c.fillRect(0, 0, W, H)
  g = c.createRadialGradient(W / 2, 360, 0, W / 2, 360, 720)
  g.addColorStop(0, accent + '55'); g.addColorStop(1, accent + '00')
  c.fillStyle = g; c.fillRect(0, 0, W, H)
  const lines = Array.isArray(p.lines) ? p.lines : []
  const size = lines.length ? 520 : 700, left = (W - size) / 2, top = 110
  const shape = () => { c.beginPath(); if (p.round) c.arc(left + size / 2, top + size / 2, size / 2, 0, Math.PI * 2); else c.roundRect(left, top, size, size, 36) }
  c.save(); c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 60; c.shadowOffsetY = 30; c.fillStyle = deep; shape(); c.fill(); c.restore()
  if (p.artwork) {
    try {
      const r = await fetch('/api/art?src=' + encodeURIComponent(p.artwork), { headers: engineKey ? { 'x-deep-key': engineKey } : {} })
      if (r.ok) {
        const img = await createImageBitmap(await r.blob())
        const s = Math.min(img.width, img.height)
        c.save(); shape(); c.clip()
        c.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, left, top, size, size)
        c.restore()
      }
    } catch { /* senza copertina */ }
  }
  const block = (text, font, color, y, maxLines, lh) => {
    if (!text) return y
    c.font = font; c.fillStyle = color
    const words = String(text).split(/\s+/), out = []
    let line = ''
    for (const w of words) {
      const t = line ? line + ' ' + w : w
      if (c.measureText(t).width > W - 180 && line) { out.push(line); line = w } else line = t
    }
    if (line) out.push(line)
    const shown = out.slice(0, maxLines)
    if (out.length > maxLines) { let l = shown[maxLines - 1]; while (c.measureText(l + '…').width > W - 180 && l.length) l = l.slice(0, -1); shown[maxLines - 1] = l + '…' }
    for (const l of shown) { y += lh; c.fillText(l, 90, y) }
    return y
  }
  let y = top + size + 96
  c.font = '700 30px -apple-system, system-ui, sans-serif'; c.fillStyle = accent
  c.letterSpacing = '5px'; c.fillText(String(p.label || '').toUpperCase(), 90, y); c.letterSpacing = '0px'
  y += 8
  y = block(p.title, `${lines.length ? 80 : 96}px ${display}`, '#ffffff', y, 2, lines.length ? 80 : 94)
  y = block(p.subtitle, '40px -apple-system, system-ui, sans-serif', 'rgba(255,255,255,0.7)', y + 8, 1, 50)
  y += 16
  for (const l of lines.slice(0, 5)) y = block(l, '38px -apple-system, system-ui, sans-serif', '#ffffff', y, 1, 52)
  c.fillStyle = '#00d8ff'; c.beginPath(); c.arc(102, H - 92, 12, 0, Math.PI * 2); c.fill()
  c.font = `44px ${display}`; c.fillStyle = '#ffffff'; c.fillText('Deep Music', 130, H - 76)
  return await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('card'))), 'image/png'))
}

/* carattere dei titoli: registrato subito nella pagina (l'interfaccia Lynx è nello stesso documento) */
try {
  const f = new FontFace('Deep Display', 'url(fonts/deep-display-800.ttf)')
  document.fonts.add(f)
  f.load().catch(() => {})
} catch { /* browser senza FontFace */ }

/* ------------------------------------------------------------- avvio */
const dpr = window.devicePixelRatio || 1
const safeTop = Number(params.get('top') || 0)
const safeBottom = Number(params.get('bottom') || 0)
view.globalProps = {
  standalone,
  bridgeUrl: location.origin,
  engineKey,
  safeAreaTop: safeTop || (navigator.platform?.startsWith('iP') ? 47 : 12),
  safeAreaBottom: safeBottom || (navigator.platform?.startsWith('iP') ? 20 : 8),
  winW: window.innerWidth,
  winH: window.innerHeight,
  appVersion: params.get('v') || '',
  link: params.get('link') || '',
}
view.browserConfig = {
  pixelRatio: dpr,
  pixelWidth: Math.round(window.innerWidth * dpr),
  pixelHeight: Math.round(window.innerHeight * dpr),
}
view.setAttribute('url', new URL('main.web.bundle', location.href).href)

/* ---------------------------------------------------- eventi dal sistema */
// Escape / Alt+← = tasto indietro
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || (e.altKey && e.key === 'ArrowLeft')) emit('deepBack', {})
})
// link aperti mentre l'app è già in esecuzione: window.deepOpenLink(url)
window.deepOpenLink = (url) => view.sendGlobalEvent?.('deepLink', [url])
window.deepEvent = (name, obj) => emit(name, obj)

// tastiera a schermo (iPhone/iPad): il viewport visivo si accorcia ma la pagina no
if (window.visualViewport) {
  const vv = window.visualViewport
  let lastKb = 0
  const onVv = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    const h = kb > 80 ? kb : 0
    if (h !== lastKb) {
      lastKb = h
      emit('deepKeyboard', { h })
    }
  }
  vv.addEventListener('resize', onVv)
  vv.addEventListener('scroll', onVv)
}

// finestra ridimensionata: l'app ricalcola il layout (barra laterale / colonna)
let resizeTimer = null
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(() => emit('deepViewport', { w: window.innerWidth, h: window.innerHeight }), 220)
})
