import SwiftUI
import UIKit
import BottoCore

// Space icons (W6-D9 option d). Every Space except Main shows a 24-unit outline on a coloured tile, or its first
// letter until it has one. Main always shows the bot's face. The SVG is revalidated by `SpaceIconSVG.parse` and drawn
// here as native paths; nothing is handed to a web view.

// MARK: Drawing

/// One validated icon as native paths in its 24 × 24 canvas.
struct SpaceIconDrawing: Equatable {
    struct Element: Equatable {
        enum Fill: Equatable {
            /// No fill of its own: outlined, and filled when the icon shows its selected state.
            case body
            /// `fill="none"`: always outlined.
            case none
            /// `fill="currentColor"`: a solid part, such as a dot.
            case solid
        }
        let path: Path
        let fill: Fill
        let stroked: Bool
    }

    let elements: [Element]

    /// Nil when the SVG fails validation or any geometry can't be read: the Space then shows its first letter.
    init?(svg: String) {
        guard let shapes = SpaceIconSVG.parse(svg), !shapes.isEmpty else { return nil }
        var elements: [Element] = []
        for shape in shapes {
            guard let path = Self.path(shape) else { return nil }
            let fill: Element.Fill = switch shape.attributes["fill"] {
            case nil: .body
            case "currentColor": .solid
            default: .none
            }
            elements.append(Element(path: path, fill: fill, stroked: shape.attributes["stroke"] != "none"))
        }
        self.elements = elements
    }

    private static func path(_ shape: SpaceIconSVG.Shape) -> Path? {
        let a = shape.attributes
        func number(_ key: String) -> CGFloat? { a[key].flatMap { Double($0.trimmingCharacters(in: .whitespaces)) }.map { CGFloat($0) } }
        switch shape.kind {
        case .path:
            return a["d"].flatMap(SpaceIconPathData.path)
        case .circle:
            guard let cx = number("cx"), let cy = number("cy"), let r = number("r"), r >= 0 else { return nil }
            return Path(ellipseIn: CGRect(x: cx - r, y: cy - r, width: 2 * r, height: 2 * r))
        case .rect:
            guard let width = number("width"), let height = number("height"), width >= 0, height >= 0 else { return nil }
            let rect = CGRect(x: number("x") ?? 0, y: number("y") ?? 0, width: width, height: height)
            // SVG: a missing radius takes the other one; each is at most half its side.
            let rx = number("rx") ?? number("ry") ?? 0, ry = number("ry") ?? number("rx") ?? 0
            let corner = CGSize(width: min(max(rx, 0), width / 2), height: min(max(ry, 0), height / 2))
            return corner == .zero ? Path(rect) : Path(roundedRect: rect, cornerSize: corner, style: .circular)
        case .line:
            guard let x1 = number("x1"), let y1 = number("y1"), let x2 = number("x2"), let y2 = number("y2") else { return nil }
            var path = Path()
            path.move(to: CGPoint(x: x1, y: y1)); path.addLine(to: CGPoint(x: x2, y: y2))
            return path
        case .polyline:
            guard var scanner = a["points"].map(SpaceIconPathData.Scanner.init) else { return nil }
            var points: [CGPoint] = []
            while scanner.skipSeparators() {
                guard let x = scanner.number(), scanner.skipSeparators(), let y = scanner.number() else { return nil }
                points.append(CGPoint(x: x, y: y))
            }
            guard points.count >= 2 else { return nil }
            var path = Path()
            path.addLines(points)
            return path
        }
    }

    // Drawer rows re-render often; an icon is parsed once per SVG text.
    @MainActor private static var cache: [String: SpaceIconDrawing?] = [:]

    /// Whether this SVG draws one of the catalog glyphs, compared by drawing so rewritten SVG text still matches.
    @MainActor static func isCatalogGlyph(_ svg: String) -> Bool {
        if let known = catalogMatches[svg] { return known }
        let drawing = cached(svg)
        let match = drawing != nil && SpaceGlyphs.all.contains { cached($0.svg) == drawing }
        if catalogMatches.count > 256 { catalogMatches.removeAll() }
        catalogMatches[svg] = match
        return match
    }

