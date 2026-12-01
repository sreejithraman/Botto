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

    @Test(.enabled("Requires two disposable T3 pairing URLs and a workspace root") {
        let environment = ProcessInfo.processInfo.environment
        return environment["BOTTO_TEST_T3_PIN_WRITER_PAIRING_URL"]?.isEmpty == false &&
            environment["BOTTO_TEST_T3_PIN_READER_PAIRING_URL"]?.isEmpty == false &&
            environment["BOTTO_TEST_T3_WORKSPACE_ROOT"]?.isEmpty == false
    }) func pinnedSpaceOrderRoundTripsBetweenLiveClients() async throws {
        let environment = ProcessInfo.processInfo.environment
        let writerURL = try #require(environment["BOTTO_TEST_T3_PIN_WRITER_PAIRING_URL"])
        let readerURL = try #require(environment["BOTTO_TEST_T3_PIN_READER_PAIRING_URL"])
        let root = try #require(environment["BOTTO_TEST_T3_WORKSPACE_ROOT"])
        let workspace = root + "-pin-order"
        let projectID = UUID().uuidString
        let writerPairing = try await pair(writerURL, label: "Botto Pin Order Writer")
        try await createPinOrderProject(id: projectID, workspace: workspace, pairing: writerPairing)
        var writerConfiguration = writerPairing.configuration
        writerConfiguration.t3?.projectID = projectID
        writerConfiguration.t3?.workspaceRoot = workspace
        let writer = T3BotService()
        defer { writer.disconnect() }
        _ = try await writer.connect(configuration: writerConfiguration)
        // Space creation needs model metadata. This fixture never starts a provider or sends a turn.
        try await writer.setDefaultModel(T3ModelOption(id: "codex:gpt-5.2", providerInstanceID: "codex",
                                                       providerName: "Codex", modelID: "gpt-5.2", label: "GPT-5.2"))

        var originalPins: [String] = []
        for title in ["First pin", "Second pin", "Third pin"] {
            let space = try await writer.createChat(title: title)
            let id = space.summary.identity.stored.text
            try await writer.setChannelPinned(threadID: id, pinned: true)
            originalPins.append(id)
            try await waitForPins(originalPins, on: writer)
        }
        let first = originalPins[0]
        let second = originalPins[1]
        let third = originalPins[2]
        try await writer.movePinnedChannel(threadID: third, before: first)
        try await waitForPins([third, first, second], on: writer)

        let space = try await writer.createChat(title: "Inserted pin")
        let inserted = space.summary.identity.stored.text
        try await writer.setChannelPinned(threadID: inserted, pinned: true)
        try await waitForPins([third, first, second, inserted], on: writer)
        try await writer.movePinnedChannel(threadID: inserted, before: first)
        let intendedOrder = [third, inserted, first, second]
        try await waitForPins(intendedOrder, on: writer)

        let readerPairing = try await pair(readerURL, label: "Botto Pin Order Reader")
        var readerConfiguration = readerPairing.configuration
        readerConfiguration.t3?.projectID = projectID
        readerConfiguration.t3?.workspaceRoot = workspace
        let reader = T3BotService()
        defer { reader.disconnect() }
        _ = try await reader.connect(configuration: readerConfiguration)
        let readBack = pinnedSpaces(in: reader)
        try #require(readBack.map(\.id) == intendedOrder)
        try #require(readBack.allSatisfy { $0.pinOrder != nil })

        try await writer.setChannelPinned(threadID: first, pinned: false)
        let remainingOrder = [third, inserted, second]
        try await waitForPins(remainingOrder, on: writer)
        _ = try await reader.connect(configuration: readerConfiguration)
        try #require(pinnedSpaces(in: reader).map(\.id) == remainingOrder)
        try #require(reader.currentT3Channels.first { $0.id == first }?.isPinned == false)
        print("T3 live pin order read back: \(readBack.map(\.id).joined(separator: ", "))")
        print("T3 live unpin read back after reconnect: \(first)")
    }

    private func pair(_ url: String, label: String) async throws -> T3PairingResult {
        let input = try T3PairingExchange.parse(url)
        return try await T3PairingExchange().exchangePairingCredential(
            origin: input.origin, credential: input.credential, clientLabel: label
        )
    }

    private func createPinOrderProject(id: String, workspace: String, pairing: T3PairingResult) async throws {
        let origin = pairing.configuration.serverURL
        let token = pairing.accessToken
        let ticket = try await T3PairingExchange().mintWebSocketTicket(origin: origin, accessToken: token)
        let request = try T3RPCClient.socketRequest(origin: origin, ticket: ticket.ticket, accessToken: token)
        let rpc = T3RPCClient(transport: T3URLSessionWebSocketTransport(request: request))
        defer { Task { await rpc.close() } }
        _ = try await rpc.call("projects.mutate", payload: .object([
            "type": .string("project.create"), "commandId": .string(UUID().uuidString), "projectId": .string(id),
            "title": .string("Pin order smoke"), "workspaceRoot": .string(workspace),
            "createWorkspaceRootIfMissing": .bool(true)
        ]))
    }

    private func pinnedSpaces(in service: T3BotService) -> [T3ChannelSummary] {
        service.currentT3Channels.filter { $0.isPinned && !$0.isMain && !$0.isArchived }
    }

    private func waitForPins(_ expected: [String], on service: T3BotService) async throws {
        // Mutation replies and the writer's shell updates arrive separately.
        let deadline = ContinuousClock.now + .seconds(5)
        while pinnedSpaces(in: service).map(\.id) != expected, ContinuousClock.now < deadline {
            try await Task.sleep(for: .milliseconds(50))
        }
        try #require(pinnedSpaces(in: service).map(\.id) == expected, "Writer did not receive the expected pin order")
    }
}
