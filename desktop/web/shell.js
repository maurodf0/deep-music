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

/*
 * iPhone: attività dal vivo (schermata di blocco e Dynamic Island). L'app
 * nativa la disegna con questi dati; la barra avanza da sola, quindi basta
 * avvisarla a ogni cambio di brano, play/pausa e salto.
 */
/*
 * Alcuni m4a di YouTube in WebKit (Mac, iPhone) risultano lunghi il doppio: la
 * barra andrebbe a metà velocità e dopo la fine resterebbe silenzio. Se la
 * durata è circa il doppio di quella del brano, vale quella del brano.
 */
const doubled = () => {
  const want = Number(meta?.duration) || 0
  return want > 0 && Number.isFinite(audio.duration) && Math.abs(audio.duration / want - 2) < 0.1
}
const durationNow = () => (doubled() ? Number(meta.duration) : Number.isFinite(audio.duration) ? audio.duration : null)

/* Mac e Windows: titolo e stato per l'icona nella barra di sistema e la mini finestra */
const isPhone = /iP(hone|ad|od)/.test(navigator.platform)
const nowSync = () => {
  if (!native || isPhone) return
  try {
    native.postMessage({
      type: 'now', title: meta?.title || '', artist: meta?.artist || '', art: meta?.artwork || '',
      playing: !!meta && !audio.paused && !audio.ended,
    })
  } catch {}
}
// comandi dalla barra di sistema e dalla mini finestra
window.deepCommand = (command) => {
  if (command === 'toggle') command = audio.paused ? 'play' : 'pause'
  emit('deepAudio', { type: 'remote', command })
}

const liveSync = () => {
  nowSync()
  if (!native || !meta || !/iP(hone|ad|od)/.test(navigator.platform)) return
  const d = durationNow() ?? (Number(meta.duration) || 0)
  try {
    native.postMessage({
      type: 'live', title: meta.title || '', artist: meta.artist || '', art: meta.artwork || '',
      playing: !audio.paused && !audio.ended, position: audio.currentTime || 0, duration: d,
    })
  } catch {}
}
const liveEnd = () => { nowSync(); try { native?.postMessage({ type: 'liveEnd' }) } catch {} }
// comandi dai pulsanti dell'attività dal vivo
window.deepRemote = (command) => emit('deepAudio', { type: 'remote', command })

/* Blocco silenzioso: il flusso si pianta a metà e l'elemento audio resta in «waiting» senza errore.
   Dopo STALL_MS senza che il buffer avanzi si ricarica lo stesso brano dal punto in cui era (fino a 3 volte).
   Pausa, cambio brano e rete lenta ma viva (il buffer cresce) non fanno scattare niente. */
