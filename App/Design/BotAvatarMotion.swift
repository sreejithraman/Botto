import SwiftUI
import BottoCore

enum BotMotionActivity: String, CaseIterable, Identifiable {
    case idle = "Idle", thinking = "Thinking", working = "Working"
    case tools = "Using tool", failed = "Error"
    case waiting = "Needs you", replying = "Replying", finished = "Finished"
    case unavailable = "Unavailable", offline = "Offline"
    var id: Self { self }
    var isWorkingPhase: Bool { [.thinking, .working, .tools, .replying].contains(self) }
    var isSleeping: Bool { self == .unavailable || self == .offline }
    var detail: String {
        switch self {
        case .idle: "Breathes, blinks and looks around, in the look's resting mood."
        case .thinking: "The body gives way to three hopping dots."
        case .working: "Bent over the work; ribbons sweep round now and then."
        case .tools: "Working, plus a little wrench beside the face."
        case .failed: "The body gives way to a \"!\" that holds, with the error cue."
        case .waiting: "The body gives way to a \"?\" that tilts."
        case .replying: "Working's bob without the ribbons, with happy eyes."
        case .finished: "Celebrates once with ribbons, then rests."
        case .unavailable: "Eyes shut and a slow breath, with a little zzz."
        case .offline: "Eyes shut and a slow breath, with the no-signal cue."
        }
    }

    static func observed(_ status: BotStatus?) -> Self {
        switch status {
        case .idle: .idle
        case .working: .working
        case .waiting: .waiting
        case nil: .unavailable
        }
    }
}

struct BotAvatarMotion: View {
    let profile: BotProfile
    let size: CGFloat
    let presentation: BotAvatarPresentation
    let still: Bool
    var minimumCueTop: Double? = nil
    @State private var model = BotAvatarRenderModel()
    @State private var materialStill: UIImage?
    @State private var liveID = UUID()
    @State private var live = false
    @State private var liveReady = false
    /// When a material face last looked at the time: a finished turn rests after its celebration.
    @State private var materialClock = Date.now
    @Environment(\.displayScale) private var displayScale

    private var look: BotLook { profile.look ?? .fallback }
    private var texture: BotAvatarTexture { BotAvatarTexture(profile.look) }

    var body: some View {
        let geometry = look.displayDefinition
        let reaction = BotCharacterFrame.resolve(elapsed: still ? .infinity : max(0, model.date.timeIntervalSince(presentation.enteredAt)),
                                                 activity: presentation.activity, still: still)
        Group {
            if let (asset, frame) = model.drawing(for: geometry, depth: texture.depth) {
                drawing(asset: asset, frame: frame, reaction: reaction)
            }
        }
        .frame(width: size, height: size)
        .onChange(of: presentation, initial: true) { _, updated in model.updatePresentation(updated) }
        // A material face is drawn by the engine's web view; the native frame only places its cues.
        .task(id: BotAvatarPlayback(profile: profile, presentation: presentation, still: still || texture.isMaterial)) {
            await model.run(profile: profile, initialPresentation: presentation, still: still || texture.isMaterial)
        }
        .task(id: NativeClock(presentation: presentation, still: still)) {
            await model.runClock(presentation: presentation, still: still)
        }
        .task(id: materialRequest) {
            guard let request = materialRequest else { materialStill = nil; return }
            let renderer = BotAvatarMaterialRenderer.shared
            if let cached = renderer.cached(request) { materialStill = cached; return }
            materialStill = nil
            let image = await renderer.still(request)
            // A face whose look changed meanwhile must not show the earlier look's still.
            guard !Task.isCancelled, request == materialRequest else { return }
            materialStill = image
        }
        .task(id: MaterialClock(presentation: presentation, isMaterial: texture.isMaterial, still: still)) {
            materialClock = .now
            guard texture.isMaterial, !still, presentation.activity == .finished else { return }
            // A millisecond past the celebration, so rounding can't leave the face a hair short of rest.
            let rest = presentation.enteredAt.addingTimeInterval(BotAvatarActivityStyle.finishedDuration + 0.001)
            let remaining = rest.timeIntervalSinceNow
            if remaining > 0 {
                do { try await Task.sleep(for: .seconds(remaining)) } catch { return }
            }
            // Never short of the rest time, even if the wall clock moved during the sleep.
            materialClock = max(.now, rest)
        }
        .task(id: wantsLive) {
            // A task cancelled before it ran still runs: claiming after disappearing would keep the slot.
            guard !Task.isCancelled else { return }
            live = wantsLive && BotAvatarLiveMaterialSlots.shared.claim(liveID)
            if !live { BotAvatarLiveMaterialSlots.shared.release(liveID); liveReady = false }
        }
        .onDisappear {
            model.retire()
            BotAvatarLiveMaterialSlots.shared.release(liveID)
            live = false
            liveReady = false
        }
    }