    @MainActor private static var catalogMatches: [String: Bool] = [:]

    @MainActor static func cached(_ svg: String) -> SpaceIconDrawing? {
        if let hit = cache[svg] { return hit }
        if cache.count > 256 { cache.removeAll() }
        let drawing = SpaceIconDrawing(svg: svg)
        cache[svg] = .some(drawing)
        return drawing
    }
}

/// SVG path data as a native path. Every command, relative forms and arcs included; anything malformed is rejected.
enum SpaceIconPathData {
    struct Scanner {
        private let bytes: [UInt8]
        private var index = 0

        init(_ text: String) { bytes = Array(text.utf8) }

        var atEnd: Bool { index >= bytes.count }
        var peek: UInt8? { atEnd ? nil : bytes[index] }

        /// Skips whitespace and commas; false at the end.
        @discardableResult mutating func skipSeparators() -> Bool {
            while let byte = peek, byte == 0x20 || byte == 0x2C || byte == 0x09 || byte == 0x0A || byte == 0x0D { index += 1 }
            return !atEnd
        }

        mutating func command() -> UInt8? {
            guard let byte = peek, (0x41...0x5A).contains(byte) || (0x61...0x7A).contains(byte) else { return nil }
            index += 1
            return byte
        }

        /// The next number, including forms like `.5.5` (two numbers) and `1-2`.
        mutating func number() -> CGFloat? {
            skipSeparators()
            let start = index
            if let sign = peek, sign == 0x2B || sign == 0x2D { index += 1 }
            var digits = 0, sawDot = false
            while let byte = peek {
                if (0x30...0x39).contains(byte) { digits += 1; index += 1 }
                else if byte == 0x2E, !sawDot { sawDot = true; index += 1 }
                else { break }
            }
            guard digits > 0 else { index = start; return nil }
            if let e = peek, e == 0x65 || e == 0x45 {
                let mark = index
                index += 1
                if let sign = peek, sign == 0x2B || sign == 0x2D { index += 1 }
                var exponentDigits = 0
                while let byte = peek, (0x30...0x39).contains(byte) { exponentDigits += 1; index += 1 }
                if exponentDigits == 0 { index = mark }
            }
            guard let text = String(bytes: bytes[start..<index], encoding: .ascii), let value = Double(text),
                  value.isFinite else { index = start; return nil }
            return CGFloat(value)
        }

        /// An arc flag: one `0` or `1`, which may touch the next value.
        mutating func flag() -> Bool? {
            skipSeparators()
            guard let byte = peek, byte == 0x30 || byte == 0x31 else { return nil }
            index += 1
            return byte == 0x31
        }
    }

