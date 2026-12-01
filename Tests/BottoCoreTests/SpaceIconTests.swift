import Foundation
import Testing
@testable import BottoCore

struct SpaceIconTests {
    private struct Example: Decodable {
        let name: String
        let svg: String
    }

    private struct Fixtures: Decodable {
        let accepted: [Example]
        let rejected: [Example]
    }

    @Test func spaceIconSVGUsesTheSharedAllowlist() throws {
        let url = try #require(Bundle.module.url(forResource: "sanitizer", withExtension: "json",
                                                   subdirectory: "Fixtures/SpaceIcons"))
        let fixtures = try JSONDecoder().decode(Fixtures.self, from: Data(contentsOf: url))
        for example in fixtures.accepted {
            let clean = try #require(SpaceIconSVG.sanitize(example.svg), Comment(rawValue: example.name))
            #expect(clean.hasPrefix("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\""))
            #expect(SpaceIconSVG.sanitize(clean) == clean)
            #expect(SpaceIconSVG.parse(clean)?.isEmpty == false)
        }
        for example in fixtures.rejected {
            #expect(SpaceIconSVG.sanitize(example.svg) == nil, Comment(rawValue: example.name))
            #expect(SpaceIconSVG.parse(example.svg) == nil, Comment(rawValue: example.name))
        }
    }

    @Test func oldAndMalformedCachedIconsKeepTheirSpace() throws {
        let space = T3ChannelSummary(id: "garden", title: "Garden", isPinned: true, isArchived: false,
                                     isUnread: false, status: .idle, preview: "", updatedAt: nil)
        let decoder = JSONDecoder()
        let bytes = try JSONEncoder().encode(space)
        #expect(try decoder.decode(T3ChannelSummary.self, from: bytes) == space)
        var fields = try #require(JSONSerialization.jsonObject(with: bytes) as? [String: Any])
        fields["icon"] = ["svg": "<svg><script/></svg>", "color": "#386947", "origin": "chosen"]
        let malformed = try JSONSerialization.data(withJSONObject: fields)
        #expect(try decoder.decode(T3ChannelSummary.self, from: malformed) == space)
    }

    @Test func everyGlyphInTheSharedGridCanBeRendered() {
        #expect(SpaceGlyphs.all.count == 80)
        for glyph in SpaceGlyphs.all {
            #expect(SpaceIconSVG.parse(glyph.svg) != nil, Comment(rawValue: glyph.id))
        }
    }
}