    private var materialState: (state: BotAvatarFrameOptions.State, mood: BotAvatarFrameOptions.Mood) {
        let elapsed = still ? .infinity : max(0, materialClock.timeIntervalSince(presentation.enteredAt))
        let state = BotAvatarActivityStyle.state(for: presentation.activity, elapsed: elapsed)
        return (state, BotAvatarActivityStyle.mood(for: state, profile: profile))
    }

    /// Lists, thumbnails and the picker show cached stills of fluffy and glass faces.
    private var materialRequest: BotAvatarMaterialStill? {
        guard texture.isMaterial, !(live && liveReady) else { return nil }
        let pose = materialState
        return BotAvatarMaterialStill(definition: look.displayDefinition, color: look.displayColor, texture: texture,
                                      state: pose.state, mood: pose.mood, points: size, scale: displayScale)
    }

    /// Large moving faces play the material live, two at most, never in Low Power Mode.
    private var wantsLive: Bool {
        texture.isMaterial && !still && size >= 64 && !ProcessInfo.processInfo.isLowPowerModeEnabled
    }

    func drawing(asset: BotAvatarNativeAsset, frame: BotAvatarRenderFrame, reaction: BotCharacterFrame) -> some View {
        face(asset: asset, frame: frame)
            .overlay {
                BotAvatarActivityCue(shape: look.shape, size: size, activity: presentation.activity,
                    frame: reaction, minimumCueTop: minimumCueTop,
                    placement: BotAvatarContourPlacement(asset: asset, frame: frame))
            }
    }

    @ViewBuilder private func face(asset: BotAvatarNativeAsset, frame: BotAvatarRenderFrame) -> some View {
        let color = look.displayColor
        if texture.isMaterial {
            let edge = BotLook.smallEdge(body: color, size: size).flatMap { Color(botHex: $0) }
            ZStack {
                if !(live && liveReady) {
                    if let materialStill {
                        Image(uiImage: materialStill).resizable().interpolation(.high)
                            .botAvatarEdge(edge, hairline: 1 / max(displayScale, 1))
                    } else {
                        // Until the still arrives, or if the material can't be drawn, the face is flat.
                        BotAvatarCanvas(asset: asset, frame: frame, color: color, edge: edge)
                    }
                }
                if live {
                    let pose = materialState
                    BotAvatarLiveMaterial(definition: look.displayDefinition, color: color, texture: texture,
                                          state: pose.state, mood: pose.mood, onReady: { if live { liveReady = true } }) {
                        live = false
                        liveReady = false
                        BotAvatarLiveMaterialSlots.shared.release(liveID)
                    }
                    .opacity(liveReady ? 1 : 0)
                }
            }
        } else {
            let finish = BotAvatarFinish(texture: texture, color: color)
            BotAvatarCanvas(asset: asset, frame: frame, color: finish.body, eyeColor: finish.eyes, outline: finish.outline,
                            edge: BotLook.smallEdge(body: finish.body, size: size).flatMap { Color(botHex: $0) })
                .botAvatarFinish(texture, color: color, size: size)
        }
    }

    private struct MaterialClock: Equatable {
        let presentation: BotAvatarPresentation
        let isMaterial: Bool
        let still: Bool
    }

    private struct NativeClock: Equatable {
        let presentation: BotAvatarPresentation
        let still: Bool
    }
}

