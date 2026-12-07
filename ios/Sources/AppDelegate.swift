import UIKit
import WebKit
import AVFoundation
import NodeMobile
import Security

/// Deep Music per iPhone: WKWebView + motore YouTube Music (Node incorporato,
/// nodejs-mobile) nello stesso processo. Il motore ascolta solo su 127.0.0.1.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    let host = RootViewController()

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        // audio in background e con lo schermo bloccato
        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [])
        try? AVAudioSession.sharedInstance().setActive(true)
        NodeEngine.start()
        if #available(iOS 16.1, *) { LiveNowPlaying.shared.cleanUp() }
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.backgroundColor = UIColor(red: 8 / 255, green: 8 / 255, blue: 11 / 255, alpha: 1)
        window?.rootViewController = host
        window?.makeKeyAndVisible()
        if let url = launchOptions?[.url] as? URL { host.pendingLink = url.absoluteString }
        if let l = ProcessInfo.processInfo.environment["DEEP_LINK"] { host.pendingLink = l } // prova da riga di comando
        return true
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        host.open(link: url.absoluteString)
        return true
    }

    func applicationWillTerminate(_ application: UIApplication) {
        if #available(iOS 16.1, *) { LiveNowPlaying.shared.end() }
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        try? AVAudioSession.sharedInstance().setActive(true)
    }
}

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

/// Avvia Node (nodejs-mobile) su un thread con stack ampio.
enum NodeEngine {
    static let port = 8787
    static var started = false

    static func start() {
        guard !started else { return }
        started = true
        let res = Bundle.main.resourcePath!
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Deep Music")
        try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        setenv("PORT", String(port), 1)
        setenv("TZ_NAME", TimeZone.current.identifier, 1)
        setenv("ENGINE_KEY", EngineKeys.session, 1)
        setenv("SECRET_KEY", EngineKeys.secret(), 1)
        let args = ["node", "--max-http-header-size=65536", res + "/engine/engine-main.mjs", support.path, res + "/web", TimeZone.current.identifier]
        let t = Thread {
            var cargs: [UnsafeMutablePointer<CChar>?] = args.map { strdup($0) }
            cargs.append(nil)
            _ = cargs.withUnsafeMutableBufferPointer { node_start(Int32(args.count), $0.baseAddress) }
        }
        t.stackSize = 2 * 1024 * 1024
        t.name = "deep-node"
        t.start()
    }

    static func waitUntilReady(_ done: @escaping (Bool) -> Void) {
        let url = URL(string: "http://127.0.0.1:\(port)/health")!
        DispatchQueue.global().async {
            for _ in 0..<200 {
                if let d = try? Data(contentsOf: url), String(data: d, encoding: .utf8)?.contains("ok") == true {
                    DispatchQueue.main.async { done(true) }
                    return
                }
                Thread.sleep(forTimeInterval: 0.15)
            }
            DispatchQueue.main.async { done(false) }
        }
    }
}

