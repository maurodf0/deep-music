import Cocoa

/// Aggiornamenti automatici dell'app Mac: controlla l'ultima release su GitHub,
/// scarica il .dmg, prepara la nuova app in una cartella temporanea e la mette al
/// posto di quella attuale quando l'app si chiude (o subito, con «Riavvia ora»).
final class Updater: NSObject {
    static let shared = Updater()
    private let api = URL(string: "https://api.github.com/repos/maurodf0/deep-music/releases/latest")!
    private let current = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "0"
    private var busy = false
    /// nuova app pronta da installare
    private var staged: URL?
    private var stagedVersion = ""
    private var timer: Timer?

    func start() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in self?.check(manual: false) }
        timer = Timer.scheduledTimer(withTimeInterval: 6 * 3600, repeats: true) { [weak self] _ in self?.check(manual: false) }
    }

    /// la cartella dell'app si può sostituire? (non da dentro il .dmg o da una posizione protetta)
    private var canReplace: Bool {
        let app = Bundle.main.bundleURL
        if app.path.contains("/AppTranslocation/") || app.path.hasPrefix("/Volumes/") { return false }
        return FileManager.default.isWritableFile(atPath: app.deletingLastPathComponent().path)
    }

    static func newer(_ a: String, than b: String) -> Bool {
        let x = a.split(separator: ".").map { Int($0) ?? 0 }, y = b.split(separator: ".").map { Int($0) ?? 0 }
        for i in 0..<max(x.count, y.count) {
            let l = i < x.count ? x[i] : 0, r = i < y.count ? y[i] : 0
            if l != r { return l > r }
        }
        return false
    }

    func check(manual: Bool) {
        if let _ = staged { if manual { askRestart() }; return }
        guard !busy else { return }
        busy = true
        var req = URLRequest(url: api)
        req.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        req.setValue("DeepMusic-Mac", forHTTPHeaderField: "User-Agent")
        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            guard let self = self else { return }
            guard let data = data,
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let tag = json["tag_name"] as? String else { return self.finish(manual ? "Non riesco a controllare gli aggiornamenti: sei online?" : nil) }
            let ver = tag.hasPrefix("v") ? String(tag.dropFirst()) : tag
            guard Updater.newer(ver, than: self.current) else { return self.finish(manual ? "Hai già l'ultima versione (\(self.current))." : nil) }
            let assets = json["assets"] as? [[String: Any]] ?? []
            guard let dmg = assets.first(where: { ($0["name"] as? String)?.hasSuffix("-mac-arm64.dmg") == true }),
                  let link = dmg["browser_download_url"] as? String, let url = URL(string: link) else {
                return self.finish(manual ? "La versione \(ver) non è ancora pronta per Mac. Riprova tra poco." : nil)
            }
            guard self.canReplace else {
                self.busy = false
                if manual { DispatchQueue.main.async { self.askManual(ver, page: json["html_url"] as? String) } }
                return
            }
            self.download(url, version: ver, manual: manual)
        }.resume()
    }

    private func finish(_ message: String?) {
        busy = false
        guard let message = message else { return }
        DispatchQueue.main.async {
            let a = NSAlert()
            a.messageText = "Aggiornamenti"
            a.informativeText = message
            a.runModal()
        }
    }

    private func download(_ url: URL, version: String, manual: Bool) {
        URLSession.shared.downloadTask(with: url) { [weak self] file, _, _ in
            guard let self = self else { return }
            guard let file = file, let app = self.extract(file) else {
                return self.finish(manual ? "Il download dell'aggiornamento non è riuscito. Riprova più tardi." : nil)
            }
            self.busy = false
            self.staged = app
            self.stagedVersion = version
            DispatchQueue.main.async { self.askRestart() }
        }.resume()
    }

    /// monta il .dmg e copia «Deep Music.app» in una cartella temporanea
    private func extract(_ dmg: URL) -> URL? {
        let fm = FileManager.default
        let work = fm.temporaryDirectory.appendingPathComponent("deep-update-\(UUID().uuidString)")
        let mount = work.appendingPathComponent("mnt")
        let out = work.appendingPathComponent("app")
        do {
            try fm.createDirectory(at: mount, withIntermediateDirectories: true)
            try fm.createDirectory(at: out, withIntermediateDirectories: true)
            let file = work.appendingPathComponent("update.dmg")
            try fm.moveItem(at: dmg, to: file)
            guard run("/usr/bin/hdiutil", ["attach", file.path, "-nobrowse", "-readonly", "-noautoopen", "-mountpoint", mount.path]) else { return nil }
            defer { _ = run("/usr/bin/hdiutil", ["detach", mount.path, "-force"]) }
            let src = mount.appendingPathComponent("Deep Music.app")
            let dst = out.appendingPathComponent("Deep Music.app")
            guard fm.fileExists(atPath: src.path), run("/usr/bin/ditto", [src.path, dst.path]) else { return nil }
            // stessa app: deve avere lo stesso identificativo
            guard let info = NSDictionary(contentsOf: dst.appendingPathComponent("Contents/Info.plist")),
                  info["CFBundleIdentifier"] as? String == Bundle.main.bundleIdentifier else { return nil }
            return dst
        } catch {
            return nil
        }
    }

    @discardableResult
    private func run(_ tool: String, _ args: [String]) -> Bool {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: tool)
        p.arguments = args
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        do { try p.run() } catch { return false }
        p.waitUntilExit()
        return p.terminationStatus == 0
    }

    private func askRestart() {
        let a = NSAlert()
        a.messageText = "È pronta Deep Music \(stagedVersion)"
        a.informativeText = "Riavvia ora per usare la nuova versione. Se scegli «Più tardi», si aggiorna da sola quando chiudi l'app."
        a.addButton(withTitle: "Riavvia ora")
        a.addButton(withTitle: "Più tardi")
        if a.runModal() == .alertFirstButtonReturn { install(relaunch: true); NSApp.terminate(nil) }
    }

    private func askManual(_ version: String, page: String?) {
        let a = NSAlert()
        a.messageText = "È disponibile Deep Music \(version)"
        a.informativeText = "Per aggiornare da sola, Deep Music deve stare nella cartella Applicazioni. Scarica la nuova versione e trascinala in Applicazioni."
        a.addButton(withTitle: "Scarica")
        a.addButton(withTitle: "Più tardi")
        if a.runModal() == .alertFirstButtonReturn, let p = page, let u = URL(string: p) { NSWorkspace.shared.open(u) }
    }

    /// Chiamato all'uscita: uno script aspetta la chiusura dell'app, sostituisce la cartella e (se richiesto) la riapre.
    func install(relaunch: Bool) {
        guard let app = staged else { return }
        staged = nil
        let target = Bundle.main.bundleURL.path
        let pid = ProcessInfo.processInfo.processIdentifier
        let script = """
        while kill -0 \(pid) 2>/dev/null; do sleep 0.3; done
        rm -rf "$1.old"
        if mv "$1" "$1.old"; then
          if /usr/bin/ditto "$2" "$1"; then rm -rf "$1.old"; else rm -rf "$1"; mv "$1.old" "$1"; fi
        fi
        /usr/bin/xattr -dr com.apple.quarantine "$1" 2>/dev/null
        rm -rf "$3"
        \(relaunch ? "/usr/bin/open \"$1\"" : "true")
        """
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/bin/sh")
        p.arguments = ["-c", script, "sh", target, app.path, app.deletingLastPathComponent().deletingLastPathComponent().path]
        p.standardOutput = FileHandle.nullDevice
        p.standardError = FileHandle.nullDevice
        try? p.run()
    }
}