struct BotAvatarPlayback: Equatable {
    let profileID: String
    let geometry: BotAvatarGeometry
    let fallback: String
    let expression: String?
    let color: String
    let texture: BotAvatarTexture
    let staticPresentation: BotAvatarPresentation?
    let still: Bool

    init(profile: BotProfile, presentation: BotAvatarPresentation, still: Bool) {
        profileID = profile.id
        geometry = (profile.look ?? .fallback).displayDefinition
        fallback = (profile.look ?? .fallback).shape
        expression = profile.look?.mood
        color = (profile.look ?? .fallback).displayColor
        texture = BotAvatarTexture(profile.look)
        staticPresentation = still ? presentation : nil
        self.still = still
    }
}

struct BotAvatarActivityCue: View {
    let shape: String
    let size: CGFloat
    let activity: BotMotionActivity
    var frame = BotCharacterFrame()
    var minimumCueTop: Double? = nil
    var placement: BotAvatarContourPlacement? = nil

    var body: some View {
        Group {
            if activity == .tools {
                tool(angle: frame.toolAngle * (size < 40 ? 0.55 : 1))
            } else {
                activityMarker(frame)
            }
        }
        .accessibilityHidden(true)
    }

    private var cueSize: CGFloat { max(48, size) }

    private func cueAnchor(_ corner: BotActivityCueCorner) -> CGPoint {
        let point = contourAnchor(corner)
        let extraClearance = (cueSize - size) * 0.36
        let topExtent = cueSize * (activity == .unavailable ? 0.33 : 0.23)
        let y = minimumCueTop.map { max(size * point.y, size * $0 + topExtent) } ?? size * point.y
        return CGPoint(x: size * point.x + corner.horizontalDirection * extraClearance, y: y)
    }

    private func contourAnchor(_ corner: BotActivityCueCorner) -> CGPoint {
        (placement ?? BotAvatarContourPlacement(shape: shape)).anchor(for: corner)
    }

    private func tool(angle: Double) -> some View {
        let anchor = contourAnchor(.bottomRight)
        let growth = cueSize - size
        // Working's eyes glance down toward the work, so the wrench sits a little lower than the contour.
        let y = size * anchor.y + cueSize * 0.03
        return Image(systemName: "wrench.fill")
            .font(.system(size: cueSize * 0.28, weight: .semibold))
            .foregroundStyle(Color(white: 0.34))
            .shadow(color: BottoTheme.paper, radius: 0, x: 0, y: 1)
            .frame(width: cueSize * 0.32, height: cueSize * 0.32)
            .rotationEffect(.degrees(-20 + angle))
            // Keep the head attached when the glyph grows on small avatars.
            .offset(x: size * anchor.x - cueSize * 0.11 + growth * 0.18,
                    y: y)
    }

    @ViewBuilder private func activityMarker(_ frame: BotCharacterFrame) -> some View {
        switch activity {
        case .offline:
            let anchor = cueAnchor(.topRight)
            Image(systemName: "wifi.slash")
                .resizable().scaledToFit()
                .font(.system(size: cueSize * 0.28, weight: .semibold))
                .frame(width: cueSize * 0.32, height: cueSize * 0.28)
                .foregroundStyle(BottoTheme.ink)
                .shadow(color: BottoTheme.paper, radius: 0, x: 0, y: 1)
                .offset(x: anchor.x, y: anchor.y)
        case .failed:
            let anchor = cueAnchor(.topRight)
            BotActivityCueBubble(symbol: "exclamationmark", size: cueSize)
                .offset(x: anchor.x, y: anchor.y)
        case .unavailable:
            let anchor = cueAnchor(.topRight)
            ZStack {
                ForEach(0..<3) { index in
                    let progress = (frame.sleepPhase + Double(index) / 3).truncatingRemainder(dividingBy: 1)
                    let opacity = min(1, progress / 0.12) * min(1, (1 - progress) / 0.38)
                    Text("z").font(.system(size: max(9, size * (0.095 + 0.045 * progress)), weight: .bold, design: .rounded))
                        .foregroundStyle(BottoTheme.ink)
                        .opacity(opacity)
                        .offset(x: size * (-0.10 + 0.18 * progress),
                                y: size * (0.14 - 0.39 * progress))
                }
            }
            .offset(x: anchor.x, y: max(anchor.y, -size * 0.35))
        default:
            EmptyView()
        }
    }
}

