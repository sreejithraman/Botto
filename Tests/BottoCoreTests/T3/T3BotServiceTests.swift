import Foundation
import Testing
@testable import BottoCore

@MainActor @Suite(.timeLimit(.minutes(1))) struct T3BotServiceTests {
    private static func look(_ shape: String, color: String = "#8b5cf6") -> BotLook {
        let entry = BotLook.entry(shape)!
        return BotLook(shape: shape, definition: entry.definition, color: color, texture: "flat", origin: "chosen")
    }

    @Test(arguments: [
        #"{"shape":"circle","color":"hsl(0 68% 58%)","custom":true}"#,
        ##"{"shape":"cloud","color":"#123456","custom":true}"##,
        #"{"shape":"sun","expression":"happy","custom":true}"#,
        #"{"shape":"squircle","custom":false}"#,
        #"{"shape":"squircle"}"#,
        "{\"shape\":\"\(BotLook.signature.definition.recipe)\",\"custom\":true}",
        #"{"shape":"blobatar:seed:round","custom":true}"#,
        #"{"shape":"missing","custom":true}"#
    ])
    func legacyAvatarMigratesAndSavesOnce(avatarJSON: String) async throws {
        let host = T3ServiceHost(existing: true)
        await host.write("bot.json", "{\"displayName\":\"Existing Bot\",\"mainThreadID\":\"existing-general\",\"avatar\":\(avatarJSON)}")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let configuration = try existingConfiguration()
        _ = try await service.connect(configuration: configuration)
        let first = try #require(await host.state.files["bot.json"])
        let saved = try JSONDecoder().decode(T3BotManifest.self, from: Data(first.utf8))
        let look = try #require(saved.look)
        #expect(look.isSaved)
        #expect(saved.avatar?.custom == true)
        #expect(try JSONDecoder().decode(JSONValue.self, from: Data(first.utf8))["avatar"]["imageKind"].text == "shape")
        #expect(saved.avatar?.rawShape == look.definition?.recipe)
        #expect(saved.avatar?.color == look.color)
        let deliberate = avatarJSON.contains("\"custom\":true") && !avatarJSON.contains("blobatar") && !avatarJSON.contains("missing")
        #expect(look.origin == (deliberate ? "migrated" : "random"))
        #expect(await host.writtenFiles.filter { $0 == "bot.json" }.count == 1)
        service.disconnect()
        let reloadedHost = T3ServiceHost(existing: true)
        await reloadedHost.restore(host.state)
        let reloadedService = T3BotService(transport: { try await reloadedHost.http($0) }, webSocket: { _ in reloadedHost })
        defer { reloadedService.disconnect() }
        _ = try await reloadedService.connect(configuration: configuration)
        #expect(await reloadedHost.state.files["bot.json"] == first)
        #expect(await !reloadedHost.writtenFiles.contains("bot.json"))
    }

    @Test func manualLookWritePreservesUnknownLookAndAvatarKeys() async throws {
        let host = T3ServiceHost(existing: true)
        let look = Self.look("cloud")
        let future = JSONValue.object(["value": .number(3)])
        var json = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(T3BotManifest(displayName: "Existing Bot", mainThreadID: "existing-general")))
        json["look"] = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(look))
        json["look"]["future"] = future
        json["avatar"] = .object(["futureAvatar": .bool(true)])
        await host.write("bot.json", String(decoding: try JSONEncoder().encode(json), as: UTF8.self))
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let bot = try #require(try await service.bots().first)
        _ = try await service.setLook(Self.look("egg", color: "#123456"), for: bot)
        let saved = try JSONDecoder().decode(JSONValue.self, from: Data(try #require(await host.state.files["bot.json"]).utf8))
        #expect(saved["look"]["future"] == future)
        #expect(saved["look"]["shape"].text == "egg")
        #expect(saved["avatar"]["futureAvatar"].flag == true)
        #expect(saved["avatar"]["custom"].flag == true)
        #expect(saved["avatar"]["color"].text == "#123456")
    }

    @Test func keepingTheDefaultNameAndRolledLookCompletesSetup() async throws {
        let host = T3ServiceHost()
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        let configuration = ConnectionConfiguration(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer"))
        _ = try await service.connect(configuration: configuration)
        let untouched = try #require(try await service.bots().first)
        #expect(untouched.look == nil)
        #expect(T3FirstRun.needsBotSetup(untouched, spaces: service.currentT3Channels))
        let rolled = BotLook.roll()
        try await service.setUpBot(name: "Botto", look: rolled)
        let saved = try #require(try await service.bots().first)
        #expect(saved.look?.origin == "random")
        #expect(!T3FirstRun.needsBotSetup(saved, spaces: service.currentT3Channels))
        service.disconnect()
        let reloadedHost = T3ServiceHost()
        await reloadedHost.restore(host.state)
        let reloadedService = T3BotService(transport: { try await reloadedHost.http($0) }, webSocket: { _ in reloadedHost })
        defer { reloadedService.disconnect() }
        _ = try await reloadedService.connect(configuration: configuration)
        let reloaded = try #require(try await reloadedService.bots().first)
        #expect(reloaded.look == rolled)
        #expect(!T3FirstRun.needsBotSetup(reloaded, spaces: reloadedService.currentT3Channels))
    }

    @Test func namedBotWithoutAvatarRollsAndSavesOnce() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let configuration = try existingConfiguration()
        _ = try await service.connect(configuration: configuration)
        let first = try #require(await host.state.files["bot.json"])
        let saved = try JSONDecoder().decode(T3BotManifest.self, from: Data(first.utf8))
        #expect(saved.look?.origin == "random")
        #expect(saved.avatar?.custom == true)
        #expect(await host.writtenFiles.filter { $0 == "bot.json" }.count == 1)
        service.disconnect()
        let reloadedHost = T3ServiceHost(existing: true)
        await reloadedHost.restore(host.state)
        let reloadedService = T3BotService(transport: { try await reloadedHost.http($0) }, webSocket: { _ in reloadedHost })
        defer { reloadedService.disconnect() }
        _ = try await reloadedService.connect(configuration: configuration)
        #expect(await reloadedHost.state.files["bot.json"] == first)
        #expect(await !reloadedHost.writtenFiles.contains("bot.json"))
    }

    @Test func alreadySavedLookWinsMigrationReread() async throws {
        let host = T3ServiceHost(existing: true)
        let winner = Self.look("egg", color: "#123456")
        let replacement = T3BotManifest(displayName: "Existing Bot", look: winner, mainThreadID: "existing-general")
        try await host.replaceManifestAfterFirstRead(with: T3BotBootstrap.manifestJSON(replacement))
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        #expect(try await service.bots().first?.look == winner)
        let saved = try JSONDecoder().decode(T3BotManifest.self, from: Data(try #require(await host.state.files["bot.json"]).utf8))
        #expect(saved.look == winner)
    }

    @Test func validatorOutageLeavesTheLegacyRecipeOnDisk() async throws {
        let host = T3ServiceHost(existing: true)
        let legacy = T3BotManifest(displayName: "Existing Bot",
                                   avatar: BotAppearance(rawShape: BotLook.signature.definition.recipe, custom: true),
                                   mainThreadID: "existing-general")
        let bytes = try T3BotBootstrap.manifestJSON(legacy)
        await host.write("bot.json", bytes)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host },
                                   validateAvatar: { _ in throw BotAvatarEngineError.unavailable })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        #expect(try await service.bots().first?.look == nil)
        #expect(await host.state.files["bot.json"] == bytes)
        #expect(await !host.writtenFiles.contains("bot.json"))
    }

    @Test func aLookSavedDuringRecipeValidationWins() async throws {
        let host = T3ServiceHost(existing: true)
        let legacy = T3BotManifest(displayName: "Existing Bot",
                                   avatar: BotAppearance(rawShape: BotLook.signature.definition.recipe, custom: true),
                                   mainThreadID: "existing-general")
        try await host.write("bot.json", T3BotBootstrap.manifestJSON(legacy))
        var winner = legacy
        let chosen = Self.look("flame")
        winner.setLook(chosen, mirror: chosen.mirrorV1(definition: chosen.displayDefinition))
        let bytes = try T3BotBootstrap.manifestJSON(winner)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host },
                                   validateAvatar: { geometry in
            await host.write("bot.json", bytes)
            return geometry
        })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        #expect(try await service.bots().first?.look == chosen)
        #expect(await host.state.files["bot.json"] == bytes)
        #expect(await !host.writtenFiles.contains("bot.json"))
    }

    @Test func staleShapeDraftNotifiesTheRosterAndCanRetryWithTheWinningColor() async throws {
        let host = T3ServiceHost(existing: true)
        var manifest = T3BotManifest(displayName: "Existing Bot", look: Self.look("cat"), mainThreadID: "existing-general")
        try await host.write("bot.json", T3BotBootstrap.manifestJSON(manifest))
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let draft = try #require(try await service.bots().first)
        let winner = Self.look("cat", color: "#123456")
        manifest.setLook(winner, mirror: winner.mirrorV1(definition: winner.displayDefinition))
        let bytes = try T3BotBootstrap.manifestJSON(manifest)
        await host.write("bot.json", bytes)

        var rosterChanged = false
        service.onEvent = { if case .botsChanged = $0 { rosterChanged = true } }
        await #expect(throws: ConversationServiceError.avatarConflict) {
            try await service.setLook(Self.look("egg"), for: draft)
        }
        #expect(await host.state.files["bot.json"] == bytes)
        #expect(rosterChanged)
        let refreshed = try #require(try await service.bots().first)
        let look = try #require(refreshed.look)
        #expect(look == winner)
        let saved = try await service.setLook(look.choosing(shape: BotLook.entry("egg")), for: refreshed)
        #expect(saved.look?.shape == "egg" && saved.look?.color == winner.color)
    }

    @Test func colorEditPreservesTheStoredUnknownTexture() async throws {
        let host = T3ServiceHost(existing: true)
        var look = Self.look("cat")
        look.texture = "holo"
        let manifest = T3BotManifest(displayName: "Existing Bot", look: look, mainThreadID: "existing-general")
        try await host.write("bot.json", T3BotBootstrap.manifestJSON(manifest))
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let original = try #require(try await service.bots().first)
        let saved = try await service.setLook(look.choosing(color: "#123456"), for: original)
        #expect(saved.look?.texture == "holo")
        #expect(saved.appearance?.color == "#123456")
    }

    @Test func readOnlyWorkspaceLeavesAnUnsavedLookOnTheSignatureFallback() async throws {
        let host = T3ServiceHost(existing: true)
        let before = try #require(await host.state.files["bot.json"])
        await host.refuse("bot.json")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let bot = try #require(try await service.bots().first)
        #expect(bot.look == nil)
        #expect((bot.look ?? .fallback).displayDefinition == BotLook.signature.definition)
        #expect(await host.state.files["bot.json"] == before)
        _ = try await service.bots()
        #expect(await host.refusedFileWrites == 1)

        var changed = try JSONDecoder().decode(T3BotManifest.self, from: Data(before.utf8))
        changed.displayName = "Renamed"
        try await host.write("bot.json", T3BotBootstrap.manifestJSON(changed))
        _ = try await service.loadBotBrain()
        _ = try await service.bots()
        _ = try await service.bots()
        #expect(await host.refusedFileWrites == 2)

        changed.avatar = BotAppearance(rawShape: "circle", custom: true)
        try await host.write("bot.json", T3BotBootstrap.manifestJSON(changed))
        _ = try await service.loadBotBrain()
        await host.refuse(nil)
        #expect(try await service.bots().first?.look?.shape == "egg")
    }

    @Test func aCustomLookAcceptsValidNoncanonicalInputAndRejectsAnEmptyShape() async throws {
        let raw = BotLook.signature.definition.json.replacingOccurrences(of: "M", with: "M ")
        let geometry = try BotAvatarGeometry(json: raw)
        let host = T3ServiceHost(existing: true)
        let original = BotLook(shape: "custom", definition: geometry, color: "#ABCDEF", texture: nil, origin: "chosen")
        let manifest = T3BotManifest(displayName: "Existing Bot", look: original, mainThreadID: "existing-general")
        try await host.write("bot.json", T3BotBootstrap.manifestJSON(manifest))
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let bot = try #require(try await service.bots().first)

        var empty = original
        empty.shape = ""
        #expect(!empty.isSaved)
        await #expect(throws: ConversationServiceError.invalidAvatar) { try await service.setLook(empty, for: bot) }

        let saved = try await service.setLook(original, for: bot)
        let expected = try await BotAvatarEngine.shared.validate(geometry)
        #expect(geometry != expected)
        #expect(saved.look?.definition == expected)
        #expect(saved.appearance?.rawShape == expected.recipe)
        #expect(saved.look?.color == "#abcdef")
        #expect(saved.look?.texture == "flat")
    }

    enum ConnectionLoss: Sendable { case socket, shell, thread }

    @Test func refusesReplacementForASavedProject() async throws {
        let host = T3ServiceHost(existing: true)
        var saved = try existingConfiguration()
        saved.t3?.projectID = "deleted-project"
        saved.t3?.workspaceRoot = "/host/.botto/bots/main"
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        await #expect(throws: T3ServiceError.differentWorkspace) { try await service.connect(configuration: saved) }
        #expect(service.currentBotWorkspaceRoot == nil)
        #expect(await host.writtenFiles.isEmpty)
    }

    @Test func refusesAProjectRemovedBeforeTheFirstShellSnapshot() async throws {
        let host = T3ServiceHost(existing: true)
        await host.omitProjectFromShell()
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        await #expect(throws: T3ServiceError.differentWorkspace) {
            try await service.connect(configuration: existingConfiguration())
        }
        #expect(service.currentBotWorkspaceRoot == nil)
        #expect(await host.writtenFiles.isEmpty)
    }

    @Test func explicitPairingRecreatesADeletedProjectWithANewIdentity() async throws {
        let host = T3ServiceHost()
        await host.replayDeletedProjectOnFirstCreate()
        var configuration = try existingConfiguration()
        configuration.t3?.projectID = nil
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }

        _ = try await service.connect(configuration: configuration)
        let requests = await host.projectCreations
        #expect(requests.count == 2)
        let first = try #require(requests.first)
        let replacement = try #require(requests.last)
        #expect(replacement["projectId"] != first["projectId"])
        #expect(replacement["commandId"] != first["commandId"])
        #expect(replacement["workspaceRoot"].text == "/host/.botto/bots/main")
        #expect(try await service.bots().first?.id == replacement["projectId"].text)
        #expect(service.currentT3Channels.first(where: \.isMain) != nil)
    }

    @Test func retiresLiveWorkspaceOnRootChangeOrRemoval() async throws {
        for changedRoot in [true, false] {
            let host = T3ServiceHost(existing: true)
            let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host },
                                       reconnectDelays: [.zero])
            defer { service.disconnect() }
            let (events, observer) = AsyncStream<BotServiceEvent>.makeStream()
            service.onEvent = { observer.yield($0) }
            _ = try await service.connect(configuration: existingConfiguration())
            try await host.changeSavedProject(rootChanged: changedRoot)
            for await event in events {
                if case .disconnected = event { break }
                if case .configuration(let updated) = event {
                    #expect(updated.t3?.workspaceRoot == "/host/.botto/bots/main")
                }
            }
            #expect(service.currentBotWorkspaceRoot == nil)
            await #expect(throws: T3ServiceError.disconnected) { try await service.saveSoul("Must not move") }
            #expect(await host.ticketAttempts == 1)
        }
    }

    @Test func lostCommandAcknowledgementUsesSharedUncertainty() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host }, reconnectDelays: [])
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        await host.loseNextCommandAcknowledgement()
        await #expect(throws: ConversationServiceError.uncertain) {
            try await service.setChannelPinned(threadID: "existing-general", pinned: true)
        }
        let state = await host.state
        #expect(state.threads["existing-general"]?["pinnedAt"] != .null)
    }

    @Test func refusesAProseSaveAfterTheHostFileChanges() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let loaded = try await service.loadBotBrain().memoryMarkdown
        let draft = loaded + "\nMy new note."
        let hostText = loaded + "\nBotto’s new note."
        await host.write("MEMORY.md", hostText)

        await #expect(throws: T3ServiceError.proseChanged) { try await service.saveMemory(draft, replacing: loaded) }
        #expect(try await service.readProjectFile(relativePath: "MEMORY.md") == hostText)
        #expect(await !host.writtenFiles.contains("MEMORY.md"))
        #expect(draft == loaded + "\nMy new note.")
    }

    @Test func savesAChosenSpaceIconAndPublishesItToAConnectedClient() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let configuration = try existingConfiguration()
        _ = try await service.connect(configuration: configuration)
        let id = try await service.createChat(title: "Garden").summary.identity.stored.text
        let icon = SpaceIcon(svg: #"<svg><path d="M4 4H20V20H4Z"/></svg>"#, color: "#386947", origin: .chosen)
        #expect(service.currentT3Channels.first { $0.id == id }?.icon == nil)
        await #expect(throws: T3ServiceError.protectedMainSpace) {
            try await service.setChannelIcon(threadID: "existing-general", icon: icon)
        }
        await #expect(throws: T3ServiceError.invalidSpaceIcon) {
            try await service.setChannelIcon(threadID: id, icon: .init(svg: "<svg><script/></svg>", color: icon.color, origin: .chosen))
        }
        var reported: SpaceIcon?
        service.onEvent = { event in
            if case .spaceIconChanged(_, let threadID, let value) = event, threadID == id { reported = value }
        }
        try await service.setChannelIcon(threadID: id, icon: icon)
        let expected = try #require(icon.sanitized())
        #expect(reported == expected)
        #expect(service.currentT3Channels.first { $0.id == id }?.icon == expected)

        let path = try #require(await host.writtenFiles.first { $0.hasPrefix(".botto-space-icons/") })
        let record = try #require(await host.state.files[path])
        await host.write(path, record + "trailing bytes")
        let freshHost = T3ServiceHost(existing: true)
        await freshHost.restore(host.state)
        let freshService = T3BotService(transport: { try await freshHost.http($0) }, webSocket: { _ in freshHost })
        defer { freshService.disconnect() }
        let (events, continuation) = AsyncStream<BotServiceEvent>.makeStream()
        defer { continuation.finish() }
        freshService.onEvent = { continuation.yield($0) }
        _ = try await freshService.connect(configuration: configuration)
        for await event in events {
            if case .spaceIconChanged(_, let threadID, let restored) = event, threadID == id {
                #expect(restored == expected)
                break
            }
        }
        #expect(freshService.currentT3Channels.first { $0.id == id }?.icon == expected)
    }

    @Test func anIconSaveDoesNotInvalidateOtherDirectories() async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let icon = SpaceIcon(svg: #"<svg><path d="M4 4H20V20H4Z"/></svg>"#, color: "#386947", origin: .chosen)
        var notifications: [String] = []
        service.onEvent = { event in
            switch event {
            case .spaceIconChanged: notifications.append("icon")
            case .botsChanged: notifications.append("bots")
            case .activityBatch: notifications.append("activity")
            case .conversationDirectoryChanged: notifications.append("conversations")
            default: break
            }
        }

        try await service.setChannelIcon(threadID: "archived-channel", icon: icon)

        #expect(notifications == ["icon"])
        #expect(service.currentT3Channels.first { $0.id == "archived-channel" }?.icon == icon.sanitized())
    }

    @Test func reconnectKeepsASpaceIconUntilTheHostConfirmsRemoval() async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true, ticketStatuses: [200, 503, 200])
        let recoveredHost = T3ServiceHost(existing: true, archivedChannel: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { request in
            request.url?.absoluteString.contains("reconnect-ticket") == true ? recoveredHost : host
        }, reconnectDelays: [.milliseconds(1), .milliseconds(5)])
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let icon = SpaceIcon(svg: #"<svg><path d="M4 4H20V20H4Z"/></svg>"#, color: "#386947", origin: .chosen)
        try await service.setChannelIcon(threadID: "archived-channel", icon: icon)
        let (connections, observe) = AsyncStream<SpaceIcon?>.makeStream()
        defer { observe.finish() }
        service.onEvent = { event in
            switch event {
            case .botsChanged:
                observe.yield(service.currentT3Channels.first { $0.id == "archived-channel" }?.icon)
            case .spaceIconChanged(_, "archived-channel", nil):
                observe.yield(nil)
                observe.finish()
            default: break
            }
        }
        await host.dropSocket()
        var reconnected = connections.makeAsyncIterator()
        try #require(await reconnected.next(isolation: MainActor.shared) == .some(icon.sanitized()))
        #expect(await reconnected.next(isolation: MainActor.shared) == .some(nil))
    }

    @Test(arguments: [true, false]) func savedIconIsOnlySeededForABoundWorkspace(bound: Bool) async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        var configuration = try existingConfiguration()
        if bound { configuration.t3?.workspaceRoot = "/host/.botto/bots/main" }
        let icon = SpaceIcon(svg: #"<svg><path d="M4 4H20V20H4Z"/></svg>"#, color: "#386947", origin: .chosen)
        let cached = T3ChannelSummary(id: "archived-channel", title: "Archived channel", isMain: false, isPinned: false,
                                      isArchived: true, isUnread: false, status: .idle, preview: "", updatedAt: nil, icon: icon)
        var published: SpaceIcon?
        service.onEvent = { event in
            if case .botsChanged = event { published = service.currentT3Channels.first { $0.id == cached.id }?.icon }
        }

        _ = try await service.connect(configuration: configuration, cachedChannels: [cached])

        #expect(published == (bound ? icon.sanitized() : nil))
    }

    @Test func modelChangeMergesWithProfileEditsAndClearsSavedEffectiveChoice() async throws {
        let host = T3ServiceHost(existing: true)
        var saved = try existingConfiguration()
        saved.t3?.providerInstanceID = "previous"
        saved.t3?.model = "previous-model"
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: saved)
        let model = try #require(try await service.availableModels().first)
        let bot = try #require(try await service.bots().first)
        _ = try await service.updateProfile(.init(name: "Kit"), for: bot)
        try await service.setDefaultModel(model)
        #expect(try await service.loadBotBrain().manifest.displayName == "Kit")
        #expect(try await service.loadBotBrain().manifest.model == model.modelID)

        try await service.setDefaultModel(nil)
        #expect(try await service.loadBotBrain().manifest.model == nil)
        _ = try await service.createChat(title: "Automatic")
        #expect(await host.createdThreads.last?["modelSelection"]["model"].text == model.modelID)
    }

    @Test(arguments: [ConnectionLoss.socket, .shell, .thread])
    func reconnectsAndReattachesSelectedChannel(after loss: ConnectionLoss) async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true, ticketStatuses: [200, 503, 200])
        let recoveredHost = T3ServiceHost(existing: true, archivedChannel: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { request in
            request.url?.absoluteString.contains("reconnect-ticket") == true ? recoveredHost : host
        }, reconnectDelays: [.milliseconds(1), .milliseconds(5)])
        let (events, observe) = AsyncStream<BotServiceEvent>.makeStream()
        service.onEvent = { observe.yield($0) }
        defer { service.disconnect() }
        let info = try await service.connect(configuration: existingConfiguration())
        let profile = try ExactID("bot-project")
        let directory = try await service.conversations(profile: profile)
        let identity = try #require(directory.summaries.first { $0.identity.stored.text == "archived-channel" }?.identity)
        let originallyOpened = try await service.openChat(.stored(identity))
        var published = events.makeAsyncIterator()
        while let event = await published.next(isolation: MainActor.shared) {
            if case .connected = event { break }
        }

        switch loss {
        case .socket: await host.dropSocket()
        case .shell: try await host.endShellStream()
        case .thread: try await host.endThreadStream("archived-channel")
        }
        var sawDisconnect = false
        while let event = await published.next(isolation: MainActor.shared) {
            if case .disconnected = event { sawDisconnect = true }
            if case .connected(let reconnected) = event {
                #expect(sawDisconnect)
                #expect(reconnected == info)
                break
            }
        }
        let reattached = try await nextConversation(&published) { $0.identity == identity }
        #expect(reattached.access != originallyOpened.access)
        #expect(await host.ticketAttempts == 3)
        #expect(await recoveredHost.threadSubscriptions == ["archived-channel"])
        await #expect(throws: ConversationServiceError.staleConversation) {
            try await service.stop(access: originallyOpened.access, operationID: UUID())
        }
    }

    @Test(arguments: [true, false]) func stopsReconnectForAuthFailureOrExplicitDisconnect(authFailure: Bool) async throws {
        let host = T3ServiceHost(existing: true, ticketStatuses: [200, 401])
        let delay = authFailure ? Duration.milliseconds(5) : .milliseconds(75)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host },
                                   reconnectDelays: [delay, .milliseconds(5)])
        let (events, observe) = AsyncStream<BotServiceEvent>.makeStream()
        service.onEvent = { observe.yield($0) }
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())

        await host.dropSocket()
        var published = events.makeAsyncIterator()
        while let event = await published.next(isolation: MainActor.shared) {
            guard case .disconnected(let reason) = event else { continue }
            if !authFailure {
                service.disconnect()
                break
            }
            if reason.contains("HTTP 401") { break }
        }
        try await Task.sleep(for: delay + .milliseconds(25))
        #expect(await host.ticketAttempts == (authFailure ? 2 : 1))
        await #expect(throws: T3ServiceError.disconnected) { try await service.bots() }
    }

    private func existingConfiguration() throws -> ConnectionConfiguration {
        let origin = try #require(URL(string: "https://t3.example"))
        let connection = T3Connection(environmentID: "environment", accessToken: "bearer", projectID: "bot-project")
        return .init(serverURL: origin, t3: connection)
    }

    @Test func observesPushActivityInABottoSpaceWithoutOpeningItsChat() async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        let (activities, observed) = AsyncStream<T3PushActivity>.makeStream()
        service.onPushActivity = { observed.yield($0) }
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())

        let deadline = ContinuousClock.now + .seconds(3)
        while await host.threadSubscriptions.isEmpty, ContinuousClock.now < deadline { await Task.yield() }
        #expect(await host.threadSubscriptions == ["existing-general"])
        try await host.completeForPush("existing-general", id: "blocked-run", holding: true)
        try await host.completeForPush("existing-general")
        let activity = try #require(await firstActivity(activities))
        #expect(activity.scope == T3PushScope(environmentID: "environment", projectID: "bot-project"))
        #expect(activity.spaceID == "existing-general")
        #expect(activity.id == "fixture-routine-run")
        #expect(activity.kind == .reply)
    }

    @Test func workflowStepsStayOutOfSpacesDirectoryAndPushSubscriptions() async throws {
        let host = T3ServiceHost(existing: true)
        try await host.addWorkflowStep("workflow-active")
        try await host.addWorkflowStep("workflow-archived", archived: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        let (activities, observed) = AsyncStream<T3PushActivity>.makeStream()
        service.onPushActivity = { observed.yield($0) }
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())

        #expect(service.currentT3Channels.map(\.id) == ["existing-general"])
        let bot = try #require(try await service.bots().first)
        let profile = try ExactID(bot.id)
        let directory = try await service.conversations(profile: profile)
        #expect(directory.summaries.map { $0.identity.stored.text } == ["existing-general"])

        try await host.addWorkflowStep("workflow-live")
        try await host.completeForPush("existing-general")
        let activity = try #require(await firstActivity(activities))
        #expect(activity.spaceID == "existing-general")
        #expect(service.currentT3Channels.map(\.id) == ["existing-general"])
        #expect(await host.threadSubscriptions == ["existing-general"])
    }

    private func firstActivity(_ activities: AsyncStream<T3PushActivity>) async -> T3PushActivity? {
        await withTaskGroup(of: T3PushActivity?.self) { group in
            group.addTask {
                var iterator = activities.makeAsyncIterator()
                return await iterator.next()
            }
            group.addTask {
                try? await Task.sleep(for: .seconds(3))
                return nil
            }
            let first = await group.next()
            group.cancelAll()
            return first ?? nil
        }
    }

    @Test func openingAndExplicitlyVisitingDispatchReadWatermarks() async throws {
        let host = T3ServiceHost(existing: true, withholdFirstVisitReply: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var visits = host.visits.makeAsyncIterator()
        let profile = try ExactID("bot-project")
        let opened = try await service.openChat(.canonical(profile: profile, expectedRoot: nil))
        #expect(opened.identity.stored.text == "existing-general")
        let automatic = try #require(await visits.next(isolation: MainActor.shared))
        try await host.rejectFirstVisit()
        try await service.markChannelVisited(threadID: "existing-general")
        let explicit = try #require(await visits.next(isolation: MainActor.shared))
        for command in [automatic, explicit] {
            #expect(command["type"].text == "thread.visit")
            #expect(command["threadId"].text == "existing-general")
            #expect(command["opened"].flag == true)
            let visitedAt = try #require(command["visitedAt"].text)
            #expect(visitedAt.hasSuffix("Z"))
            #expect(T3PairingExchange.date(visitedAt) != nil)
        }
        #expect(opened.snapshot.visitMark?.hostTime == T3ServiceHost.threadCreatedAt)
        #expect(automatic["visitedAt"].text == T3ServiceHost.threadCreatedAt, "The open visits through what it opened, by the host's clock")
    }

    @Test func markingVisitedSendsTheShownHostTimeOnlyForTheCurrentAccess() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var visits = host.visits.makeAsyncIterator()
        let first = try await service.openChat(.canonical(profile: try ExactID("bot-project"), expectedRoot: nil))
        _ = try #require(await visits.next(isolation: MainActor.shared))
        let current = try await service.openChat(.stored(first.identity))
        _ = try #require(await visits.next(isolation: MainActor.shared))
        let shown = VisitMark(hostTime: "2026-11-24T12:00:05.123Z", date: Date(timeIntervalSince1970: 1_795_000_000))
        await #expect(throws: ConversationServiceError.staleConversation) { try await service.markVisited(through: shown, access: first.access) }
        // The host records a command before acknowledging it, so a sent visit is already queued here.
        try await service.markVisited(through: shown, access: current.access)
        let visit = try #require(await visits.next(isolation: MainActor.shared))
        #expect(visit["type"].text == "thread.visit")
        #expect(visit["threadId"].text == "existing-general")
        #expect(visit["visitedAt"].text == "2026-11-24T12:00:05.123Z", "The shown snapshot's host time, not the phone's clock")
        #expect(visit["opened"] == .null, "Seeing new activity in an open space isn't another open")
    }

    @Test func sendsChannelModelSelectionToT3() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())

        try await service.setChannelModel(threadID: "existing-general", providerInstanceID: "codex-2", model: "gpt-test")
        let commands = await host.modelCommands
        #expect(commands.count == 1)
        let command = try #require(commands.first)
        #expect(command["type"].text == "thread.model-selection.set")
        #expect(command["threadId"].text == "existing-general")
        #expect(command["modelSelection"] == .object(["instanceId": .string("codex-2"), "model": .string("gpt-test")]))
    }

    @Test func listsAndDownloadsWorkspaceOutputsWithoutOpeningAChannel() async throws {
        let host = T3ServiceHost(existing: true)
        let service: any BotService = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        #expect(try await service.listOutputs().isEmpty)
        #expect(await host.listedDirectories == [""])

        await host.addOutputs()
        let outputs = try await service.listOutputs()
        #expect(outputs.map(\.id) == ["outputs/nested/guide.PDF", "outputs/report.txt", "outputs/unknown.bin"])
        #expect(outputs.map(\.name) == ["guide.PDF", "report.txt", "unknown.bin"])
        #expect(outputs.map(\.mimeType) == ["application/pdf", "text/plain", "application/octet-stream"])
        let file = try #require(outputs.first)
        let artifact = try await service.downloadOutput(file)
        #expect(artifact == DownloadedArtifact(data: Data([0x25, 0x50, 0x44, 0x46, 0, 0xff]),
                                              filename: "guide.PDF", mimeType: "application/pdf"))
        #expect(await host.threadSubscriptions.isEmpty)
        let traversal = T3OutputFile(name: "outside.txt", relativePath: "outputs/../outside.txt", mimeType: "text/plain")
        await #expect(throws: T3ServiceError.invalidPath) { try await service.downloadOutput(traversal) }
    }

    @Test func workflowRoutineProposalStaysOffAndBelongsToAnActiveSpace() async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true, workflowsEnabled: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let writes = await host.writtenFiles
        let schedule = try #require(T3RoutineSchedule(hour: 9, minute: 15, days: [1, 3]))

        let proposal = try service.proposeWorkflowRoutine(name: " Check the plan ", prompt: "Review the latest notes.",
                                                          schedule: schedule, threadID: "existing-general")
        #expect(proposal.name == "Check the plan")
        #expect(proposal.threadID == "existing-general")
        #expect(proposal.schedule == schedule)
        #expect(await host.writtenFiles == writes)
        #expect(await host.createdThreads.isEmpty)
        #expect(await host.routineUpserts.isEmpty)
        #expect(throws: ConversationServiceError.wrongConversation) {
            try service.proposeWorkflowRoutine(name: "Check the plan", prompt: "Review the latest notes.",
                                               schedule: schedule, threadID: "archived-channel")
        }
    }

    @Test func turningOnAWorkflowRoutinePublishesItOnce() async throws {
        let host = T3ServiceHost(existing: true, workflowsEnabled: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let schedule = try #require(T3RoutineSchedule(hour: 9, minute: 15, days: [3, 1]))
        let proposal = try service.proposeWorkflowRoutine(name: "Check the plan", prompt: "Review the latest notes.",
                                                          schedule: schedule, threadID: "existing-general")
        #expect(await host.workflowWrites.isEmpty)
        await host.warnOnNextWorkflowSave("An unrelated workflow could not load.")
        let installed = try await service.turnOnWorkflowRoutine(proposal)
        #expect(installed.proposal == proposal)
        #expect(installed.enabled)
        #expect(try await service.turnOnWorkflowRoutine(proposal) == installed)
        #expect(try await service.listWorkflowRoutines() == [installed])
        let writes = await host.workflowWrites
        #expect(writes.count == 1)
        let write = try #require(writes.first)
        #expect(write["name"].text == "botto-routine-\(proposal.id.uuidString.lowercased()).ts")
        #expect(write["source"].text?.contains(#"T3.daily("09:15", { weekdays: [1,3] })"#) == true)
        #expect(await host.routineUpserts.isEmpty)
        #expect(await host.createdThreads.isEmpty)
    }

    @Test func pausingAndDeletingWorkflowRoutinesLeavesTheirSpaceAndLegacyTasks() async throws {
        let host = T3ServiceHost(existing: true, workflowsEnabled: true)
        try await host.seedRoutines()
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let schedule = try #require(T3RoutineSchedule(hour: 9, minute: 15, days: [3]))
        let proposal = try service.proposeWorkflowRoutine(name: "Check the plan", prompt: "Review the notes.",
                                                          schedule: schedule, threadID: "existing-general")
        let active = try await service.turnOnWorkflowRoutine(proposal)
        let paused = try await service.setWorkflowRoutineEnabled(active, enabled: false)
        #expect(!paused.enabled)
        #expect(try await service.setWorkflowRoutineEnabled(active, enabled: false) == paused)
        #expect(try await service.listWorkflowRoutines() == [paused])
        await #expect(throws: T3WorkflowRoutineError.changed) { try await service.deleteWorkflowRoutine(active) }

        try await service.deleteWorkflowRoutine(paused)
        try await service.deleteWorkflowRoutine(paused)
        #expect(try await service.listWorkflowRoutines().isEmpty)
        #expect(await host.workflowWrites.count == 2)
        #expect(await host.workflowDeletes.count == 1)
        #expect(try await service.listRoutines().map(\.id) == ["once-task"])
        #expect(service.currentT3Channels.map(\.id) == ["existing-general"])
    }

    @Test func workflowRoutineQuestionsBelongToTheLinkedSpace() async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true, workflowsEnabled: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let schedule = try #require(T3RoutineSchedule(hour: 9, minute: 15, days: [3]))
        let proposal = try service.proposeWorkflowRoutine(name: "Check the plan", prompt: "Review the notes.",
                                                          schedule: schedule, threadID: "existing-general")
        _ = try await service.turnOnWorkflowRoutine(proposal)
        let workflow = "botto-routine-\(proposal.id.uuidString.lowercased())"
        try await host.seedWorkflowQuestions(workflow: workflow)
        let activities = try await service.workflowRoutineActivity(threadID: "existing-general")
        #expect(activities.map(\.id) == ["own-run"])
        let question = try #require(activities.first?.question)
        #expect(question.choices == ["Run", "Skip"])
        #expect(try await service.workflowRoutineActivity(threadID: "archived-channel").isEmpty)
        let profile = try ExactID("bot-project")
        let linked = try T3ProjectionMapper.identity(profile: profile, threadID: "existing-general")
        let other = try T3ProjectionMapper.identity(profile: profile, threadID: "archived-channel")
        let unrelated = try await service.openChat(.stored(other))
        await #expect(throws: ConversationServiceError.wrongConversation) {
            try await service.answerWorkflowRoutineQuestion(question, choice: "Skip", access: unrelated.access)
        }
        let opened = try await service.openChat(.stored(linked))
        await #expect(throws: T3WorkflowRoutineError.questionChanged) {
            try await service.answerWorkflowRoutineQuestion(question, choice: "Delete", access: opened.access)
        }

        var snapshots = await host.holdNextWorkflowSnapshot().makeAsyncIterator()
        let pendingAnswer = Task { try await service.answerWorkflowRoutineQuestion(question, choice: "Run", access: opened.access) }
        _ = try #require(await snapshots.next(isolation: MainActor.shared))
        _ = try await service.openChat(.stored(other))
        try await host.releaseWorkflowSnapshot()
        await #expect(throws: ConversationServiceError.staleConversation) { try await pendingAnswer.value }
        #expect(await host.workflowAnswers.isEmpty)

        let reopened = try await service.openChat(.stored(linked))
        try await service.answerWorkflowRoutineQuestion(question, choice: "Skip", access: reopened.access)
        let completed = try await service.workflowRoutineActivity(threadID: "existing-general")
        #expect(completed.first?.question == nil)
        #expect(completed.first?.result == "Skipped")
        await #expect(throws: T3WorkflowRoutineError.questionChanged) {
            try await service.answerWorkflowRoutineQuestion(question, choice: "Skip", access: reopened.access)
        }
        #expect(await host.workflowAnswers.map { $0["runId"].text } == ["own-run"])
    }

    @Test func downloadStopsWhenTheSpaceChangesWhileItsURLIsSigned() async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let profile = try ExactID("bot-project")
        let linked = try T3ProjectionMapper.identity(profile: profile, threadID: "existing-general")
        let other = try T3ProjectionMapper.identity(profile: profile, threadID: "archived-channel")
        let report = ChatAttachment(name: "report.txt", path: "outputs/report.txt")
        let opened = try await service.openChat(.stored(linked))

        var signing = await host.holdNextAssetURL().makeAsyncIterator()
        let pending = Task { try await service.downloadArtifact(report, access: opened.access) }
        _ = try #require(await signing.next(isolation: MainActor.shared))
        _ = try await service.openChat(.stored(other))
        try await host.releaseAssetURL()
        await #expect(throws: ConversationServiceError.staleConversation) { try await pending.value }
        #expect(await host.assetFetches.isEmpty)

        let reopened = try await service.openChat(.stored(linked))
        #expect(try await service.downloadArtifact(report, access: reopened.access).data == Data("report".utf8))
        #expect(await host.assetFetches == ["/api/assets/signed/report.txt"])
    }

    @Test func managesProjectRoutinesThroughT3ScheduledTasks() async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true)
        try await host.seedRoutines()
        let service: any BotService = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let initial = try await service.listRoutines()
        #expect(initial.map(\.id) == ["once-task"])
        await #expect(throws: T3ServiceError.invalidResponse) {
            try await service.setRoutineEnabled(id: "other-task", enabled: false)
        }
        await #expect(throws: T3ServiceError.invalidResponse) {
            try await service.deleteRoutine(id: "other-task")
        }
        let existing = try #require(initial.first)
        #expect(existing.id == "once-task")
        #expect(existing.schedule == nil)
        #expect(existing.lastRunAt == T3PairingExchange.date("2026-11-24T12:00:00Z"))

        let daily = try #require(T3RoutineSchedule(hour: 9, minute: 0))
        let morning = try await service.createRoutine(name: "Morning brief", prompt: "Summarize inbox",
                                                      schedule: daily, threadID: nil)
        #expect(morning.name == "Morning brief")
        #expect(morning.prompt == "Summarize inbox")
        #expect(morning.enabled)
        #expect(morning.schedule == daily)
        // Without a space, a routine gets its own, named after it.
        let routineChat = try #require(await host.createdThreads.last)
        #expect(await host.createdThreads.count == 1)
        #expect(routineChat["title"].text == "Morning brief")
        #expect(routineChat["titleRenamed"].flag == true)
        #expect(morning.threadID == routineChat["threadId"].text)
        #expect(service.currentT3Channels.first { $0.id == morning.threadID }?.displayTitle == "Morning brief")
        #expect(morning.nextRunAt == T3PairingExchange.date("2026-11-25T09:00:00.000Z"))
        #expect(morning.lastRunAt == nil)

        try await service.archiveChannel(threadID: "archived-channel", archived: false)
        let workdays = try #require(T3RoutineSchedule(hour: 17, minute: 30, days: T3RoutineSchedule.weekdays))
        let weekdays = try await service.createRoutine(name: "Build report", prompt: "Summarize builds",
                                                       schedule: workdays, threadID: "archived-channel")
        #expect(weekdays.threadID == "archived-channel")
        #expect(weekdays.schedule == workdays)
        let payloads = await host.routineUpserts
        #expect(payloads.count == 2)
        #expect(payloads.first?["schedule"] == .object(["type": .string("fixed_time"), "timeOfDay": .string("09:00")]))
        #expect(payloads.last?["schedule"] == .object([
            "type": .string("fixed_time"), "timeOfDay": .string("17:30"), "weekdays": .array([1, 2, 3, 4, 5].map { .number($0) })
        ]))

        try await service.setRoutineEnabled(id: morning.id, enabled: false)
        let afterDisable = try await service.listRoutines()
        #expect(Set(afterDisable.map(\.id)) == [morning.id, weekdays.id, existing.id])
        #expect(afterDisable.first { $0.id == morning.id }?.enabled == false)

        try await service.deleteRoutine(id: morning.id)
        let afterDelete = try await service.listRoutines()
        #expect(Set(afterDelete.map(\.id)) == [weekdays.id, existing.id])
        #expect(await host.interruptedRoutineStreams >= 3)
    }

    @Test func fixedRoutineSchedulesRequireADayAndAValidTime() {
        #expect(T3RoutineSchedule(hour: 9, minute: 0, days: []) == nil)
        #expect(T3RoutineSchedule(hour: 9, minute: 0, days: [7]) == nil)
        #expect(T3RoutineSchedule(hour: 24, minute: 0) == nil)
        #expect(T3RoutineSchedule(hour: 9, minute: 60) == nil)
        #expect(T3RoutineSchedule(hour: 0, minute: 5, days: [0])?.days == [0])
    }

    @Test func lostRoutineAcknowledgementReportsAnUncertainCreation() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        await host.loseNextRoutineAcknowledgement()
        let schedule = try #require(T3RoutineSchedule(hour: 9, minute: 0))
        await #expect(throws: ConversationServiceError.uncertain) {
            try await service.createRoutine(name: "Morning brief", prompt: "Summarize inbox",
                                            schedule: schedule, threadID: nil)
        }
        #expect(await host.routineUpserts.count == 1)
        #expect(await host.createdThreads.count == 1)
    }

    @Test func bootstrapsOneBotAndRunsAChannelThroughTheService() async throws {
        let host = T3ServiceHost()
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { request in
            #expect(request.url?.absoluteString == "wss://t3.example/ws?orchestrationProtocol=2&wsTicket=short%2Bticket")
            #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
            return host
        })
        let (events, observe) = AsyncStream<BotServiceEvent>.makeStream()
        service.onEvent = { observe.yield($0) }
        defer { service.disconnect() }
        var published = events.makeAsyncIterator()
        let base = try #require(URL(string: "https://t3.example"))
        let configuration = ConnectionConfiguration(serverURL: base, t3: T3Connection(environmentID: "", accessToken: "bearer"))
        #expect(try await service.connect(configuration: configuration) == ServerInfo(version: "2.4", installID: "environment"))
        if case .configuration(let saved) = await published.next(isolation: MainActor.shared) {
            #expect(saved.t3?.environmentID == "environment")
            #expect(saved.t3?.projectID == "bot-project")
            #expect(saved.t3?.workspaceRoot == "/host/.botto/bots/main")
            #expect(saved.t3?.model == "claude-test")
        } else { Issue.record("Expected the resolved connection to be published") }

        let roster = try await service.bots()
        let bot = try #require(roster.first)
        #expect(roster.count == 1)
        #expect(bot.name == "Botto")
        let brain = try await service.loadBotBrain()
        // Connecting gives a new bot its main space, named after it.
        let mainCreation = try #require(await host.createdThreads.last)
        #expect(await host.createdThreads.count == 1)
        #expect(mainCreation["title"].text == "Botto")
        #expect(mainCreation["titleRenamed"].flag == true)
        let mainID = try #require(brain.manifest.mainThreadID)
        #expect(mainCreation["threadId"].text == mainID)
        #expect(service.currentT3Channels.map(\.id) == [mainID])
        #expect(service.currentT3Channels.first?.isMain == true)
        #expect(service.currentT3Channels.first?.displayTitle == "Botto")
        #expect(brain.skills == ["skills/check"])
        #expect(brain.soulMarkdown == T3BotBootstrap.soulMarkdown)
        let instructions = try await service.readProjectFile(relativePath: "AGENTS.md")
        for path in ["SOUL.md", "MEMORY.md", "skills/", "outputs/"] { #expect(instructions.contains(path)) }
        #expect(try await service.readProjectFile(relativePath: "CLAUDE.md") == instructions)
        #expect(try await service.availableModels().map(\.modelID) == ["claude-test"])
        await #expect(throws: T3ServiceError.invalidPath) { try await service.readProjectFile(relativePath: "../outside") }

        try await service.saveSoul("Be curious.")
        try await service.saveMemory("The first channel is for tests.")
        var manifest = brain.manifest
        manifest.description = "Other description"
        manifest.providerInstanceID = "other-provider"
        manifest.model = "other-model"
        // The service owns the main space, so an edit that lost its ID keeps it.
        manifest.mainThreadID = nil
        try await service.saveManifest(manifest)
        let afterSetup = try await service.loadBotBrain().manifest
        #expect(afterSetup.description == brain.manifest.description)
        #expect(afterSetup.providerInstanceID == brain.manifest.providerInstanceID)
        #expect(afterSetup.model == brain.manifest.model)
        let updated = try await service.updateProfile(.init(name: "Builder", description: "Builds tools"), for: bot)
        #expect(updated.name == "Builder")
        let avatar = try await service.setLook(Self.look("egg"), for: updated)
        #expect(avatar.look?.shape == "egg")
        let savedBrain = try await service.loadBotBrain()
        #expect(savedBrain.manifest.description == "Builds tools")
        #expect(savedBrain.manifest.mainThreadID == mainID)
        #expect(savedBrain.soulMarkdown == "Be curious.")
        #expect(savedBrain.memoryMarkdown == "The first channel is for tests.")
        #expect(try await service.readProjectFile(relativePath: "CLAUDE.md").contains("# Builder"))

        let profile = try ExactID(bot.id)
        // Renaming the bot leaves the main space's name to the user.
        #expect(service.currentT3Channels.map(\.displayTitle) == ["Botto"])
        let channel = try await service.createChat(title: nil)
        let identity = channel.summary.identity
        let channelID = identity.stored.text
        let creation = try #require(await host.createdThreads.last)
        #expect(creation["title"].text == "New thread")
        #expect(creation["titleRenamed"].flag == false)
        #expect(service.currentT3Channels.map(\.displayTitle) == ["Botto", "New space"])
        let listing = try await service.conversations(profile: profile)
        #expect(listing.summaries.map(\.identity.stored.text) == [mainID, channelID])
        #expect(listing.summaries.allSatisfy { !$0.isCanonical })
        let firstOpen = try await service.openChat(.stored(identity))
        #expect(firstOpen.snapshot.messages.isEmpty)
        #expect(firstOpen.activity?.reaction == nil)

        let upload = try await service.upload(data: Data("file bytes".utf8), filename: "note.txt",
                                              mimeType: "text/plain", access: firstOpen.access)
        let mainIdentity = try T3ProjectionMapper.identity(profile: profile, threadID: mainID)
        let otherSpace = try await service.openChat(.stored(mainIdentity))
        await #expect(throws: ConversationServiceError.invalidAttachment) {
            try await service.send(text: "Start", attachments: [upload], delivery: .queue,
                                   access: otherSpace.access, operationID: UUID())
        }
        let opened = try await service.openChat(.stored(identity))
        let operation = UUID()
        let send = try await service.send(text: "Start", attachments: [upload], delivery: .queue, access: opened.access,
                                          operationID: operation)
        #expect(send.source == identity)
        #expect(send.admissionID == operation.uuidString)
        let streaming = try await nextConversation(&published) { $0.snapshot.messages.last?.text == "Streaming reply" }
        #expect(streaming.access == opened.access)
        #expect(streaming.activity?.phase == .replying)
        #expect(service.currentT3Channels.first(where: { $0.id == channelID })?.preview == "Streaming reply")

        _ = try await service.send(text: "Steer", attachments: [], delivery: .steer, access: opened.access, operationID: UUID())
        _ = try await service.send(text: "Queue", attachments: [], delivery: .queue, access: opened.access, operationID: UUID())
        let queued = try await nextConversation(&published) { $0.snapshot.queuedMessages.first?.text == "Queue" }
        let message = try #require(queued.snapshot.queuedMessages.first)
        let edited = try await service.replaceQueuedMessage(message, text: "Revised", access: opened.access, operationID: UUID())
        #expect(edited.admissionID == message.submissionID)
        _ = try await nextConversation(&published) { $0.snapshot.queuedMessages.first?.text == "Revised" }

        try await host.ask(in: channelID)
        let waiting = try await nextConversation(&published) { $0.snapshot.pendingRequests.count == 2 }
        let approval = try #require(waiting.snapshot.pendingRequests.first(where: { $0.kind == .approval }))
        let question = try #require(waiting.snapshot.pendingRequests.first(where: { $0.kind == .question }))
        await #expect(throws: ConversationServiceError.invalidResponse) {
            try await service.respond(to: question, response: .text(""), access: opened.access, operationID: UUID())
        }
        _ = try await service.respond(to: approval, response: .choice("accept"), access: opened.access, operationID: UUID())
        _ = try await service.respond(to: question, response: .choice("swift"), access: opened.access, operationID: UUID())
        _ = try await service.stop(access: opened.access, operationID: UUID())
        let stopped = try await nextConversation(&published) { $0.activity?.signal?.kind == .stopped }
        #expect(!stopped.snapshot.isWorking)

        let latest = try #require(try await service.recentConversationHistory(identity))
        #expect(latest.messages.map(\.text) == ["Latest"])
        #expect(latest.hasEarlierMessages)
        let artifact = try await service.downloadArtifact(.init(name: "report.txt", path: "outputs/report.txt"), access: opened.access)
        #expect(artifact.data == Data("report".utf8))

        try await service.renameChannel(threadID: channelID, title: "Release")
        try await service.setChannelPinned(threadID: channelID, pinned: true)
        try await service.archiveChannel(threadID: channelID, archived: true)
        while service.currentT3Channels.first(where: { $0.id == channelID })?.isArchived != true {
            if await published.next(isolation: MainActor.shared) == nil { throw T3ServiceError.missingChannel }
        }
        let archived = try #require(service.currentT3Channels.first(where: { $0.id == channelID }))
        #expect(archived.title == "Release")
        #expect(archived.isPinned)

        // A bare open lands in the main space and creates nothing.
        let main = try await service.openChat(.canonical(profile: profile, expectedRoot: nil))
        #expect(main.identity.stored.text == mainID)
        #expect(await host.createdThreads.count == 2)
        let kept = try await service.openChat(.canonical(profile: profile, expectedRoot: identity.root))
        #expect(kept.identity == identity)
        let bookMergedIdentity = SessionIdentity(profile: profile, root: main.identity.root, stored: main.identity.stored,
                                                 aliases: [main.identity.root])
        let reopened = try await service.openChat(.stored(bookMergedIdentity))
        #expect(reopened.identity.stored == main.identity.stored)
        await #expect(throws: ConversationServiceError.staleConversation) {
            try await service.send(text: "Bad route", attachments: [], delivery: .queue, access: opened.access, operationID: UUID())
        }
    }

    @Test(arguments: ["m", "zz-bad"])
    func pinningSendsTheEndKeyUnlessTheLastKeyIsCorrupt(lastKey: String) async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("pinned", pinned: true, orderKey: lastKey)
        await host.addSpace("archived", pinned: true, orderKey: "z", archived: true)
        await host.addSpace("new")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())

        try await service.setChannelPinned(threadID: "new", pinned: true)
        #expect(service.currentT3Channels.first { $0.id == "new" }?.isPinned == true)
        try await service.setChannelPinned(threadID: "new", pinned: false)
        #expect(service.currentT3Channels.first { $0.id == "new" }?.isPinned == false)

        let commands = await host.pinCommands
        #expect(commands.map { $0["type"].text } == ["thread.pin", "thread.unpin"])
        #expect(commands.map { $0["threadId"].text } == ["new", "new"])
        #expect(commands.first?.fields?["orderKey"] == (lastKey == "m" ? .string("t") : nil))
        #expect(commands.last?.fields?["orderKey"] == nil)
    }

    @Test func pinningAssignsExistingKeylessPinsBeforeSendingTheNewPin() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("existing-general", pinned: true, orderKey: "d")
        await host.addSpace("keyed", pinned: true, orderKey: "g")
        await host.addSpace("a-older", pinned: true, createdAt: "2026-01-01T00:00:00Z")
        await host.addSpace("z-newer", pinned: true, createdAt: "2026-02-01T00:00:00Z")
        await host.addSpace("new")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())

        await #expect(throws: ConversationServiceError.wrongConversation) {
            try await service.setChannelPinned(threadID: "missing", pinned: true)
        }
        #expect(await host.pinCommands.isEmpty)
        try await service.setChannelPinned(threadID: "new", pinned: true)

        let commands = await host.pinCommands
        #expect(commands.map { $0["type"].text } == ["thread.pin.reorder", "thread.pin.reorder", "thread.pin.reorder", "thread.pin"])
        #expect(commands.map { $0["threadId"].text } == ["keyed", "z-newer", "a-older", "new"])
        #expect(commands.map { $0["orderKey"].text } == ["ej", "ir", "nb", "rj"])

        let shells = await host.state.threads
        #expect(shells["existing-general"]?["pinOrderKey"].text == "d")
        let saved = try T3ProjectionMapper.directory(Array(shells.values), profile: ExactID("bot-project"),
                                                      observedAt: .now, mainThreadID: "existing-general")
        #expect(T3ChatShelf.spaces(saved.channels).pinned.map(\.id) == ["keyed", "z-newer", "a-older", "new"])
    }

    @Test(arguments: [false, true])
    func pinningAtAPositionSendsTheOrderKeyWithThePin(hasKeylessPin: Bool) async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("first", pinned: true, orderKey: "g")
        await host.addSpace("last", pinned: true, orderKey: "m")
        if hasKeylessPin { await host.addSpace("keyless", pinned: true) }
        await host.addSpace("new")
        let service: any BotService = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())

        try await service.pinChannel(threadID: "new", before: "last")

        let commands = await host.pinCommands
        let reorders = hasKeylessPin ? ["first", "last", "keyless"] : []
        #expect(commands.map { $0["type"].text } == reorders.map { _ in "thread.pin.reorder" } + ["thread.pin"])
        #expect(commands.map { $0["threadId"].text } == reorders + ["new"])
        #expect(commands.last?["orderKey"].text == (hasKeylessPin ? "kk" : "j"))

        let shells = await host.state.threads
        let saved = try T3ProjectionMapper.directory(Array(shells.values), profile: ExactID("bot-project"),
                                                      observedAt: .now, mainThreadID: "existing-general")
        let expected = ["first", "new", "last"] + (hasKeylessPin ? ["keyless"] : [])
        #expect(T3ChatShelf.spaces(saved.channels).pinned.map(\.id) == expected)
    }

    @Test func movingAPinSendsThePlannedReorderCommands() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("first", pinned: true, orderKey: "gn")
        await host.addSpace("moved", pinned: true, orderKey: "f")
        await host.addSpace("keyless", pinned: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["moved", "first", "keyless"])

        try await service.movePinnedChannel(threadID: "moved", before: "keyless")

        let commands = await host.pinCommands
        #expect(commands.map { $0["type"].text } == ["thread.pin.reorder", "thread.pin.reorder"])
        #expect(commands.map { $0["threadId"].text } == ["moved", "keyless"])
        #expect(commands.map { $0["orderKey"].text } == ["nb", "tn"])
    }

    @Test func consecutiveMovesPlanAfterThePreviousProjection() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b", pinned: true, orderKey: "m")
        await host.addSpace("c", pinned: true, orderKey: "s")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()

        let first = Task { try await service.movePinnedChannel(threadID: "b", before: "a") }
        #expect(await commands.next(isolation: MainActor.shared)?["orderKey"].text == "d")
        let second = await startPinMutation { try await service.movePinnedChannel(threadID: "c", before: "a") }
        try await Task.sleep(for: .milliseconds(30))
        #expect(await host.pinCommands.map { $0["threadId"].text } == ["b"])
        try await host.releasePinShellUpdates()
        try await first.value
        try await second.value

        #expect(await host.pinCommands.map { $0["orderKey"].text } == ["d", "f"])
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["b", "c", "a"])
    }

    @Test func queuedDuplicateMoveSkipsTheRedundantWrite() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b", pinned: true, orderKey: "m")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host },
                                   pinOrderConfirmationTimeout: .milliseconds(500))
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()

        let first = Task { try await service.movePinnedChannel(threadID: "b", before: "a") }
        #expect(await commands.next(isolation: MainActor.shared)?["orderKey"].text == "d")
        let duplicate = await startPinMutation { try await service.movePinnedChannel(threadID: "b", before: "a") }
        try await host.releasePinShellUpdates()
        try await first.value
        try await duplicate.value

        #expect(await host.pinCommands.map { $0["threadId"].text } == ["b"])
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["b", "a"])
    }

    @Test(arguments: [false, true])
    func matchingShellUpdateBeforeTheAcknowledgedSequenceCannotReleaseTheNextMove(reconnects: Bool) async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b", pinned: true, orderKey: "m")
        await host.addSpace("c", pinned: true, orderKey: "s")
        await host.addSpace("x", pinned: true, orderKey: "z")
        let initialHost = reconnects ? T3ServiceHost(existing: true, initialSequence: 100) : host
        if reconnects { await initialHost.restore(host.state) }
        let service = T3BotService(transport: { try await initialHost.http($0) }, webSocket: { request in
            request.url?.absoluteString.contains("reconnect-ticket") == true ? host : initialHost
        }, reconnectDelays: [.milliseconds(1)])
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        if reconnects {
            let (connections, connected) = AsyncStream<ServerInfo>.makeStream()
            service.onEvent = { if case .connected(let info) = $0 { connected.yield(info) } }
            var connection = connections.makeAsyncIterator()
            await initialHost.dropSocket()
            _ = try #require(await connection.next(isolation: MainActor.shared))
        }
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()
        try await host.reorderFromAnotherClient("b", orderKey: "d")
        try await host.reorderFromAnotherClient("c", orderKey: "fn")
        // Restore B's host key so the pending move will produce its own shell update.
        try await host.reorderFromAnotherClient("b", orderKey: "m")

        let first = Task { try await service.movePinnedChannel(threadID: "b", before: "a") }
        #expect(await commands.next(isolation: MainActor.shared)?["orderKey"].text == "d")
        let next = await startPinMutation { try await service.movePinnedChannel(threadID: "x", before: "a") }
        var projections = observePinKey("d", on: "b", in: service).makeAsyncIterator()
        try await host.releasePinShellUpdates(count: 1)
        _ = try #require(await projections.next(isolation: MainActor.shared))
        try await Task.sleep(for: .milliseconds(30))
        #expect(await host.pinCommands.map { $0["threadId"].text } == ["b"])

        try await host.releasePinShellUpdates()
        try await first.value
        try await next.value
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["b", "c", "x", "a"])
    }

    @Test func anotherProjectsShellUpdateCanConfirmAPinMutation() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b", pinned: true, orderKey: "m")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host },
                                   pinOrderConfirmationTimeout: .milliseconds(500))
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()
        try await host.reorderFromAnotherClient("b", orderKey: "d")

        let move = Task { try await service.movePinnedChannel(threadID: "b", before: "a") }
        #expect(await commands.next(isolation: MainActor.shared)?["orderKey"].text == "d")
        _ = try await service.availableModels()
        var projections = observePinKey("d", on: "b", in: service).makeAsyncIterator()
        try await host.releasePinShellUpdates(count: 1)
        _ = try #require(await projections.next(isolation: MainActor.shared))

        try await host.addSpaceInAnotherProject()
        // The foreign event reaches the acknowledged sequence before another client moves B again.
        // A timeout fallback cannot succeed using the later key.
        try await host.reorderFromAnotherClient("b", orderKey: "f")
        projections = observePinKey("f", on: "b", in: service).makeAsyncIterator()
        try await host.releasePinShellUpdates()
        try await move.value
        _ = try #require(await projections.next(isolation: MainActor.shared))
        #expect(!service.currentT3Channels.contains { $0.id == "other-space" })
    }

    @Test(arguments: [false, true])
    func queuedDropsAppendWhenTheirDestinationIsUnpinned(sourceWasPinned: Bool) async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b", pinned: true, orderKey: "m")
        await host.addSpace("x", pinned: sourceWasPinned, orderKey: sourceWasPinned ? "d" : nil)
        await host.addSpace("archived-pin", pinned: true, orderKey: "z", archived: true)
        await host.addSpace("archived-unpinned", archived: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()

        let unpin = Task { try await service.setChannelPinned(threadID: "b", pinned: false) }
        #expect(await commands.next(isolation: MainActor.shared)?["type"].text == "thread.unpin")
        let drop = await startPinMutation {
            if sourceWasPinned { try await service.movePinnedChannel(threadID: "x", before: "b") }
            else { try await service.pinChannel(threadID: "x", before: "b") }
        }
        let duplicatePin = await startPinMutation { try await service.pinChannel(threadID: "x", before: "a") }
        try await host.releasePinShellUpdates()
        try await unpin.value
        try await drop.value
        try await duplicatePin.value

        try await service.movePinnedChannel(threadID: "b", before: "a")
        try await service.setChannelPinned(threadID: "b", pinned: false)
        try await service.pinChannel(threadID: "archived-unpinned", before: "a")
        try await service.movePinnedChannel(threadID: "archived-pin", before: "a")
        try await service.setChannelPinned(threadID: "archived-pin", pinned: false)
        await #expect(throws: ConversationServiceError.wrongConversation) {
            try await service.movePinnedChannel(threadID: "missing", before: "a")
        }
        await #expect(throws: ConversationServiceError.wrongConversation) {
            try await service.setChannelPinned(threadID: "missing", pinned: false)
        }

        let writes = await host.pinCommands
        #expect(writes.map { $0["threadId"].text } == ["b", "x"])
        #expect(writes.map { $0["type"].text } == ["thread.unpin", sourceWasPinned ? "thread.pin.reorder" : "thread.pin"])
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["a", "x"])
    }

    @Test func pinConfirmationTimeoutFailsQueuedWritesAndAllowsLaterMoves() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b", pinned: true, orderKey: "m")
        await host.addSpace("c", pinned: true, orderKey: "s")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host },
                                   pinOrderConfirmationTimeout: .milliseconds(500))
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()

        let first = Task { try await service.movePinnedChannel(threadID: "b", before: "a") }
        #expect(await commands.next(isolation: MainActor.shared)?["orderKey"].text == "d")
        let queued = await startPinMutation { try await service.setChannelPinned(threadID: "a", pinned: false) }

        await #expect(throws: T3ServiceError.pinOrderUnconfirmed) { try await first.value }
        await #expect(throws: T3ServiceError.pinOrderUnconfirmed) { try await queued.value }
        #expect(await host.pinCommands.map { $0["threadId"].text } == ["b"])

        var projections = observePinKey("d", on: "b", in: service).makeAsyncIterator()
        try await host.releasePinShellUpdates()
        _ = try #require(await projections.next(isolation: MainActor.shared))

        try await service.movePinnedChannel(threadID: "c", before: "a")
        #expect(await host.pinCommands.map { $0["orderKey"].text } == ["d", "f"])
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["b", "c", "a"])
    }

    @Test func pinConfirmationTimeoutAcceptsValuesAlreadyAppliedByAnotherClient() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b", pinned: true, orderKey: "m")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host },
                                   pinOrderConfirmationTimeout: .milliseconds(500))
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()
        try await host.reorderFromAnotherClient("b", orderKey: "d")

        let move = Task { try await service.movePinnedChannel(threadID: "b", before: "a") }
        #expect(await commands.next(isolation: MainActor.shared)?["orderKey"].text == "d")
        let queued = await startPinMutation { try await service.setChannelPinned(threadID: "a", pinned: false) }
        try await host.releasePinShellUpdates()
        try await move.value
        try await queued.value

        #expect(await host.pinCommands.map { $0["threadId"].text } == ["b", "a"])
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["b"])
    }

    @Test func uncertainLaterPinCommandFailsTheMutationAndItsSuccessor() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true)
        await host.addSpace("b", pinned: true)
        await host.addSpace("new")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var heldReplies = await host.holdPinReply(number: 2).makeAsyncIterator()

        let first = Task { try await service.pinChannel(threadID: "new", before: "b") }
        _ = try #require(await heldReplies.next(isolation: MainActor.shared))
        let queued = await startPinMutation { try await service.setChannelPinned(threadID: "a", pinned: false) }
        try await host.replyWithoutPinSequence()

        await #expect(throws: T3ServiceError.pinOrderUnconfirmed) { try await first.value }
        await #expect(throws: T3ServiceError.pinOrderUnconfirmed) { try await queued.value }
        let commands = await host.pinCommands
        #expect(commands.map { $0["type"].text } == ["thread.pin.reorder", "thread.pin.reorder"])
        #expect(commands.map { $0["threadId"].text } == ["a", "b"])
    }

    @Test func cancellingAQueuedPinMutationLetsTheNextOneProceed() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b", pinned: true, orderKey: "m")
        await host.addSpace("c", pinned: true, orderKey: "s")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()

        let first = Task { try await service.movePinnedChannel(threadID: "b", before: "a") }
        _ = try #require(await commands.next(isolation: MainActor.shared))
        let cancelled = await startPinMutation { try await service.setChannelPinned(threadID: "a", pinned: false) }
        let next = await startPinMutation { try await service.movePinnedChannel(threadID: "c", before: "a") }
        cancelled.cancel()

        await #expect(throws: CancellationError.self) { try await cancelled.value }
        #expect(await host.pinCommands.map { $0["threadId"].text } == ["b"])
        try await host.releasePinShellUpdates()
        try await first.value
        try await next.value
        #expect(await host.pinCommands.map { $0["threadId"].text } == ["b", "c"])
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["b", "c", "a"])
    }

    @Test func cancellingBeforeSendingAPinMutationLetsItsSuccessorProceed() async throws {
        let host = T3ServiceHost(existing: true)
        // Only Main is present, so the background icon refresh has no RPC work.
        await host.addSpace("existing-general", pinned: true, orderKey: "g")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())

        // The MainActor starts the mutation. Hold its first hop to the RPC actor before it can send.
        let executor = HoldFirstTaskExecutorJob()
        let unpin: @MainActor @Sendable () async throws -> Void = {
            try await service.setChannelPinned(threadID: "existing-general", pinned: false)
        }
        let cancelled = Task {
            defer { executor.finish() }
            try await withTaskExecutorPreference(executor, operation: unpin)
        }
        var jobs = executor.jobs.makeAsyncIterator()
        let request = try #require(await jobs.next(isolation: MainActor.shared))
        let next = await startPinMutation(unpin)
        cancelled.cancel()
        executor.run(request)

        await #expect(throws: CancellationError.self) { try await cancelled.value }
        try await next.value
        let writes = await host.pinCommands
        #expect(writes.map { $0["threadId"].text } == ["existing-general"])
        #expect(writes.map { $0["type"].text } == ["thread.unpin"])
    }

    @Test func cancellingADispatchedPinMutationFailsItsQueuedSuccessor() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b", pinned: true, orderKey: "m")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var heldReplies = await host.holdPinReply(number: 1).makeAsyncIterator()

        let first = Task { try await service.movePinnedChannel(threadID: "b", before: "a") }
        _ = try #require(await heldReplies.next(isolation: MainActor.shared))
        let queued = await startPinMutation { try await service.setChannelPinned(threadID: "a", pinned: false) }
        first.cancel()

        await #expect(throws: T3ServiceError.pinOrderUnconfirmed) { try await first.value }
        await #expect(throws: T3ServiceError.pinOrderUnconfirmed) { try await queued.value }
        #expect(await host.pinCommands.map { $0["threadId"].text } == ["b"])
    }

    @Test func socketLossWhileConfirmingAPinFailsTheQueueAndReconnectAllowsNewWrites() async throws {
        let host = T3ServiceHost(existing: true)
        let recoveredHost = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, orderKey: "g")
        await host.addSpace("b")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { request in
            request.url?.absoluteString.contains("reconnect-ticket") == true ? recoveredHost : host
        }, reconnectDelays: [.milliseconds(1)])
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()

        let first = Task { try await service.pinChannel(threadID: "b", before: "a") }
        #expect(await commands.next(isolation: MainActor.shared)?["type"].text == "thread.pin")
        let queued = await startPinMutation { try await service.setChannelPinned(threadID: "a", pinned: false) }
        // Read through the same socket after the pin reply while the shell update stays held.
        _ = try await service.availableModels()
        #expect(service.currentT3Channels.first { $0.id == "b" }?.isPinned == false)

        let (connections, connected) = AsyncStream<ServerInfo>.makeStream()
        service.onEvent = { if case .connected(let info) = $0 { connected.yield(info) } }
        var reconnect = connections.makeAsyncIterator()
        await recoveredHost.restore(host.state)
        await host.dropSocket()

        await #expect(throws: T3ServiceError.pinOrderUnconfirmed) { try await first.value }
        await #expect(throws: T3ServiceError.pinOrderUnconfirmed) { try await queued.value }
        #expect(await host.pinCommands.map { $0["threadId"].text } == ["b"])
        _ = try #require(await reconnect.next(isolation: MainActor.shared))
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["b", "a"])

        try await service.setChannelPinned(threadID: "a", pinned: false)
        #expect(await recoveredHost.pinCommands.map { $0["threadId"].text } == ["a"])
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["b"])
    }

    @Test func keylessRewriteConfirmsEveryAssignmentBeforeTheNextMove() async throws {
        let host = T3ServiceHost(existing: true)
        await host.addSpace("a", pinned: true, createdAt: "2026-02-01T00:00:00Z")
        await host.addSpace("b", pinned: true, createdAt: "2026-01-01T00:00:00Z")
        await host.addSpace("c", pinned: true, orderKey: "x")
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        var commands = await host.holdPinShellUpdates().makeAsyncIterator()

        let first = Task { try await service.movePinnedChannel(threadID: "c", before: "b") }
        for id in ["a", "c", "b"] {
            #expect(await commands.next(isolation: MainActor.shared)?["threadId"].text == id)
        }
        let next = await startPinMutation { try await service.movePinnedChannel(threadID: "b", before: "c") }
        var projections = observePinKey("nb", on: "c", in: service).makeAsyncIterator()
        try await host.releasePinShellUpdates(count: 2)
        _ = try #require(await projections.next(isolation: MainActor.shared))
        #expect(service.currentT3Channels.first { $0.id == "b" }?.pinOrder == nil)
        try await Task.sleep(for: .milliseconds(30))
        #expect(await host.pinCommands.count == 3)
        try await host.releasePinShellUpdates()
        try await first.value
        try await next.value

        let writes = await host.pinCommands
        #expect(writes.map { $0["threadId"].text } == ["a", "c", "b", "b"])
        #expect(writes.map { $0["orderKey"].text } == ["gn", "nb", "tn", "k"])
        #expect(T3ChatShelf.spaces(service.currentT3Channels).pinned.map(\.id) == ["a", "b", "c"])
    }

    private func observePinKey(_ key: String, on threadID: String, in service: T3BotService) -> AsyncStream<Void> {
        let (updates, observed) = AsyncStream<Void>.makeStream(bufferingPolicy: .bufferingNewest(1))
        service.onEvent = { [weak service] event in
            if case .botsChanged = event, service?.currentT3Channels.first(where: { $0.id == threadID })?.pinOrder == key {
                observed.yield(())
                observed.finish()
            }
        }
        return updates
    }

    private func startPinMutation(_ mutation: @escaping @MainActor () async throws -> Void) async -> Task<Void, Error> {
        let (started, signal) = AsyncStream<Void>.makeStream(bufferingPolicy: .bufferingNewest(1))
        let task = Task {
            signal.yield(())
            try await mutation()
        }
        var events = started.makeAsyncIterator()
        _ = await events.next(isolation: MainActor.shared)
        return task
    }

    @Test func spacesComeAndGoWithoutRewritingThePrompt() async throws {
        let host = T3ServiceHost()
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        let mainID = try #require(service.currentT3Channels.first { $0.isMain }?.id)
        let bot = try #require(try await service.bots().first)
        func promptWrites() async -> Int { await host.writtenFiles.filter { ["AGENTS.md", "CLAUDE.md"].contains($0) }.count }
        #expect(await promptWrites() == 2)

        let named = try await service.createChat(title: "Kyoto trip").summary.identity.stored.text
        #expect(await host.createdThreads.last?["title"].text == "Kyoto trip")
        #expect(await host.createdThreads.last?["titleRenamed"].flag == true)
        try await service.renameChannel(threadID: named, title: "Kyoto, slowly")
        try await service.renameChannel(threadID: mainID, title: "Home")
        try await service.setChannelPinned(threadID: named, pinned: true)
        try await service.archiveChannel(threadID: named, archived: true)
        _ = try await service.setLook(Self.look("egg"), for: bot)
        #expect(await promptWrites() == 2)

        // The main space takes any name and can't be archived.
        await #expect(throws: T3ServiceError.protectedMainSpace) {
            try await service.archiveChannel(threadID: mainID, archived: true)
        }
        #expect(try await service.loadBotBrain().manifest.mainThreadID == mainID)

        _ = try await service.updateProfile(.init(name: "Kit"), for: bot)
        #expect(await promptWrites() == 4)
        #expect(await host.createdThreads.count == 2)

        // Reconnecting adopts the same main space under the user's name for it.
        let later = T3ServiceHost(existing: true)
        await later.restore(host.state)
        let relaunched = T3BotService(transport: { try await later.http($0) }, webSocket: { _ in later })
        defer { relaunched.disconnect() }
        _ = try await relaunched.connect(configuration: existingConfiguration())
        #expect(relaunched.currentT3Channels.first { $0.isMain }?.id == mainID)
        #expect(relaunched.currentT3Channels.first { $0.isMain }?.displayTitle == "Home")
        #expect(await later.createdThreads.isEmpty)
        #expect(await later.writtenFiles.isEmpty)
    }

    @Test func aBotWithoutAModelConnectsWithoutAMainSpace() async throws {
        let host = T3ServiceHost(models: false)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        #expect(service.currentT3Channels.isEmpty)
        #expect(await host.createdThreads.isEmpty)

        // Once the host has a model, the next look at models brings the main space.
        await host.installModels()
        #expect(try await service.availableModels().map(\.modelID) == ["claude-test"])
        #expect(service.currentT3Channels.map(\.isMain) == [true])
        #expect(service.currentT3Channels.map(\.displayTitle) == ["Botto"])
    }

    @Test(arguments: [true, false])
    func recoversAnArchivedOrDeletedMainSpace(archived: Bool) async throws {
        let host = T3ServiceHost(existing: true)
        if archived { try await host.archiveFromAnotherClient("existing-general") } else { await host.deleteThread("existing-general") }
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let main = try #require(service.currentT3Channels.first { $0.isMain })
        #expect(!main.isArchived)
        #expect(main.displayTitle == "Existing Bot")
        #expect((main.id == "existing-general") == archived)
        #expect(await host.createdThreads.count == (archived ? 0 : 1))
        #expect(try await service.loadBotBrain().manifest.mainThreadID == main.id)
    }

    @Test func refusesToReplaceMainWhenItsArchiveCannotBeRead() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let (events, observer) = AsyncStream<BotServiceEvent>.makeStream()
        service.onEvent = { observer.yield($0) }
        _ = try await service.connect(configuration: existingConfiguration())
        await host.setArchiveReadDenied(true)
        try await host.archiveFromAnotherClient("existing-general")
        for await event in events {
            if case .conversationDirectoryChanged = event, service.currentT3Channels.isEmpty { break }
        }
        let profile = try ExactID("bot-project")
        await #expect(throws: T3RPCError.remote(tag: "ArchiveUnavailable", message: "Archive unavailable")) {
            try await service.openChat(.canonical(profile: profile, expectedRoot: nil))
        }
        #expect(await host.createdThreads.isEmpty)
        #expect(try await service.loadBotBrain().manifest.mainThreadID == "existing-general")
        await host.setArchiveReadDenied(false)
        _ = try await service.availableModels()
        #expect(service.currentT3Channels.first(where: \.isMain)?.id == "existing-general")
    }

    @Test func independentMainRepairsTargetTheSameThread() async throws {
        func repair() async throws -> String {
            let host = T3ServiceHost(existing: true)
            await host.deleteThread("existing-general")
            let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
            defer { service.disconnect() }
            _ = try await service.connect(configuration: existingConfiguration())
            return try #require(await host.createdThreads.first?["threadId"].text)
        }
        let first = try await repair()
        #expect(try await repair() == first)
    }

    @Test func refusesToReplaceATombstonedReplacement() async throws {
        let host = T3ServiceHost(existing: true)
        let replacement = T3ProjectionMapper.stableUUID("botto-main:bot-project:replacement:existing-general").uuidString
        await host.deleteThread("existing-general")
        await host.deleteThread(replacement)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let profile = try ExactID("bot-project")
        await #expect(throws: T3ServiceError.mainSpaceRecoveryRequired) {
            try await service.openChat(.canonical(profile: profile, expectedRoot: nil))
        }
        #expect(await host.createdThreads.isEmpty)
        #expect(try await service.loadBotBrain().manifest.mainThreadID == "existing-general")
    }

    @Test(arguments: [true, false])
    func keepsTheMainPointerWhenItsShellOrLookupIsUnavailable(lookupDenied: Bool) async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let (events, observer) = AsyncStream<BotServiceEvent>.makeStream()
        service.onEvent = { observer.yield($0) }
        _ = try await service.connect(configuration: existingConfiguration())
        await host.setMainLookupDenied(lookupDenied)
        try await host.replaceMainWithoutPublishing()
        var updates = events.makeAsyncIterator()
        while let event = await updates.next(isolation: MainActor.shared) {
            if case .conversationDirectoryChanged = event, service.currentT3Channels.isEmpty { break }
        }

        let profile = try ExactID("bot-project")
        let target = SessionTarget.canonical(profile: profile, expectedRoot: nil)
        if lookupDenied {
            await #expect(throws: T3RPCError.remote(tag: "LookupUnavailable", message: "Lookup unavailable")) {
                try await service.openChat(target)
            }
        } else {
            await #expect(throws: T3ServiceError.mainSpaceSynchronizing) { try await service.openChat(target) }
        }
        #expect(await host.createdThreads.isEmpty)
        #expect(try await service.loadBotBrain().manifest.mainThreadID == "new-main")

        await host.setMainLookupDenied(false)
        try await host.publishReplacementMain()
        while let event = await updates.next(isolation: MainActor.shared) {
            if case .conversationDirectoryChanged = event,
               service.currentT3Channels.contains(where: { $0.id == "new-main" }) { break }
        }
        let opened = try await service.openChat(.canonical(profile: profile, expectedRoot: nil))
        #expect(opened.identity.stored.text == "new-main")
        #expect(service.currentT3Channels.first(where: \.isMain)?.id == "new-main")
    }

    @Test(arguments: ["AGENTS.md", "CLAUDE.md", "bot.json"])
    func retryConvergesPromptFilesAndManifest(afterFailedWrite path: String) async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let bot = try #require(try await service.bots().first)
        let original = try await service.readProjectFile(relativePath: "bot.json")
        var expected = try await service.loadBotBrain().manifest
        expected.displayName = "Kit"
        await host.rejectNextWrite(to: path)

        await #expect(throws: T3RPCError.remote(tag: "ProjectWriteFileError", message: "Write refused")) {
            try await service.updateProfile(.init(name: "Kit"), for: bot)
        }
        #expect(try await service.readProjectFile(relativePath: "bot.json") == original)
        _ = try await service.updateProfile(.init(name: "Kit"), for: bot)
        #expect(try await service.loadBotBrain().manifest == expected)
        #expect(try await service.readProjectFile(relativePath: "AGENTS.md") == T3BotBootstrap.agentsMarkdown(expected))
        #expect(try await service.readProjectFile(relativePath: "CLAUDE.md") == T3BotBootstrap.claudeMarkdown(expected))
    }

    @Test func bootstrapUpgradesOnlyAGeneratedPrompt() async throws {
        let host = T3ServiceHost(existing: true)
        let manifest = T3BotManifest(displayName: "Existing Bot", description: "A pre-existing bot")
        await host.write("CLAUDE.md", T3BotBootstrap.legacyAgentsMarkdown(manifest))
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        #expect(try await service.readProjectFile(relativePath: "CLAUDE.md") == T3BotBootstrap.claudeMarkdown(manifest))
        #expect(try await service.readProjectFile(relativePath: "AGENTS.md") == "Custom provider instructions")
    }

    @Test func adoptsAnExistingBotsMainSpaceByWorkspaceWhenStillUnbound() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        let connection = T3Connection(environmentID: "environment", accessToken: "bearer",
                                      workspaceRoot: "/host/.botto/bots/main")
        _ = try await service.connect(configuration: ConnectionConfiguration(serverURL: origin, t3: connection))
        let brain = try await service.loadBotBrain()
        #expect(brain.manifest.displayName == "Existing Bot")
        #expect(brain.manifest.mainThreadID == "existing-general")
        #expect(brain.soulMarkdown == "Keep this soul.")
        #expect(brain.memoryMarkdown == "Keep this memory.")
        #expect(try await service.readProjectFile(relativePath: "AGENTS.md") == "Custom provider instructions")
        #expect(await host.writtenFiles.sorted() == ["CLAUDE.md", "bot.json"])
        #expect(await host.createdThreads.isEmpty)
        // The "#general" an older build gave the main space becomes the bot's name.
        #expect(service.currentT3Channels.map(\.displayTitle) == ["Existing Bot"])
        #expect(service.currentT3Channels.map(\.isMain) == [true])
    }

    @Test func firstSetupNamesTheBotAndItsMainSpaceAndSavesTheFace() async throws {
        let host = T3ServiceHost()
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        let fresh = try #require(try await service.bots().first)
        #expect(T3FirstRun.needsBotSetup(fresh, spaces: service.currentT3Channels))

        await #expect(throws: T3ServiceError.invalidName) {
            try await service.setUpBot(name: "  ", look: Self.look("cloud", color: "orange"))
        }
        #expect(T3FirstRun.needsBotSetup(fresh, spaces: service.currentT3Channels))
        let orange = try #require(BotAvatarColors.presets.first { $0.id == "orange" })
        try await service.setUpBot(name: " Miso ", look: Self.look("cloud", color: orange.hex))

        let (files, threads) = await host.state
        let saved = try JSONDecoder().decode(T3BotManifest.self, from: Data(try #require(files["bot.json"]).utf8))
        #expect(saved.displayName == "Miso")
        #expect(saved.look?.shape == "cloud")
        #expect(saved.look?.color == orange.hex)
        let main = try #require(saved.mainThreadID)
        #expect(threads[main]?["title"].text == "Miso")
        #expect(threads.count == 1)
        #expect(files["AGENTS.md"]?.hasPrefix("# Miso\n") == true)

        // Another device reads the same files, so setup is finished there too.
        let phoneHost = T3ServiceHost()
        await phoneHost.restore((files, threads))
        let phone = T3BotService(transport: { try await phoneHost.http($0) }, webSocket: { _ in phoneHost })
        defer { phone.disconnect() }
        _ = try await phone.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        let bot = try #require(try await phone.bots().first)
        #expect(bot.name == "Miso")
        #expect(!T3FirstRun.needsBotSetup(bot, spaces: phone.currentT3Channels))
        #expect(phone.currentT3Channels.map(\.displayTitle) == ["Miso"])
    }

    @Test func interruptedSetupKeepsWhatWasSavedAndCanBeTriedAgain() async throws {
        let host = T3ServiceHost()
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        let face = Self.look("cloud", color: "#f97316")

        // Without its name and face saved, nothing else may say the bot is set up.
        await host.refuse("projects.writeFile")
        await #expect(throws: (any Error).self) { try await service.setUpBot(name: "Miso", look: face) }
        let untouched = try #require(try await service.bots().first)
        #expect(T3FirstRun.needsBotSetup(untouched, spaces: service.currentT3Channels))
        #expect(service.currentT3Channels.map(\.displayTitle) == ["Botto"])

        // bot.json lands last, so a retry writes the prompts it missed.
        for path in ["AGENTS.md", "CLAUDE.md", "bot.json"] {
            await host.refuse(path)
            await #expect(throws: (any Error).self) { try await service.setUpBot(name: "Miso", look: face) }
            let files = await host.state.files
            let kept = try JSONDecoder().decode(T3BotManifest.self, from: Data(try #require(files["bot.json"]).utf8))
            #expect(kept.displayName == "Botto")
        }
        // Going back to the saved name takes the prompts back too.
        await host.refuse("thread.metadata.update")
        await #expect(throws: (any Error).self) { try await service.setUpBot(name: "Botto", look: face) }
        #expect(await host.state.files["AGENTS.md"]?.hasPrefix("# Botto\n") == true)
        #expect(await host.state.files["CLAUDE.md"]?.hasPrefix("# Botto\n") == true)

        await host.refuse("thread.metadata.update")
        await #expect(throws: (any Error).self) { try await service.setUpBot(name: "Miso", look: face) }
        #expect(await host.state.files["AGENTS.md"]?.hasPrefix("# Miso\n") == true)
        #expect(await host.state.files["CLAUDE.md"]?.hasPrefix("# Miso\n") == true)
        var saved = try JSONDecoder().decode(T3BotManifest.self, from: Data(try #require(await host.state.files["bot.json"]).utf8))
        #expect(saved.displayName == "Miso")
        #expect(saved.look?.shape == "cloud")
        #expect(service.currentT3Channels.map(\.displayTitle) == ["Botto"])

        await host.refuse(nil)
        try await service.setUpBot(name: "Mochi", look: face)
        saved = try JSONDecoder().decode(T3BotManifest.self, from: Data(try #require(await host.state.files["bot.json"]).utf8))
        #expect(saved.displayName == "Mochi")
        #expect(service.currentT3Channels.map(\.displayTitle) == ["Mochi"])
    }

    @Test(arguments: ["flat", "holo"]) func setupLeftOpenKeepsWhatAnotherDeviceChose(texture: String) async throws {
        let host = T3ServiceHost()
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        var other = try JSONDecoder().decode(T3BotManifest.self, from: Data(try #require(await host.state.files["bot.json"]).utf8))
        other.displayName = "Mochi"
        other.look = Self.look("flame")
        other.look?.texture = texture
        other.avatar = other.look.map { $0.mirrorV1(definition: $0.displayDefinition) }
        var json = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(other))
        json["look"]["futureFinish"] = .object(["grain": .number(7)])
        let winner = String(decoding: try JSONEncoder().encode(json), as: UTF8.self)
        await host.write("bot.json", winner)

        try await service.setUpBot(name: "Miso", look: Self.look("cloud", color: "#f97316"))
        let saved = try JSONDecoder().decode(T3BotManifest.self, from: Data(try #require(await host.state.files["bot.json"]).utf8))
        #expect(await host.state.files["bot.json"] == winner)
        #expect(saved.displayName == "Mochi")
        #expect(saved.avatar == other.avatar)
        // This device has caught up.
        let bot = try #require(try await service.bots().first)
        #expect(bot.name == "Mochi")
        #expect(bot.look == saved.look && bot.look?.texture == texture)
        #expect(service.currentT3Channels.map(\.displayTitle) == ["Mochi"])
    }

    @Test(arguments: ["Mochi", "Botto"]) func setupFinishedOnAnotherDeviceReachesAConnectedOne(named name: String) async throws {
        let host = T3ServiceHost()
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        let main = try #require(service.currentT3Channels.first { $0.isMain }?.id)
        var other = try JSONDecoder().decode(T3BotManifest.self, from: Data(try #require(await host.state.files["bot.json"]).utf8))
        other.displayName = name
        other.look = Self.look("flame")
        other.avatar = other.look.map { $0.mirrorV1(definition: $0.displayDefinition) }
        try await host.write("bot.json", T3BotBootstrap.manifestJSON(other))
        try await host.renameFromAnotherClient(main, to: name)

        let deadline = ContinuousClock.now + .seconds(10)
        while try await service.bots().first?.look?.origin != "chosen", ContinuousClock.now < deadline { try await Task.sleep(for: .milliseconds(5)) }
        let bot = try #require(try await service.bots().first)
        #expect(bot.name == name)
        #expect(bot.look == other.look)
    }

    @Test func aSpaceOnlyASignedOutProviderCouldAnswerWaitsToBecomeMain() async throws {
        let host = T3ServiceHost(signedOut: true)
        await host.write("bot.json", #"{"displayName":"Botto","providerInstanceID":"claude-1","model":"claude-test"}"#)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        #expect(await host.createdThreads.isEmpty)
        // Nor does just opening the bot make one.
        let profile = try ExactID("bot-project")
        await #expect(throws: T3ServiceError.missingModel) {
            _ = try await service.openChat(.canonical(profile: profile, expectedRoot: nil))
        }
        #expect(await host.createdThreads.isEmpty)
        // One someone starts anyway keeps the model they chose.
        _ = try await service.createChat(title: "Kyoto")
        #expect(await host.createdThreads.count == 1)

        await host.signIn()
        _ = try await service.providers()
        _ = try await service.availableModels()
        #expect(service.currentT3Channels.first { $0.isMain }?.displayTitle == "Botto")
    }

    @Test func aSignedOutDefaultNeverStartsASpace() async throws {
        let host = T3ServiceHost(signedOutDefault: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        let created = try #require(await host.createdThreads.first)
        #expect(created["modelSelection"]["instanceId"].text == "claude-1")
        // The choice itself is kept for when it signs in again.
        #expect(await host.state.files["bot.json"]?.contains("codex-1") == true)
    }

    @Test func aBotNamedBeforeAProviderExistsGivesItsNameToTheMainSpaceLater() async throws {
        let host = T3ServiceHost(models: false, signedOut: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        let origin = try #require(URL(string: "https://t3.example"))
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: T3Connection(environmentID: "", accessToken: "bearer")))
        #expect(service.currentT3Channels.isEmpty)
        let waiting = try await service.providers()
        #expect(waiting == [T3ProviderStatus(id: "claude-1", driver: "claudeAgent", state: .needsSignIn)])
        #expect(T3FirstRun.providersNeedingSetup(waiting) == waiting)

        try await service.setUpBot(name: "Miso", look: Self.look("flame", color: "#8b5cf6"))
        #expect(service.currentT3Channels.isEmpty)

        // Models a signed-out provider lists are no use yet.
        await host.installModels()
        #expect(try await service.availableModels().isEmpty)
        #expect(service.currentT3Channels.isEmpty)
        await host.signIn()
        let ready = try await service.providers()
        #expect(ready.map(\.state) == [.ready])
        #expect(T3FirstRun.providersNeedingSetup(ready).isEmpty)
        #expect(try await service.availableModels().map(\.modelID) == ["claude-test"])
        #expect(service.currentT3Channels.map(\.displayTitle) == ["Miso"])
        #expect(service.currentT3Channels.map(\.isMain) == [true])
    }

    @Test func autosavedBrainEditsApplyInOrderWithoutCollisions() async throws {
        let host = T3ServiceHost(existing: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        defer { service.disconnect() }
        _ = try await service.connect(configuration: existingConfiguration())
        let bot = try #require(try await service.bots().first)

        let souls = ["one", "two", "three"].map { text in Task { try await service.saveSoul(text) } }
        let name = Task { try await service.updateProfile(.init(name: "Quick"), for: bot) }
        let look = Task { try await service.setLook(Self.look("egg"), for: bot) }
        let memory = Task { try await service.saveMemory("Remember this.") }
        for save in souls { try await save.value }
        _ = try await name.value
        _ = try await look.value
        try await memory.value

        let brain = try await service.loadBotBrain()
        #expect(brain.soulMarkdown == "three")
        #expect(brain.memoryMarkdown == "Remember this.")
        #expect(brain.manifest.displayName == "Quick")
        #expect(brain.manifest.look?.shape == "egg")
        // Superseded autosaves are skipped instead of written out of order.
        #expect(await host.writtenFiles.filter { $0 == "SOUL.md" }.count < 3)
    }

    @Test func loadsArchivedChannelsAndTracksArchiveChanges() async throws {
        let host = T3ServiceHost(existing: true, archivedChannel: true)
        let service = T3BotService(transport: { try await host.http($0) }, webSocket: { _ in host })
        let (events, observe) = AsyncStream<BotServiceEvent>.makeStream()
        service.onEvent = { observe.yield($0) }
        defer { service.disconnect() }

        let origin = try #require(URL(string: "https://t3.example"))
        let connection = T3Connection(environmentID: "environment", accessToken: "bearer", projectID: "bot-project")
        _ = try await service.connect(configuration: .init(serverURL: origin, t3: connection))
        let archived = try #require(service.currentT3Channels.first(where: { $0.id == "archived-channel" }))
        #expect(archived.isArchived)
        #expect(archived.isPinned)

        let bot = try #require(try await service.bots().first)
        let profile = try ExactID(bot.id)
        let directory = try await service.conversations(profile: profile)
        let identity = try #require(directory.summaries.first(where: { $0.identity.stored.text == archived.id })?.identity)
        #expect(try await service.openChat(.stored(identity)).identity == identity)

        try await service.archiveChannel(threadID: archived.id, archived: false)
        #expect(service.currentT3Channels.first(where: { $0.id == archived.id })?.isArchived == false)

        try await host.archiveFromAnotherClient(archived.id)
        var published = events.makeAsyncIterator()
        while service.currentT3Channels.first(where: { $0.id == archived.id })?.isArchived != true {
            guard let event = await published.next(isolation: MainActor.shared) else { throw T3ServiceError.missingChannel }
            if case .disconnected = event { throw T3ServiceError.disconnected }
        }
        #expect(service.currentT3Channels.first(where: { $0.id == archived.id })?.isPinned == true)
    }

    private func nextConversation(_ events: inout AsyncStream<BotServiceEvent>.Iterator,
                                  matching: (OpenedConversation) -> Bool) async throws -> OpenedConversation {
        while let event = await events.next(isolation: MainActor.shared) {
            if case .conversation(let update) = event, matching(update) { return update }
            if case .disconnected = event { throw T3ServiceError.disconnected }
        }
        throw T3ServiceError.disconnected
    }
}

extension T3BotServiceTests {
    private var lan: URL { URL(string: "http://192.168.1.20:3774")! }
    private var tailscale: URL { URL(string: "http://100.64.1.2:3774")! }
    private var tunnel: URL { URL(string: "https://botto.example.com")! }

    private func paired(_ primary: URL, _ alternates: [URL], lastReached: URL? = nil) -> ConnectionConfiguration {
        ConnectionConfiguration(serverURL: primary, installID: "environment",
                                t3: T3Connection(environmentID: "environment", accessToken: "bearer", projectID: "bot-project"),
                                alternateRoutes: alternates, lastReachedRoute: lastReached)
    }

    @Test func connectionsFallBackPastDeadAndForeignRoutesAndRememberTheOneThatWorked() async throws {
        let host = T3ServiceHost(existing: true)
        let reconnected = T3ServiceHost(existing: true)
        let requests = RouteRequests()
        let sockets = SocketHosts()
        let service = T3BotService(transport: { request in
            await requests.record(request)
            switch request.url?.host {
            case "botto.example.com": throw URLError(.timedOut)
            // Another T3 now answers at the LAN address. It must not see the token.
            case "192.168.1.20":
                return try routeReply(request, #"{"environmentId":"someone-else","label":"Other","serverVersion":"2.0","orchestrationProtocolVersion":2}"#)
            default: return try await host.http(request)
            }
        }, webSocket: { request in
            sockets.record(request)
            return request.url?.absoluteString.contains("reconnect-ticket") == true ? reconnected : host
        })
        var saved: ConnectionConfiguration?
        service.onEvent = { (event: BotServiceEvent) in if case .configuration(let updated) = event { saved = updated } }
        defer { service.disconnect() }

        _ = try await service.connect(configuration: paired(lan, [tailscale, tunnel]))
        let probes = await requests.seen.filter { $0.path == "/.well-known/t3/environment" }
        // HTTPS first, then the HTTP routes in paired order.
        #expect(probes.map(\.host) == ["botto.example.com", "192.168.1.20", "100.64.1.2"])
        // HTTPS gets 15 seconds, other routes but the last get 5, and the last keeps 30.
        #expect(probes.map(\.timeout) == [15, 5, 30])
        #expect(await requests.seen.filter(\.authorized).allSatisfy { $0.host == "100.64.1.2" })
        #expect(sockets.hosts == ["100.64.1.2"])
        let remembered = try #require(saved)
        #expect(remembered.serverURL == lan)
        #expect(remembered.alternateRoutes == [tailscale, tunnel])
        #expect(remembered.lastReachedRoute == tailscale)

        service.disconnect()
        let before = await requests.seen.count
        _ = try await service.connect(configuration: remembered)
        // The HTTPS route still leads; the route that last worked leads the HTTP ones.
        #expect(await requests.seen.dropFirst(before).prefix(2).map(\.host) == ["botto.example.com", "100.64.1.2"])
    }

    enum RouteBreak: CaseIterable { case ticket, socket }

    @Test(arguments: RouteBreak.allCases)
    func aRouteThatAnswersButWontConnectIsSkippedForTheNext(_ broken: RouteBreak) async throws {
        let host = T3ServiceHost(existing: true)
        let requests = RouteRequests()
        let sockets = SocketHosts()
        let service = T3BotService(transport: { request in
            await requests.record(request)
            if broken == .ticket, request.url?.host == "botto.example.com", request.url?.path == "/api/auth/websocket-ticket/rpc" {
                let url = try #require(request.url)
                return (Data(), try #require(HTTPURLResponse(url: url, statusCode: 503, httpVersion: nil, headerFields: nil)))
            }
            return try await host.http(request)
        }, webSocket: { request in
            sockets.record(request)
            // The tunnel serves the environment probe but refuses the WebSocket upgrade.
            return request.url?.host == "botto.example.com" ? RefusedSocket() : host
        })
        var saved: ConnectionConfiguration?
        service.onEvent = { (event: BotServiceEvent) in if case .configuration(let updated) = event { saved = updated } }
        defer { service.disconnect() }

        _ = try await service.connect(configuration: paired(lan, [tunnel]))
        #expect(sockets.hosts == (broken == .socket ? ["botto.example.com", "192.168.1.20"] : ["192.168.1.20"]))
        // The workspace is read only at the route that connected.
        #expect(await requests.at("/api/projects") == ["192.168.1.20"])
        #expect(saved?.lastReachedRoute == lan)
    }

    @Test func noTokenGoesToAnHTTPRouteWhileAnHTTPSRouteAnswers() async throws {
        let host = T3ServiceHost(existing: true)
        let requests = RouteRequests()
        let sockets = SocketHosts()
        let service = T3BotService(transport: { request in
            await requests.record(request)
            return try await host.http(request)
        }, webSocket: { request in
            sockets.record(request)
            return host
        })
        defer { service.disconnect() }

        // Even when the LAN route is the primary and last worked.
        _ = try await service.connect(configuration: paired(lan, [tunnel], lastReached: lan))
        #expect(await requests.seen.allSatisfy { $0.host == "botto.example.com" })
        #expect(sockets.hosts == ["botto.example.com"])
    }

    @Test func aTokenT3RefusesEndsTheSearchInsteadOfTryingItElsewhere() async throws {
        let host = T3ServiceHost(existing: true, ticketStatuses: [401])
        let requests = RouteRequests()
        let service = T3BotService(transport: { request in
            await requests.record(request)
            return try await host.http(request)
        }, webSocket: { _ in host })
        defer { service.disconnect() }
        await #expect(throws: T3PairingError.credentialRefused) {
            try await service.connect(configuration: paired(lan, [tunnel]))
        }
        #expect(await requests.seen.allSatisfy { $0.host == "botto.example.com" })
    }

    enum RelayFailure: CaseIterable { case ticketForbidden, ticketUnauthorized, projectsUnavailable }

    /// A relay in front of the tunnel answers for itself, without T3's refusal body, so the next route
    /// is tried. Nothing in the workspace was written at the tunnel.
    @Test(arguments: RelayFailure.allCases)
    func aRelaysOwnErrorBeforeAnyWriteMovesOnToTheNextRoute(_ failure: RelayFailure) async throws {
        let host = T3ServiceHost(existing: true)
        let tunnelSocket = BrokenConfigSocket.valid
        let requests = RouteRequests()
        let sockets = SocketHosts()
        let service = T3BotService(transport: { request in
            await requests.record(request)
            let url = try #require(request.url)
            let status: Int? = switch (failure, url.path) {
            case (.ticketForbidden, "/api/auth/websocket-ticket/rpc"): 403
            case (.ticketUnauthorized, "/api/auth/websocket-ticket/rpc"): 401
            case (.projectsUnavailable, "/api/projects"): 503
            default: nil
            }
            if url.host == "botto.example.com", let status {
                return (Data("<html>Relay error</html>".utf8),
                        try #require(HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)))
            }
            return try await host.http(request)
        }, webSocket: { request in
            sockets.record(request)
            return request.url?.host == "botto.example.com" ? tunnelSocket : host
        })
        var saved: ConnectionConfiguration?
        service.onEvent = { (event: BotServiceEvent) in if case .configuration(let updated) = event { saved = updated } }
        defer { service.disconnect() }

        _ = try await service.connect(configuration: paired(lan, [tunnel]))
        #expect(saved?.lastReachedRoute == lan)
        let reachedTunnelSocket = failure == .projectsUnavailable
        #expect(sockets.hosts == (reachedTunnelSocket ? ["botto.example.com", "192.168.1.20"] : ["192.168.1.20"]))
        #expect(await requests.at("/api/projects") == (reachedTunnelSocket ? ["botto.example.com", "192.168.1.20"] : ["192.168.1.20"]))
        // The tunnel's socket saw only the config read before it was closed: nothing was created or written there.
        #expect(await tunnelSocket.tags == (reachedTunnelSocket ? ["server.getConfig"] : []))
    }
}

extension T3BotServiceTests {
    @Test(arguments: BrokenConfigSocket.Reply.allCases)
    func aRouteWhoseConfigFailsOrLacksTheEnvironmentIsSkippedForTheNext(_ reply: BrokenConfigSocket.Reply) async throws {
        let host = T3ServiceHost(existing: true)
        let broken = BrokenConfigSocket(reply)
        let requests = RouteRequests()
        let sockets = SocketHosts()
        let service = T3BotService(transport: { request in
            await requests.record(request)
            return try await host.http(request)
        }, webSocket: { request in
            sockets.record(request)
            return request.url?.host == "botto.example.com" ? broken : host
        })
        var saved: ConnectionConfiguration?
        service.onEvent = { (event: BotServiceEvent) in if case .configuration(let updated) = event { saved = updated } }
        defer { service.disconnect() }

        _ = try await service.connect(configuration: paired(lan, [tunnel]))
        #expect(sockets.hosts == ["botto.example.com", "192.168.1.20"])
        // Nothing about the workspace is read, created or written at the route that failed.
        #expect(await broken.tags == ["server.getConfig"])
        #expect(await requests.at("/api/projects") == ["192.168.1.20"])
        #expect(saved?.lastReachedRoute == lan)
    }
}

/// A socket that answers `server.getConfig` with an RPC error, with a config that doesn't name the
/// environment, or (`valid`) with one that does. Every request gets that reply.
actor BrokenConfigSocket: T3WebSocketTransport {
    enum Reply: CaseIterable, Sendable { case failure, defect, missingEnvironment }
    private let exit: String
    private(set) var tags: [String] = []
    private let (replies, replier) = AsyncStream<Data>.makeStream()
    init(_ reply: Reply) {
        exit = switch reply {
        case .failure: #"{"_tag":"Failure","cause":[{"_tag":"Fail","error":{"_tag":"ConfigError","message":"Unavailable"}}]}"#
        case .defect: #"{"_tag":"Failure","cause":[{"_tag":"Die","defect":"Lost"}]}"#
        case .missingEnvironment: #"{"_tag":"Success","value":{"cwd":"/srv","providers":[]}}"#
        }
    }
    static var valid: BrokenConfigSocket { .init(exit: #"{"_tag":"Success","value":{"environment":{"environmentId":"environment"}}}"#) }
    private init(exit: String) { self.exit = exit }

    func send(_ data: Data) async throws {
        let frame = try JSONDecoder().decode(JSONValue.self, from: data)
        guard frame["_tag"].text == "Request", let id = frame["id"].text else { return }
        tags.append(frame["tag"].text ?? "")
        replier.yield(Data(#"{"_tag":"Exit","requestId":"\#(id)","exit":\#(exit)}"#.utf8))
    }

    func receive() async throws -> Data {
        for await data in replies { return data }
        throw T3RPCError.closed
    }

    func close() async { replier.finish() }
}

/// A WebSocket whose upgrade the server refused.
private actor RefusedSocket: T3WebSocketTransport {
    func send(_ data: Data) async throws { throw URLError(.badServerResponse) }
    func receive() async throws -> Data { throw URLError(.badServerResponse) }
    func close() async {}
}

private final class HoldFirstTaskExecutorJob: TaskExecutor {
    let jobs: AsyncStream<UnownedJob>
    private let firstJob: AsyncStream<UnownedJob>.Continuation

    init() { (jobs, firstJob) = AsyncStream.makeStream(bufferingPolicy: .bufferingOldest(1)) }

    func enqueue(_ job: consuming ExecutorJob) {
        let job = UnownedJob(job)
        if case .enqueued = firstJob.yield(job) { firstJob.finish() }
        else { run(job) }
    }

    func run(_ job: UnownedJob) {
        DispatchQueue.global().async { job.runSynchronously(on: self.asUnownedTaskExecutor()) }
    }

    func finish() { firstJob.finish() }
}

private actor T3ServiceHost: T3WebSocketTransport {
    static let threadCreatedAt = "2026-11-24T12:00:00.000Z"
    private let socket = T3TestSocket()
    private let root = "/host/.botto/bots/main"
    private var projectID = "bot-project"
    private let time = "2026-11-24T12:00:00Z"
    private let existing: Bool
    private var models: Bool
    private var signedOut: Bool
    private let signedOutDefault: Bool
    private var probedSignedOut: Bool
    private var refused: String?
    private let ticketStatuses: [Int]
    /// T3's own refusal of a token, as its authentication middleware answers it with HTTP 401.
    static let refusal = #"{"_tag":"EnvironmentAuthInvalidError","code":"auth_invalid","reason":"invalid_credential","traceId":"trace"}"#
    nonisolated let visits: AsyncStream<JSONValue>
    private let visitCommands: AsyncStream<JSONValue>.Continuation
    private let workflowsEnabled: Bool
    private var withholdFirstVisitReply: Bool
    private var withheldVisitID: String?
    private(set) var modelCommands: [JSONValue] = []
    private(set) var pinCommands: [JSONValue] = []
    private var observingPinCommands: AsyncStream<JSONValue>.Continuation?
    private var heldPinShellUpdates: [JSONValue]?
    private var holdingPinReply: (number: Int, signal: AsyncStream<Void>.Continuation)?
    private var heldPinReplyID: String?
    private var outputsAvailable = false
    private(set) var listedDirectories: [String] = []
    private var scheduledTasks: [String: JSONValue] = [:]
    private var workflowDefinitions: [String: JSONValue] = [:]
    private(set) var workflowWrites: [JSONValue] = []
    private var workflowSaveWarning: String?
    private(set) var workflowDeletes: [String] = []
    private(set) var workflowAnswers: [JSONValue] = []
    private var workflowRuns: [JSONValue] = []
    private var workflowQuestions: [JSONValue] = []
    private var waitingForWorkflowSnapshot: AsyncStream<String>.Continuation?
    private var heldWorkflowSnapshotID: String?
    private var waitingForAssetURL: AsyncStream<String>.Continuation?
    private var heldAssetURL: (id: String, reply: JSONValue)?
    private(set) var assetFetches: [String] = []
    private var routineStreams: Set<String> = []
    private(set) var interruptedRoutineStreams = 0
    private(set) var routineUpserts: [JSONValue] = []
    private(set) var ticketAttempts = 0
    private(set) var threadSubscriptions: [String] = []
    private(set) var writtenFiles: [String] = []
    private(set) var refusedFileWrites = 0
    private var rejectedWritePath: String?
    private var deniesArchiveReads = false
    private var deniesMainLookup = false
    private var omitsShellProject = false
    private var dropsCommandAcknowledgement = false
    private var dropsRoutineAcknowledgement = false
    private var replaysDeletedProject = false
    private(set) var projectCreations: [JSONValue] = []
    private(set) var createdThreads: [JSONValue] = []
    private var files: [String: String] = [:]
    private var manifestAfterFirstRead: String?
    private var threads: [String: JSONValue] = [:]
    private var deletedThreadIDs: Set<String> = []
    private var sequence: Int
    private var shellStream: String?
    private var threadStreams: [String: String] = [:]

    init(existing: Bool = false, archivedChannel: Bool = false, ticketStatuses: [Int] = [200],
         withholdFirstVisitReply: Bool = false, models: Bool = true, signedOut: Bool = false,
         signedOutDefault: Bool = false, workflowsEnabled: Bool = false, initialSequence: Int = 0) {
        self.existing = existing
        sequence = initialSequence
        self.workflowsEnabled = workflowsEnabled
        self.models = models
        self.signedOut = signedOut
        probedSignedOut = signedOut
        self.signedOutDefault = signedOutDefault
        self.ticketStatuses = ticketStatuses
        self.withholdFirstVisitReply = withholdFirstVisitReply
        (visits, visitCommands) = AsyncStream.makeStream(bufferingPolicy: .bufferingNewest(16))
        if existing {
            files = [
                "bot.json": #"{"displayName":"Existing Bot","description":"A pre-existing bot","mainThreadID":"existing-general"}"#,
                "SOUL.md": "Keep this soul.", "MEMORY.md": "Keep this memory.", "AGENTS.md": "Custom provider instructions"
            ]
            threads["existing-general"] = .object(["id": .string("existing-general"), "projectId": .string(projectID),
                                                  "title": .string("#general"), "status": .string("idle")])
        }
        if signedOutDefault {
            files["bot.json"] = #"{"displayName":"Botto","description":"","providerInstanceID":"codex-1","model":"gpt-test"}"#
        }
        if archivedChannel {
            threads["archived-channel"] = .object([
                "id": .string("archived-channel"), "projectId": .string(projectID), "title": .string("Archived channel"),
                "archivedAt": .string(time), "pinnedAt": .string(time)
            ])
        }
    }

    func addSpace(_ id: String, pinned: Bool = false, orderKey: String? = nil, archived: Bool = false, createdAt: String? = nil) {
        var shell: JSONValue = .object(["id": .string(id), "projectId": .string(projectID), "title": .string(id)])
        if pinned { shell["pinnedAt"] = .string(time) }
        if let orderKey { shell["pinOrderKey"] = .string(orderKey) }
        if archived { shell["archivedAt"] = .string(time) }
        if let createdAt { shell["createdAt"] = .string(createdAt) }
        threads[id] = shell
    }

    func holdPinShellUpdates() -> AsyncStream<JSONValue> {
        let (commands, continuation) = AsyncStream<JSONValue>.makeStream()
        observingPinCommands = continuation
        heldPinShellUpdates = []
        return commands
    }

    func reorderFromAnotherClient(_ thread: String, orderKey: String) throws {
        threads[thread]?["pinOrderKey"] = .string(orderKey)
        try shellUpdate(thread, holdForPin: true)
    }

    func addSpaceInAnotherProject() throws {
        threads["other-space"] = .object(["id": .string("other-space"), "projectId": .string("other-project"),
                                         "title": .string("Other Space")])
        try shellUpdate("other-space", holdForPin: true)
    }

    func releasePinShellUpdates(count: Int? = nil) throws {
        let updates = try #require(heldPinShellUpdates)
        let stream = try #require(shellStream)
        if let count {
            heldPinShellUpdates = Array(updates.dropFirst(count))
            try chunk(stream, values: Array(updates.prefix(count)))
        } else {
            heldPinShellUpdates = nil
            try chunk(stream, values: updates)
        }
    }

    func holdPinReply(number: Int) -> AsyncStream<Void> {
        let (replies, signal) = AsyncStream<Void>.makeStream(bufferingPolicy: .bufferingNewest(1))
        holdingPinReply = (number, signal)
        return replies
    }

    func replyWithoutPinSequence() throws {
        let id = try #require(heldPinReplyID)
        heldPinReplyID = nil
        try emit(.object(["_tag": .string("Exit"), "requestId": .string(id),
                          "exit": .object(["_tag": .string("Success"), "value": .object([:])])]))
    }

    func addWorkflowStep(_ id: String, archived: Bool = false) throws {
        var shell: JSONValue = .object([
            "id": .string(id), "projectId": .string(projectID), "title": .string("Workflow step"),
            "lineage": .object(["workflowStep": .bool(true)])
        ])
        if archived { shell["archivedAt"] = .string(time) }
        threads[id] = shell
        try shellUpdate(id)
    }

    func archiveFromAnotherClient(_ thread: String) throws {
        threads[thread]?["archivedAt"] = .string(time)
        try shellUpdate(thread)
    }

    var state: (files: [String: String], threads: [String: JSONValue]) { (files, threads) }
    func restore(_ state: (files: [String: String], threads: [String: JSONValue])) {
        (files, threads) = (state.files, state.threads)
    }
    func installModels() { models = true }
    func signIn() { signedOut = false }
    func renameFromAnotherClient(_ thread: String, to title: String) throws {
        threads[thread]?["title"] = .string(title)
        try shellUpdate(thread)
    }
    /// Fails one RPC, thread command or file write until told otherwise.
    func refuse(_ name: String?) { refused = name }
    func deleteThread(_ id: String) {
        threads[id] = nil
        deletedThreadIDs.insert(id)
    }
    func write(_ path: String, _ contents: String) { files[path] = contents }
    func replaceManifestAfterFirstRead(with contents: String) { manifestAfterFirstRead = contents }
    func rejectNextWrite(to path: String) { rejectedWritePath = path }
    func setArchiveReadDenied(_ denied: Bool) { deniesArchiveReads = denied }
    func setMainLookupDenied(_ denied: Bool) { deniesMainLookup = denied }
    func omitProjectFromShell() { omitsShellProject = true }
    func loseNextCommandAcknowledgement() { dropsCommandAcknowledgement = true }
    func loseNextRoutineAcknowledgement() { dropsRoutineAcknowledgement = true }
    func replayDeletedProjectOnFirstCreate() { replaysDeletedProject = true }

    func replaceMainWithoutPublishing() throws {
        let stream = try #require(shellStream)
        threads["existing-general"] = nil
        threads["new-main"] = .object([
            "id": .string("new-main"), "projectId": .string(projectID), "title": .string("New Main")
        ])
        files["bot.json"] = #"{"displayName":"Existing Bot","mainThreadID":"new-main"}"#
        sequence += 1
        try chunk(stream, values: [.object([
            "kind": .string("thread.removed"), "sequence": .number(Double(sequence)),
            "location": .string("active"), "threadId": .string("existing-general")
        ])])
    }

    func publishReplacementMain() throws { try shellUpdate("new-main") }

    func changeSavedProject(rootChanged: Bool) throws {
        let stream = try #require(shellStream)
        if rootChanged {
            var moved = project
            moved["workspaceRoot"] = .string("/host/other-bot")
            try chunk(stream, values: [.object(["kind": .string("project.updated"), "project": moved])])
        } else {
            try chunk(stream, values: [.object(["kind": .string("project.removed"), "projectId": .string(projectID)])])
        }
    }

    func addOutputs() { outputsAvailable = true }

    func warnOnNextWorkflowSave(_ message: String) { workflowSaveWarning = message }

    func holdNextWorkflowSnapshot() -> AsyncStream<String> {
        let (requests, continuation) = AsyncStream<String>.makeStream()
        waitingForWorkflowSnapshot = continuation
        return requests
    }

    func releaseWorkflowSnapshot() throws {
        let id = try #require(heldWorkflowSnapshotID)
        heldWorkflowSnapshotID = nil
        try sendWorkflowSnapshot(id)
    }

    func holdNextAssetURL() -> AsyncStream<String> {
        let (requests, continuation) = AsyncStream<String>.makeStream()
        waitingForAssetURL = continuation
        return requests
    }

    func releaseAssetURL() throws {
        let held = try #require(heldAssetURL)
        heldAssetURL = nil
        try emit(.object(["_tag": .string("Exit"), "requestId": .string(held.id),
                          "exit": .object(["_tag": .string("Success"), "value": held.reply])]))
    }

    private func sendWorkflowSnapshot(_ id: String) throws {
        try chunk(id, values: [.object(["runs": .array(workflowRuns), "questions": .array(workflowQuestions)])])
    }

    func seedWorkflowQuestions(workflow: String) throws {
        workflowRuns = [
            try t3JSON(#"{"runId":"own-run","version":1,"status":"waiting","result":null}"#),
            try t3JSON(#"{"runId":"foreign-run","workflow":"foreign-workflow","version":1,"status":"waiting","result":null}"#),
        ]
        workflowRuns[0]["workflow"] = .string(workflow)
        workflowRuns.append(.object([
            "runId": .string("old-run"), "workflow": .string(workflow), "version": .number(1),
            "status": .string("completed"), "result": .string("Older result"),
        ]))
        workflowQuestions = [
            try t3JSON(#"{"runId":"own-run","name":"run-routine","request":{"title":"Run the Routine?","choices":["Run","Skip"],"data":{"threadId":"existing-general"}}}"#),
            try t3JSON(#"{"runId":"foreign-run","name":"run-routine","request":{"title":"Foreign question","choices":["Run","Skip"],"data":{"threadId":"existing-general"}}}"#),
        ]
    }

    func seedRoutines() throws {
        let once = scheduledTask(id: "once-task", input: try t3JSON("""
        {"title":"One-time brief","prompt":"Write a brief","enabled":false,
         "projectId":"bot-project","threadId":"existing-general","threadMode":"continue",
         "schedule":{"type":"once","runAt":"\(time)"},"workspaceStrategy":{"type":"root"},
         "modelSelection":{"instanceId":"claude-1","model":"claude-test"},
         "runtimeMode":"approval-required","interactionMode":"default"}
        """), lastRun: .string(time))
        scheduledTasks["once-task"] = once
        var other = once
        other["id"] = .string("other-task")
        other["projectId"] = .string("other-project")
        scheduledTasks["other-task"] = other
    }

    private func scheduledTask(id: String, input: JSONValue, lastRun: JSONValue = .null) -> JSONValue {
        var task = input
        task["id"] = .string(id)
        task["createdAt"] = .string(time)
        task["updatedAt"] = .string(time)
        task["createdBy"] = .string("user")
        task["creationSource"] = .string("mobile")
        task["nextRunAt"] = input["enabled"].flag == true ? .string("2026-11-25T09:00:00.000Z") : .null
        task["lastRunAt"] = lastRun
        task["lastRunStatus"] = .string(lastRun == .null ? "never" : "succeeded")
        task["lastRunError"] = .null
        task["runCount"] = .number(lastRun == .null ? 0 : 1)
        return task
    }

    func http(_ request: URLRequest) throws -> (Data, HTTPURLResponse) {
        let url = try #require(request.url)
        if url.path == "/api/assets/signed/guide.PDF" {
            #expect(request.httpMethod == "GET")
            #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
            let response = try #require(HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil))
            return (Data([0x25, 0x50, 0x44, 0x46, 0, 0xff]), response)
        }
        let json: String
        let status: Int
        switch url.path {
        case "/.well-known/t3/environment":
            json = #"{"environmentId":"environment","label":"Host","serverVersion":"2.4","orchestrationProtocolVersion":2}"#
            status = 200
        case "/api/auth/websocket-ticket/rpc":
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer bearer")
            status = ticketAttempts < ticketStatuses.count ? ticketStatuses[ticketAttempts] : 200
            let ticket = ticketAttempts == 0 ? "short+ticket" : "reconnect-ticket"
            ticketAttempts += 1
            json = status == 401 ? T3ServiceHost.refusal : """
            {"ticket":"\(ticket)","expiresAt":"2099-11-24T12:00:00Z"}
            """
        case "/api/projects":
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer bearer")
            json = try String(decoding: JSONValue.object(["projects": .array(existing ? [project] : [])]).data, as: UTF8.self)
            status = 200
        case "/api/attachments/upload/signed":
            #expect(request.httpMethod == "POST")
            #expect(request.httpBody == Data("file bytes".utf8))
            json = ""
            status = 204
        case "/api/assets/signed/report.txt":
            #expect(request.httpMethod == "GET")
            assetFetches.append(url.path)
            json = "report"
            status = 200
        default:
            #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer bearer")
            #expect(request.value(forHTTPHeaderField: "x-t3-orchestration-protocol") == "2")
            if url.path.hasSuffix("/bounded") {
                let id = url.deletingLastPathComponent().lastPathComponent
                json = """
                {"historyCursor":"older+page","hasMoreHistory":true,
                 "projection":{"thread":{"id":"\(id)"},
                  "visibleTurnItems":[{"position":0,"item":{"id":"latest","type":"assistant_message","text":"Latest"}}]}}
                """
                status = 200
            } else {
                Issue.record("Unexpected HTTP request \(url.path)")
                json = ""
                status = 404
            }
        }
        return (Data(json.utf8), try #require(HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)))
    }

    func send(_ data: Data) throws {
        let frame = try JSONDecoder().decode(JSONValue.self, from: data)
        switch frame["_tag"].text {
        case "Ack", "Pong": return
        case "Interrupt":
            let thread = threadStreams.first { $0.value == frame["requestId"].text }?.key
            if let thread { threadStreams[thread] = nil }
            if let id = frame["requestId"].text, routineStreams.remove(id) != nil { interruptedRoutineStreams += 1 }
            return
        case "Ping": try emit(.object(["_tag": .string("Pong")])); return
        case "Request": break
        default: Issue.record("Unexpected RPC frame"); return
        }
        let id = try #require(frame["id"].text)
        let request = frame["payload"]
        if let refused, frame["tag"].text == refused || request["type"].text == refused
            || (frame["tag"].text == "projects.writeFile" && request["relativePath"].text == refused) {
            if frame["tag"].text == "projects.writeFile" { refusedFileWrites += 1 }
            try emit(t3JSON("""
            {"_tag":"Exit","requestId":"\(id)","exit":{"_tag":"Failure","cause":[
             {"_tag":"Fail","error":{"_tag":"DispatchError","message":"Refused"}}
            ]}}
            """))
            return
        }
        let reply: JSONValue
        switch frame["tag"].text {
        case "server.getConfig", "server.refreshProviders":
            // Only a refresh looks again; the config repeats what was last found.
            if frame["tag"].text == "server.refreshProviders" { probedSignedOut = signedOut }
            reply = try t3JSON("""
            {"cwd":"/srv","environment":{"environmentId":"environment"},"threadSnapshotPagination":true,
             "settings":{"defaultRuntimeMode":"approval-required","workflowsEnabled":\(workflowsEnabled)},
             "providers":[{"instanceId":"claude-1","driver":"claudeAgent","displayName":"Claude",
               "installed":true,"enabled":true,"auth":{"status":"\(probedSignedOut ? "unauthenticated" : "authenticated")"},"models":[\(models ? #"{"slug":"claude-test","name":"Claude Test","isDefault":true}"# : "")]}
             \(signedOutDefault ? #",{"instanceId":"codex-1","driver":"codex","installed":true,"enabled":true,"auth":{"status":"unauthenticated"},"models":[{"slug":"gpt-test"}]}"# : "")]}
            """)
        case "projects.mutate":
            #expect(!existing)
            #expect(request["type"].text == "project.create")
            #expect(request["workspaceRoot"].text == (projectCreations.isEmpty ? "~/.botto/bots/main" : root))
            #expect(request["createWorkspaceRootIfMissing"].flag == true)
            projectCreations.append(request)
            if replaysDeletedProject { projectID = try #require(request["projectId"].text) }
            var createdProject = project
            if replaysDeletedProject, projectCreations.count == 1 { createdProject["deletedAt"] = .string(time) }
            reply = createdProject
        case "projects.readFile":
            #expect(request["cwd"].text == root)
            let path = try #require(request["relativePath"].text)
            let value = files[path]
            if path == "bot.json", let replacement = manifestAfterFirstRead {
                files[path] = replacement
                manifestAfterFirstRead = nil
            }
            #expect(value != nil || request["allowMissing"].flag == true)
            reply = .object(["relativePath": .string(path), "contents": .string(value ?? ""),
                             "truncated": .bool(false), "exists": .bool(value != nil)])
        case "projects.writeFile":
            #expect(request["cwd"].text == root)
            let path = try #require(request["relativePath"].text)
            if rejectedWritePath == path {
                rejectedWritePath = nil
                try reject(id, tag: "ProjectWriteFileError", message: "Write refused")
                return
            }
            let contents = try #require(request["contents"].text)
            files[path] = contents
            writtenFiles.append(path)
            reply = .object(["relativePath": .string(path)])
        case "projects.listEntries":
            #expect(request["cwd"].text == root)
            let directory = try #require(request["directoryPath"].text)
            listedDirectories.append(directory)
            let entries: [(String, String)]
            switch directory {
            case "": entries = outputsAvailable ? [("skills", "directory"), ("outputs", "directory")] : [("skills", "directory")]
            case "skills": entries = [("skills/check", "directory")]
            case "outputs": entries = [("outputs/report.txt", "file"), ("outputs/nested", "directory"),
                                         ("outputs/Meeting 10:30.md", "file"), ("outputs/unknown.bin", "file")]
            case "outputs/nested": entries = [("outputs/nested/guide.PDF", "file")]
            case ".botto-space-icons": entries = files.keys.filter { $0.hasPrefix(directory + "/") }.map { ($0, "file") }
            default: throw T3ServiceError.invalidPath
            }
            reply = .object(["entries": .array(entries.map { .object(["path": .string($0.0), "kind": .string($0.1)]) }),
                             "truncated": .bool(false)])
        case "orchestration.subscribeShell":
            #expect(request["requestCompletionMarker"].flag == true)
            shellStream = id
            try chunk(id, values: [
                .object(["kind": .string("snapshot"), "snapshot": .object([
                    "snapshotSequence": .number(Double(sequence)),
                    "projects": .array(omitsShellProject ? [] : [project]),
                    "threads": .array(threads.values.filter { $0["archivedAt"] == .null }),
                    "archivedThreads": .array([])
                ])]),
                .object(["kind": .string("synchronized")])
            ])
            return
        case "orchestration.getThreadLinkMetadata":
            if deniesMainLookup {
                try reject(id, tag: "LookupUnavailable", message: "Lookup unavailable")
                return
            }
            let ids = try #require(request["threadIds"].list)
            var metadata: [String: JSONValue] = [:]
            for id in ids.compactMap(\.text) {
                if let thread = threads[id] {
                    metadata[id] = .object(["projectId": thread["projectId"], "title": thread["title"]])
                }
            }
            reply = .object(metadata)
        case "orchestration.getArchivedShellSnapshot":
            if deniesArchiveReads {
                try reject(id, tag: "ArchiveUnavailable", message: "Archive unavailable")
                return
            }
            reply = .object([
                "snapshotSequence": .number(Double(sequence)),
                "threads": .array(threads.values.filter { $0["archivedAt"] != .null })
            ])
        case "orchestration.subscribeThread":
            #expect(request["requestCompletionMarker"].flag == true)
            #expect(request["acceptBoundedSnapshot"].flag == true)
            let thread = try #require(request["threadId"].text)
            threadSubscriptions.append(thread)
            threadStreams[thread] = id
            try chunk(id, values: [
                .object(["kind": .string("snapshot"), "snapshotSequence": .number(Double(sequence)),
                         "projection": .object(["thread": .object(["id": .string(thread), "createdAt": .string(Self.threadCreatedAt)]),
                                                "visibleTurnItems": .array([])])]),
                .object(["kind": .string("synchronized")])
            ])
            return
        case "orchestration.dispatchCommand":
            if request["type"].text == "thread.create", let thread = request["threadId"].text,
               threads[thread] != nil || deletedThreadIDs.contains(thread) {
                try reject(id, tag: "OrchestrationV2DispatchCommandError",
                           message: "Thread \(thread) already exists. Use a new thread id.")
                return
            }
            let previousPinCount = pinCommands.count
            let previousSequence = sequence
            try apply(request)
            if let holdingPinReply, pinCommands.count > previousPinCount, pinCommands.count == holdingPinReply.number {
                self.holdingPinReply = nil
                heldPinReplyID = id
                holdingPinReply.signal.yield(())
                holdingPinReply.signal.finish()
                return
            }
            if dropsCommandAcknowledgement {
                dropsCommandAcknowledgement = false
                try emit(.object(["_tag": .string("Defect"), "defect": .string("Lost acknowledgement")]))
                return
            }
            if request["type"].text == "thread.visit", withholdFirstVisitReply {
                withholdFirstVisitReply = false
                withheldVisitID = id
                return
            }
            if sequence == previousSequence { sequence += 1 }
            reply = .object(["sequence": .number(Double(sequence))])
        case "attachments.createUploadUrl":
            #expect(request["type"].text == "file")
            #expect(request["name"].text == "note.txt")
            #expect(request["sizeBytes"].integer == 10)
            reply = try t3JSON(#"{"attachmentId":"uploaded","relativeUrl":"/api/attachments/upload/signed","expiresAt":4100000000000}"#)
        case "assets.createUrl":
            let resource = request["resource"]
            if resource["_tag"].text == "draft-workspace-file" {
                #expect(resource["cwd"].text == root)
                #expect(resource["path"].text == "outputs/nested/guide.PDF")
                #expect(resource["disposition"].text == "attachment")
                reply = try t3JSON(#"{"relativeUrl":"/api/assets/signed/guide.PDF","expiresAt":4100000000000}"#)
            } else {
                #expect(resource["_tag"].text == "workspace-file")
                #expect(resource["path"].text == "outputs/report.txt")
                reply = try t3JSON(#"{"relativeUrl":"/api/assets/signed/report.txt","expiresAt":4100000000000}"#)
            }
            if let observer = waitingForAssetURL {
                heldAssetURL = (id, reply)
                waitingForAssetURL = nil
                observer.yield(id)
                observer.finish()
                return
            }
        case "workflows.subscribe":
            if let observer = waitingForWorkflowSnapshot {
                heldWorkflowSnapshotID = id
                waitingForWorkflowSnapshot = nil
                observer.yield(id)
                observer.finish()
            } else {
                try sendWorkflowSnapshot(id)
            }
            return
        case "workflows.answer":
            workflowAnswers.append(request)
            let run = try #require(workflowRuns.firstIndex { $0["runId"] == request["runId"] })
            workflowRuns[run]["status"] = .string("completed")
            workflowRuns[run]["result"] = .string("Skipped")
            workflowQuestions.removeAll { $0["runId"] == request["runId"] && $0["name"] == request["name"] }
            reply = .null
        case "workflows.getDefinition":
            reply = .object(["single": .bool(false), "files": .array(Array(workflowDefinitions.values)),
                             "problems": .array([])])
        case "workflows.saveDefinition":
            workflowWrites.append(request)
            let name = try #require(request["name"].text)
            let workflow = String(name.dropLast(3))
            let source = try #require(request["source"].text)
            let registration = try #require(source.firstMatch(of: /version <= ([0-9]+)/))
            let version = try #require(Int(registration.1))
            workflowDefinitions[name] = .object(["name": .string(name), "source": request["source"],
                                                  "workflows": .array((1...version).map { .string("\(workflow)@\($0)") }),
                                                  "problems": .array([])])
            let warnings = workflowSaveWarning.map { [JSONValue.object(["message": .string($0)])] } ?? []
            workflowSaveWarning = nil
            reply = .object(["changed": .bool(true), "problems": .array(warnings)])
        case "workflows.deleteDefinition":
            let name = try #require(request["name"].text)
            workflowDeletes.append(name)
            reply = .object(["changed": .bool(workflowDefinitions.removeValue(forKey: name) != nil), "problems": .array([])])
        case "scheduledTasks.subscribe":
            #expect(request == .object([:]))
            routineStreams.insert(id)
            try chunk(id, values: [.object(["tasks": .array(Array(scheduledTasks.values)), "timeZone": .string("UTC")])])
            return
        case "scheduledTasks.upsert":
            #expect(request["projectId"].text == projectID)
            #expect(request["threadMode"].text == "continue")
            #expect(request["workspaceStrategy"] == .object(["type": .string("root")]))
            #expect(request["modelSelection"] == .object(["instanceId": .string("claude-1"), "model": .string("claude-test")]))
            #expect(request["runtimeMode"].text == "approval-required")
            #expect(request["interactionMode"].text == "default")
            routineUpserts.append(request)
            let taskID = "task-\(routineUpserts.count)"
            let task = scheduledTask(id: taskID, input: request)
            scheduledTasks[taskID] = task
            if dropsRoutineAcknowledgement {
                dropsRoutineAcknowledgement = false
                try emit(.object(["_tag": .string("Defect"), "defect": .string("Lost acknowledgement")]))
                return
            }
            reply = .object(["task": task])
        case "scheduledTasks.setEnabled":
            let taskID = try #require(request["id"].text)
            #expect(request == .object(["id": .string(taskID), "enabled": .bool(false)]))
            var task = try #require(scheduledTasks[taskID])
            task["enabled"] = request["enabled"]
            task["nextRunAt"] = .null
            scheduledTasks[taskID] = task
            reply = .object(["task": task])
        case "scheduledTasks.delete":
            let taskID = try #require(request["id"].text)
            #expect(request == .object(["id": .string(taskID)]))
            let removed = scheduledTasks.removeValue(forKey: taskID)
            _ = try #require(removed)
            reply = .object(["id": .string(taskID)])
        default:
            Issue.record("Unexpected RPC \(frame["tag"].text ?? "")")
            throw T3ServiceError.invalidResponse
        }
        try emit(.object(["_tag": .string("Exit"), "requestId": .string(id),
                          "exit": .object(["_tag": .string("Success"), "value": reply])]))
    }

    func receive() async throws -> Data { try await socket.receive() }
    func close() async { await socket.close() }
    func dropSocket() { socket.incoming.finish(throwing: T3RPCError.transport) }

    func completeForPush(_ thread: String, id: String = "fixture-routine-run", holding: Bool = false) throws {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        threads[thread]?["status"] = .string("completed")
        threads[thread]?["latestRunId"] = .string(id)
        threads[thread]?["latestRunCompletedAt"] = .string(formatter.string(from: .now))
        threads[thread]?["pendingBackgroundTasks"] = holding ? .array([.object(["kind": .string("subagent")])]) : .array([])
        try shellUpdate(thread)
    }

    func endShellStream() throws { try endStream(#require(shellStream)) }

    func endThreadStream(_ thread: String) throws { try endStream(#require(threadStreams[thread])) }

    private func endStream(_ id: String) throws {
        try emit(.object(["_tag": .string("Exit"), "requestId": .string(id),
                          "exit": .object(["_tag": .string("Success"), "value": .null])]))
    }

    func rejectFirstVisit() throws {
        let id = try #require(withheldVisitID)
        try emit(t3JSON("""
        {"_tag":"Exit","requestId":"\(id)","exit":{"_tag":"Failure","cause":[
         {"_tag":"Fail","error":{"_tag":"DispatchError","message":"Could not mark channel visited"}}
        ]}}
        """))
    }

    func ask(in thread: String) throws {
        try event("turn-item.updated", payload: t3JSON(#"{"id":"approval-item","type":"approval_request","requestId":"approval","prompt":"Run it?"}"#), thread: thread)
        try event("runtime-request.updated", payload: t3JSON(#"{"id":"approval","kind":"command","status":"pending"}"#), thread: thread)
        try event("turn-item.updated", payload: t3JSON("""
        {"id":"question-item","type":"user_input_request","requestId":"question",
         "questions":[{"id":"language","header":"Language","question":"Which?","options":[{"label":"Swift","value":"swift"}]}]}
        """), thread: thread)
        try event("runtime-request.updated", payload: t3JSON(#"{"id":"question","kind":"user_input","status":"pending"}"#), thread: thread)
    }

    private var project: JSONValue {
        .object(["id": .string(projectID), "workspaceRoot": .string(root), "defaultModelSelection": .null])
    }

    private func apply(_ command: JSONValue) throws {
        let thread = try #require(command["threadId"].text)
        let previousShell = threads[thread]
        switch command["type"].text {
        case "thread.create":
            #expect(command["projectId"].text == projectID)
            #expect(command["modelSelection"]["instanceId"].text == "claude-1")
            #expect(command["modelSelection"]["model"].text == "claude-test")
            createdThreads.append(command)
            threads[thread] = .object(["id": .string(thread), "projectId": .string(projectID),
                                       "title": command["title"], "status": .string("idle"),
                                       "modelSelection": command["modelSelection"],
                                       "updatedAt": .string("2026-11-24T12:00:0\(createdThreads.count)Z")])
            try shellUpdate(thread)
        case "message.dispatch":
            switch command["text"].text {
            case "Start":
                #expect(command["attachments"].list?.first?["id"].text == "uploaded")
                #expect(command["dispatchMode"]["type"].text == "start_immediately")
                // The first message of an untitled space seeds its title.
                #expect(command["titleSeed"].text == "Start")
                try event("turn-item.updated", payload: t3JSON("""
                {"type":"user_message","id":"start-message","text":"Start","updatedAt":"\(time)"}
                """), thread: thread)
                try event("run.created", payload: t3JSON("""
                {"id":"running","status":"running","ordinal":1,"startedAt":"\(time)"}
                """), thread: thread)
                try event("turn-item.updated", payload: t3JSON("""
                {"type":"assistant_message","id":"reply","runId":"running","streaming":true,"text":"Streaming reply","updatedAt":"\(time)"}
                """), thread: thread)
            case "Steer":
                #expect(command["titleSeed"] == .null)
                #expect(command["dispatchMode"]["type"].text == "steer_active")
                #expect(command["dispatchMode"]["targetRunId"].text == "running")
            case "Queue":
                #expect(command["dispatchMode"]["type"].text == "queue_after_active")
                try event("message.updated", payload: t3JSON(#"{"id":"queued-msg","text":"Queue"}"#), thread: thread)
                try event("run.created", payload: t3JSON(#"{"id":"queued","status":"queued","userMessageId":"queued-msg","ordinal":2,"queuePosition":1}"#), thread: thread)
            default: Issue.record("Unexpected send")
            }
        case "queued-run.edit":
            #expect(command["runId"].text == "queued")
            #expect(command["text"].text == "Revised")
            try event("message.updated", payload: .object(["id": .string("queued-msg"), "text": command["text"]]), thread: thread)
        case "runtime-request.respond":
            let request = try #require(command["requestId"].text)
            if request == "approval" { #expect(command["decision"].text == "accept") }
            else if request == "question" { #expect(command["answers"]["language"].text == "swift") }
            else { Issue.record("Unexpected request ID") }
            try event("runtime-request.updated", payload: .object(["id": .string(request), "status": .string("resolved")]), thread: thread)
        case "run.interrupt":
            #expect(command["runId"].text == "running")
            try event("run.updated", payload: t3JSON("""
            {"id":"running","status":"interrupted","ordinal":1,"completedAt":"\(time)"}
            """), thread: thread)
        case "thread.metadata.update":
            threads[thread]?["title"] = command["title"]
            try shellUpdate(thread)
        case "thread.visit":
            visitCommands.yield(command)
        case "thread.model-selection.set":
            modelCommands.append(command)
        case "thread.pin":
            threads[thread]?["pinnedAt"] = .string(time)
            threads[thread]?["pinOrderKey"] = command["orderKey"]
            try recordPinCommand(command, thread: thread, previousShell: previousShell)
        case "thread.unpin":
            threads[thread]?["pinnedAt"] = .null
            threads[thread]?["pinOrderKey"] = .null
            try recordPinCommand(command, thread: thread, previousShell: previousShell)
        case "thread.pin.reorder":
            threads[thread]?["pinOrderKey"] = command["orderKey"]
            try recordPinCommand(command, thread: thread, previousShell: previousShell)
        case "thread.archive":
            try archiveFromAnotherClient(thread)
        case "thread.unarchive":
            threads[thread]?["archivedAt"] = .null
            try shellUpdate(thread)
        default: Issue.record("Unexpected orchestration command")
        }
    }

    private func recordPinCommand(_ command: JSONValue, thread: String, previousShell: JSONValue?) throws {
        pinCommands.append(command)
        if threads[thread] != previousShell { try shellUpdate(thread, holdForPin: true) }
        observingPinCommands?.yield(command)
    }

    private func shellUpdate(_ thread: String, holdForPin: Bool = false) throws {
        guard let stream = shellStream, let shell = threads[thread] else { return }
        sequence += 1
        let item: JSONValue
        if shell["archivedAt"] == .null {
            item = .object(["kind": .string("thread.updated"), "sequence": .number(Double(sequence)),
                            "location": .string("active"), "thread": shell])
        } else {
            item = .object(["kind": .string("thread.removed"), "sequence": .number(Double(sequence)),
                            "location": .string("active"), "threadId": .string(thread)])
        }
        if holdForPin, heldPinShellUpdates != nil { heldPinShellUpdates?.append(item) }
        else { try chunk(stream, values: [item]) }
    }

    private func event(_ type: String, payload: JSONValue, thread: String) throws {
        let stream = try #require(threadStreams[thread])
        sequence += 1
        let event: JSONValue = .object(["id": .string("event-\(sequence)"), "threadId": .string(thread),
                                         "type": .string(type), "occurredAt": .string(time), "payload": payload])
        try chunk(stream, values: [.object(["kind": .string("event"), "sequence": .number(Double(sequence)), "event": event])])
    }

    private func chunk(_ requestID: String, values: [JSONValue]) throws {
        try emit(.object(["_tag": .string("Chunk"), "requestId": .string(requestID), "values": .array(values)]))
    }

    private func reject(_ id: String, tag: String, message: String) throws {
        try emit(.object(["_tag": .string("Exit"), "requestId": .string(id), "exit": .object([
            "_tag": .string("Failure"), "cause": .array([
                .object(["_tag": .string("Fail"), "error": .object(["_tag": .string(tag), "message": .string(message)])])
            ])
        ])]))
    }

    private func emit(_ frame: JSONValue) throws { socket.incoming.yield(try frame.data) }
}
