import ActivityKit
import AppIntents
import Foundation

/// Attività dal vivo: il brano in corso su schermata di blocco e Dynamic Island.
/// Questo file è compilato sia nell'app sia nell'estensione dei widget.
@available(iOS 16.1, *)
struct DeepLiveAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var title: String
        var artist: String
        var playing: Bool
        /// inizio «virtuale» del brano (adesso − posizione): la barra avanza da sola
        var start: Date
        var position: Double
        var duration: Double
        /// copertina piccola (JPEG): le attività non possono scaricare immagini
        var art: Data?
    }
}

extension Notification.Name {
    static let deepLiveCommand = Notification.Name("DeepLiveCommand")
}

/// Pulsanti dell'attività (iOS 17+): l'intento gira nel processo dell'app.
@available(iOS 17.0, *)
struct DeepLiveCommand: LiveActivityIntent {
    static var title: LocalizedStringResource = "Comando di Deep Music"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Comando")
    var command: String

    init() { command = "toggle" }
    init(_ command: String) { self.command = command }

    func perform() async throws -> some IntentResult {
        let c = command
        await MainActor.run { NotificationCenter.default.post(name: .deepLiveCommand, object: c) }
        return .result()
    }
}
