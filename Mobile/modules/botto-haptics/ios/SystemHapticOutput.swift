import UIKit
@preconcurrency import CoreHaptics
import OSLog
import Synchronization

@MainActor final class SystemHapticOutput: NSObject {
    private lazy var selection = UISelectionFeedbackGenerator()
    private lazy var light = UIImpactFeedbackGenerator(style: .light)
    private lazy var soft = UIImpactFeedbackGenerator(style: .soft)
    private lazy var medium = UIImpactFeedbackGenerator(style: .medium)
    private lazy var notification = UINotificationFeedbackGenerator()
    private lazy var patterns = HapticPatternOutput()
    private lazy var supportsPatterns = CHHapticEngine.capabilitiesForHardware().supportsHaptics
    private let logger = Logger(subsystem: "com.sree.botto", category: "Haptics")

    nonisolated override init() {
        super.init()
        NotificationCenter.default.addObserver(self, selector: #selector(cancel),
            name: UIApplication.willResignActiveNotification, object: nil)
    }

    func play(kind: String, style: String?, intensity: Double?) {
        guard UIApplication.shared.applicationState == .active else { cancel(); return }
        switch kind {
        case "selection":
            selection.selectionChanged()
        case "impact":
            let generator: UIImpactFeedbackGenerator
            switch style {
            case "soft": generator = soft
            case "light": generator = light
            case "medium": generator = medium
            default: return
            }
            guard let intensity else { return }
            generator.impactOccurred(intensity: CGFloat(intensity))
        case "notification":
            switch style {
            case "success": notification.notificationOccurred(.success)
            case "warning": notification.notificationOccurred(.warning)
            case "error": notification.notificationOccurred(.error)
            default: return
            }
        case "knock":
            playPattern(.knock)
        case "celebration":
            playPattern(.celebration)
        default:
            return
        }
    }

    @objc func cancel() { patterns.cancel() }

    private func playPattern(_ pattern: HapticPattern) {
        if supportsPatterns {
            do {
                try patterns.play(pattern)
                return
            } catch is CancellationError {
                return
            } catch {
                logger.error("Custom haptic playback failed: \(String(describing: error), privacy: .public)")
            }
        }
        switch pattern {
        case .knock: soft.impactOccurred(intensity: 0.5)
        case .celebration: notification.notificationOccurred(.success)
        }
    }
}

private enum HapticPattern {
    case knock, celebration

    func makePattern() throws -> CHHapticPattern {
        let accents: [(TimeInterval, Float)] = switch self {
        case .knock: [(0, 0.32), (0.16, 0.32)]
        case .celebration: [(0, 0.22), (0.065, 0.35), (0.15, 0.5)]
        }
        let events = accents.map { time, intensity in
            CHHapticEvent(eventType: .hapticTransient, parameters: [
                .init(parameterID: .hapticIntensity, value: intensity),
                .init(parameterID: .hapticSharpness, value: 0.3),
            ], relativeTime: time)
        }
        return try CHHapticPattern(events: events, parameters: [])
    }
}

@MainActor private final class HapticPatternOutput {
    private final class PlaybackLifetime: Sendable {
        private let interrupted = Mutex(false)

        func interrupt() { interrupted.withLock { $0 = true } }

        func checkForInterruption() throws {
            if interrupted.withLock({ $0 }) { throw CancellationError() }
        }
    }

    private var active: (lifetime: PlaybackLifetime, engine: CHHapticEngine,
                         player: (any CHHapticPatternPlayer)?)?

    func play(_ kind: HapticPattern) throws {
        cancel()
        do {
            // A delayed callback belongs to its own engine and cannot retire a replacement.
            let engine = try CHHapticEngine()
            engine.playsHapticsOnly = true
            engine.isAutoShutdownEnabled = true
            let lifetime = PlaybackLifetime()
            active = (lifetime, engine, nil)
            let interrupted: @Sendable () -> Void = { [weak self, lifetime] in
                lifetime.interrupt()
                Task { @MainActor in
                    guard self?.active?.lifetime === lifetime else { return }
                    self?.cancel()
                }
            }
            engine.stoppedHandler = { _ in interrupted() }
            engine.resetHandler = interrupted

            try lifetime.checkForInterruption()
            try engine.start()
            try lifetime.checkForInterruption()
            let player = try engine.makePlayer(with: kind.makePattern())
            active?.player = player
            try lifetime.checkForInterruption()
            try player.start(atTime: CHHapticTimeImmediate)
        } catch {
            cancel()
            throw error
        }
    }

    func cancel() {
        guard let active else { return }
        self.active = nil
        active.lifetime.interrupt()
        withExtendedLifetime(active.engine) {
            try? active.player?.stop(atTime: CHHapticTimeImmediate)
        }
    }
}
