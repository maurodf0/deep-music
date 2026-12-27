// Deep Music per Windows: finestra Electron + motore Deep (bridge.mjs) avviato
// come processo figlio con il Node di Electron. Stessa interfaccia del Mac
// (desktop/web), servita dal motore su http://127.0.0.1:<porta>/app/.
const { app, BrowserWindow, Menu, Notification, Tray, clipboard, ipcMain, nativeImage, safeStorage, screen, session, shell } = require('electron')
const { spawn } = require('node:child_process')
const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const net = require('node:net')
const path = require('node:path')

let quitting = false
const PROTOCOL = 'deepmusic'
const TITLE_H = 34
const CHROME_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`

if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}
app.setAppUserModelId('com.deep.music.windows')
if (process.defaultApp) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])])
else app.setAsDefaultProtocolClient(PROTOCOL)

const resources = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'res')
const linkFrom = (argv) => argv.find((a) => a.startsWith(`${PROTOCOL}://`) || a.startsWith('https://music.youtube.com/'))

let win = null
let engine = null
let port = 0
let loaded = false
let pendingLink = linkFrom(process.argv) ?? null
const sessionKey = crypto.randomBytes(24).toString('hex')

/* ------------------------------------------------------------ chiavi */
/** Chiave che cifra le credenziali del motore: protetta da DPAPI (safeStorage), resta su questo PC. */
function secretKey() {
  const file = path.join(app.getPath('userData'), 'secret.bin')
  const canEncrypt = safeStorage.isEncryptionAvailable()
  try {
    const raw = fs.readFileSync(file)
    return canEncrypt ? safeStorage.decryptString(raw) : raw.toString('utf8')
  } catch {
    const key = crypto.randomBytes(32).toString('hex')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, canEncrypt ? safeStorage.encryptString(key) : Buffer.from(key))
    return key
  }
}

/* ------------------------------------------------------------- motore */
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer()
    s.once('error', reject)
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port
      s.close(() => resolve(p))
    })
  })
}

function startEngine() {
  const dir = path.join(resources, 'engine')
  const data = app.getPath('userData')
  // registro del motore (solo errori): senza, su Windows non si vedrebbe perché la musica non parte
  let log = 'ignore'
  try {
    const file = path.join(data, 'engine.log')
    if (fs.existsSync(file) && fs.statSync(file).size > 512 * 1024) fs.renameSync(file, `${file}.old`)
    fs.mkdirSync(data, { recursive: true })
    log = fs.openSync(file, 'a')
  } catch {
    /* senza registro si va avanti lo stesso */
  }
  engine = spawn(process.execPath, ['--max-http-header-size=65536', path.join(dir, 'engine-main.mjs'), data, path.join(resources, 'web'), Intl.DateTimeFormat().resolvedOptions().timeZone], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(port), DEEP_SECRETS: 'stdin' },
    stdio: ['pipe', 'ignore', app.isPackaged ? log : 'inherit'],
    windowsHide: true,
  })
  // chiavi su stdin: non compaiono nell'ambiente del processo
  engine.stdin.end(JSON.stringify({ engineKey: sessionKey, secretKey: secretKey() }) + '\n')
  engine.on('exit', (code) => {
    engine = null
    if (!quitting) console.error(`[deep] motore terminato (${code})`)
  })
}

function waitForEngine(tries = 200) {
  return new Promise((resolve) => {
    const once = (n) => {
      const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: 1000 }, (res) => {
        let body = ''
        res.on('data', (d) => (body += d))
        res.on('end', () => (body.includes('ok') ? resolve(true) : retry(n)))
      })
      req.on('error', () => retry(n))
      req.on('timeout', () => req.destroy())
    }
    const retry = (n) => (n <= 0 ? resolve(false) : setTimeout(() => once(n - 1), 150))
    once(tries)
  })
}

/* ------------------------------------------------------------ finestra */
function appUrl() {
  const q = new URLSearchParams({ standalone: '1', k: sessionKey, v: app.getVersion(), top: String(TITLE_H), bottom: '0' })
  if (pendingLink) {
    q.set('link', pendingLink)
    pendingLink = null
  }
  return `http://127.0.0.1:${port}/app/?${q}`
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 600,
    backgroundColor: '#08080b',
    title: 'Deep Music',
    icon: path.join(resources, 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#e6e6ea', height: TITLE_H },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
    },
  })
  win.once('ready-to-show', () => win.show())
  win.webContents.on('did-finish-load', () => (loaded = true))
  // link esterni nel browser, l'app resta sulla sua origine
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(`http://127.0.0.1:${port}/`)) {
      e.preventDefault()
      if (/^https?:/.test(url)) void shell.openExternal(url)
    }
  })
  win.on('closed', () => (win = null))
  // «×» con la musica in riproduzione: la finestra sparisce, la musica continua
  // e i comandi restano nell'icona vicino all'orologio. In pausa si chiude e basta.
  win.on('close', (e) => {
    if (quitting) return
    if (now.playing) {
      e.preventDefault()
      win.hide()
      ensureTray()
      if (!toldTray) {
        toldTray = true
        new Notification({ title: 'Deep Music continua a suonare', body: 'Trovi i comandi nell\u2019icona vicino all\u2019orologio. Per chiudere davvero: tasto destro sull\u2019icona, poi Esci.' }).show()
      }
    } else {
      quitting = true
      app.quit()
    }
  })
}

