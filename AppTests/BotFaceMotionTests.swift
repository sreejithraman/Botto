import Foundation
import Testing
import BottoCore
@testable import Botto

struct BotFaceMotionTests {
    private let bot = BotProfile(id: "milo", name: "Milo", look: testLook(shape: "bot"))

    private func options(_ activity: BotMotionActivity, elapsed: Double = 0.5, still: Bool = false,
                         profile: BotProfile? = nil) -> BotAvatarFrameOptions {
        let now = Date.now
        return BotAvatarActivityStyle.options(profile: profile ?? bot,
            presentation: .init(activity: activity, enteredAt: now.addingTimeInterval(-elapsed)), at: now, still: still)
    }

    @Test func activitiesSelectTheEngineStatesFromTheHandOff() {
        let expected: [BotMotionActivity: BotAvatarFrameOptions.State] = [
            .idle: .idle, .thinking: .thinking, .working: .working, .tools: .working, .replying: .replying,
            .waiting: .asking, .finished: .done, .failed: .blocked, .unavailable: .sleeping, .offline: .sleeping,
        ]
        for activity in BotMotionActivity.allCases {
            #expect(options(activity).state == expected[activity], "\(activity)")
        }
    }

    @Test func finishedCelebratesOnceThenRests() {
        let celebrating = options(.finished, elapsed: 1)
        #expect(celebrating.state == .done && celebrating.mood == .happy && celebrating.stateAge == 1)
        let rested = options(.finished, elapsed: BotAvatarActivityStyle.finishedDuration + 0.1)
        #expect(rested.state == .idle && rested.mood == .neutral && rested.stateAge == nil)
    }

    @Test func moodFollowsTheLookExceptWhereAnActivityIsHappy() {
        let happy = BotProfile(id: "milo", name: "Milo", look: testLook(shape: "bot", mood: "happy"))
        #expect(options(.idle, profile: happy).mood == .happy)
        #expect(options(.thinking, profile: happy).mood == .happy)
        #expect(options(.idle).mood == .neutral)
        #expect(options(.replying).mood == .happy)
    }

    @Test func framesCarryTheBodyColourForRibbons() {
        let blue = BotProfile(id: "milo", name: "Milo", look: testLook(shape: "bot", color: "#1f7cf2"))
        #expect(options(.working, profile: blue).color == "#1f7cf2")
    }

    @Test func onlyTheHostDrawnCuesKeepAClock() {
        #expect(BotCharacterFrame.resolve(elapsed: 0.5, activity: .tools).toolAngle != 0)
        #expect(BotCharacterFrame.resolve(elapsed: 0.5, activity: .unavailable).sleepPhase != BotCharacterFrame().sleepPhase)
        for activity in BotMotionActivity.allCases {
            let still = BotCharacterFrame.resolve(elapsed: 0.7, activity: activity, still: true)
            #expect(still.toolAngle == 0 && still.sleepPhase == BotCharacterFrame().sleepPhase)
        }
        #expect(BotAvatarActivityStyle.phase(for: "milo") == BotAvatarActivityStyle.phase(for: "milo"))
        #expect(BotAvatarActivityStyle.phase(for: "milo") != BotAvatarActivityStyle.phase(for: "scout"))
    }

    @Test func reducedMotionUsesAStillFace() {
        #expect(BotFaceMotion.idle.honoring(reduceMotion: true) == .still)
        #expect(options(.working, still: true).reducedMotion)
    }
}
