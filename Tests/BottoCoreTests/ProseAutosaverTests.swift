import BottoCore
import Foundation
import Testing

@MainActor struct ProseAutosaverTests {
    @Test func typingBurstSavesOnlyTheNewestText() async throws {
        var saves: [String] = []
        let saver = ProseAutosaver(initial: "start", delay: .milliseconds(20)) { value, _ in saves.append(value) }
        saver.edit("s")
        saver.edit("st")
        saver.edit("still typing")
        #expect(saver.state == .pending)
        try await waitForSaved(saver)
        #expect(saves == ["still typing"])
        #expect(saver.state == .saved)
    }

    @Test func revertingBeforeTheDelaySavesNothing() async throws {
        var saves: [String] = []
        let saver = ProseAutosaver(initial: "same", delay: .milliseconds(20)) { value, _ in saves.append(value) }
        saver.edit("changed")
        saver.edit("same")
        try await Task.sleep(for: .milliseconds(80))
        #expect(saves.isEmpty)
    }

    /// Closing the editor is a flush, so both apps retry a failed save when it closes.
    @Test func closingTheEditorRetriesAFailedSave() async {
        struct Offline: LocalizedError { var errorDescription: String? { "Offline." } }
        final class Log { var attempts: [String] = []; var fail = true }
        let log = Log()
        let saver = ProseAutosaver(initial: "", delay: .seconds(60)) { value, _ in
            log.attempts.append(value)
            if log.fail { throw Offline() }
        }
        saver.edit("remember the milk")
        await saver.flush()
        #expect(saver.state == .failed("Offline."))
        #expect(saver.text == "remember the milk")
        log.fail = false
        await saver.flush()
        #expect(log.attempts == ["remember the milk", "remember the milk"])
        #expect(saver.state == .saved)
    }

    /// An edit typed while a save is underway waits the full pause after that keystroke, not only for the save to end.
    @Test func anEditTypedDuringASaveWaitsTheFullPause() async throws {
        let gate = Gate()
        var writes: [(String, ContinuousClock.Instant)] = []
        let saver = ProseAutosaver(initial: "", delay: .milliseconds(300)) { value, _ in
            if value == "first" { await gate.wait() }
            writes.append((value, .now))
        }
        saver.edit("first")
        let flushing = Task { await saver.flush() }
        await gate.entered()
        saver.edit("second")
        let typed = ContinuousClock.now
        gate.release()
        await flushing.value
        #expect(writes.map(\.0) == ["first"])
        while writes.count < 2 { try await Task.sleep(for: .milliseconds(10)) }
        #expect(writes.map(\.0) == ["first", "second"])
        #expect(writes[1].1 - typed >= .milliseconds(300))
    }

    /// A pause that ends while a save is underway waits for it. A keystroke typed during that wait starts a new pause.
    @Test func aKeystrokeTypedWhileAnEndedPauseWaitsStartsAFreshPause() async throws {
        let gate = Gate()
        var writes: [(String, ContinuousClock.Instant)] = []
        let saver = ProseAutosaver(initial: "", delay: .milliseconds(100)) { value, _ in
            if value == "A" { await gate.wait() }
            writes.append((value, .now))
        }
        saver.edit("A")
        let flushing = Task { await saver.flush() }
        await gate.entered()
        saver.edit("AB")
        try await Task.sleep(for: .milliseconds(250)) // AB's pause ends and waits for A.
        saver.edit("ABC")
        let typed = ContinuousClock.now
        gate.release()
        await flushing.value
        while writes.count < 2 { try await Task.sleep(for: .milliseconds(10)) }
        #expect(writes.map(\.0) == ["A", "ABC"])
        #expect(writes[1].1 - typed >= .milliseconds(100))
    }

