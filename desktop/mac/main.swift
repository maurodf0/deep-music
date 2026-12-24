import Cocoa
import WebKit
import Security

/// Chiavi del motore: quella di sessione cambia a ogni avvio; quella che cifra
/// le credenziali (cookie Google, Last.fm) resta nel Keychain di questo dispositivo.
enum EngineKeys {
    static func random(_ n: Int) -> String {
        var b = [UInt8](repeating: 0, count: n)
        _ = SecRandomCopyBytes(kSecRandomDefault, n, &b)
        return b.map { String(format: "%02x", $0) }.joined()
    }

    static let session = random(24)

    static func secret() -> String {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                kSecAttrService as String: "com.deep.music.engine",
                                kSecAttrAccount as String: "engine-secret"]
        var read = q
        read[kSecReturnData as String] = true
        read[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        let status = SecItemCopyMatching(read as CFDictionary, &out)
        if status == errSecSuccess, let d = out as? Data, let s = String(data: d, encoding: .utf8), s.count == 64 { return s }
        let fresh = random(32)
        // Keychain negato o non disponibile: chiave valida solo per questa sessione
        // (le credenziali restano cifrate; servirà un nuovo accesso al prossimo avvio).
        guard status == errSecItemNotFound || status == errSecSuccess else { return fresh }
        SecItemDelete(q as CFDictionary)
        var add = q
        add[kSecValueData as String] = Data(fresh.utf8)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        _ = SecItemAdd(add as CFDictionary, nil)
        return fresh
    }
}