const STALL_MS = 8000
let stallTimer = null
let stallTries = 0
let stallFrom = 0
/** punto da ritrovare dopo la ricarica; null = nessuna ricarica in corso (un altro brano la annulla) */
let stallAt = null
audio.addEventListener('loadedmetadata', () => { if (stallAt != null) { audio.currentTime = stallAt; stallAt = null } })
const bufEnd = () => (audio.buffered.length ? audio.buffered.end(audio.buffered.length - 1) : 0)
const stallDisarm = () => { clearTimeout(stallTimer); stallTimer = null }
const stallArm = () => {
  stallDisarm()
  const src = audio.src
  const seen = bufEnd()
  // senza nemmeno i metadati (avvio) il browser non mostra ancora cosa arriva: più pazienza
  const wait = audio.readyState === 0 ? STALL_MS * 3 : STALL_MS
  stallTimer = setTimeout(() => {
    stallTimer = null
    if (audio.src !== src || audio.paused || audio.ended || !audio.src) return
    if (audio.readyState >= 3) return // ha ripreso da solo
    if (bufEnd() > seen + 0.5) return stallArm() // arriva qualcosa: lenta ma viva
    // ricarica ferma prima dei metadati: currentTime è 0, vale il punto della ricarica
    const at = stallAt ?? audio.currentTime
    // un blocco più avanti nel brano è un problema nuovo: i tentativi ripartono
    if (at > stallFrom + 15) stallTries = 0
    if (stallTries >= 3) return state('error', { error: 'blocco in caricamento' })
    stallTries++
    stallFrom = at
    stallAt = at
    audio.load()
    // play() subito: se anche la ricarica si pianta, «waiting» fa ripartire il controllo.
    // Il punto si ritrova appena si conosce la durata (vedi loadedmetadata)
    audio.play().catch(() => {})
    state('loading')
  }, wait)
}
audio.addEventListener('waiting', () => { state('loading'); stallArm() })
audio.addEventListener('stalled', () => { if (!audio.paused && audio.readyState < 3) stallArm() })
audio.addEventListener('pause', stallDisarm)
audio.addEventListener('emptied', stallDisarm)
audio.addEventListener('playing', () => { stallDisarm(); if (audio.currentTime > stallFrom + 15) stallTries = 0; state('playing'); if (ms) ms.playbackState = 'playing'; liveSync() })
audio.addEventListener('seeked', () => { if (audio.currentTime < (Number(meta?.duration) || 0)) cutShort = false })
audio.addEventListener('pause', () => { if (!audio.ended && !cutShort) { state('paused'); if (ms) ms.playbackState = 'paused'; liveSync() } })
audio.addEventListener('seeked', liveSync)
audio.addEventListener('durationchange', liveSync)
audio.addEventListener('ended', () => state('ended'))
audio.addEventListener('error', () => state('error', { error: audio.error?.message || 'errore audio' }))
let lastTick = 0
let cutShort = false
audio.addEventListener('timeupdate', () => {
  if (!cutShort && doubled() && audio.currentTime >= Number(meta.duration)) {
    cutShort = true
    audio.pause()
    state('ended')
    return
  }
  const now = Date.now()
  if (now - lastTick < 400) return
  lastTick = now
  const d = durationNow()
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

/*
 * Equalizzatore a 10 bande (Web Audio): filtri, margine e un compressore
 * usato come limitatore. Il grafo si crea solo al primo uso (poi l'audio passa
 * sempre da lì). Su iPhone/iPad no: con Web Audio la musica si ferma quando
 * lo schermo si spegne.
 */
/* volume d'uscita: con l'equalizzatore attivo passa da un nodo (WebKit ignora audio.volume) */
let outVol = 1
const setOut = (v) => {
  outVol = v
  if (eqGraph) { eqGraph.vol.gain.value = v; audio.volume = 1 } else audio.volume = v
}
const EQ_HZ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
const isIOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
let eqGraph = null
/** grafo Web Audio (creato al primo uso: poi l'audio passa sempre da lì) */
function ensureGraph() {
  if (eqGraph) return true
  if (isIOS || !window.AudioContext) return false
  {
    try {
      const ctx = new AudioContext()
      const src = ctx.createMediaElementSource(audio)
      const filters = EQ_HZ.map((hz, i) => {
        const f = ctx.createBiquadFilter()
        f.type = i === 0 ? 'lowshelf' : i === EQ_HZ.length - 1 ? 'highshelf' : 'peaking'
        f.frequency.value = hz
        f.Q.value = 1.1
        return f
      })
      const vol = ctx.createGain()
      const pre = ctx.createGain()
      const lim = ctx.createDynamicsCompressor()
      lim.threshold.value = -1; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.08
      src.connect(vol)
      vol.connect(pre)
      filters.reduce((prev, f) => (prev.connect(f), f), pre).connect(lim)
      lim.connect(ctx.destination)
      // misura del livello per il player che pulsa (non va all'uscita)
      const an = ctx.createAnalyser()
      an.fftSize = 2048
      lim.connect(an)
      eqGraph = { ctx, filters, pre, vol, an }
      setOut(outVol)
      audio.addEventListener('play', () => ctx.resume().catch(() => {}))
    } catch { return false }
  }
  return true
}
function eqApply(gains) {
  const flat = gains.every((g) => !g)
  if (!eqGraph && flat) return
  if (!ensureGraph()) return
  const headroom = Math.max(0, ...gains)
  eqGraph.filters.forEach((f, i) => { f.gain.value = Number(gains[i]) || 0 })
  eqGraph.pre.gain.value = Math.pow(10, -headroom / 20)
  eqGraph.ctx.resume().catch(() => {})
}

/* livello della musica ogni 50 ms: energia totale e dei bassi, come su Android */
let meter = null
function setMeter(on) {
  if (meter) { clearInterval(meter); meter = null }
  if (!on || !ensureGraph()) { emit('deepLevel', { l: 0, b: 0 }); return }
  const an = eqGraph.an
  const buf = new Float32Array(an.fftSize)
  const alpha = (2 * Math.PI * 140) / eqGraph.ctx.sampleRate
  let level = 0, bass = 0
  const norm = (rms, boost = 0) => (rms <= 1e-6 ? 0 : Math.max(0, Math.min(1, (20 * Math.log10(rms) + boost + 50) / 50)))
  meter = setInterval(() => {
    an.getFloatTimeDomainData(buf)
    let s = 0, sb = 0, lp = 0
    for (let i = 0; i < buf.length; i++) { const x = buf[i]; lp += alpha * (x - lp); s += x * x; sb += lp * lp }
    const l = audio.paused ? 0 : norm(Math.sqrt(s / buf.length))
    const b = audio.paused ? 0 : norm(Math.sqrt(sb / buf.length), 6)
    level += (l - level) * (l > level ? 0.6 : 0.18)
    bass += (b - bass) * (b > bass ? 0.7 : 0.2)
    emit('deepLevel', { l: +level.toFixed(3), b: +bass.toFixed(3) })
  }, 50)
}

let fade = null
/* volume chiesto dall'app e guadagno del volume uniforme */
let userVol = 1
let gain = 1
const applyVol = () => setOut(Math.max(0, Math.min(1, userVol * gain)))
const handlers = {
  load([url, metaJson, autoplay]) {
    try { meta = JSON.parse(metaJson) } catch { meta = {} }
    if (fade) clearInterval(fade)
    userVol = 1
    applyVol()
    cutShort = false
    stallTries = 0; stallFrom = 0; stallAt = null
    audio.src = new URL(url, location.href).href
    state('loading')
    if (ms) {
      ms.metadata = new MediaMetadata({
        title: meta.title || '', artist: meta.artist || '', album: meta.album || '',
        artwork: meta.artwork ? [{ src: meta.artwork, sizes: '512x512' }] : [],
      })
    }
    liveSync()
    if (autoplay) { audio.play().catch(() => state('paused')); stallArm() }
  },
  play() { audio.play().catch(() => {}) },
  pause() { audio.pause() },
  seek([sec]) { audio.currentTime = sec },
  stop() { meta = null; liveEnd(); audio.pause(); audio.removeAttribute('src'); audio.load(); state('idle') },
  setVolume([v]) { userVol = Math.max(0, Math.min(1, v)); applyVol() },
  setGain([g]) { gain = Math.max(0.1, Math.min(1, g)); if (!fade) applyVol() },
  setCrossfade() {},
  setEq() {},
  setVisualizer([on]) { setMeter(!!on) },
  setEqBands([json]) {
    try { eqApply(JSON.parse(json).map((g) => Math.max(-12, Math.min(12, Number(g) || 0)))) } catch { /* valori non validi */ }
  },
  fadeOutAndPause([sec]) {
    const start = outVol
    const t0 = Date.now()
    if (fade) clearInterval(fade)
    fade = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / (sec * 1000))
      setOut(start * (1 - k))
      if (k >= 1) { clearInterval(fade); audio.pause(); setOut(start) }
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
  /* file: libreria di altri servizi e copie di sicurezza */
  pickFile() {
    return new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.zip,.json,.csv'
      input.addEventListener('cancel', () => resolve(''))
      input.addEventListener('change', async () => {
        const f = input.files?.[0]
        if (!f) return resolve('')
        try {
          const r = await fetch(`/api/files/open?name=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'x-deep-key': engineKey }, body: f })
          resolve(await r.text())
        } catch { resolve('{"error":"File non leggibile"}') }
      })
      input.click()
    })
  },
  async saveFile([name]) {
    const r = await fetch('/api/backup', { headers: { 'x-deep-key': engineKey } })
    if (!r.ok) return ''
    const blob = new Blob([await r.text()], { type: 'application/json' })
    // iPhone: foglio di condivisione («Salva su File»)
    const file = new File([blob], name, { type: 'application/json' })
    if (isIOS && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return 'ok' } catch { return '' }
    }
    // Mac: il pannello di salvataggio lo apre l'app
    if (native && window.webkit) {
      native.postMessage({ type: 'saveFile', name, text: await blob.text() })
      return 'ok'
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    return 'ok'
  },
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
  DeepFiles: new URL('files-module.js', location.href).href,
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
// Mouse e trackpad: le icone sono <img> e il browser le trascina se il puntatore si sposta di
// qualche pixel durante il clic (pointercancel, nessun click: play/pausa e gli altri pulsanti
// sembravano morti). Il trascinamento nativo non serve mai, quindi lo si spegne ovunque.
window.addEventListener('dragstart', (e) => e.preventDefault(), true)


/*
 * Barre di avanzamento (e volume, equalizzatore): il trascinamento si segue qui,
 * anche quando il puntatore esce dalla barra mentre il tasto è premuto.
 */
{
  let bar = null
  const send = (phase, e) => {
    const r = bar.el.getBoundingClientRect()
    const ratio = r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0
    emit('deepScrub', { id: bar.el.id, phase, ratio })
  }
  window.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || bar) return
    const el = e.composedPath().find((n) => n.classList?.contains('slider-hit') || n.classList?.contains('wf-hit'))
    if (!el?.id) return
    bar = { el, pointer: e.pointerId }
    send('start', e)
  }, true)
  for (const [type, phase] of [['pointermove', 'move'], ['pointerup', 'end'], ['pointercancel', 'cancel']]) {
    window.addEventListener(type, (e) => {
      if (!bar || e.pointerId !== bar.pointer) return
      send(phase, e)
      if (phase !== 'move') bar = null
    }, true)
  }
  window.addEventListener('blur', () => {
    if (bar) emit('deepScrub', { id: bar.el.id, phase: 'cancel' })
    bar = null
  })
}

/*
 * Hover (Mac e Windows): i pulsanti Lynx non hanno uno stato «sopra», quindi il velo si
 * aggiunge qui, nello stile della pagina. Vale per le icone con etichetta (accessibility-element)
 * e per le classi dei controlli che si toccano; il più interno vince (niente doppio velo).
 * Sparisce su touch (la regola è solo per mouse e trackpad).
 */
{
  const TAP = '[accessibility-element="true"],.back-btn,.browse-tile,.bs-btn,.bs-play,.cp-artist,.cp-bm-row,.cp-bm-x,.cp-desc,.cp-edit-ok,.cp-follow-chip,.cp-shared,.cr-row,.db-icon,.db-left,.db-play,.dnp-artist,.dnp-btn,.dnp-info-v,.dnp-line,.dnp-link,.dnp-tab,.ds-chip,.ds-go,.dv-code-card,.dv-link,.dvs-dev,.dvs-tap,.edit-arrow,.edit-eye,.edit-mood,.edit-reset,.eqs-chip,.fh-card,.fh-head,.filter-chip,.fr-join-btn,.fr-row,.fr-x,.hero2,.hero2-play,.home-avatar,.home-edit-hint,.home-more,.imp-go,.imp-round,.imp-tab,.lib-bm-x,.lib-gcard,.lib-import,.lib-more,.lib-new,.lib-row,.lib-search-x,.lib-smart-card,.lib-sort-chip,.lyr-hit,.m3-button,.m3-chip,.m3-group-item,.m3-icon-button,.media-card,.mood-chip,.mood-pin,.pe-chip,.pe-color,.pe-pick,.ph-back,.pressable,.q-btn,.qa-head,.qa-tile,.rec-btn,.recent-chip,.resume,.resume-x,.sb-item,.search-clear,.search-hear,.set-about-ver,.set-acc,.set-btn,.set-chip,.set-google,.set-guide,.set-hid-x,.set-more,.set-nav,.set-row,.share-action,.share-seg-b,.sheet-item,.sp-del,.sq-x,.st-album,.st-badges-link,.st-rank,.st-song,.st-spot,.st-wrapped,.state-btn,.state-settings,.suggest-row,.sv-star,.tg-act,.tg-cast,.tg-code-card,.tg-cta,.tg-leave,.tg-react,.tg-say-btn,.toast-act,.top-result,.track-more,.track-row,.upd-cta,.upd-later,.us-refresh,.ap2-item--tap,.ap2-swatch-cell,.bl-join-btn,.np-pick-x,.pe-art'
  const css = document.createElement('style')
  css.textContent = `.slider-hit, .wf-hit { touch-action: none; cursor: pointer; }
  @media (hover: hover) and (pointer: fine) {
    :is(${TAP}):hover:not(:has(:is(${TAP}):hover))::after {
      content: ''; position: absolute; left: 0; top: 0; right: 0; bottom: 0;
      border-radius: inherit; background: rgba(140, 140, 150, 0.22); pointer-events: none;
    }
  }`
  const attach = () => {
    const r = view.shadowRoot
    if (r) r.appendChild(css)
    else requestAnimationFrame(attach)
  }
  attach()
}

// Escape / Alt+← = tasto indietro
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' || (e.altKey && e.key === 'ArrowLeft')) return emit('deepBack', {})
  // scorciatoie del player (Mac e Windows): Spazio play/pausa, Ctrl/Cmd + ←/→ indietro/avanti
  const typing = e.composedPath().some((n) => n.nodeType === 1 && /^(input|textarea|x-input|x-textarea)$/i.test(n.localName || '') || n.isContentEditable)
  if (typing || e.repeat) return
  if (e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); emit('deepAudio', { type: 'remote', command: 'toggle' }) }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowRight') { e.preventDefault(); emit('deepAudio', { type: 'remote', command: 'next' }) }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowLeft') { e.preventDefault(); emit('deepAudio', { type: 'remote', command: 'previous' }) }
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