    static func path(_ data: String) -> Path? {
        var scanner = Scanner(data)
        var path = Path()
        var current = CGPoint.zero, start = CGPoint.zero
        var lastCubicControl: CGPoint?, lastQuadControl: CGPoint?
        var command: UInt8?
        var sawMove = false

        while scanner.skipSeparators() {
            if let next = scanner.command() {
                command = next
            } else if let repeated = command, repeated != UInt8(ascii: "Z"), repeated != UInt8(ascii: "z") {
                // Extra coordinates repeat the command; after a move they are lines.
                if repeated == UInt8(ascii: "M") { command = UInt8(ascii: "L") }
                if repeated == UInt8(ascii: "m") { command = UInt8(ascii: "l") }
            } else {
                return nil
            }
            guard let op = command else { return nil }
            let relative = (0x61...0x7A).contains(op)
            let base = relative ? current : .zero
            func point() -> CGPoint? {
                guard let x = scanner.number(), let y = scanner.number() else { return nil }
                return CGPoint(x: base.x + x, y: base.y + y)
            }
            var cubic: CGPoint?, quad: CGPoint?
            switch op | 0x20 { // lowercase
            case UInt8(ascii: "m"):
                guard let p = point() else { return nil }
                path.move(to: p); current = p; start = p; sawMove = true
            case UInt8(ascii: "z"):
                guard sawMove else { return nil }
                path.closeSubpath(); current = start
            case UInt8(ascii: "l"):
                guard sawMove, let p = point() else { return nil }
                path.addLine(to: p); current = p
            case UInt8(ascii: "h"):
                guard sawMove, let x = scanner.number() else { return nil }
                current = CGPoint(x: (relative ? current.x : 0) + x, y: current.y); path.addLine(to: current)
            case UInt8(ascii: "v"):
                guard sawMove, let y = scanner.number() else { return nil }
                current = CGPoint(x: current.x, y: (relative ? current.y : 0) + y); path.addLine(to: current)
            case UInt8(ascii: "c"):
                guard sawMove, let c1 = point(), let c2 = point(), let p = point() else { return nil }
                path.addCurve(to: p, control1: c1, control2: c2); current = p; cubic = c2
            case UInt8(ascii: "s"):
                guard sawMove, let c2 = point(), let p = point() else { return nil }
                let c1 = lastCubicControl.map { CGPoint(x: 2 * current.x - $0.x, y: 2 * current.y - $0.y) } ?? current
                path.addCurve(to: p, control1: c1, control2: c2); current = p; cubic = c2
            case UInt8(ascii: "q"):
                guard sawMove, let c = point(), let p = point() else { return nil }
                path.addQuadCurve(to: p, control: c); current = p; quad = c
            case UInt8(ascii: "t"):
                guard sawMove, let p = point() else { return nil }
                let c = lastQuadControl.map { CGPoint(x: 2 * current.x - $0.x, y: 2 * current.y - $0.y) } ?? current
                path.addQuadCurve(to: p, control: c); current = p; quad = c
            case UInt8(ascii: "a"):
                guard sawMove, let rx = scanner.number(), let ry = scanner.number(), let rotation = scanner.number(),
                      let large = scanner.flag(), let sweep = scanner.flag(), let p = point() else { return nil }
                guard addArc(to: &path, from: current, to: p, rx: rx, ry: ry, rotation: rotation,
                             large: large, sweep: sweep) else { return nil }
                current = p
            default:
                return nil
            }
            lastCubicControl = cubic; lastQuadControl = quad
        }
        return sawMove ? path : nil
    }

