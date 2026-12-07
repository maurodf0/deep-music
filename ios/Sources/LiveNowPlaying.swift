import ActivityKit
import UIKit

/// Tiene aggiornata l'attività dal vivo con quello che suona la pagina.
/// Si accende solo se l'utente non le ha disattivate nelle Impostazioni di iOS;
/// iOS permette di avviarla solo con l'app in primo piano, poi si aggiorna anche in background.
@available(iOS 16.1, *)
final class LiveNowPlaying {
    static let shared = LiveNowPlaying()
    private var activity: Activity<DeepLiveAttributes>?
    private var artURL = ""
    private var artData: Data?
    private var last: DeepLiveAttributes.ContentState?

    /// attività rimaste da un avvio precedente
    func cleanUp() {
        for a in Activity<DeepLiveAttributes>.activities {
            Task { await a.end(dismissalPolicy: .immediate) }
        }
    }

    func update(_ b: [String: Any]) {
        let url = b["art"] as? String ?? ""
        if url != artURL {
            artURL = url
            artData = nil
            if !url.isEmpty { fetchArt(url) }
        }
        let position = max(0, (b["position"] as? Double) ?? 0)
        let st = DeepLiveAttributes.ContentState(
            title: b["title"] as? String ?? "",
            artist: b["artist"] as? String ?? "",
            playing: b["playing"] as? Bool ?? false,
            start: Date().addingTimeInterval(-position),
            position: position,
            duration: max(0, (b["duration"] as? Double) ?? 0),
            art: artData
        )
        push(st)
    }

    func end() {
        last = nil
        guard let a = activity else { return }
        activity = nil
        Task { await a.end(dismissalPolicy: .immediate) }
    }

    private func push(_ st: DeepLiveAttributes.ContentState) {
        if let old = last, old.title == st.title, old.artist == st.artist, old.playing == st.playing,
           old.art == st.art, abs(old.start.timeIntervalSince(st.start)) < 1.5, abs(old.duration - st.duration) < 1 {
            return
        }
        last = st
        if activity == nil { activity = Activity<DeepLiveAttributes>.activities.first }
        if let a = activity, a.activityState == .active {
            Task { await a.update(using: st) }
            return
        }
        activity = nil
        guard ActivityAuthorizationInfo().areActivitiesEnabled, !st.title.isEmpty else { return }
        activity = try? Activity.request(attributes: DeepLiveAttributes(), contentState: st, pushType: nil)
    }

    /// copertina ridotta: lo stato dell'attività deve restare sotto i 4 KB
    private func fetchArt(_ u: String) {
        guard let url = URL(string: u) else { return }
        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let data = data, let img = UIImage(data: data) else { return }
            let side: CGFloat = 60
            let fmt = UIGraphicsImageRendererFormat()
            fmt.scale = 1
            let small = UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: fmt).image { _ in
                let s = img.size
                let k = max(side / s.width, side / s.height)
                let w = s.width * k, h = s.height * k
                img.draw(in: CGRect(x: (side - w) / 2, y: (side - h) / 2, width: w, height: h))
            }
            var out: Data?
            for q in [0.55, 0.4, 0.25] as [CGFloat] {
                if let d = small.jpegData(compressionQuality: q), d.count <= 2000 { out = d; break }
            }
            guard let art = out else { return }
            DispatchQueue.main.async {
                guard let self = self, self.artURL == u else { return }
                self.artData = art
                if var s = self.last {
                    s.art = art
                    self.push(s)
                }
            }
        }.resume()
    }
}