/// Deep Music per macOS: finestra nativa con WKWebView + motore YouTube Music
/// (Node incorporato) in un processo figlio. Tutto resta sul Mac: il motore
/// ascolta solo su 127.0.0.1.
final class DeepApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, NSWindowDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var node: Process?
    var port = 0
    var pendingLink: String?
    var loaded = false
    var loginWindow: NSWindow?
    var loginView: WKWebView?
    // brano in corso: serve all'icona nella barra dei menu e alla mini finestra
    var now: [String: Any] = ["title": "", "artist": "", "art": "", "playing": false]
    var statusItem: NSStatusItem?
    var miniPanel: MiniPanel?
    var miniView: WKWebView?
    var told = false
    var nowPlaying: Bool { (now["playing"] as? Bool) ?? false }
    let version = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? ""

    // MARK: avvio
    func applicationDidFinishLaunching(_ n: Notification) {
        NSApp.setActivationPolicy(.regular)
        buildMenu()
        buildWindow()
        port = freePort()
        startEngine()
        waitForEngine { [weak self] ok in
            guard let self = self else { return }
            if ok { self.loadApp() } else { self.web.loadHTMLString("<body style='background:#08080b;color:#fff;font:16px -apple-system;padding:40px'>Non riesco ad avviare il motore di Deep.</body>", baseURL: nil) }
        }
        NSApp.activate(ignoringOtherApps: true)
        if ProcessInfo.processInfo.environment["DEEP_SNAPSHOT"] == nil { Updater.shared.start() }
        if let l = ProcessInfo.processInfo.environment["DEEP_LINK"] { pendingLink = l }
        // modalità di prova: DEEP_SNAPSHOT=/percorso.png salva uno screenshot ed esce
        if let snap = ProcessInfo.processInfo.environment["DEEP_SNAPSHOT"] {
            DispatchQueue.main.asyncAfter(deadline: .now() + 22) { [weak self] in self?.snapshot(to: snap) }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { !nowPlaying }

    /// «×» con la musica in riproduzione: la finestra sparisce, la musica continua
    /// e i comandi restano nell'icona della barra dei menu. In pausa si chiude e basta.
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if sender === window && nowPlaying {
            sender.orderOut(nil)
            ensureStatusItem()
            if !told {
                told = true
                let n = NSUserNotification()
                n.title = "Deep Music continua a suonare"
                n.informativeText = "I comandi sono nell'icona in alto a destra. Per chiudere davvero: Esci da Deep Music."
                NSUserNotificationCenter.default.deliver(n)
            }
            return false
        }
        return true
    }
    func applicationWillTerminate(_ n: Notification) { node?.terminate(); Updater.shared.install(relaunch: false) }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { window.makeKeyAndOrderFront(nil) }
        return true
    }

    func buildWindow() {
        let cfg = WKWebViewConfiguration()
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.userContentController.add(self, name: "deep")
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1180, height: 780),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        window.title = "Deep Music"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.isMovableByWindowBackground = true
        window.backgroundColor = NSColor(red: 8 / 255, green: 8 / 255, blue: 11 / 255, alpha: 1)
        window.minSize = NSSize(width: 360, height: 560)
        window.collectionBehavior = [.fullScreenPrimary]
        window.contentView = web
        window.delegate = self
        window.setFrameAutosaveName("DeepMusicWindow")
        if window.frame.width < 100 || !window.setFrameUsingName("DeepMusicWindow") { window.center() }
        window.makeKeyAndOrderFront(nil)
    }

    func buildMenu() {
        let main = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) {
            let m = NSMenu(title: title); items.forEach(m.addItem)
            let it = NSMenuItem(); it.submenu = m; main.addItem(it)
        }
        add("Deep Music", [
            NSMenuItem(title: "Informazioni su Deep Music", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: ""),
            { let i = NSMenuItem(title: "Controlla aggiornamenti…", action: #selector(DeepApp.checkUpdates(_:)), keyEquivalent: ""); i.target = self; return i }(),
            .separator(),
            NSMenuItem(title: "Nascondi Deep Music", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"),
            .separator(),
            NSMenuItem(title: "Esci da Deep Music", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"),
        ])
        add("Modifica", [
            NSMenuItem(title: "Taglia", action: #selector(NSText.cut(_:)), keyEquivalent: "x"),
            NSMenuItem(title: "Copia", action: #selector(NSText.copy(_:)), keyEquivalent: "c"),
            NSMenuItem(title: "Incolla", action: #selector(NSText.paste(_:)), keyEquivalent: "v"),
            NSMenuItem(title: "Seleziona tutto", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"),
        ])
        add("Finestra", [
            NSMenuItem(title: "Riduci a icona", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"),
            NSMenuItem(title: "Ingrandisci", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: ""),
            { let i = NSMenuItem(title: "Schermo intero", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f"); i.keyEquivalentModifierMask = [.command, .control]; return i }(),
            NSMenuItem(title: "Chiudi", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w"),
        ])
        NSApp.mainMenu = main
    }

    @objc func checkUpdates(_ sender: Any?) { Updater.shared.check(manual: true) }

    // MARK: barra dei menu e mini finestra
    func command(_ c: String) {
        web.evaluateJavaScript("window.deepCommand && window.deepCommand(\(jsString(c)))", completionHandler: nil)
    }

    @objc func showMain() {
        closeMini()
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
    }

    func ensureStatusItem() {
        if statusItem != nil { return }
        let it = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        it.button?.image = NSImage(systemSymbolName: "music.note", accessibilityDescription: "Deep Music")
        statusItem = it
        refreshStatusItem()
    }

    func refreshStatusItem() {
        guard let it = statusItem else { return }
        let title = (now["title"] as? String) ?? ""
        let artist = (now["artist"] as? String) ?? ""
        let line = title.isEmpty ? "Niente in riproduzione" : (artist.isEmpty ? title : "\(title) · \(artist)")
        it.button?.toolTip = line
        let m = NSMenu()
        let head = NSMenuItem(title: line, action: nil, keyEquivalent: ""); head.isEnabled = false
        m.addItem(head)
        m.addItem(.separator())
        func item(_ t: String, _ a: Selector) -> NSMenuItem { let i = NSMenuItem(title: t, action: a, keyEquivalent: ""); i.target = self; return i }
        m.addItem(item(nowPlaying ? "Pausa" : "Riproduci", #selector(menuToggle)))
        m.addItem(item("Brano successivo", #selector(menuNext)))
        m.addItem(item("Brano precedente", #selector(menuPrev)))
        m.addItem(.separator())
        m.addItem(item("Mostra Deep Music", #selector(showMain)))
        m.addItem(item("Mini finestra", #selector(openMini)))
        m.addItem(.separator())
        m.addItem(NSMenuItem(title: "Esci da Deep Music", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"))
        it.menu = m
    }

    @objc func menuToggle() { command("toggle") }
    @objc func menuNext() { command("next") }
    @objc func menuPrev() { command("previous") }

    @objc func openMini() {
        if let p = miniPanel { p.makeKeyAndOrderFront(nil); return }
        ensureStatusItem()
        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "deepMini")
        let v = WKWebView(frame: NSRect(x: 0, y: 0, width: 380, height: 100), configuration: cfg)
        v.setValue(false, forKey: "drawsBackground")
        let vis = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let p = MiniPanel(contentRect: NSRect(x: vis.maxX - 400, y: vis.minY + 20, width: 380, height: 100),
                          styleMask: [.borderless], backing: .buffered, defer: false)
        p.isFloatingPanel = true
        p.level = .floating
        p.isMovableByWindowBackground = true
        p.hidesOnDeactivate = false
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        p.hasShadow = true
        p.isOpaque = false
        p.backgroundColor = NSColor(red: 13 / 255, green: 13 / 255, blue: 18 / 255, alpha: 1)
        p.contentView = v
        p.delegate = self
        v.wantsLayer = true
        v.layer?.cornerRadius = 14
        v.layer?.masksToBounds = true
        miniPanel = p
        miniView = v
        if let url = Bundle.main.url(forResource: "mini", withExtension: "html") {
            v.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        p.makeKeyAndOrderFront(nil)
        window.orderOut(nil)
    }

    func closeMini() {
        guard let p = miniPanel else { return }
        miniPanel = nil
        miniView = nil
        p.delegate = nil
        p.orderOut(nil)
    }

    func pushMini() {
        guard let v = miniView, let data = try? JSONSerialization.data(withJSONObject: now), let s = String(data: data, encoding: .utf8) else { return }
        v.evaluateJavaScript("window.__mini && window.__mini(\(s))", completionHandler: nil)
    }

    // MARK: motore
    func freePort() -> Int {
        let s = socket(AF_INET, SOCK_STREAM, 0)
        defer { close(s) }
        var addr = sockaddr_in()
        addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        addr.sin_family = sa_family_t(AF_INET)
        addr.sin_addr.s_addr = inet_addr("127.0.0.1")
        addr.sin_port = 0
        _ = withUnsafePointer(to: &addr) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.bind(s, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } }
        var len = socklen_t(MemoryLayout<sockaddr_in>.size)
        _ = withUnsafeMutablePointer(to: &addr) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { getsockname(s, $0, &len) } }
        return Int(UInt16(bigEndian: addr.sin_port))
    }

    func startEngine() {
        let res = Bundle.main.resourcePath!
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Deep Music")
        try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        let p = Process()
        p.executableURL = URL(fileURLWithPath: res + "/node")
        p.arguments = ["--max-http-header-size=65536", res + "/engine/engine-main.mjs", support.path, res + "/web"]
        var env = ProcessInfo.processInfo.environment
        env["PORT"] = String(port)
        env["DEEP_SECRETS"] = "stdin"
        p.environment = env
        let input = Pipe()
        p.standardInput = input
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        p.terminationHandler = { proc in NSLog("motore terminato (%d)", proc.terminationStatus) }
        do {
            try p.run(); node = p
            // chiavi via stdin: non compaiono nell'ambiente visibile con `ps`
            let keys = try JSONSerialization.data(withJSONObject: ["engineKey": EngineKeys.session, "secretKey": EngineKeys.secret()])
            input.fileHandleForWriting.write(keys + Data("\n".utf8))
            try? input.fileHandleForWriting.close()
        } catch { NSLog("avvio motore fallito: %@", "\(error)") }
    }

    func waitForEngine(_ done: @escaping (Bool) -> Void) {
        let url = URL(string: "http://127.0.0.1:\(port)/health")!
        DispatchQueue.global().async {
            for _ in 0..<150 {
                if let d = try? Data(contentsOf: url), String(data: d, encoding: .utf8)?.contains("ok") == true {
                    DispatchQueue.main.async { done(true) }
                    return
                }
                Thread.sleep(forTimeInterval: 0.15)
            }
            DispatchQueue.main.async { done(false) }
        }
    }

    func loadApp() {
        var q = "standalone=1&k=\(EngineKeys.session)&v=\(version)&top=30&bottom=0"
        if let l = pendingLink, let e = l.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) { q += "&link=\(e)"; pendingLink = nil }
        web.load(URLRequest(url: URL(string: "http://127.0.0.1:\(port)/app/?\(q)")!))
    }

    // MARK: link (deepmusic:// e music.youtube.com)
    func application(_ app: NSApplication, open urls: [URL]) {
        guard let u = urls.first?.absoluteString else { return }
        if loaded {
            let js = "window.deepOpenLink && window.deepOpenLink(\(jsString(u)))"
            web.evaluateJavaScript(js, completionHandler: nil)
            window.makeKeyAndOrderFront(nil)
        } else { pendingLink = u }
    }

    func jsString(_ s: String) -> String {
        guard let d = try? JSONSerialization.data(withJSONObject: [s]), let t = String(data: d, encoding: .utf8) else { return "\"\"" }
        return String(t.dropFirst().dropLast())
    }

    // MARK: WebKit
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === web { loaded = true; return }
        if webView === loginView, let host = webView.url?.host, host == "music.youtube.com" { collectCookies(webView) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if webView === web, let u = action.request.url, let h = u.host, h != "127.0.0.1", u.scheme?.hasPrefix("http") == true {
            NSWorkspace.shared.open(u)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url { NSWorkspace.shared.open(u) }
        return nil
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        if m.name == "deepMini" {
            guard m.webView === miniView, let b = m.body as? [String: Any], let cmd = b["cmd"] as? String else { return }
            switch cmd {
            case "ready": pushMini()
            case "toggle", "next": command(cmd)
            case "prev": command("previous")
            case "open": showMain()
            case "close": closeMini(); window.makeKeyAndOrderFront(nil)
            default: break
            }
            return
        }
        guard let body = m.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "open": if let s = body["url"] as? String, let u = URL(string: s) { NSWorkspace.shared.open(u) }
        case "shareImage": shareImage(base64: body["data"] as? String, text: body["text"] as? String)
        case "saveFile": saveFile(name: body["name"] as? String, text: body["text"] as? String)
        case "now":
            var n: [String: Any] = [:]
            n["title"] = String((body["title"] as? String ?? "").prefix(300))
            n["artist"] = String((body["artist"] as? String ?? "").prefix(300))
            let art = body["art"] as? String ?? ""
            n["art"] = art.hasPrefix("https://") ? art : ""
            n["playing"] = (body["playing"] as? Bool) ?? false
            now = n
            refreshStatusItem()
            pushMini()
        case "login": openLogin()
        case "logout":
            WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {}
        default: break
        }
    }

    /// Selettore di file per <input type="file"> (libreria di altri servizi, copie).
    func webView(_ webView: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = p.allowsMultipleSelection
        panel.beginSheetModal(for: window) { r in done(r == .OK ? panel.urls : nil) }
    }

    /// Copia di sicurezza: l'utente sceglie dove salvarla.
    func saveFile(name: String?, text: String?) {
        guard let name, let text else { return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name
        panel.beginSheetModal(for: window) { r in
            if r == .OK, let u = panel.url { try? text.write(to: u, atomically: true, encoding: .utf8) }
        }
    }

    /// Card di condivisione disegnata dalla pagina: menu Condividi di macOS con immagine e testo.
    func shareImage(base64: String?, text: String?) {
        guard let b = base64, let data = Data(base64Encoded: b) else { return }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("Deep.png")
        try? data.write(to: url)
        var items: [Any] = [url]
        if let t = text, !t.isEmpty { items.append(t) }
        let picker = NSSharingServicePicker(items: items)
        let r = NSRect(x: web.bounds.midX, y: web.bounds.minY + 120, width: 1, height: 1)
        picker.show(relativeTo: r, of: web, preferredEdge: .minY)
    }

    // MARK: accesso Google (pagina ufficiale; la password non passa dall'app)
    func openLogin() {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        let wv = WKWebView(frame: NSRect(x: 0, y: 0, width: 480, height: 720), configuration: cfg)
        wv.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
        wv.navigationDelegate = self
        loginView = wv
        let w = NSWindow(contentRect: wv.frame, styleMask: [.titled, .closable, .resizable], backing: .buffered, defer: false)
        w.title = "Accedi con Google"
        w.contentView = wv
        w.isReleasedWhenClosed = false
        w.delegate = self
        w.center()
        w.makeKeyAndOrderFront(nil)
        loginWindow = w
        let start = "https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26next%3Dhttps%253A%252F%252Fmusic.youtube.com%252F"
        wv.load(URLRequest(url: URL(string: start)!))
    }

    func collectCookies(_ wv: WKWebView) {
        wv.configuration.websiteDataStore.httpCookieStore.getAllCookies { [weak self] cookies in
            guard let self = self else { return }
            let host = "music.youtube.com"
            let mine = cookies.filter { host.hasSuffix($0.domain.hasPrefix(".") ? String($0.domain.dropFirst()) : $0.domain) }
            let header = mine.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
            if header.contains("SAPISID") { self.finishLogin(header) }
        }
    }

    func finishLogin(_ cookie: String) {
        guard loginView != nil else { return }
        web.evaluateJavaScript("window.__deepLogin && window.__deepLogin(\(jsString(cookie)))", completionHandler: nil)
        let w = loginWindow
        loginView = nil
        loginWindow = nil
        w?.close()
    }

    func windowWillClose(_ n: Notification) {
        guard let w = n.object as? NSWindow, w === loginWindow else { return }
        // chiusa senza completare
        web.evaluateJavaScript("window.__deepLogin && window.__deepLogin('')", completionHandler: nil)
        loginView = nil
        loginWindow = nil
    }

    // MARK: prova
    func snapshot(to path: String) {
        web.evaluateJavaScript("JSON.stringify({playing: !window.__audio.paused, t: window.__audio.currentTime, src: window.__audio.src, title: navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.title})") { r, _ in
            print("AUDIO:", r ?? "nil")
        }
        web.takeSnapshot(with: nil) { image, _ in
            if let img = image, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff), let png = rep.representation(using: .png, properties: [:]) {
                try? png.write(to: URL(fileURLWithPath: path))
            }
            NSApp.terminate(nil)
        }
    }
}

/// Pannello senza bordi che può ricevere i clic (altrimenti i pulsanti non rispondono).
final class MiniPanel: NSPanel {
    override var canBecomeKey: Bool { true }
}

let app = NSApplication.shared
let delegate = DeepApp()
app.delegate = delegate
app.run()