    /// SVG's endpoint arc as cubic curves (SVG 1.1 implementation notes, F.6.5 and F.6.6).
    private static func addArc(to path: inout Path, from p0: CGPoint, to p1: CGPoint, rx rawRX: CGFloat, ry rawRY: CGFloat,
                               rotation: CGFloat, large: Bool, sweep: Bool) -> Bool {
        guard p0 != p1 else { return true }
        var rx = abs(rawRX), ry = abs(rawRY)
        guard rx > 0, ry > 0 else { path.addLine(to: p1); return true }
        let phi = rotation * .pi / 180, cosPhi = cos(phi), sinPhi = sin(phi)
        let dx = (p0.x - p1.x) / 2, dy = (p0.y - p1.y) / 2
        let x1 = cosPhi * dx + sinPhi * dy, y1 = -sinPhi * dx + cosPhi * dy
        let lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
        if lambda > 1 { rx *= lambda.squareRoot(); ry *= lambda.squareRoot() }
        let numerator = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
        let denominator = rx * rx * y1 * y1 + ry * ry * x1 * x1
        var factor = denominator == 0 ? 0 : max(0, numerator / denominator).squareRoot()
        if large == sweep { factor = -factor }
        let cx1 = factor * rx * y1 / ry, cy1 = -factor * ry * x1 / rx
        let center = CGPoint(x: cosPhi * cx1 - sinPhi * cy1 + (p0.x + p1.x) / 2,
                             y: sinPhi * cx1 + cosPhi * cy1 + (p0.y + p1.y) / 2)
        func angle(_ ux: CGFloat, _ uy: CGFloat, _ vx: CGFloat, _ vy: CGFloat) -> CGFloat {
            atan2(ux * vy - uy * vx, ux * vx + uy * vy)
        }
        let theta = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry)
        var delta = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry)
        if !sweep, delta > 0 { delta -= 2 * .pi } else if sweep, delta < 0 { delta += 2 * .pi }

        guard rx.isFinite, ry.isFinite, center.x.isFinite, center.y.isFinite,
              theta.isFinite, delta.isFinite else { return false }
        let segments = max(1, Int((abs(delta) / (.pi / 2)).rounded(.up)))
        let step = delta / CGFloat(segments)
        let k = 4 / 3 * tan(step / 4)
        func onEllipse(_ t: CGFloat) -> (point: CGPoint, tangent: CGPoint) {
            let ex = rx * cos(t), ey = ry * sin(t), tx = -rx * sin(t), ty = ry * cos(t)
            return (CGPoint(x: center.x + cosPhi * ex - sinPhi * ey, y: center.y + sinPhi * ex + cosPhi * ey),
                    CGPoint(x: cosPhi * tx - sinPhi * ty, y: sinPhi * tx + cosPhi * ty))
        }
        var t = theta
        for index in 0..<segments {
            let a = onEllipse(t), b = onEllipse(t + step)
            let end = index == segments - 1 ? p1 : b.point
            path.addCurve(to: end,
                          control1: CGPoint(x: a.point.x + k * a.tangent.x, y: a.point.y + k * a.tangent.y),
                          control2: CGPoint(x: b.point.x - k * b.tangent.x, y: b.point.y - k * b.tangent.y))
            t += step
        }
        return true
    }
}

/// A drawing in the current foreground style, at any size. `filled` fills the body: the selected state.
struct SpaceIconMark: View {
    let drawing: SpaceIconDrawing
    var filled = false

    var body: some View {
        Canvas { context, size in
            let scale = min(size.width, size.height) / 24
            context.translateBy(x: (size.width - 24 * scale) / 2, y: (size.height - 24 * scale) / 2)
            context.scaleBy(x: scale, y: scale)
            let stroke = StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round)
            for element in drawing.elements {
                if element.fill == .solid || (filled && element.fill == .body) {
                    context.fill(element.path, with: .foreground)
                }
                if element.stroked { context.stroke(element.path, with: .foreground, style: stroke) }
            }
        }
        .accessibilityHidden(true)
    }
}

// MARK: Tiles

/// The eight tile colours. Each keeps a white mark readable on warm paper, light and dark.
enum SpaceTileColor: String, CaseIterable, Identifiable {
    case clay, amber, olive, sage, teal, slate, plum, rose

    var id: String { rawValue }

    var hex: String {
        switch self {
        case .clay: "#C4553A"
        case .amber: "#C98516"
        case .olive: "#6F8A2E"
        case .sage: "#3F8A68"
        case .teal: "#2B7C8C"
        case .slate: "#4E679A"
        case .plum: "#85558F"
        case .rose: "#C24F76"
        }
    }

    var name: String {
        switch self {
        case .clay: String(localized: "Clay")
        case .amber: String(localized: "Amber")
        case .olive: String(localized: "Olive")
        case .sage: String(localized: "Sage")
        case .teal: String(localized: "Teal")
        case .slate: String(localized: "Slate")
        case .plum: String(localized: "Plum")
        case .rose: String(localized: "Rose")
        }
    }

    var color: Color { Color(hex: hex) ?? .gray }

    /// A Space without a saved colour takes one from its id, the same way on every device.
    static func derived(spaceID: String) -> SpaceTileColor {
        let hash = spaceID.utf16.reduce(UInt32(7)) { $0 &* 31 &+ UInt32($1) }
        return allCases[Int(hash % UInt32(allCases.count))]
    }

