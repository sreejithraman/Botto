import Foundation
import Testing
@testable import BottoCore

@MainActor @Suite(.timeLimit(.minutes(1))) struct T3LiveSmokeTests {
    @Test(.enabled("Requires a disposable Desktop Space and pairing URL") {
        ProcessInfo.processInfo.environment["BOTTO_TEST_T3_PAIRING_URL"]?.isEmpty == false &&
        ProcessInfo.processInfo.environment["BOTTO_TEST_T3_ICON_SPACE_ID"]?.isEmpty == false &&
        ProcessInfo.processInfo.environment["BOTTO_TEST_T3_WORKSPACE_ROOT"]?.isEmpty == false
    }) func spaceIconRoundTripWithDesktop() async throws {
        let environment = ProcessInfo.processInfo.environment
        let input = try #require(environment["BOTTO_TEST_T3_PAIRING_URL"])
        let threadID = try #require(environment["BOTTO_TEST_T3_ICON_SPACE_ID"])
        let root = try #require(environment["BOTTO_TEST_T3_WORKSPACE_ROOT"])
        let parsed = try T3PairingExchange.parse(input)
        let exchange = T3PairingExchange()
        var configuration = try await exchange.exchangePairingCredential(
            origin: parsed.origin, credential: parsed.credential, clientLabel: "Botto native icon check"
        ).configuration
        configuration.t3?.workspaceRoot = root
        let service = T3BotService()
        defer { service.disconnect() }
        let (events, continuation) = AsyncStream<BotServiceEvent>.makeStream()
        defer { continuation.finish() }
        service.onEvent = { continuation.yield($0) }
        _ = try await service.connect(configuration: configuration)
        for await event in events {
            if case .spaceIconChanged(_, let id, let icon?) = event, id == threadID {
                #expect(icon.color == "#386947")
                #expect(icon.origin == .chosen)
                #expect(icon.svg.contains("M4 4H20V20H4Z"))
                break
            }
        }
        let replacement = SpaceIcon(svg: #"<svg><circle cx="12" cy="12" r="7"/></svg>"#, color: "#85558F", origin: .chosen)
        try await service.setChannelIcon(threadID: threadID, icon: replacement)
        #expect(service.currentT3Channels.first { $0.id == threadID }?.icon == replacement.sanitized())
    }

    @Test(.enabled("Requires BOTTO_TEST_T3_PAIRING_URL") {
        ProcessInfo.processInfo.environment["BOTTO_TEST_T3_PAIRING_URL"]?.isEmpty == false
    }) func pairsBootstrapsAndRunsChannelsAgainstLiveT3Server() async throws {
        let pairingInput = try #require(ProcessInfo.processInfo.environment["BOTTO_TEST_T3_PAIRING_URL"])
        let parsed = try T3PairingExchange.parse(pairingInput)
        let exchange = T3PairingExchange()
        var paired = try await exchange.exchangePairingCredential(
            origin: parsed.origin, credential: parsed.credential, clientLabel: "Botto Live Smoke"
        ).configuration
        if let customRoot = ProcessInfo.processInfo.environment["BOTTO_TEST_T3_WORKSPACE_ROOT"], !customRoot.isEmpty {
            paired.t3?.workspaceRoot = customRoot
        }

        let service = T3BotService()
        defer { service.disconnect() }
        let info = try await service.connect(configuration: paired)
        #expect(!info.version.isEmpty)
        #expect(info.installID == paired.t3?.environmentID)

        let bots = try await service.bots()
        let bot = try #require(bots.first)
        #expect(bots.count == 1)
        #expect(bot.name == "Botto")

        let brain = try await service.loadBotBrain()
        #expect(brain.soulMarkdown == T3BotBootstrap.soulMarkdown)
        #expect(brain.memoryMarkdown == T3BotBootstrap.memoryMarkdown)
        #expect(try await service.readProjectFile(relativePath: "AGENTS.md").contains("SOUL.md"))
        #expect(try await service.readProjectFile(relativePath: "CLAUDE.md").contains("MEMORY.md"))

        try await service.saveSoul("# Live Soul\n\nVerified against real t3 serve.\n")
        try await service.saveMemory("# Live Memory\n\nChannel test succeeded.\n")
        let updatedBrain = try await service.loadBotBrain()
        #expect(updatedBrain.soulMarkdown.contains("Verified against real t3 serve."))
        #expect(updatedBrain.memoryMarkdown.contains("Channel test succeeded."))

        let models = try await service.availableModels()
        if !models.isEmpty {
            let main = try #require(service.currentT3Channels.first { $0.isMain })
            #expect(!main.isArchived)
            let created = try await service.createChat(title: "smoke-space")
            let threadID = created.summary.identity.stored.text
            let opened = try await service.openChat(.stored(created.summary.identity))
            #expect(opened.identity.stored.text == threadID)
            try await service.renameChannel(threadID: threadID, title: "smoke-renamed")
            try await service.setChannelPinned(threadID: threadID, pinned: true)
            try await service.archiveChannel(threadID: threadID, archived: true)
        } else {
            print("Not exercised: model-backed channel operations (no models available).")
        }
        print("T3 live smoke completed: pairing, connection, bot bootstrap, and brain file read/write.")
    }
}
