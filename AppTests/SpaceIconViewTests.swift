import XCTest
import SwiftUI
import BottoCore
@testable import Botto

/// Space icons drawn natively: every catalog glyph, Pip's W6 drawings, the selected fill and the tab template.
@MainActor final class SpaceIconViewTests: XCTestCase {
    private static let root = #"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">"#
    /// W6's Book club drawing: one fillable body, a spine that stays outlined.
    private static let bookClub = root + #"<path d="M12 6.5C10 5 7 4.5 4.5 4.5Q3 4.5 3 6v11q0 1.5 1.5 1.5c2.5 0 5.5.5 7.5 2 2-1.5 5-2 7.5-2q1.5 0 1.5-1.5V6q0-1.5-1.5-1.5c-2.5 0-5.5.5-7.5 2Z"/><path fill="none" d="M12 6.5v14"/></svg>"#
    /// W6's Car drawing: a body, outlined wheels and solid lamps.
    private static let car = root + #"<path d="M4.5 17.5C3.5 17.5 3 17 3 16v-2.5c0-1.2.7-2.2 1.8-2.5L7 6.5C7.4 5.6 8.1 5 9 5h6c.9 0 1.6.6 2 1.5l2.2 4.5c1.1.3 1.8 1.3 1.8 2.5V16c0 1-.5 1.5-1.5 1.5z"/><path fill="none" d="M6 17.5V20M18 17.5V20"/><circle cx="7.5" cy="14" r="1.25" fill="currentColor" stroke="none"/></svg>"#

    func testEveryCatalogGlyphDrawsInsideTheCanvas() throws {
        XCTAssertEqual(SpaceGlyphs.all.count, 80)
        XCTAssertEqual(Set(SpaceGlyphs.all.map(\.id)).count, 80)
        let canvas = CGRect(x: 0, y: 0, width: 24, height: 24).insetBy(dx: -0.5, dy: -0.5)
        for glyph in SpaceGlyphs.all {
            XCTAssertFalse(glyph.label.isEmpty, glyph.id)
            let drawing = try XCTUnwrap(SpaceIconDrawing(svg: glyph.svg), glyph.id)
            for element in drawing.elements {
                XCTAssertTrue(canvas.contains(element.path.boundingRect), "\(glyph.id) leaves the canvas")
            }
        }
    }

    func testPaintRolesFollowTheHouseStyle() throws {
        let book = try XCTUnwrap(SpaceIconDrawing(svg: Self.bookClub))
        XCTAssertEqual(book.elements.map(\.fill), [.body, .none])
        let car = try XCTUnwrap(SpaceIconDrawing(svg: Self.car))
        XCTAssertEqual(car.elements.map(\.fill), [.body, .none, .solid])
        XCTAssertEqual(car.elements.map(\.stroked), [true, true, false])
    }