    static func matching(_ hex: String?) -> SpaceTileColor? {
        guard let hex else { return nil }
        return allCases.first { $0.hex.caseInsensitiveCompare(hex) == .orderedSame }
    }
}

extension Color {
    /// `#RRGGBB` only.
    init?(hex: String) {
        guard hex.count == 7, hex.first == "#", let value = UInt32(hex.dropFirst(), radix: 16) else { return nil }
        self.init(red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255,
                  blue: Double(value & 0xFF) / 255)
    }
}

/// What a Space other than Main shows: its icon, or its first letter.
struct SpaceIconPresentation: Equatable {
    let monogram: String
    let color: Color
    let drawing: SpaceIconDrawing?
    /// Pip's drawings fill their body when selected, even after a recolour. A catalog glyph has inner details, so it
    /// stays outlined.
    let fillsWhenSelected: Bool

    /// `tile` overrides the icon's colour, for a choice not saved yet.
    @MainActor init(spaceID: String, title: String, icon: SpaceIcon?, tile: SpaceTileColor? = nil) {
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        monogram = trimmed.first.map { String($0).uppercased() } ?? "?"
        color = tile?.color ?? icon.flatMap { Color(hex: $0.color) } ?? SpaceTileColor.derived(spaceID: spaceID).color
        drawing = icon.flatMap { SpaceIconDrawing.cached($0.svg) }
        fillsWhenSelected = icon.map { !SpaceIconDrawing.isCatalogGlyph($0.svg) } ?? false
    }

    @MainActor init(_ channel: T3ChannelSummary) {
        self.init(spaceID: channel.id, title: channel.displayTitle, icon: channel.icon)
    }
}

/// The coloured tile for sidebars, lists and headers: a white mark at 0.6× the tile, or the first letter.
struct SpaceIconTile: View {
    let presentation: SpaceIconPresentation
    let size: CGFloat
    var selected = false

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.3, style: .continuous)
            .fill(presentation.color)
            .overlay {
                RoundedRectangle(cornerRadius: size * 0.3, style: .continuous)
                    .strokeBorder(.black.opacity(0.12), lineWidth: 0.5)
            }
            .overlay {
                if let drawing = presentation.drawing {
                    SpaceIconMark(drawing: drawing, filled: selected && presentation.fillsWhenSelected)
                        .frame(width: (size * 0.6).rounded(), height: (size * 0.6).rounded())
                } else {
                    Text(presentation.monogram)
                        .font(.system(size: size * 0.5, weight: .heavy, design: .rounded))
                        .minimumScaleFactor(0.5)
                        .lineLimit(1)
                }
            }
            .foregroundStyle(.white)
            .frame(width: size, height: size)
            .environment(\.colorScheme, .light)
            .accessibilityHidden(true)
    }
}

// MARK: Template image

/// A bare mark for a native tab bar, tinted by the system. Selection fills Pip's drawing or the letter's disc.
enum SpaceIconTemplate {
    @MainActor static func image(for presentation: SpaceIconPresentation, selected: Bool, pointSize: CGFloat = 25,
                                 scale: CGFloat = UITraitCollection.current.displayScale) -> UIImage {
        let renderer = ImageRenderer(content: TemplateMark(presentation: presentation, selected: selected)
            .foregroundStyle(.black)
            .frame(width: pointSize, height: pointSize))
        renderer.scale = max(1, scale)
        renderer.isOpaque = false
        return (renderer.uiImage ?? UIImage()).withRenderingMode(.alwaysTemplate)
    }

    private struct TemplateMark: View {
        let presentation: SpaceIconPresentation
        let selected: Bool

