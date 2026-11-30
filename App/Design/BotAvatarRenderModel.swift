import Foundation
import Observation
import BottoCore

@MainActor @Observable final class BotAvatarRenderModel {
    private(set) var asset: BotAvatarNativeAsset?
    private(set) var date = Date.now
    private(set) var frame: BotAvatarRenderFrame?
    private(set) var representedGeometry: String?
    private var fallbackForGeometry: String?
    @ObservationIgnored private var revision = UUID()
    @ObservationIgnored private var currentPresentation: BotAvatarPresentation?
    @ObservationIgnored private var depth = 6.0
    @ObservationIgnored private let prepareAsset: @MainActor (BotAvatarGeometry, Double) async throws -> BotAvatarNativeAsset
    @ObservationIgnored private let renderFrame: @MainActor (BotAvatarGeometry, BotAvatarFrameOptions) async throws -> BotAvatarRenderFrame
    @ObservationIgnored private let releaseInstance: @MainActor (String) async -> Void

    init() {
        prepareAsset = { try await BotAvatarRenderCache.shared.prepare($0, depth: $1) }
        renderFrame = { try await BotAvatarEngine.shared.frame($0, options: $1) }
        releaseInstance = { await BotAvatarEngine.shared.release(instanceID: $0) }
    }

    init(prepareAsset: @escaping @MainActor (BotAvatarGeometry, Double) async throws -> BotAvatarNativeAsset = {
            try await BotAvatarRenderCache.shared.prepare($0, depth: $1)
         },
         renderFrame: @escaping @MainActor (BotAvatarGeometry, BotAvatarFrameOptions) async throws -> BotAvatarRenderFrame,
         releaseInstance: @escaping @MainActor (String) async -> Void = { await BotAvatarEngine.shared.release(instanceID: $0) }) {
        self.prepareAsset = prepareAsset
        self.renderFrame = renderFrame
        self.releaseInstance = releaseInstance
    }

    /// Until an asset at `depth` is ready, the bundled resting face stands in: a pair of asset and
    /// frame from the same preparation is always drawn together.
    func drawing(for geometry: BotAvatarGeometry, depth: Double = 6) -> (asset: BotAvatarNativeAsset, frame: BotAvatarRenderFrame)? {
        let key = BotAvatarRenderCache.key(geometry, depth: depth)
        if representedGeometry == key || fallbackForGeometry == key, let asset, let frame { return (asset, frame) }
        guard let ready = BotAvatarRenderCache.shared.asset(for: geometry, depth: depth)
                ?? BotAvatarRenderCache.shared.asset(for: geometry) else { return nil }
        return (ready, ready.source.restingFrame)
    }

    func updatePresentation(_ presentation: BotAvatarPresentation) {
        currentPresentation = presentation
    }

    func run(profile: BotProfile, initialPresentation: BotAvatarPresentation, still: Bool) async {
        guard !Task.isCancelled else { return }
        if still || currentPresentation == nil { currentPresentation = initialPresentation }
        let owner = UUID()
        revision = owner
        let requested = (profile.look ?? .fallback).displayDefinition
        let fallback = BotLook.definition(for: (profile.look ?? .fallback).shape)
        depth = BotAvatarTexture(profile.look).depth
        let resting = BotAvatarActivityStyle.options(profile: profile,
            presentation: currentPresentation ?? initialPresentation, at: .now, still: true)
        let idle = resting.state == .idle && resting.mood == .neutral
        if still, idle, let ready = BotAvatarRenderCache.shared.asset(for: requested, depth: depth) {
            asset = ready
            frame = ready.source.restingFrame
            representedGeometry = BotAvatarRenderCache.key(requested, depth: depth)
            fallbackForGeometry = nil
            return
        }
        let definition: BotAvatarGeometry
        let prepared: BotAvatarNativeAsset
        do { (definition, prepared) = try await prepare(requested, fallback: fallback, owner: owner) }
        catch { return }
        guard !Task.isCancelled, revision == owner else { return }
        display(prepared, geometry: definition, requested: requested)
        for attempt in 0...2 {
            guard !Task.isCancelled, revision == owner else { return }
            let instanceID = UUID().uuidString
            do {
                try await animate(definition, profile: profile, initialPresentation: initialPresentation,
                                  still: still, owner: owner, instanceID: instanceID)
                await releaseInstance(instanceID)
                return
            } catch {
                await releaseInstance(instanceID)
                guard !still, !Task.isCancelled, revision == owner, !(error is CancellationError), attempt < 2 else { return }
                // Keep the last complete frame while a transient worker failure recovers.
                do { try await Task.sleep(for: .milliseconds(250 * (attempt + 1))) }
                catch { return }
            }
        }
    }