private struct BotActivityCueBubble: View {
    let symbol: String
    let size: CGFloat

    var body: some View {
        let diameter = size * 0.30
        ZStack(alignment: .topLeading) {
            BotActivityCueBubbleShape()
                .fill(BottoTheme.attention)
                .overlay {
                    BotActivityCueBubbleShape()
                        .stroke(BottoTheme.paper, lineWidth: max(1.5, size * 0.018))
                }
            Image(systemName: symbol)
                .resizable().scaledToFit()
                .font(.system(size: size * 0.18, weight: .heavy))
                .foregroundStyle(.white)
                .frame(width: max(9, size * 0.16), height: max(10, size * 0.18))
                .frame(width: diameter, height: diameter)
        }
        .frame(width: diameter, height: size * 0.34)
    }
}

private struct BotActivityCueBubbleShape: Shape {
    func path(in rect: CGRect) -> Path {
        let radius = rect.width / 2
        var path = Path()
        path.addArc(center: CGPoint(x: rect.midX, y: rect.minY + radius), radius: radius,
                    startAngle: .degrees(150), endAngle: .degrees(468), clockwise: false)
        path.addLine(to: CGPoint(x: rect.minX + rect.width / 15, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

enum BotActivityCueCorner {
    case topLeft, topRight, bottomLeft, bottomRight

    var horizontalDirection: CGFloat {
        switch self {
        case .topLeft, .bottomLeft: -1
        case .topRight, .bottomRight: 1
        }
    }

    var isTop: Bool {
        switch self {
        case .topLeft, .topRight: true
        case .bottomLeft, .bottomRight: false
        }
    }
}

/// Contour intersections come from the exact projected slices, including custom silhouettes.
struct BotAvatarContourPlacement {
    private let paths: [(Path, Bool)]
    private let center: CGPoint
    @MainActor init(shape: String) {
        if let asset = BotAvatarRenderCache.shared.asset(for: BotLook.definition(for: shape)) {
            self.init(asset: asset, frame: asset.source.restingFrame)
        } else {
            self.init(paths: [])
        }
    }
    init(asset: BotAvatarNativeAsset, frame: BotAvatarRenderFrame) {
        self.init(paths: asset.bodyPaths(in: frame))
    }
    private init(paths: [(Path, Bool)]) {
        self.paths = paths
        let bounds = paths.reduce(CGRect.null) { $0.union($1.0.boundingRect) }
        center = bounds.isNull ? CGPoint(x: 50, y: 50) : CGPoint(x: bounds.midX, y: bounds.midY)
    }
    func anchor(for corner: BotActivityCueCorner) -> CGPoint {
        let dx = corner.horizontalDirection
        let dy: CGFloat = corner.isTop ? -1 : 1
        var boundary = center
        // Search from outside inward so handles and disconnected details remain attached.
        for step in stride(from: 110, through: 0, by: -1) {
            let candidate = CGPoint(x: center.x + dx * CGFloat(step) / 2,
                                    y: center.y + dy * CGFloat(step) / 2)
            if paths.contains(where: { $0.0.contains(candidate, eoFill: $0.1) }) {
                boundary = candidate
                break
            }
        }
        let clearance: CGFloat = corner.isTop ? 10 : 0
        return CGPoint(x: (boundary.x - 50 + dx * clearance) / 100,
                       y: (boundary.y - 50 + dy * clearance) / 100)
    }
}

/// The host-drawn cues' own motion: the wrench at work and the drifting zzz.
struct BotCharacterFrame {
    var toolAngle = 0.0
    var sleepPhase = 0.17

    static func resolve(elapsed: Double, activity: BotMotionActivity, still: Bool = false) -> Self {
        guard !still else { return Self() }
        var frame = Self()
        switch activity {
        case .tools: frame.toolAngle = 18 * sin(elapsed * 2 * .pi / 1.9)
        case .unavailable: frame.sleepPhase = elapsed.truncatingRemainder(dividingBy: 3.6) / 3.6
        default: break
        }
        return frame
    }
}
