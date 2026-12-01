import Testing
import UIKit
@testable import Botto

@Suite struct T3ShellLayoutTests {
    @Test func aPhoneAlwaysUsesTabs() {
        #expect(T3ShellLayout(idiom: .phone, width: 390) == .tabs)
        #expect(T3ShellLayout(idiom: .phone, width: 932) == .tabs)
    }

    @Test func anIPadNarrowerThan600UsesTabs() {
        // Slide Over and a one-third split.
        #expect(T3ShellLayout(idiom: .pad, width: 320) == .tabs)
        #expect(T3ShellLayout(idiom: .pad, width: 599) == .tabs)
    }

    @Test func anIPadSidebarFloatsOverTheContentBelow1000() {
        #expect(T3ShellLayout(idiom: .pad, width: 600) == .rail(pushes: false))
        // iPad Air 11 in portrait.
        #expect(T3ShellLayout(idiom: .pad, width: 820) == .rail(pushes: false))
    }

    @Test func anIPadSidebarPushesTheContentFrom1000() {
        #expect(T3ShellLayout(idiom: .pad, width: 1000) == .rail(pushes: true))
        // iPad Pro 13 in landscape.
        #expect(T3ShellLayout(idiom: .pad, width: 1376) == .rail(pushes: true))
    }
}