    private func prepare(_ requested: BotAvatarGeometry, fallback: BotAvatarGeometry,
                         owner: UUID) async throws -> (BotAvatarGeometry, BotAvatarNativeAsset) {
        var definition = requested
        var failures = 0
        while true {
            guard !Task.isCancelled, revision == owner else { throw CancellationError() }
            do { return (definition, try await prepareAsset(definition, depth)) }
            catch {
                guard !Task.isCancelled, revision == owner, !(error is CancellationError) else { throw CancellationError() }
                showFallback(for: requested, fallback: fallback)
                if case .invalidDefinition = error as? BotAvatarEngineError {
                    guard definition != fallback else { throw error }
                    definition = fallback
                    continue
                }
                guard failures < 2 else { throw error }
                failures += 1
                try await Task.sleep(for: .milliseconds(250 * failures))
            }
        }
    }

    private func showFallback(for requested: BotAvatarGeometry, fallback: BotAvatarGeometry) {
        if representedGeometry == BotAvatarRenderCache.key(requested, depth: depth), asset != nil, frame != nil { return }
        guard let safe = BotAvatarRenderCache.shared.asset(for: fallback, depth: depth)
                ?? BotAvatarRenderCache.shared.asset(for: fallback) else { return }
        display(safe, geometry: fallback, requested: requested)
    }

    private func display(_ prepared: BotAvatarNativeAsset, geometry: BotAvatarGeometry, requested: BotAvatarGeometry) {
        let key = BotAvatarRenderCache.key(geometry, depth: depth)
        if representedGeometry != key || asset?.source.key != prepared.source.key {
            frame = prepared.source.restingFrame
        }
        asset = prepared
        representedGeometry = key
        fallbackForGeometry = geometry == requested ? nil : BotAvatarRenderCache.key(requested, depth: depth)
    }

    private func animate(_ definition: BotAvatarGeometry, profile: BotProfile,
                         initialPresentation: BotAvatarPresentation, still: Bool,
                         owner: UUID, instanceID: String) async throws {
        repeat {
            guard !Task.isCancelled, revision == owner else { return }
            let options = BotAvatarActivityStyle.options(profile: profile,
                presentation: currentPresentation ?? initialPresentation, at: .now,
                still: still, instanceID: still ? nil : instanceID)
            let next = try await renderFrame(definition, options)
            guard !Task.isCancelled, revision == owner else { return }
            frame = next
            if still { return }
            try await Task.sleep(for: .milliseconds(33))
        } while !Task.isCancelled
    }

    // The wrench and the zzz keep their own clock while geometry prepares.
    func runClock(presentation: BotAvatarPresentation, still: Bool) async {
        let duration: Double = [.tools, .unavailable].contains(presentation.activity) ? .infinity : 0
        repeat {
            guard !Task.isCancelled else { return }
            date = .now
            guard !still, date.timeIntervalSince(presentation.enteredAt) < duration else { return }
            do { try await Task.sleep(for: .milliseconds(33)) } catch { return }
        } while !Task.isCancelled
    }

    func retire() {
        revision = UUID()
    }
}

/// Maps Botto's activities onto the engine's 0.5.2 states (look v2, section 4). The engine draws
/// thinking's dots, asking's "?" and blocked's "!" itself; the host adds only the wrench, the error
/// badge, the zzz and the no-signal cue beside the face.
enum BotAvatarActivityStyle {
    /// The engine's `DONE_TURN_S`: one celebration, then the bot rests.
    static let finishedDuration = 3.87

    static func state(for activity: BotMotionActivity, elapsed: Double) -> BotAvatarFrameOptions.State {
        switch activity {
        case .idle: .idle
        case .thinking: .thinking
        case .working, .tools: .working
        case .replying: .replying
        case .waiting: .asking
        case .finished: elapsed < finishedDuration ? .done : .idle
        case .failed: .blocked
        case .unavailable, .offline: .sleeping
        }
    }

    static func options(profile: BotProfile, presentation: BotAvatarPresentation, at date: Date,
                        still: Bool, instanceID: String? = nil) -> BotAvatarFrameOptions {
        let elapsed = max(0, date.timeIntervalSince(presentation.enteredAt))
        let state = state(for: presentation.activity, elapsed: elapsed)
        let look = profile.look ?? .fallback
        let texture = BotAvatarTexture(profile.look)
        let time = still ? 0 : date.timeIntervalSinceReferenceDate + phase(for: profile.id)
        // Ribbons follow the colour the body is drawn in, as on desktop.
        return .init(time: time, reducedMotion: still, depth: texture.depth, instanceID: instanceID,
                     now: date.timeIntervalSinceReferenceDate * 1000, state: state, mood: mood(for: state, profile: profile),
                     stateAge: state == .done ? elapsed : nil,
                     color: BotAvatarFinish(texture: texture, color: look.displayColor).body)
    }

    static func mood(for state: BotAvatarFrameOptions.State, profile: BotProfile) -> BotAvatarFrameOptions.Mood {
        if [.done, .replying].contains(state) { return .happy }
        return profile.look?.mood == "happy" ? .happy : .neutral
    }

    static func phase(for profileID: String) -> Double {
        let hash = profileID.utf8.reduce(UInt64(1_469_598_103_934_665_603)) { ($0 ^ UInt64($1)) &* 1_099_511_628_211 }
        return Double(hash % 60_000) / 1000
    }
}