final class RootViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    var web: WKWebView!
    var pendingLink: String?
    var loaded = false
    var loginView: WKWebView?
    var loginNav: UINavigationController?

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var prefersHomeIndicatorAutoHidden: Bool { false }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 8 / 255, green: 8 / 255, blue: 11 / 255, alpha: 1)
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.allowsAirPlayForMediaPlayback = true
        cfg.userContentController.add(self, name: "deep")
        web = WKWebView(frame: view.bounds, configuration: cfg)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = view.backgroundColor
        web.scrollView.backgroundColor = view.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        if #available(iOS 16.4, *) { web.isInspectable = true }
        // pulsanti dell'attività dal vivo → comandi del player nella pagina
        NotificationCenter.default.addObserver(forName: .deepLiveCommand, object: nil, queue: .main) { [weak self] n in
            guard let self = self, let c = n.object as? String else { return }
            self.web.evaluateJavaScript("window.deepRemote && window.deepRemote(\(self.js(c)))", completionHandler: nil)
        }
        view.addSubview(web)
        NodeEngine.waitUntilReady { [weak self] ok in
            guard let self = self else { return }
            if ok { self.loadApp() }
            else { self.web.loadHTMLString("<body style='background:#08080b;color:#fff;font:17px -apple-system;padding:40px'>Non riesco ad avviare il motore di Deep.</body>", baseURL: nil) }
        }
    }

    func loadApp() {
        let ins = view.window?.safeAreaInsets ?? view.safeAreaInsets
        let version = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? ""
        var q = "standalone=1&k=\(EngineKeys.session)&v=\(version)&top=\(Int(ins.top))&bottom=\(Int(ins.bottom))"
        if let l = pendingLink, let e = l.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) { q += "&link=\(e)"; pendingLink = nil }
        web.load(URLRequest(url: URL(string: "http://127.0.0.1:\(NodeEngine.port)/app/?\(q)")!))
    }

    func open(link: String) {
        if loaded {
            web.evaluateJavaScript("window.deepOpenLink && window.deepOpenLink(\(js(link)))", completionHandler: nil)
        } else { pendingLink = link }
    }

    func js(_ s: String) -> String {
        guard let d = try? JSONSerialization.data(withJSONObject: [s]), let t = String(data: d, encoding: .utf8) else { return "\"\"" }
        return String(t.dropFirst().dropLast())
    }

    // MARK: WebKit
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === web { loaded = true; return }
        if webView === loginView, webView.url?.host == "music.youtube.com" { collectCookies(webView) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if webView === web, let u = action.request.url, let h = u.host, h != "127.0.0.1", u.scheme?.hasPrefix("http") == true {
            UIApplication.shared.open(u)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url { UIApplication.shared.open(u) }
        return nil
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let body = m.body as? [String: Any], let type = body["type"] as? String else { return }
        switch type {
        case "open": if let s = body["url"] as? String, let u = URL(string: s) { UIApplication.shared.open(u) }
        case "shareImage": shareImage(base64: body["data"] as? String, text: body["text"] as? String)
        case "live": if #available(iOS 16.1, *) { LiveNowPlaying.shared.update(body) }
        case "liveEnd": if #available(iOS 16.1, *) { LiveNowPlaying.shared.end() }
        case "login": openLogin()
        case "logout": WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {}
        default: break
        }
    }

    /// Card di condivisione disegnata dalla pagina: foglio di condivisione di iOS con immagine e testo.
    func shareImage(base64: String?, text: String?) {
        guard let b = base64, let data = Data(base64Encoded: b) else { return }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("Deep.png")
        try? data.write(to: url)
        var items: [Any] = [url]
        if let t = text, !t.isEmpty { items.append(t) }
        let vc = UIActivityViewController(activityItems: items, applicationActivities: nil)
        vc.popoverPresentationController?.sourceView = view
        vc.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 80, width: 1, height: 1)
        present(vc, animated: true)
    }

    // MARK: accesso Google (pagina ufficiale; la password non passa dall'app)
    func openLogin() {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        let wv = WKWebView(frame: .zero, configuration: cfg)
        wv.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
        wv.navigationDelegate = self
        loginView = wv
        let vc = UIViewController()
        vc.view = wv
        vc.title = "Accedi con Google"
        vc.navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancelLogin))
        let nav = UINavigationController(rootViewController: vc)
        loginNav = nav
        present(nav, animated: true)
        let start = "https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26next%3Dhttps%253A%252F%252Fmusic.youtube.com%252F"
        wv.load(URLRequest(url: URL(string: start)!))
    }

    @objc func cancelLogin() {
        web.evaluateJavaScript("window.__deepLogin && window.__deepLogin('')", completionHandler: nil)
        loginView = nil
        loginNav?.dismiss(animated: true)
        loginNav = nil
    }

    func collectCookies(_ wv: WKWebView) {
        wv.configuration.websiteDataStore.httpCookieStore.getAllCookies { [weak self] cookies in
            guard let self = self else { return }
            let host = "music.youtube.com"
            let mine = cookies.filter { host.hasSuffix($0.domain.hasPrefix(".") ? String($0.domain.dropFirst()) : $0.domain) }
            let header = mine.map { "\($0.name)=\($0.value)" }.joined(separator: "; ")
            guard header.contains("SAPISID"), self.loginView != nil else { return }
            self.web.evaluateJavaScript("window.__deepLogin && window.__deepLogin(\(self.js(header)))", completionHandler: nil)
            self.loginView = nil
            self.loginNav?.dismiss(animated: true)
            self.loginNav = nil
        }
    }
}