    func testInvalidIconFallsBackToTheFirstLetter() {
        XCTAssertNil(SpaceIconDrawing(svg: "<svg viewBox=\"0 0 24 24\"><script/></svg>"))
        XCTAssertNil(SpaceIconDrawing(svg: Self.root + #"<path d="M4 4 L"/></svg>"#))
        XCTAssertNil(SpaceIconDrawing(svg: Self.root + #"<path d="L4 4"/></svg>"#))
        let presentation = SpaceIconPresentation(spaceID: "x", title: "  kitchen", icon:
            SpaceIcon(svg: "<svg/>", color: "#C4553A", origin: .auto))
        XCTAssertNil(presentation.drawing)
        XCTAssertEqual(presentation.monogram, "K")
    }

    func testArcWithNonfiniteDerivedGeometryFallsBackToTheFirstLetter() {
        let radius = "0." + String(repeating: "0", count: 199) + "1"
        let svg = Self.root + "<path d=\"M2 12A\(radius) 1 0 0 1 22 12\"/></svg>"
        XCTAssertNotNil(SpaceIconSVG.parse(svg))
        XCTAssertNil(SpaceIconDrawing(svg: svg))
    }

    func testPathDataReadsRelativeArcsAndCompactNumbers() throws {
        // A half circle above y = 12, written with compact arc flags.
        let arc = try XCTUnwrap(SpaceIconPathData.path("M2 12a10 10 0 0120 0"))
        let box = arc.boundingRect
        XCTAssertEqual(box.minX, 2, accuracy: 0.01)
        XCTAssertEqual(box.maxX, 22, accuracy: 0.01)
        XCTAssertEqual(box.minY, 2, accuracy: 0.05)
        XCTAssertEqual(box.maxY, 12, accuracy: 0.01)
        // `.5.5` is two numbers; `1-1` is two numbers; repeated pairs after a move are lines.
        let compact = try XCTUnwrap(SpaceIconPathData.path("m1 1 .5.5 1-1h2v2z"))
        XCTAssertEqual(compact.boundingRect, CGRect(x: 1, y: 0.5, width: 3.5, height: 2))
        XCTAssertNil(SpaceIconPathData.path("M1 1 Z 2 2"))
    }

    /// Selected fills Pip's drawing; a catalog glyph stays outlined; the first letter turns into a solid disc.
    func testTemplateImageFillsOnlyPipDrawingsWhenSelected() throws {
        let drawn = SpaceIconPresentation(spaceID: "car", title: "Car",
                                          icon: SpaceIcon(svg: Self.car, color: "#C98516", origin: .auto))
        let outlined = SpaceIconTemplate.image(for: drawn, selected: false, scale: 2)
        let filled = SpaceIconTemplate.image(for: drawn, selected: true, scale: 2)
        XCTAssertEqual(outlined.renderingMode, .alwaysTemplate)
        XCTAssertEqual(outlined.size, CGSize(width: 25, height: 25))
        XCTAssertGreaterThan(try coverage(filled), try coverage(outlined) * 1.5)
        // Recolouring saves the drawing as chosen; it is still Pip's drawing, so it still fills.
        let recoloured = SpaceIconPresentation(spaceID: "car", title: "Car",
                                               icon: SpaceIcon(svg: Self.car, color: "#2B7C8C", origin: .chosen))
        XCTAssertTrue(recoloured.fillsWhenSelected)

        let house = try XCTUnwrap(SpaceGlyphs.all.first { $0.id == "house" })
        let chosen = SpaceIconPresentation(spaceID: "home", title: "Home",
                                           icon: SpaceIcon(svg: house.svg, color: "#4E679A", origin: .chosen))
        XCTAssertEqual(try coverage(SpaceIconTemplate.image(for: chosen, selected: true, scale: 2)),
                       try coverage(SpaceIconTemplate.image(for: chosen, selected: false, scale: 2)), accuracy: 0.001)

        let letter = SpaceIconPresentation(spaceID: "taxes", title: "Taxes", icon: nil)
        XCTAssertGreaterThan(try coverage(SpaceIconTemplate.image(for: letter, selected: true, scale: 2)),
                             try coverage(SpaceIconTemplate.image(for: letter, selected: false, scale: 2)) * 1.5)
    }

    /// The derived colour matches the W6 prototype's hash, so Desktop can derive the same one.
    func testDerivedTileColourIsStable() {
        XCTAssertEqual(SpaceTileColor.derived(spaceID: "kitchen"), SpaceTileColor.derived(spaceID: "kitchen"))
        // TILES[hash(id) % 8] from prototypes/desktop-directions/a-home/four.js, evaluated in Node.
        XCTAssertEqual(SpaceTileColor.derived(spaceID: "x-bike"), .slate)
        XCTAssertEqual(SpaceTileColor.derived(spaceID: "demo-milo-research"), .plum)
        XCTAssertEqual(SpaceTileColor.derived(spaceID: "demo-milo-weekend"), .teal)
        XCTAssertEqual(SpaceTileColor.matching("#c4553a"), .clay)
        XCTAssertNil(SpaceTileColor.matching("#000000"))
    }

    func testDemoSavesAChosenGlyphAndKeepsMainOnItsFace() async throws {
        let service = DemoBotService()
        let storage = MemoryConnectionStorage()
        let store = AppStore(service: service, persistence: storage.persistence)
        let configuration = ConnectionConfiguration(serverURL: URL(string: "https://demo.invalid")!)
        defer { store.forgetConnection(); LocalHistory.remove(for: configuration.id) }
        let connected = await store.connect(configuration)
        XCTAssertTrue(connected)

        let weekend = try XCTUnwrap(store.t3Channels.first { $0.id == "demo-milo-weekend" })
        XCTAssertEqual(weekend.icon?.origin, .chosen)
        XCTAssertNil(store.t3Channels.first { $0.id == "demo-milo-research" }?.icon)

        let plane = try XCTUnwrap(SpaceGlyphs.all.first { $0.id == "plane" })
        var announced = 0
        let receiver = service.onEvent
        service.onEvent = { event in
            if case .spaceIconChanged(_, "demo-milo-research", _) = event { announced += 1 }
            receiver?(event)
        }
        try await store.setT3ChannelIcon(threadID: "demo-milo-research",
                                         icon: SpaceIcon(svg: plane.svg, color: SpaceTileColor.teal.hex, origin: .chosen))
        XCTAssertEqual(announced, 1)
        let research = try XCTUnwrap(store.t3Channels.first { $0.id == "demo-milo-research" })
        XCTAssertEqual(research.icon?.color, "#2B7C8C")
        XCTAssertNotNil(SpaceIconPresentation(research).drawing)

        do {
            try await store.setT3ChannelIcon(threadID: "milo", icon: SpaceIcon(svg: plane.svg, color: "#2B7C8C", origin: .chosen))
            XCTFail("Main keeps the bot's face")
        } catch {
            XCTAssertEqual(error as? T3ServiceError, .protectedMainSpace)
        }
        XCTAssertNil(store.t3Channels.first(where: \.isMain)?.icon)
    }

    /// The share of the image's pixels with any ink.
    private func coverage(_ image: UIImage) throws -> Double {
        let cg = try XCTUnwrap(image.cgImage)
        let width = cg.width, height = cg.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        let context = try XCTUnwrap(CGContext(data: &pixels, width: width, height: height, bitsPerComponent: 8,
                                              bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
                                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(cg, in: CGRect(x: 0, y: 0, width: width, height: height))
        var inked = 0
        for index in stride(from: 3, to: pixels.count, by: 4) where pixels[index] > 32 { inked += 1 }
        return Double(inked) / Double(width * height)
    }
}