/* ------------------------- icona nella barra di sistema e mini finestra */
let now = { title: '', artist: '', art: '', playing: false }
let tray = null
let mini = null
let toldTray = false

const command = (c) => void win?.webContents.executeJavaScript(`window.deepCommand && window.deepCommand(${JSON.stringify(c)})`)
function showMain() {
  closeMini()
  if (!win) return
  win.show()
  if (win.isMinimized()) win.restore()
  win.focus()
}
function ensureTray() {
  if (tray) return
  const img = nativeImage.createFromPath(path.join(resources, 'icon.png')).resize({ width: 32, height: 32 })
  tray = new Tray(img)
  tray.on('click', showMain)
  refreshTray()
}
function refreshTray() {
  if (!tray) return
  tray.setToolTip(now.title ? `${now.title}${now.artist ? ' · ' + now.artist : ''}` : 'Deep Music')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: now.title ? `${now.title}${now.artist ? ' · ' + now.artist : ''}` : 'Niente in riproduzione', enabled: false },
    { type: 'separator' },
    { label: now.playing ? 'Pausa' : 'Riproduci', click: () => command('toggle') },
    { label: 'Brano successivo', click: () => command('next') },
    { label: 'Brano precedente', click: () => command('previous') },
    { type: 'separator' },
    { label: 'Mostra Deep Music', click: showMain },
    { label: 'Mini finestra', click: openMini },
    { label: 'Apri all\u2019avvio di Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) },
    { type: 'separator' },
    { label: 'Esci', click: () => app.quit() },
  ]))
}
function pushMini() {
  if (mini && !mini.isDestroyed()) mini.webContents.send('mini-state', now)
}
function openMini() {
  if (mini && !mini.isDestroyed()) return mini.focus()
  ensureTray()
  const wa = screen.getPrimaryDisplay().workArea
  mini = new BrowserWindow({
    width: 380, height: 100, x: wa.x + wa.width - 400, y: wa.y + wa.height - 120,
    frame: false, resizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    alwaysOnTop: true, backgroundColor: '#0d0d12', title: 'Deep Music',
    webPreferences: { preload: path.join(__dirname, 'mini-preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  })
  mini.setAlwaysOnTop(true, 'floating')
  mini.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  mini.webContents.on('will-navigate', (e) => e.preventDefault())
  mini.on('closed', () => {
    mini = null
    // chiusa la mini finestra con l'app nascosta: si torna a quella grande
    if (win && !win.isVisible() && !quitting) win.show()
  })
  void mini.loadFile(path.join(resources, 'mini.html'))
  win?.hide()
}
function closeMini() {
  if (mini && !mini.isDestroyed()) {
    const m = mini
    mini = null
    m.destroy()
  }
}
ipcMain.on('deep-mini', (e, msg) => {
  if (!mini || e.sender !== mini.webContents || !msg || typeof msg.cmd !== 'string') return
  switch (msg.cmd) {
    case 'ready': pushMini(); break
    case 'toggle': case 'next': case 'prev': command(msg.cmd === 'prev' ? 'previous' : msg.cmd); break
    case 'open': showMain(); break
    case 'close': closeMini(); win?.show(); break
  }
})

function openLink(url) {
  if (!url) return
  if (win && loaded) {
    void win.webContents.executeJavaScript(`window.deepOpenLink && window.deepOpenLink(${JSON.stringify(url)})`)
    showMain()
  } else pendingLink = url
}

app.on('second-instance', (_e, argv) => {
  const l = linkFrom(argv)
  if (l) openLink(l)
  else showMain()
})

/* --------------------------------------------- messaggi dalla pagina */
ipcMain.on('deep', (e, msg) => {
  if (!win || e.sender !== win.webContents || !msg || typeof msg !== 'object') return
  switch (msg.type) {
    case 'open':
      if (typeof msg.url === 'string' && /^(https?|mailto):/.test(msg.url)) void shell.openExternal(msg.url)
      break
    case 'now': {
      const str = (v) => (typeof v === 'string' ? v.slice(0, 300) : '')
      now = { title: str(msg.title), artist: str(msg.artist), art: /^https:\/\//.test(msg.art) ? str(msg.art) : '', playing: !!msg.playing }
      refreshTray()
      pushMini()
      break
    }
    case 'shareImage':
      shareImage(msg.data, msg.text)
      break
    case 'login':
      openLogin()
      break
    case 'logout':
      void session.fromPartition('login-google').clearStorageData()
      break
  }
})

/** Card di condivisione: copiata negli appunti (immagine) e salvata in Immagini\Deep Music. */
function shareImage(b64, text) {
  if (typeof b64 !== 'string') return
  const buf = Buffer.from(b64, 'base64')
  const img = nativeImage.createFromBuffer(buf)
  clipboard.write({ image: img, text: typeof text === 'string' ? text : '' })
  const dir = path.join(app.getPath('pictures'), 'Deep Music')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `Deep-${new Date().toISOString().replace(/[:.]/g, '-')}.png`)
  fs.writeFileSync(file, buf)
  const n = new Notification({ title: 'Card copiata', body: 'Incollala dove vuoi (Ctrl+V). Salvata anche in Immagini\\Deep Music.', icon: img.resize({ width: 96 }) })
  n.on('click', () => shell.showItemInFolder(file))
  n.show()
}

/* -------------------------- accesso Google (pagina ufficiale di Google) */
let loginWin = null
function openLogin() {
  if (loginWin) return loginWin.focus()
  const part = session.fromPartition('login-google') // non persistente
  part.setUserAgent(CHROME_UA)
  loginWin = new BrowserWindow({ width: 480, height: 720, parent: win ?? undefined, title: 'Accedi con Google', autoHideMenuBar: true, webPreferences: { session: part, sandbox: true } })
  let done = false
  const finish = (cookie) => {
    if (done) return
    done = true
    void win?.webContents.executeJavaScript(`window.__deepLogin && window.__deepLogin(${JSON.stringify(cookie)})`)
    const w = loginWin
    loginWin = null
    if (cookie) w?.close()
  }
  const collect = async (url) => {
    if (!url.startsWith('https://music.youtube.com')) return
    const cookies = await part.cookies.get({ url: 'https://music.youtube.com' })
    const header = cookies.map((c) => `${c.name}=${c.value}`).join('; ')
    if (header.includes('SAPISID')) finish(header)
  }
  loginWin.webContents.on('did-navigate', (_e, url) => void collect(url))
  loginWin.webContents.on('did-finish-load', () => void collect(loginWin?.webContents.getURL() ?? ''))
  loginWin.on('closed', () => {
    finish('')
    loginWin = null
    void part.clearStorageData()
  })
  const start =
    'https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26next%3Dhttps%253A%252F%252Fmusic.youtube.com%252F'
  void loginWin.loadURL(start, { userAgent: CHROME_UA })
}

/* ------------------------------------------------------ aggiornamenti */
function checkUpdates() {
  if (!app.isPackaged) return
  try {
    const { autoUpdater } = require('electron-updater')
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('update-downloaded', (info) => {
      const n = new Notification({ title: `Deep Music ${info.version} è pronta`, body: 'Si installa alla chiusura. Tocca per riavviare adesso.' })
      n.on('click', () => autoUpdater.quitAndInstall(true, true))
      n.show()
    })
    autoUpdater.on('error', () => {})
    void autoUpdater.checkForUpdates().catch(() => {})
    setInterval(() => void autoUpdater.checkForUpdates().catch(() => {}), 6 * 3600_000)
  } catch {
    /* updater assente */
  }
}

/* -------------------------------------------------------------- avvio */
app.on('before-quit', () => {
  quitting = true
  engine?.kill()
})
app.on('window-all-closed', () => {
  if (quitting || !now.playing) app.quit()
})

app.whenReady().then(async () => {
  port = await freePort()
  startEngine()
  createWindow()
  const ok = await waitForEngine()
  if (!ok) {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent('<body style="background:#08080b;color:#eee;font:16px system-ui;display:grid;place-items:center;height:100vh;margin:0"><div>Il motore di Deep non è partito. Riavvia l’app.</div></body>')}`)
    return
  }
  await win.loadURL(appUrl())
  if (process.env.DEEP_SMOKE) {
    // prova automatica (CI): motore attivo e interfaccia caricata, l'esito va nel file indicato
    setTimeout(async () => {
      const ok = await win.webContents.executeJavaScript("!!document.querySelector('lynx-view') && !!window.deepNative").catch(() => false)
      fs.writeFileSync(process.env.DEEP_SMOKE, ok ? 'ok' : 'ko')
      if (process.env.DEEP_SMOKE_SHOT) fs.writeFileSync(process.env.DEEP_SMOKE_SHOT, (await win.webContents.capturePage()).toPNG())
      app.quit()
    }, Number(process.env.DEEP_SMOKE_WAIT) || 6000)
  }
  checkUpdates()
})