    @Test func aReloadThatStartedBeforeASaveCannotReplaceTheSavedText() async {
        struct Offline: Error {}
        final class Log { var fail = true; var host = "host" }
        let log = Log()
        let saver = ProseAutosaver(initial: "host", delay: .seconds(60)) { value, expected in
            if log.fail { throw Offline() }
            #expect(expected == log.host)
            log.host = value
        }
        saver.edit("draft")
        await saver.flush()
        guard case .failed = saver.state else { Issue.record("Expected a failed save"); return }
        let gate = Gate()
        let reloading = Task { await saver.reload { await gate.wait(); return "host" } }
        await gate.entered()
        log.fail = false
        await saver.flush() // Try again succeeds while the reload is still reading.
        gate.release()
        await reloading.value
        #expect(saver.text == "draft")
        #expect(saver.state == .saved)
        #expect(log.host == "draft")
    }

    @Test func aReloadErrorAfterASuccessfulRetryLeavesItSaved() async {
        struct Offline: Error {}
        final class Log { var fail = true }
        let log = Log()
        let saver = ProseAutosaver(initial: "host", delay: .seconds(60)) { _, _ in
            if log.fail { throw Offline() }
        }
        saver.edit("draft")
        await saver.flush()
        let gate = Gate()
        let reloading = Task { await saver.reload { await gate.wait(); throw Offline() } }
        await gate.entered()
        log.fail = false
        await saver.flush()
        gate.release()
        await reloading.value
        #expect(saver.state == .saved)
    }

    @Test func aRevertTypedDuringASaveIsWrittenAfterIt() async {
        let gate = Gate()
        var host = "original"
        var writes: [String] = []
        let saver = ProseAutosaver(initial: host, delay: .seconds(60)) { value, expected in
            if value == "intermediate" { await gate.wait() }
            #expect(expected == host)
            host = value
            writes.append(value)
        }
        saver.edit("intermediate")
        let first = Task { await saver.flush() }
        await gate.entered()
        saver.edit("original")
        let second = Task { await saver.flush() }
        #expect(writes.isEmpty)
        gate.release()
        await first.value
        await second.value
        #expect(writes == ["intermediate", "original"])
        #expect(host == "original")
        #expect(saver.state == .saved)
    }

    @Test func refreshesCleanProseWithoutOverwritingAnEditDuringTheRead() async {
        var replaced: [String] = []
        let saver = ProseAutosaver(initial: "Old host text", delay: .seconds(60)) { _, expected in
            replaced.append(expected)
        }
        saver.refresh("Current host text", revision: saver.refreshRevision)
        #expect(saver.text == "Current host text")

        let readRevision = saver.refreshRevision
        saver.edit("My draft")
        saver.refresh("A host update", revision: readRevision)
        #expect(saver.text == "My draft")
        await saver.flush()
        #expect(replaced == ["Current host text"])
    }

    @Test func keepsTheDraftUntilAnExplicitReload() async {
        let current = "Host updated this"
        let saver = ProseAutosaver(initial: "Previous host text", delay: .seconds(60)) { _, expected in
            #expect(expected == "Previous host text")
            throw T3ServiceError.proseChanged
        }
        saver.edit("Keep my draft")
        await saver.flush()
        #expect(saver.text == "Keep my draft")
        #expect(saver.hasUnsavedEdits)
        await saver.reload { current }
        #expect(saver.text == current)
        #expect(!saver.hasUnsavedEdits)
    }
}

/// Holds a save open until the test releases it.
@MainActor private final class Gate {
    private var isEntered = false
    private var entryWaiters: [CheckedContinuation<Void, Never>] = []
    private var releaseWaiters: [CheckedContinuation<Void, Never>] = []
    private var isReleased = false

    func wait() async {
        isEntered = true
        entryWaiters.forEach { $0.resume() }
        entryWaiters = []
        guard !isReleased else { return }
        await withCheckedContinuation { releaseWaiters.append($0) }
    }

    func entered() async {
        guard !isEntered else { return }
        await withCheckedContinuation { entryWaiters.append($0) }
    }

    func release() {
        isReleased = true
        releaseWaiters.forEach { $0.resume() }
        releaseWaiters = []
    }
}

@MainActor private func waitForSaved(_ saver: ProseAutosaver) async throws {
    let deadline = ContinuousClock.now + .seconds(5)
    while saver.state != .saved, ContinuousClock.now < deadline {
        try await Task.sleep(for: .milliseconds(10))
    }
    try #require(saver.state == .saved, "Autosave did not reach .saved within 5 seconds")
}
