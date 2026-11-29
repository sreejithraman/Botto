import Foundation
import SwiftUI
import Testing
import BottoCore
@testable import Botto

@MainActor struct CachedAvatarGeometryTests {
    private let cat = #"{"version":1,"id":"cat","name":"Cat","body":{"path":"M18 30 L18 14 Q18 10 24 14 L34 24 L66 24 L76 14 Q82 10 82 18 L82 72 Q82 86 68 86 L32 86 Q18 86 18 72 Z"},"eyes":{"x":50,"y":48,"spacing":16,"scale":1}}"#

    @Test func restingBodyMaskIncludesIndividuallyFilledSlices() async throws {
        let geometry = try #require(BotLook.catalog.first { $0.id == "witch-hat" }?.definition)
        let asset = try await BotAvatarRenderCache.shared.prepare(geometry)
        let frame = asset.source.restingFrame
        let slices = asset.bodyPaths(in: frame)
        let mask = asset.bodyPath(in: frame)
        let brimPoints = [CGPoint(x: 12.7222222222, y: 84.3888888889),
                          CGPoint(x: 12.8333333333, y: 84.3888888889),
                          CGPoint(x: 87.1666666667, y: 74.1666666667)]
        #expect(slices.contains { $0.evenOdd })
        for point in brimPoints {
            #expect(slices.contains { $0.path.contains(point, eoFill: $0.evenOdd) })
            #expect(mask.contains(point))
        }
        #expect(asset.bodyPath(in: frame) == mask)
    }

    @Test func cachedCustomGeometryRestoresInANewOfflineWorkspace() async throws {
        let geometry = try BotAvatarGeometry(json: cat)
        let configuration = ConnectionConfiguration(serverURL: URL(string: "https://avatar-cache.example")!)
        defer { LocalHistory.remove(for: configuration.id) }
        let bot = BotProfile(id: "milo", name: "Milo",
            look: BotLook(shape: "custom", definition: geometry, color: "#14b3a5", origin: "chosen"))
        var history = LocalHistory()
        history.bots = [bot]
        try history.save(for: configuration.id)
        let service = StoreTestService()
        service.connectError = ConversationServiceError.disconnected
        let store = AppStore(service: service, persistence: MemoryConnectionStorage(saved: configuration).persistence)
        await store.start()
        #expect(!store.isConnected)
        let restored = try #require(store.bots.first)
        #expect(restored.look?.shape == "custom")
        #expect(restored.look?.definition == geometry)
        #expect(restored.look?.color == "#14b3a5")
    }
}