        var body: some View {
            if let drawing = presentation.drawing {
                SpaceIconMark(drawing: drawing, filled: selected && presentation.fillsWhenSelected)
            } else {
                Canvas { context, size in
                    let scale = min(size.width, size.height) / 24
                    context.translateBy(x: (size.width - 24 * scale) / 2, y: (size.height - 24 * scale) / 2)
                    context.scaleBy(x: scale, y: scale)
                    let letter = context.resolve(Text(presentation.monogram)
                        .font(.system(size: 12.5, weight: .heavy, design: .rounded)))
                    let center = CGPoint(x: 12, y: 12)
                    if selected {
                        context.drawLayer { layer in
                            layer.fill(Path(ellipseIn: CGRect(x: 1, y: 1, width: 22, height: 22)), with: .foreground)
                            layer.blendMode = .destinationOut
                            layer.draw(letter, at: center)
                        }
                    } else {
                        context.stroke(Path(ellipseIn: CGRect(x: 2, y: 2, width: 20, height: 20)), with: .foreground,
                                       lineWidth: 2)
                        context.draw(letter, at: center)
                    }
                }
            }
        }
    }
}

// MARK: Picker

/// Change icon: pick a glyph and a tile colour. Each choice saves to the host at once; Done closes.
struct SpaceIconPicker: View {
    let store: AppStore
    let spaceID: String

    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var pendingColor: SpaceTileColor?
    @State private var saving: SpaceIcon?
    @State private var savingGlyphID: String?
    @State private var error: String?
    @State private var connectionRequested = false

    private var channel: T3ChannelSummary? { store.t3Channels.first { $0.id == spaceID } }

    var body: some View {
        NavigationStack {
            Group {
                if let channel {
                    content(channel)
                } else {
                    ContentUnavailableView("This space is gone", systemImage: "questionmark.square.dashed")
                }
            }
            .background(BottoTheme.paper, ignoresSafeAreaEdges: .all)
            .navigationTitle("Change icon").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }.accessibilityIdentifier("space-icon-done")
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .onChange(of: store.isConnected) { _, connected in if connected { connectionRequested = false } }
        .onChange(of: store.configuration?.id) { _, _ in dismiss() }
        // A saved icon, from here or another device, replaces a colour chosen for the first letter.
        .onChange(of: channel?.icon) { _, _ in pendingColor = nil }
    }

    private func content(_ channel: T3ChannelSummary) -> some View {
        let shown = saving ?? channel.icon
        let tile = pendingColor ?? SpaceTileColor.matching(shown?.color)
            ?? (shown == nil ? SpaceTileColor.derived(spaceID: channel.id) : nil)
        let chosen = shown?.origin == .chosen ? shown.flatMap { SpaceIconDrawing.cached($0.svg) } : nil
        return ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 12) {
                    SpaceIconTile(presentation: SpaceIconPresentation(spaceID: channel.id, title: channel.displayTitle,
                                                                      icon: shown, tile: pendingColor), size: 48)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(channel.displayTitle).font(.bottoRounded(.body, weight: .bold)).foregroundStyle(BottoTheme.ink)
                            .lineLimit(dynamicTypeSize.isAccessibilitySize ? 3 : 1)
                        Text(status(shown)).font(.footnote).foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                    if saving != nil { ProgressView().accessibilityLabel("Saving icon") }
                }
                .accessibilityElement(children: .combine)

                if connectionRequested, !store.isConnected {
                    ConnectionStatusView(store: store)
                }
                if let error { InlineNotice(message: error) { self.error = nil } }

                colors(selected: tile, current: shown)

                Text("Pick a glyph").font(.footnote.weight(.medium)).foregroundStyle(.secondary)
                    .accessibilityAddTraits(.isHeader)
                glyphGrid(chosen: chosen, tile: tile ?? .derived(spaceID: channel.id))
            }
            .padding(.horizontal, 20).padding(.vertical, 12)
        }
    }

    private func status(_ icon: SpaceIcon?) -> String {
        switch icon?.origin {
        case .chosen?: String(localized: "Chosen by you")
        case .auto?: String(localized: "Drawn by \(store.primaryT3Bot?.name ?? "Botto")")
        default: String(localized: "Shows its first letter until it has an icon")
        }
    }

    private func colors(selected: SpaceTileColor?, current: SpaceIcon?) -> some View {
        let tiles = SpaceTileColor.allCases[...]
        return ViewThatFits(in: .horizontal) {
            colorRow(tiles, selected: selected, current: current)
            VStack(alignment: .leading, spacing: 0) {
                colorRow(tiles.prefix(4), selected: selected, current: current)
                colorRow(tiles.dropFirst(4), selected: selected, current: current)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Tile colour")
    }

    private func colorRow(_ tiles: ArraySlice<SpaceTileColor>, selected: SpaceTileColor?, current: SpaceIcon?) -> some View {
        HStack(spacing: 0) {
            ForEach(tiles) { tile in
                let isSelected = tile == selected
                Button {
                    // A saved icon takes the colour now, and shows it only once saved; a first letter keeps it
                    // here for the glyph picked next.
                    guard let current else { pendingColor = tile; return }
                    // The host takes manual edits as chosen, so a recoloured drawing becomes the user's choice.
                    if current.color.caseInsensitiveCompare(tile.hex) != .orderedSame {
                        save(SpaceIcon(svg: current.svg, color: tile.hex, origin: .chosen), glyphID: nil)
                    }
                } label: {
                    RoundedRectangle(cornerRadius: 9, style: .continuous).fill(tile.color)
                        .frame(width: 28, height: 28)
                        .padding(3)
                        .overlay {
                            if isSelected {
                                RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(tile.color, lineWidth: 2)
                            }
                        }
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(saving != nil)
                .accessibilityLabel(tile.name)
                .accessibilityAddTraits(isSelected ? .isSelected : [])
                .accessibilityIdentifier("space-icon-color-\(tile.rawValue)")
            }
        }
        .fixedSize(horizontal: true, vertical: false)
    }

    /// The saved glyph is matched by its drawing, so a host that rewrites the SVG text still shows it picked.
    private func glyphGrid(chosen: SpaceIconDrawing?, tile: SpaceTileColor) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 44, maximum: 56), spacing: 2)], spacing: 2) {
            ForEach(SpaceGlyphs.all, id: \.id) { glyph in
                let drawing = SpaceIconDrawing.cached(glyph.svg)
                let isSelected = chosen != nil && drawing == chosen
                Button {
                    guard !isSelected else { return }
                    save(SpaceIcon(svg: glyph.svg, color: tile.hex, origin: .chosen), glyphID: glyph.id)
                } label: {
                    ZStack {
                        if savingGlyphID == glyph.id {
                            ProgressView().controlSize(.small)
                        } else if let drawing {
                            SpaceIconMark(drawing: drawing).frame(width: 22, height: 22)
                        }
                    }
                    .foregroundStyle(isSelected ? BottoTheme.onSelection : Color.secondary)
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .aspectRatio(1, contentMode: .fit)
                    .background(isSelected ? BottoTheme.selection : .clear,
                                in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .overlay {
                        if isSelected {
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .strokeBorder(BottoTheme.action.opacity(0.5), lineWidth: 1.5)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .disabled(saving != nil)
                .accessibilityLabel(glyph.label)
                .accessibilityAddTraits(isSelected ? .isSelected : [])
                .accessibilityIdentifier("space-icon-glyph-\(glyph.id)")
            }
        }
    }

    private func save(_ icon: SpaceIcon, glyphID: String?) {
        guard saving == nil else { return }
        guard store.isConnected else { connectionRequested = true; return }
        let scope = store.configuration?.id
        saving = icon; savingGlyphID = glyphID; error = nil
        Task {
            do {
                try await store.setT3ChannelIcon(threadID: spaceID, icon: icon)
                if store.configuration?.id == scope { pendingColor = nil }
            } catch where store.configuration?.id == scope { self.error = error.localizedDescription }
            catch { }
            if store.configuration?.id == scope { saving = nil; savingGlyphID = nil }
        }
    }
}
